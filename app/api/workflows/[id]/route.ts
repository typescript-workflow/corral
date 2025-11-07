import type { NextRequest } from 'next/server';

import { requireViewer } from '@/app/lib/auth';
import { getWorkflowDetail } from '@/app/lib/durabull';
import { errorResponse, json } from '@/app/lib/http';

interface RouteParams {
  params: { id: string };
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: RouteParams): Promise<Response> {
  try {
    requireViewer(request);
    const detail = await getWorkflowDetail(params.id);
    return json(detail, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
