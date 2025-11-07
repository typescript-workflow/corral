import type { NextRequest } from 'next/server';

import { HttpError } from './errors';

interface JsonResponseInit extends ResponseInit {
  headers?: HeadersInit;
}

export function json(data: unknown, init?: JsonResponseInit): Response {
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }

  const body = JSON.stringify(data, (_key, value) => (value === undefined ? null : value));
  return new Response(body, {
    ...init,
    headers,
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return json(
      {
        error: error.message,
        details: error.details ?? null,
      },
      { status: error.status }
    );
  }

  if (error instanceof Error) {
    console.error('[api] unhandled error', error.stack ?? error.message);
  } else {
    console.error('[api] unknown error', error);
  }

  return json({ error: 'Internal Server Error' }, { status: 500 });
}

export function getRequestOrigin(request: NextRequest): string | null {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = forwardedHost ?? request.headers.get('host');
  if (!host) {
    return null;
  }

  const protocol = request.headers.get('x-forwarded-proto') ?? 'https';
  return `${protocol}://${host}`;
}
