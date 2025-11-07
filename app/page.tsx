import type { ReactElement } from 'react';

import Link from 'next/link';

import { getDashboardStats, listWorkflows, type WorkflowListItem } from '@/app/lib/durabull';

export const dynamic = 'force-dynamic';

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  return Intl.NumberFormat('en-US').format(value);
}

function formatDuration(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (value < 1000) {
    return `${value} ms`;
  }
  if (value < 60_000) {
    return `${(value / 1000).toFixed(1)} s`;
  }
  const minutes = Math.floor(value / 60_000);
  const seconds = Math.round((value % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString();
}

function renderStatusBadge(status: WorkflowListItem['status']): ReactElement {
  const className = `badge ${status}`;
  return <span className={className}>{status}</span>;
}

export default async function DashboardPage(): Promise<ReactElement> {
  const [stats, recent] = await Promise.all([
    getDashboardStats(),
    listWorkflows({ limit: 10 }),
  ]);

  return (
    <div>
      <section>
        <div className="section-header">
          <div>
            <h2>Durabull Control Center</h2>
            <p className="section-description">
              Operational overview for workflows across Redis-backed Durabull queues. Inspect throughput, reliability, and spot issues before they escalate.
            </p>
          </div>
          <span style={{ fontSize: '0.85rem', color: 'rgba(148,163,184,0.75)' }}>
            Sampled {stats.sampled} workflow records · Updated {formatTimestamp(stats.updatedAt)}
          </span>
        </div>
      </section>

      <section>
        <div className="kpi-grid">
          <div className="kpi-card">
            <h3>Started Today</h3>
            <strong>{formatNumber(stats.startedToday)}</strong>
          </div>
          <div className="kpi-card">
            <h3>24h Throughput</h3>
            <strong>
              {formatNumber(stats.last24h.completed)} <span style={{ fontSize: '0.75rem', marginLeft: '0.25rem' }}>completed</span>
            </strong>
            <span style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.75)' }}>
              {formatNumber(stats.last24h.started)} started · {formatNumber(stats.last24h.failed)} failed
            </span>
          </div>
          <div className="kpi-card">
            <h3>Median Duration</h3>
            <strong>{formatDuration(stats.durations.medianMs)}</strong>
            <span style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.75)' }}>p95 {formatDuration(stats.durations.p95Ms)}</span>
          </div>
          <div className="kpi-card">
            <h3>Failure Rate (24h)</h3>
            <strong>
              {stats.failureRate24h === null
                ? '—'
                : `${(stats.failureRate24h * 100).toFixed(1)}%`}
            </strong>
          </div>
          <div className="kpi-card">
            <h3>Signals (1h)</h3>
            <strong>{formatNumber(stats.signalsProcessedLastHour)}</strong>
          </div>
          <div className="kpi-card">
            <h3>Suspected Stuck</h3>
            <strong>{formatNumber(stats.suspectedStuckActivities)}</strong>
          </div>
        </div>
      </section>

      <section>
        <div className="section-header">
          <div>
            <h2>Recent Workflows</h2>
            <p className="section-description">
              Latest executions across all classes. Click into a row for full history, signals, and available operator actions.
            </p>
          </div>
          <Link href="/workflows" style={{ color: '#93c5fd', fontWeight: 600 }}>
            View all workflows →
          </Link>
        </div>
        <div className="table-card">
          <div className="table-header">
            <span>ID</span>
            <span>Class</span>
            <span>Updated</span>
            <span>Status</span>
            <span>Duration</span>
          </div>
          {recent.items.length === 0 ? (
            <div className="table-row" style={{ gridTemplateColumns: '1fr' }}>
              <span style={{ color: 'rgba(148,163,184,0.75)' }}>No workflows found.</span>
            </div>
          ) : (
            recent.items.map((item: WorkflowListItem) => (
              <div className="table-row" key={item.id}>
                <Link href={`/workflows/${item.id}`}>{item.id}</Link>
                <span>{item.className}</span>
                <span>{formatTimestamp(item.updatedAt)}</span>
                <span>{renderStatusBadge(item.status)}</span>
                <span>{formatDuration(item.durationMs)}</span>
              </div>
            ))
          )}
        </div>
      </section>

      <section>
        <div className="section-header">
          <div>
            <h2>Status Distribution</h2>
            <p className="section-description">Snapshot counts based on sampled workflows.</p>
          </div>
        </div>
        <div className="kpi-grid">
          {Object.entries(stats.totalsByStatus).map(([status, count]) => (
            <div key={status} className="kpi-card">
              <h3>{status}</h3>
              <strong>{formatNumber(count as number)}</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
