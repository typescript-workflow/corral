import { pingDurabull } from '@/app/lib/durabull';
import { json } from '@/app/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const ping = await pingDurabull();
  if (!ping.redis) {
    return json(
      {
        status: 'unavailable',
        checks: {
          redis: ping.redis,
        },
      },
      { status: 503 }
    );
  }

  return json(
    {
      status: 'ready',
      checks: {
        redis: true,
      },
    },
    { status: 200 }
  );
}
