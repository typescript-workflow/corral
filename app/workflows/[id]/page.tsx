import type { ReactElement } from 'react';

import Link from 'next/link';

import { getConfig } from '@/app/lib/config';
import { getWorkflowDetail } from '@/app/lib/durabull';
import type { TimelineEntry } from '@/app/lib/durabull';
import { WorkflowActionsPanel } from '@/app/ui/components/WorkflowActionsPanel';
import { SignalSender } from '@/app/ui/components/SignalSender';

export const dynamic = 'force-dynamic';

interface WorkflowDetailPageProps {
  params: { id: string };
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString();
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function renderTimeline(timeline: TimelineEntry[]): ReactElement {
  if (timeline.length === 0) {
    return (
      <div className="timeline-entry">
        <span style={{ color: 'rgba(148,163,184,0.75)' }}>No history recorded.</span>
      </div>
    );
  }

  return (
    <div className="timeline">
      {timeline.map((entry) => (
        <div className="timeline-entry" key={`${entry.id}-${entry.ts}`}>
          <time>{formatTimestamp(entry.ts)}</time>
          <strong>{entry.description}</strong>
          {entry.payload !== undefined ? <pre>{formatJson(entry.payload)}</pre> : null}
          {entry.error ? <pre>{formatJson(entry.error)}</pre> : null}
        </div>
      ))}
    </div>
  );
}

export default async function WorkflowDetailPage({ params }: WorkflowDetailPageProps): Promise<ReactElement> {
  const { app } = getConfig();
  const detail = await getWorkflowDetail(params.id);
  const record = detail.record;

  return (
    <div>
      <section className="section-header">
        <div>
          <h2>Workflow {record.id}</h2>
          <p className="section-description">
            Class <strong>{record.class}</strong> · Created {formatTimestamp(record.createdAt)} · Last updated {formatTimestamp(record.updatedAt)}
          </p>
        </div>
        <span className={`badge ${record.status}`} style={{ fontSize: '0.9rem' }}>
          {record.status}
        </span>
      </section>

      <section style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <div className="table-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Summary</h3>
          <div>
            <strong>Status</strong>
            <div style={{ marginTop: '0.25rem' }} className={`badge ${record.status}`}>
              {record.status}
            </div>
          </div>
          {record.waiting ? (
            <div>
              <strong>Waiting</strong>
              <p className="section-description" style={{ marginTop: '0.25rem' }}>
                {record.waiting.type} until {formatTimestamp(record.waiting.resumeAt)}
              </p>
            </div>
          ) : null}
          {record.continuedFrom ? (
            <div>
              <strong>Continued From</strong>
              <p style={{ margin: '0.25rem 0' }}>
                <Link href={`/workflows/${record.continuedFrom}`}>{record.continuedFrom}</Link>
              </p>
            </div>
          ) : null}
          {record.continuedTo ? (
            <div>
              <strong>Continued To</strong>
              <p style={{ margin: '0.25rem 0' }}>
                <Link href={`/workflows/${record.continuedTo}`}>{record.continuedTo}</Link>
              </p>
            </div>
          ) : null}
          <div>
            <strong>Args</strong>
            <pre>{formatJson(record.args)}</pre>
          </div>
          {record.output !== undefined ? (
            <div>
              <strong>Output</strong>
              <pre>{formatJson(record.output)}</pre>
            </div>
          ) : null}
          {record.error ? (
            <div>
              <strong>Error</strong>
              <pre>{formatJson(record.error)}</pre>
            </div>
          ) : null}
          {detail.children.length > 0 ? (
            <div>
              <strong>Child Workflows</strong>
              <ul style={{ margin: '0.5rem 0', paddingLeft: '1rem' }}>
                {detail.children.map((child: string) => (
                  <li key={child}>
                    <Link href={`/workflows/${child}`}>{child}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="table-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Actions</h3>
          <WorkflowActionsPanel workflowId={record.id} readOnly={app.readOnly} />
          <SignalSender workflowId={record.id} readOnly={app.readOnly} existingSignals={detail.signals} />
        </div>
      </section>

      <section>
        <div className="section-header">
          <div>
            <h2>History</h2>
            <p className="section-description">Event timeline with activities, signals, timers, and continuation markers.</p>
          </div>
        </div>
        {renderTimeline(detail.timeline)}
      </section>

      <section>
        <div className="section-header">
          <div>
            <h2>Activities</h2>
            <p className="section-description">Aggregated attempts derived from execution history.</p>
          </div>
        </div>
        <div className="table-card">
          <div className="table-header">
            <span>ID</span>
            <span>Attempts</span>
            <span>Status</span>
            <span>Last Event</span>
            <span>Result/Error</span>
          </div>
          {detail.activities.length === 0 ? (
            <div className="table-row" style={{ gridTemplateColumns: '1fr' }}>
              <span style={{ color: 'rgba(148,163,184,0.75)' }}>No activity executions recorded.</span>
            </div>
          ) : (
            detail.activities.map((activity: (typeof detail.activities)[number]) => (
              <div className="table-row" key={activity.id}>
                <span>{activity.id}</span>
                <span>{activity.attempts}</span>
                <span>
                  <span className={`badge ${activity.status === 'failed' ? 'failed' : activity.status === 'completed' ? 'completed' : 'pending'}`}>
                    {activity.status}
                  </span>
                </span>
                <span>{formatTimestamp(activity.lastEventAt)}</span>
                <span>{activity.error ? 'See history' : activity.result ? 'Completed' : '—'}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
