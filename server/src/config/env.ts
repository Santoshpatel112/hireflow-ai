import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5001),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/hireflow_ai'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-hireflow-jwt-secret-change-in-production-2026'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  GROQ_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  GROQ_MAX_TOKENS: z.coerce.number().int().min(100).max(8192).default(1500),
  VECTOR_SEARCH_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  EMBEDDING_MODEL: z.string().default('Xenova/all-MiniLM-L6-v2'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET.startsWith('dev-hireflow')) {
  console.error('Refusing to start in production with default development JWT_SECRET');
  process.exit(1);
}

export const env = parsed.data;
