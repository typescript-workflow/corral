import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { requireOperator } from '@/app/lib/auth';
import { getConfig } from '@/app/lib/config';
import { continueWorkflowAsNew, resumeWorkflow } from '@/app/lib/durabull';
import { BadRequestError, ForbiddenError } from '@/app/lib/errors';
import { errorResponse, json } from '@/app/lib/http';

const actionSchema = z.object({
  action: z.enum(['resume', 'continueAsNew']),
  args: z.array(z.unknown()).optional(),
});

interface RouteParams {
  params: { id: string };
}

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: RouteParams): Promise<Response> {
  try {
    const config = getConfig();
    if (config.app.readOnly) {
      throw new ForbiddenError('Mutating actions are disabled in read-only mode');
    }

    requireOperator(request);
    const payload = await request.json();
    const data = actionSchema.parse(payload);

    if (data.action === 'resume') {
      await resumeWorkflow(params.id);
      return json({ ok: true, action: data.action }, { status: 200 });
    }

    if (data.action === 'continueAsNew') {
      const result = await continueWorkflowAsNew(params.id, { args: data.args ?? [] });
      return json({ ok: true, action: data.action, ...result }, { status: 200 });
    }

    throw new BadRequestError('Unsupported action');
  } catch (error) {
    return errorResponse(error);
  }
}
