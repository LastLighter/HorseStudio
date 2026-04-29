import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NEXTAUTH_URL: z.string().url().optional(),
  NEXTAUTH_SECRET: z.string().min(16),
  AUTH_GOOGLE_ID: z.string().min(1),
  AUTH_GOOGLE_SECRET: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  R2_PUBLIC_BASE_URL: z.string().url(),
  R2_ENDPOINT: z.string().url(),
  DASHSCOPE_API_KEY: z.string().min(1),
  DASHSCOPE_BASE_URL: z.string().url().default("https://dashscope-intl.aliyuncs.com"),
});

let cachedEnv: z.infer<typeof envSchema> | null = null;

export function getEnv() {
  if (cachedEnv) {
    return cachedEnv;
  }
  const parsed = envSchema.safeParse(process.env);
  if (parsed.success) {
    cachedEnv = parsed.data;
    return cachedEnv;
  }

  if (process.env.NEXT_PHASE === "phase-production-build") {
    cachedEnv = {
      DATABASE_URL: process.env.DATABASE_URL ?? "postgres://localhost:5432/horse_video",
      NEXTAUTH_URL: process.env.NEXTAUTH_URL ?? "http://localhost:3000",
      NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET ?? "build-placeholder-secret-key",
      AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID ?? "build-placeholder",
      AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET ?? "build-placeholder",
      RESEND_API_KEY: process.env.RESEND_API_KEY ?? "build-placeholder",
      EMAIL_FROM: process.env.EMAIL_FROM ?? "no-reply@example.com",
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? "build-placeholder",
      STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET ?? "build-placeholder",
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
        process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "build-placeholder",
      R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID ?? "build-placeholder",
      R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID ?? "build-placeholder",
      R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY ?? "build-placeholder",
      R2_BUCKET: process.env.R2_BUCKET ?? "build-placeholder",
      R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL ?? "https://example.com",
      R2_ENDPOINT:
        process.env.R2_ENDPOINT ??
        "https://00000000000000000000000000000000.r2.cloudflarestorage.com",
      DASHSCOPE_API_KEY: process.env.DASHSCOPE_API_KEY ?? "build-placeholder",
      DASHSCOPE_BASE_URL:
        process.env.DASHSCOPE_BASE_URL ?? "https://dashscope-intl.aliyuncs.com",
    };
    return cachedEnv;
  }

  throw parsed.error;
}
