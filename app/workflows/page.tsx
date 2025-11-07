import type { ReactElement } from 'react';

import Link from 'next/link';

import { listWorkflows, type WorkflowListItem } from '@/app/lib/durabull';

export const dynamic = 'force-dynamic';

const statusFilters = ['all', 'running', 'waiting', 'failed', 'completed', 'continued', 'pending', 'created'] as const;

type StatusFilter = (typeof statusFilters)[number];

function normalizeStatus(value: string | undefined): StatusFilter {
  if (!value) return 'all';
  return statusFilters.includes(value as StatusFilter) ? (value as StatusFilter) : 'all';
}

function renderStatusBadge(status: WorkflowListItem['status']): ReactElement {
  return <span className={`badge ${status}`}>{status}</span>;
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString();
}

function formatDuration(value: number | null): string {
  if (!value) return '—';
  if (value < 1000) return `${value} ms`;
  const seconds = Math.round(value / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}m ${remaining}s`;
}

interface WorkflowsPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

function buildQuery(base: URLSearchParams, patch: Record<string, string | undefined>): string {
  const next = new URLSearchParams(base);
  Object.entries(patch).forEach(([key, value]) => {
    if (!value) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
  });
  const query = next.toString();
  return query ? `?${query}` : '';
}

export default async function WorkflowsPage({ searchParams }: WorkflowsPageProps): Promise<ReactElement> {
  const params = new URLSearchParams();
  if (searchParams) {
    Object.entries(searchParams).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        value.forEach((entry) => params.append(key, entry));
      } else if (value) {
        params.set(key, value);
      }
    });
  }

  const statusFilter = normalizeStatus(params.get('status') ?? undefined);
  const hasChildrenParam = params.get('hasChildren') ?? undefined;
  const cursor = params.get('cursor') ?? undefined;
  const limitParam = params.get('limit');
  const limit = limitParam ? Math.min(Math.max(Number(limitParam) || 25, 1), 200) : 25;

  const hasChildren = hasChildrenParam
    ? ['true', '1', 'yes', 'on'].includes(hasChildrenParam.toLowerCase())
    : undefined;

  const workflows = await listWorkflows({
    status: statusFilter === 'all' ? undefined : statusFilter,
    cursor,
    limit,
    hasChildren,
    includeChildren: hasChildren !== undefined,
  });

  const baseQuery = new URLSearchParams(params);
  baseQuery.delete('cursor');

  return (
    <div>
      <section className="section-header">
        <div>
          <h2>Workflows</h2>
          <p className="section-description">
            Inspect and filter workflows by status. Click into a workflow to review execution history, signals, and take corrective actions.
          </p>
        </div>
        <span style={{ fontSize: '0.85rem', color: 'rgba(148,163,184,0.75)' }}>
          Showing {workflows.items.length} of {workflows.scanned} scanned records
        </span>
      </section>

      <section style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        {statusFilters.map((status) => {
          const isActive = statusFilter === status;
          const query = buildQuery(baseQuery, {
            status: status === 'all' ? undefined : status,
          });
          return (
            <Link
              key={status}
              href={`/workflows${query}`}
              style={{
                padding: '0.5rem 0.85rem',
                borderRadius: '999px',
                border: isActive ? '1px solid rgba(96,165,250,0.6)' : '1px solid rgba(148,163,184,0.25)',
                background: isActive ? 'rgba(59,130,246,0.18)' : 'rgba(15,23,42,0.45)',
                color: isActive ? '#f8fafc' : '#cbd5f5',
                fontWeight: 600,
              }}
            >
              {status}
            </Link>
          );
        })}
      </section>

      <section className="table-card">
        <div className="table-header">
          <span>ID</span>
          <span>Class</span>
          <span>Updated</span>
          <span>Status</span>
          <span>Duration</span>
        </div>
        {workflows.items.length === 0 ? (
          <div className="table-row" style={{ gridTemplateColumns: '1fr' }}>
            <span style={{ color: 'rgba(148,163,184,0.75)' }}>No workflows matched this filter.</span>
          </div>
        ) : (
          workflows.items.map((item: WorkflowListItem) => (
            <div className="table-row" key={item.id}>
              <Link href={`/workflows/${item.id}`}>{item.id}</Link>
              <span>{item.className}</span>
              <span>{formatTimestamp(item.updatedAt)}</span>
              <span>{renderStatusBadge(item.status)}</span>
              <span>{formatDuration(item.durationMs)}</span>
            </div>
          ))
        )}
      </section>

      {workflows.nextCursor ? (
        <section>
          <Link
            href={`/workflows${buildQuery(baseQuery, { cursor: workflows.nextCursor })}`}
            style={{
              display: 'inline-flex',
              padding: '0.75rem 1.25rem',
              borderRadius: '0.75rem',
              border: '1px solid rgba(96,165,250,0.4)',
              background: 'rgba(59,130,246,0.16)',
              color: '#f8fafc',
              fontWeight: 600,
            }}
          >
            Next page →
          </Link>
        </section>
      ) : null}
    </div>
  );
}
