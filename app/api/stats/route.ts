import type { NextRequest } from 'next/server';

import { requireViewer } from '@/app/lib/auth';
import { getDashboardStats } from '@/app/lib/durabull';
import { errorResponse, json } from '@/app/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  try {
    requireViewer(request);
    const stats = await getDashboardStats();
    return json(stats, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
