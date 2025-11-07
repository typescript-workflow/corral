import type { NextRequest } from 'next/server';
import type { WorkflowStatus } from 'durabull';
import { z } from 'zod';

import { requireViewer } from '@/app/lib/auth';
import { listWorkflows } from '@/app/lib/durabull';
import { errorResponse, json } from '@/app/lib/http';

const allowedStatuses: WorkflowStatus[] = ['created', 'pending', 'running', 'waiting', 'completed', 'failed', 'continued'];

const querySchema = z.object({
  status: z.string().optional(),
  className: z.string().optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().min(1).max(200).optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
  dateField: z.enum(['createdAt', 'updatedAt']).optional(),
  hasChildren: z.string().optional(),
});

function parseBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const normalized = value.toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return undefined;
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  try {
    requireViewer(request);

    const parsed = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));

    const status = parsed.status && allowedStatuses.includes(parsed.status as WorkflowStatus)
      ? (parsed.status as WorkflowStatus)
      : undefined;

    const hasChildren = parseBoolean(parsed.hasChildren);

    const result = await listWorkflows({
      status,
      className: parsed.className,
      search: parsed.search,
      cursor: parsed.cursor,
      limit: parsed.limit,
      dateFrom: parsed.dateFrom,
      dateTo: parsed.dateTo,
      dateField: parsed.dateField,
      hasChildren,
      includeChildren: hasChildren !== undefined,
    });

    return json(result, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
