'use client';

import { useState } from 'react';
import type { ReactElement } from 'react';

interface WorkflowActionsPanelProps {
  workflowId: string;
  readOnly: boolean;
}

interface ActionState {
  status: 'idle' | 'loading' | 'success' | 'error';
  message?: string;
}

async function postJson(url: string, body: unknown): Promise<Response> {
  return await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export function WorkflowActionsPanel({ workflowId, readOnly }: WorkflowActionsPanelProps): ReactElement {
  const [state, setState] = useState<ActionState>({ status: 'idle' });
  const [argsInput, setArgsInput] = useState<string>('[]');

  const disabled = readOnly || state.status === 'loading';

  const handleResume = async () => {
    if (disabled) return;
    setState({ status: 'loading' });
    try {
      const response = await postJson(`/api/workflows/${workflowId}/actions`, { action: 'resume' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error ?? 'Resume failed');
      }
      setState({ status: 'success', message: 'Resume dispatched' });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Unexpected error' });
    }
  };

  const handleContinue = async () => {
    if (disabled) return;
    setState({ status: 'loading' });
    try {
      const parsed = argsInput.trim() ? JSON.parse(argsInput) : [];
      if (!Array.isArray(parsed)) {
        throw new Error('Continue-as-new args must be a JSON array');
      }
      const response = await postJson(`/api/workflows/${workflowId}/actions`, {
        action: 'continueAsNew',
        args: parsed,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error ?? 'Continue-as-new failed');
      }
      const data = await response.json().catch(() => ({}));
      setState({ status: 'success', message: `Continued as ${data.newWorkflowId ?? 'new workflow'}` });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Unexpected error' });
    }
  };

  return (
    <div className="actions-card">
      <p className="section-description" style={{ margin: 0 }}>
        {readOnly
          ? 'Read-only mode is active; actions are disabled.'
          : 'Resume waiting workflows or continue execution as a fresh run.'}
      </p>
      <button type="button" onClick={handleResume} disabled={disabled}>
        Resume workflow
      </button>
      <div>
        <label htmlFor="continue-args" style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.35rem' }}>
          Continue-as-new arguments (JSON array)
        </label>
        <textarea
          id="continue-args"
          value={argsInput}
          onChange={(event) => setArgsInput(event.target.value)}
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
          disabled={readOnly}
        />
      </div>
      <button type="button" onClick={handleContinue} disabled={disabled}>
        Continue as new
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
    </div>
  );
}
