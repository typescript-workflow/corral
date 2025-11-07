import { Durabull, WorkflowStub, getQueues, getStorage, type History, type HistoryEvent, type SignalEnvelope, type WorkflowRecord, type WorkflowStatus, generateWorkflowId } from 'durabull';
import { Redis } from 'ioredis';

import { getConfig } from './config';
import { BadRequestError, NotFoundError, ServiceUnavailableError } from './errors';

export interface WorkflowListItem {
  id: string;
  status: WorkflowStatus;
  className: string;
  createdAt: number;
  updatedAt: number;
  durationMs: number | null;
  continuedFrom?: string;
  continuedTo?: string;
  hasChildren: boolean;
  waiting?: WorkflowRecord['waiting'];
  errorMessage?: string;
}

export interface ListWorkflowsOptions {
  status?: WorkflowStatus;
  className?: string;
  search?: string;
  hasChildren?: boolean;
  includeChildren?: boolean;
  cursor?: string;
  limit?: number;
  dateFrom?: number;
  dateTo?: number;
  dateField?: 'createdAt' | 'updatedAt';
}

export interface ListWorkflowsResult {
  items: WorkflowListItem[];
  nextCursor?: string;
  scanned: number;
}

export interface TimelineEntry {
  id: string;
  ts: number;
  type: HistoryEvent['type'];
  description: string;
  payload?: unknown;
  error?: unknown;
}

export interface ActivitySummary {
  id: string;
  attempts: number;
  lastEventAt: number;
  status: 'completed' | 'failed' | 'unknown';
  result?: unknown;
  error?: unknown;
}

export interface WorkflowDetail {
  record: WorkflowRecord;
  history: History | null;
  timeline: TimelineEntry[];
  signals: SignalEnvelope[];
  children: string[];
  activities: ActivitySummary[];
}

export interface DashboardStats {
  totalsByStatus: Record<WorkflowStatus, number>;
  startedToday: number;
  last24h: {
    started: number;
    completed: number;
    failed: number;
  };
  durations: {
    medianMs: number | null;
    p95Ms: number | null;
  };
  failureRate24h: number | null;
  signalsProcessedLastHour: number;
  suspectedStuckActivities: number;
  failuresByClass: Array<{ className: string; count: number }>;
  hourlyTrend: Array<{ hour: string; started: number; completed: number; failed: number }>;
  sampled: number;
  updatedAt: number;
}

const WORKFLOW_RECORD_PATTERN = 'durabull:wf:*:record';
const WORKFLOW_RECORD_PREFIX = 'durabull:wf:';
const WORKFLOW_RECORD_SUFFIX = ':record';
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;
const METRICS_SAMPLE_LIMIT = 1000;
const WAITING_GRACE_MS = 60_000;

const statusOrder: WorkflowStatus[] = ['created', 'pending', 'running', 'waiting', 'completed', 'failed', 'continued'];

interface RedisGlobal {
  __corralRedis?: Redis;
}

function getGlobalRedis(): RedisGlobal {
  return globalThis as unknown as RedisGlobal;
}

function ensureDurabullConfigured(): void {
  if (!Durabull.isConfigured()) {
    const config = getConfig();
    Durabull.configure({
      redisUrl: config.durabull.redisUrl,
      queues: {
        workflow: config.durabull.workflowQueue,
        activity: config.durabull.activityQueue,
      },
      serializer: config.durabull.serializer,
      pruneAge: config.durabull.pruneAge,
    });
  }
}

function getRedisClient(): Redis {
  ensureDurabullConfigured();
  const globalRedis = getGlobalRedis();
  if (!globalRedis.__corralRedis) {
    const config = getConfig();
    const client = new Redis(config.durabull.redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 2,
    });
    client.on('error', (error) => {
      console.error('[durabull] redis error', error);
    });
    globalRedis.__corralRedis = client;
  }
  return globalRedis.__corralRedis;
}

function extractWorkflowId(key: string): string | null {
  if (!key.startsWith(WORKFLOW_RECORD_PREFIX) || !key.endsWith(WORKFLOW_RECORD_SUFFIX)) {
    return null;
  }
  return key.slice(WORKFLOW_RECORD_PREFIX.length, key.length - WORKFLOW_RECORD_SUFFIX.length);
}

function normalizeString(value: string | undefined | null): string {
  return value?.toLowerCase() ?? '';
}

function matchesSearch(record: WorkflowRecord, query: string): boolean {
  if (!query) return true;
  const haystack = [record.id, record.class, record.continuedFrom, record.continuedTo]
    .filter(Boolean)
    .map((value) => value!.toString().toLowerCase());
  return haystack.some((value) => value.includes(query));
}

