import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { requireViewer } from '@/app/lib/auth';
import { getWorkflowActivities } from '@/app/lib/durabull';
import { BadRequestError } from '@/app/lib/errors';
import { errorResponse, json } from '@/app/lib/http';

const querySchema = z.object({
  workflowId: z.string().min(1),
});

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  try {
    requireViewer(request);
    const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    if (!parsed.success) {
      throw new BadRequestError('workflowId query parameter is required', {
        details: parsed.error.flatten(),
      });
    }

    const activities = await getWorkflowActivities(parsed.data.workflowId);
    return json({ activities }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
