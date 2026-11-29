import { z } from 'zod';

const emptyToUndefined = (value: unknown) => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
};

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  QR_SECRET: z.string().min(32, 'QR_SECRET must be at least 32 characters'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  PUBLIC_BASE_URL: z
    .string()
    .default('http://localhost:4000')
    .transform((value) => value.replace(/\/$/, '')),
  REDIS_URL: z.string().optional().transform(emptyToUndefined),
  START_WORKER: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional().transform(emptyToUndefined),
  CLOUDINARY_API_KEY: z.string().optional().transform(emptyToUndefined),
  CLOUDINARY_API_SECRET: z.string().optional().transform(emptyToUndefined),
  CLOUDINARY_FOLDER: z.string().default('pjg2026'),
  LOG_LEVEL: z.string().default('info'),
  TRUST_PROXY: z.string().optional(),
  UPLOAD_DIR: z.string().optional(),
  BADGE_DIR: z.string().optional(),
  REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  REGISTER_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(10 * 60 * 1000),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
      throw new Error(`Invalid environment configuration. ${details}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function resetEnvCache(): void {
  cached = null;
}

export function corsOrigins(): string[] {
  return env()
    .CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/** Cookie lifetime follows JWT_EXPIRES_IN values such as 30m, 8h, or 1d. */
export function tokenTtlMs(): number {
  const match = /^(\d+)([smhd])$/.exec(env().JWT_EXPIRES_IN.trim());
  if (!match) return 8 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * multipliers[unit];
}
