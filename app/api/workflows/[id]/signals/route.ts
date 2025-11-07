import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { requireOperator, requireViewer } from '@/app/lib/auth';
import { getConfig } from '@/app/lib/config';
import { listWorkflowSignals, sendWorkflowSignal } from '@/app/lib/durabull';
import { errorResponse, json } from '@/app/lib/http';
import { ForbiddenError } from '@/app/lib/errors';

const sendSignalSchema = z.object({
  name: z.string().min(1, 'Signal name is required'),
  payload: z.unknown().optional(),
});

interface RouteParams {
  params: { id: string };
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: RouteParams): Promise<Response> {
  try {
    requireViewer(request);
    const signals = await listWorkflowSignals(params.id);
    return json({ signals }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, { params }: RouteParams): Promise<Response> {
  try {
    const config = getConfig();
    if (config.app.readOnly) {
      throw new ForbiddenError('Mutating actions are disabled in read-only mode');
    }

    requireOperator(request);
    const payload = await request.json();
    const data = sendSignalSchema.parse(payload);
    await sendWorkflowSignal(params.id, data.name, data.payload);
    const signals = await listWorkflowSignals(params.id);
    return json({ ok: true, signals }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