function withinDateRange(record: WorkflowRecord, options: ListWorkflowsOptions): boolean {
  if (!options.dateFrom && !options.dateTo) return true;
  const field = options.dateField ?? 'updatedAt';
  const value = record[field];
  if (options.dateFrom && value < options.dateFrom) {
    return false;
  }
  if (options.dateTo && value > options.dateTo) {
    return false;
  }
  return true;
}

async function fetchChildrenCount(recordId: string, include: boolean): Promise<number> {
  if (!include) {
    return 0;
  }
  const storage = getStorage();
  const children = await storage.getChildren(recordId);
  return children.length;
}

function buildListItem(record: WorkflowRecord, hasChildren: boolean): WorkflowListItem {
  return {
    id: record.id,
    status: record.status,
    className: record.class,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    durationMs: Math.max(record.updatedAt - record.createdAt, 0),
    continuedFrom: record.continuedFrom,
    continuedTo: record.continuedTo,
    hasChildren,
    waiting: record.waiting,
    errorMessage: record.error?.message,
  };
}

export async function listWorkflows(options: ListWorkflowsOptions = {}): Promise<ListWorkflowsResult> {
  try {
    ensureDurabullConfigured();
    const redis = getRedisClient();
    const storage = getStorage();

    const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
    const cursorStart = options.cursor ?? '0';
    const searchQuery = normalizeString(options.search);
    const includeChildrenLookups = Boolean(options.includeChildren || options.hasChildren !== undefined);

    let cursor = cursorStart;
    let scanned = 0;
    const matches: Array<{ record: WorkflowRecord; hasChildren: boolean }> = [];

    const countHint = Math.max(limit * 4, 50);

    do {
      const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', WORKFLOW_RECORD_PATTERN, 'COUNT', countHint);
      cursor = nextCursor;

      if (keys.length === 0 && cursor === '0') {
        break;
      }

      const recordIds = keys
        .map(extractWorkflowId)
        .filter((id): id is string => Boolean(id));

      if (recordIds.length === 0) {
        if (cursor === '0') {
          break;
        }
        continue;
      }

      const records = await Promise.all(recordIds.map((id) => storage.readRecord(id)));

      for (const record of records) {
        if (!record) {
          continue;
        }

        scanned += 1;

        if (options.status && record.status !== options.status) {
          continue;
        }

        if (options.className && record.class !== options.className) {
          continue;
        }

        if (!withinDateRange(record, options)) {
          continue;
        }

        if (searchQuery && !matchesSearch(record, searchQuery)) {
          continue;
        }

        const childCount = await fetchChildrenCount(record.id, includeChildrenLookups);
        const hasChildren = childCount > 0;

        if (options.hasChildren !== undefined && options.hasChildren !== hasChildren) {
          continue;
        }

        matches.push({ record, hasChildren });

        if (matches.length >= limit) {
          break;
        }
      }

      if (matches.length >= limit) {
        break;
      }
    } while (cursor !== '0');

    const items = matches
      .map((entry) => buildListItem(entry.record, entry.hasChildren))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit);

    const nextCursor = cursor !== '0' ? cursor : undefined;

    return {
      items,
      nextCursor,
      scanned,
    };
  } catch (error) {
    if (error instanceof ServiceUnavailableError) {
      throw error;
    }
    console.error('[durabull] listWorkflows error', error);
    throw new ServiceUnavailableError('Unable to list workflows', { cause: error });
  }
}

function describeHistoryEvent(event: HistoryEvent): string {
  switch (event.type) {
    case 'activity':
      return event.error ? `Activity ${event.id} failed` : `Activity ${event.id} completed`;
    case 'timer':
      return `Timer ${event.id} fired`;
    case 'signal':
      return `Signal ${event.name}`;
    case 'child':
      return event.error ? `Child ${event.childId} failed` : `Child ${event.childId} completed`;
    case 'exception':
      return `Exception ${event.error?.message ?? event.id}`;
    case 'sideEffect':
      return `Side effect ${event.id}`;
    default:
      return (event as { type?: string }).type ?? 'event';
  }
}

function buildTimeline(history: History | null): TimelineEntry[] {
  if (!history) {
    return [];
  }

  return history.events
    .slice()
    .sort((a, b) => a.ts - b.ts)
    .map((event) => ({
      id: event.id,
      ts: event.ts,
      type: event.type,
      description: describeHistoryEvent(event),
      payload: 'payload' in event ? (event as any).payload : undefined,
      error: 'error' in event ? (event as any).error : undefined,
    }));
}

