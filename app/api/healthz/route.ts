import { pingDurabull } from '@/app/lib/durabull';
import { json } from '@/app/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const ping = await pingDurabull();
  const healthy = ping.redis;
  return json(
    {
      status: healthy ? 'ok' : 'degraded',
      checks: {
        redis: ping.redis,
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
