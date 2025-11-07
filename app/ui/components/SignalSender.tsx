'use client';

import { useState } from 'react';
import type { ReactElement } from 'react';
import type { SignalEnvelope } from 'durabull';

interface SignalSenderProps {
  workflowId: string;
  readOnly: boolean;
  existingSignals: SignalEnvelope[];
}

interface SignalState {
  status: 'idle' | 'loading' | 'success' | 'error';
  message?: string;
}

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleString();
}

async function postSignal(workflowId: string, body: unknown): Promise<Response> {
  return await fetch(`/api/workflows/${workflowId}/signals`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export function SignalSender({ workflowId, readOnly, existingSignals }: SignalSenderProps): ReactElement {
  const [signals, setSignals] = useState<SignalEnvelope[]>(existingSignals);
  const [name, setName] = useState('');
  const [payload, setPayload] = useState('null');
  const [state, setState] = useState<SignalState>({ status: 'idle' });

  const disabled = readOnly || state.status === 'loading';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;

    setState({ status: 'loading' });
    try {
      if (!name.trim()) {
        throw new Error('Signal name is required');
      }
  const parsedPayload = payload.trim() ? JSON.parse(payload) : null;
  const response = await postSignal(workflowId, { name: name.trim(), payload: parsedPayload });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error ?? 'Failed to send signal');
      }
      const data = await response.json().catch(() => ({}));
      if (Array.isArray(data?.signals)) {
        setSignals(data.signals as SignalEnvelope[]);
      }
      setState({ status: 'success', message: 'Signal queued' });
      setName('');
      setPayload('null');
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Unexpected error' });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div>
          <label htmlFor="signal-name" style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
            Signal name
          </label>
          <input
            id="signal-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="signalName"
            style={{
              width: '100%',
              borderRadius: '0.75rem',
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(15,23,42,0.65)',
              color: 'inherit',
              padding: '0.65rem',
            }}
            disabled={disabled}
          />
        </div>
        <div>
          <label htmlFor="signal-payload" style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
            Payload (JSON)
          </label>
          <textarea
            id="signal-payload"
            value={payload}
            onChange={(event) => setPayload(event.target.value)}
            rows={3}
            style={{
              width: '100%',
              borderRadius: '0.75rem',
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(15,23,42,0.65)',
              color: 'inherit',
              padding: '0.75rem',
              resize: 'vertical',
            }}
            disabled={disabled}
          />
        </div>
        <button
          type="submit"
          disabled={disabled}
          style={{
            borderRadius: '0.75rem',
            border: '1px solid rgba(59,130,246,0.35)',
            background: 'rgba(59,130,246,0.2)',
            color: '#f8fafc',
            fontWeight: 600,
            padding: '0.75rem 1rem',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          Send signal
        </button>
        {state.status !== 'idle' ? (
          <span
            style={{
              fontSize: '0.8rem',
              color:
                state.status === 'success'
                  ? 'rgba(134,239,172,0.9)'
                  : state.status === 'error'
                  ? 'rgba(248,113,113,0.9)'
                  : 'rgba(148,163,184,0.75)',
            }}
          >
            {state.message ?? state.status}
          </span>
        ) : null}
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h4 style={{ margin: 0 }}>Queued signals</h4>
        {signals.length === 0 ? (
          <span style={{ color: 'rgba(148,163,184,0.75)', fontSize: '0.85rem' }}>None</span>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {signals.map((signal) => (
              <li
                key={`${signal.name}-${signal.ts}`}
                style={{
                  borderRadius: '0.75rem',
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: 'rgba(15,23,42,0.55)',
                  padding: '0.65rem 0.75rem',
                }}
              >
                <strong>{signal.name}</strong>
                <span style={{ display: 'block', fontSize: '0.75rem', color: 'rgba(148,163,184,0.75)' }}>
                  {formatTimestamp(signal.ts)}
                </span>
                {signal.payload !== undefined ? (
                  <pre style={{ margin: '0.5rem 0 0', fontSize: '0.75rem' }}>{JSON.stringify(signal.payload, null, 2)}</pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
