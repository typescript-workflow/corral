import { z } from 'zod';

export type AuthRole = 'viewer' | 'operator';
export type AuthMode = 'none' | 'token' | 'oidc';

const allowedRoles: readonly AuthRole[] = ['viewer', 'operator'];

const authTokenEntry = z
  .string()
  .trim()
  .min(1)
  .transform((value: string) => {
    const [rolesPart, tokenPart] = value.includes(':') ? value.split(':', 2) : ['viewer|operator', value];
    const token = tokenPart.trim();
    if (!token) {
      throw new Error('Token cannot be empty');
    }

    const roles = rolesPart
      .split('|')
      .map((role: string) => role.trim())
      .filter((role): role is AuthRole => (allowedRoles as readonly string[]).includes(role));

    return {
      token,
      roles: roles.length > 0 ? roles : [...allowedRoles],
    };
  });

const configSchema = z.object({
  DURABULL_REDIS_URL: z.string().trim().min(1).default('redis://127.0.0.1:6379'),
  DURABULL_WORKFLOW_QUEUE: z.string().trim().min(1).default('durabull:workflow'),
  DURABULL_ACTIVITY_QUEUE: z.string().trim().min(1).default('durabull:activity'),
  DURABULL_SERIALIZER: z.enum(['json', 'base64']).default('json'),
  DURABULL_PRUNE_AGE: z.string().trim().min(1).default('30 days'),
  APP_AUTH_MODE: z.enum(['none', 'token', 'oidc']).default('none'),
  APP_AUTH_TOKEN: z
    .string()
    .optional()
    .transform((value: string | undefined) => value?.split(',').map((entry) => entry.trim()).filter(Boolean) ?? []),
  APP_BASE_URL: z.string().optional(),
  READ_ONLY_MODE: z
    .string()
    .optional()
    .transform((value: string | undefined) => {
      if (!value) return false;
      return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
    }),
});

export interface AppConfig {
  durabull: {
    redisUrl: string;
    workflowQueue: string;
    activityQueue: string;
    serializer: 'json' | 'base64';
    pruneAge: string;
  };
  auth: {
    mode: AuthMode;
    tokens: Array<{ token: string; roles: AuthRole[] }>;
  };
  app: {
    baseUrl: string | null;
    readOnly: boolean;
  };
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const raw = configSchema.parse(process.env);

  const baseUrl = raw.APP_BASE_URL ?? null;
  const tokens = raw.APP_AUTH_TOKEN.map((entry: string) => authTokenEntry.parse(entry));

  cachedConfig = {
    durabull: {
      redisUrl: raw.DURABULL_REDIS_URL,
      workflowQueue: raw.DURABULL_WORKFLOW_QUEUE,
      activityQueue: raw.DURABULL_ACTIVITY_QUEUE,
      serializer: raw.DURABULL_SERIALIZER,
      pruneAge: raw.DURABULL_PRUNE_AGE,
    },
    auth: {
      mode: raw.APP_AUTH_MODE,
      tokens,
    },
    app: {
      baseUrl,
      readOnly: raw.READ_ONLY_MODE ?? false,
    },
  };

  return cachedConfig;
}
