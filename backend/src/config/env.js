const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config();

const PLACEHOLDER_SECRET_REGEX = /^(replace_with_|changeme|change_me|your[_-]?secret)/i;

function isStrongSecret(secret) {
  if (PLACEHOLDER_SECRET_REGEX.test(secret)) return false;
  return new Set(secret).size >= 6;
}

/**
 * Parses TRUST_PROXY env values into boolean, hop count, or Express trust-proxy string.
 * @param {string | undefined} value
 * @returns {boolean | number | string}
 */
function parseTrustProxy(value) {
  const normalized = String(value ?? 'false').trim().toLowerCase();
  if (normalized === 'false' || normalized === '' || normalized === '0') return false;
  if (normalized === 'true') return true;
  if (/^\d+$/.test(normalized)) return Number.parseInt(normalized, 10);
  return normalized;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z
    .string()
    .trim()
    .default('/api/v1')
    .refine((value) => value.startsWith('/'), 'API_PREFIX must start with "/"')
    .transform((value) => (value.length > 1 ? value.replace(/\/+$/, '') : value)),
  CORS_ORIGINS: z.string().default('http://localhost:4200'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters')
    .refine(isStrongSecret, 'JWT_SECRET must not be a placeholder or low-entropy string'),
  JWT_EXPIRES_IN: z
    .string()
    .trim()
    .regex(/^\d+[smhd]$/, 'JWT_EXPIRES_IN must be a duration such as 15m, 8h, or 1d')
    .default('8h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  TRUST_PROXY: z.string().default('false').transform(parseTrustProxy),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  PASSWORD_CHANGE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  COMPANY_LAT: z.coerce.number().optional(),
  COMPANY_LNG: z.coerce.number().optional(),
  GEOFENCE_RADIUS_METERS: z.coerce.number().positive().default(500)
}).superRefine((value, ctx) => {
  if (value.NODE_ENV === 'production') {
    if (!/sslmode=(require|verify-ca|verify-full)/i.test(value.DATABASE_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL must enforce TLS (e.g. sslmode=require) in production'
      });
    }
    const origins = value.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    if (!origins.length || origins.some((o) => o === '*' || /localhost|127\.0\.0\.1/i.test(o))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must specify explicit non-localhost origins in production'
      });
    }
  }
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${details}`);
}

const env = parsed.data;
env.CORS_ORIGINS = env.CORS_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean);
env.parseTrustProxy = parseTrustProxy;
module.exports = env;