function buildActivitySummaries(history: History | null): ActivitySummary[] {
  if (!history) {
    return [];
  }

  const map = new Map<string, ActivitySummary>();

  for (const event of history.events) {
    if (event.type !== 'activity') {
      continue;
    }

    const existing = map.get(event.id) ?? {
      id: event.id,
      attempts: 0,
      lastEventAt: event.ts,
      status: 'unknown' as const,
    };

    existing.attempts += 1;
    existing.lastEventAt = Math.max(existing.lastEventAt, event.ts);
    existing.result = event.result;
    existing.error = event.error;
    existing.status = event.error ? 'failed' : 'completed';

    map.set(event.id, existing);
  }

  return Array.from(map.values()).sort((a, b) => b.lastEventAt - a.lastEventAt);
}

export async function getWorkflowDetail(id: string): Promise<WorkflowDetail> {
  try {
    ensureDurabullConfigured();
    const storage = getStorage();

    const record = await storage.readRecord(id);
    if (!record) {
      throw new NotFoundError(`Workflow ${id} not found`);
    }

    const history = await storage.readHistory(id);
    const signals = await storage.listSignals(id);
    const children = await storage.getChildren(id);
    const activities = buildActivitySummaries(history);
    const timeline = buildTimeline(history);

    return {
      record,
      history,
      timeline,
      signals,
      children,
      activities,
    };
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw error;
    }
    console.error('[durabull] getWorkflowDetail error', error);
    throw new ServiceUnavailableError('Unable to load workflow detail', { cause: error });
  }
}

function quantile(values: number[], q: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function toHourBucket(timestamp: number): string {
  const date = new Date(timestamp);
  date.setMinutes(0, 0, 0);
  return date.toISOString();
}

function buildStatusCounter(): Record<WorkflowStatus, number> {
  return statusOrder.reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {} as Record<WorkflowStatus, number>);
}

async function sampleWorkflowRecords(limit: number): Promise<WorkflowRecord[]> {
  ensureDurabullConfigured();
  const redis = getRedisClient();
  const storage = getStorage();

  const collected: WorkflowRecord[] = [];
  let cursor = '0';
  const countHint = Math.max(Math.ceil(limit / 2), 50);

  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', WORKFLOW_RECORD_PATTERN, 'COUNT', countHint);
    cursor = nextCursor;

    const recordIds = keys
      .map(extractWorkflowId)
      .filter((id): id is string => Boolean(id));

    if (recordIds.length === 0) {
      continue;
    }

    const records = await Promise.all(recordIds.map((id) => storage.readRecord(id)));
    for (const record of records) {
      if (!record) {
        continue;
      }
      collected.push(record);
      if (collected.length >= limit) {
        break;
      }
    }
  } while (cursor !== '0' && collected.length < limit);

  return collected;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    const now = Date.now();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);

    const records = await sampleWorkflowRecords(METRICS_SAMPLE_LIMIT);

    const statusCounts = buildStatusCounter();
    const completedDurations: number[] = [];
    const last24hWindow = now - 86_400_000;
    const lastHourWindow = now - 3_600_000;
    const hourlyBuckets = new Map<string, { started: number; completed: number; failed: number }>();
    const failuresByClass = new Map<string, number>();

    let startedToday = 0;
    let started24h = 0;
    let completed24h = 0;
    let failed24h = 0;
    let suspectedStuck = 0;

    for (const record of records) {
      statusCounts[record.status] = (statusCounts[record.status] ?? 0) + 1;

      if (record.status === 'completed') {
        completedDurations.push(Math.max(record.updatedAt - record.createdAt, 0));
      }

      if (record.createdAt >= startOfDay.getTime()) {
        startedToday += 1;
      }

      if (record.createdAt >= last24hWindow) {
        started24h += 1;
      }

      if (record.status === 'completed' && record.updatedAt >= last24hWindow) {
        completed24h += 1;
      }

      if (record.status === 'failed' && record.updatedAt >= last24hWindow) {
        failed24h += 1;
        failuresByClass.set(record.class, (failuresByClass.get(record.class) ?? 0) + 1);
      }

      if (record.status === 'waiting' && record.waiting) {
        const overdueBy = now - record.waiting.resumeAt;
        if (overdueBy > WAITING_GRACE_MS) {
          suspectedStuck += 1;
        }
      }

      const createdBucket = toHourBucket(record.createdAt);
      const createdStats = hourlyBuckets.get(createdBucket) ?? { started: 0, completed: 0, failed: 0 };
      createdStats.started += 1;
      hourlyBuckets.set(createdBucket, createdStats);

      if (record.status === 'completed') {
        const bucket = toHourBucket(record.updatedAt);
        const bucketStats = hourlyBuckets.get(bucket) ?? { started: 0, completed: 0, failed: 0 };
        bucketStats.completed += 1;
        hourlyBuckets.set(bucket, bucketStats);
      }

      if (record.status === 'failed') {
        const bucket = toHourBucket(record.updatedAt);
        const bucketStats = hourlyBuckets.get(bucket) ?? { started: 0, completed: 0, failed: 0 };
        bucketStats.failed += 1;
        hourlyBuckets.set(bucket, bucketStats);
      }
    }

    const medianMs = quantile(completedDurations, 0.5);
    const p95Ms = quantile(completedDurations, 0.95);

    const failureRate24h = completed24h + failed24h > 0 ? failed24h / (completed24h + failed24h) : null;

    const hourlyTrend = Array.from(hourlyBuckets.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([hour, stats]) => ({ hour, ...stats }))
      .filter((entry) => new Date(entry.hour).getTime() >= last24hWindow);

    const failuresByClassArray = Array.from(failuresByClass.entries())
      .map(([className, count]) => ({ className, count }))
      .sort((a, b) => b.count - a.count);

    // Signals in the last hour: sample recent workflows and inspect history
    const recentWorkflows = records
      .filter((record) => record.updatedAt >= lastHourWindow)
      .slice(0, 100);

    let signalsProcessedLastHour = 0;
    const storage = getStorage();
    for (const record of recentWorkflows) {
      const history = await storage.readHistory(record.id);
      if (!history) continue;
      signalsProcessedLastHour += history.events.filter((event) => event.type === 'signal' && event.ts >= lastHourWindow).length;
    }

    return {
      totalsByStatus: statusCounts,
      startedToday,
      last24h: {
        started: started24h,
        completed: completed24h,
        failed: failed24h,
      },
      durations: {
        medianMs,
        p95Ms,
      },
      failureRate24h,
      signalsProcessedLastHour,
      suspectedStuckActivities: suspectedStuck,
      failuresByClass: failuresByClassArray,
      hourlyTrend,
      sampled: records.length,
      updatedAt: now,
    };
  } catch (error) {
    console.error('[durabull] getDashboardStats error', error);
    throw new ServiceUnavailableError('Unable to compute dashboard stats', { cause: error });
  }
}

