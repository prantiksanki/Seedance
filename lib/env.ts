import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().default("https://openrouter.ai/api/v1"),
  DEFAULT_VIDEO_MODEL: z.string().default("bytedance/seedance-2.5"),
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_BASE_URL: z.string().default("https://api.sarvam.ai"),
  SARVAM_MODEL: z.string().default("bulbul:v3"),
  SARVAM_PRICE_PER_10K_CHARS: z.coerce.number().optional(),
  TEXT_MODEL: z.string().optional(),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage"),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  URL_SIGNING_SECRET: z.string().default("dev-only-change-me-dev-only-change-me"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  FFMPEG_PATH: z.string().default("ffmpeg"),
  FFPROBE_PATH: z.string().default("ffprobe"),
  SCENE_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  MAX_PROJECT_DURATION_SEC: z.coerce.number().int().default(600),
  MAX_SCENES_PER_PROJECT: z.coerce.number().int().default(60),
  MAX_CONCURRENT_JOBS_PER_USER: z.coerce.number().int().default(3),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  MAX_CLIP_STRETCH: z.coerce.number().default(1.15),
  DEMO_MODE: z.enum(["true", "false"]).default("false"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Server-only. Never serialize the result to a client. */
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

export function integrationStatus() {
  const e = env();
  return {
    database: Boolean(e.DATABASE_URL),
    redis: Boolean(e.REDIS_URL),
    openrouter: Boolean(e.OPENROUTER_API_KEY),
    sarvam: Boolean(e.SARVAM_API_KEY),
    textModel: Boolean(e.TEXT_MODEL && e.OPENROUTER_API_KEY),
    storage: e.STORAGE_DRIVER === "local" || Boolean(e.STORAGE_BUCKET && e.STORAGE_ACCESS_KEY_ID),
  };
}