export async function listWorkflowSignals(id: string): Promise<SignalEnvelope[]> {
  ensureDurabullConfigured();
  const storage = getStorage();
  const record = await storage.readRecord(id);
  if (!record) {
    throw new NotFoundError(`Workflow ${id} not found`);
  }
  return await storage.listSignals(id);
}

export async function sendWorkflowSignal(id: string, name: string, payload: unknown): Promise<void> {
  if (!name) {
    throw new BadRequestError('Signal name is required');
  }

  ensureDurabullConfigured();
  const args = Array.isArray(payload) ? payload : [payload];
  await WorkflowStub.sendSignal(id, name, args);
}

export async function resumeWorkflow(id: string): Promise<void> {
  ensureDurabullConfigured();
  const storage = getStorage();
  const record = await storage.readRecord(id);
  if (!record) {
    throw new NotFoundError(`Workflow ${id} not found`);
  }

  record.status = 'pending';
  record.waiting = undefined;
  record.updatedAt = Date.now();
  await storage.writeRecord(record);

  const queues = getQueues();
  await queues.workflow.add('resume', {
    workflowId: id,
    args: record.args ?? [],
    isResume: true,
  });
}

export interface ContinueAsNewOptions {
  args?: unknown[];
}

export interface ContinueAsNewResult {
  newWorkflowId: string;
}

export async function continueWorkflowAsNew(id: string, options: ContinueAsNewOptions = {}): Promise<ContinueAsNewResult> {
  ensureDurabullConfigured();
  const storage = getStorage();
  const record = await storage.readRecord(id);
  if (!record) {
    throw new NotFoundError(`Workflow ${id} not found`);
  }

  const args = options.args ?? record.args ?? [];
  const newWorkflowId = generateWorkflowId();
  const now = Date.now();

  const newRecord: WorkflowRecord = {
    id: newWorkflowId,
    class: record.class,
    status: 'pending',
    args,
    createdAt: now,
    updatedAt: now,
    continuedFrom: record.id,
  };

  await storage.writeRecord(newRecord);
  await storage.writeHistory(newWorkflowId, { events: [], cursor: 0 });

  record.status = 'continued';
  record.continuedTo = newWorkflowId;
  record.updatedAt = now;
  record.waiting = undefined;
  await storage.writeRecord(record);

  const queues = getQueues();
  await queues.workflow.add('start', {
    workflowId: newWorkflowId,
    args,
    isResume: false,
  });

  return { newWorkflowId };
}

export async function getWorkflowActivities(workflowId: string): Promise<ActivitySummary[]> {
  const detail = await getWorkflowDetail(workflowId);
  return detail.activities;
}

export async function pingDurabull(): Promise<{ redis: boolean }> {
  try {
    ensureDurabullConfigured();
    const redis = getRedisClient();
    await redis.ping();
    return { redis: true };
  } catch (error) {
    console.error('[durabull] ping error', error);
    return { redis: false };
  }
}
