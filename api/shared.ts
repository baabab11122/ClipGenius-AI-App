import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Queue } from "bullmq";
import IORedis from "ioredis";

export const SOURCE_BUCKET = "source-videos";
export const CLIP_BUCKET = "generated-clips";

let supabase: SupabaseClient | undefined;
export function getSupabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase ontbreekt. Vul SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY in.");
  supabase ??= createClient(url, key, { auth: { persistSession: false } });
  return supabase;
}

export const redis = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null,
  lazyConnect: true,
  enableOfflineQueue: false,
});

export async function ensureRedisConnected(): Promise<void> {
  await redis.connect().catch((error: Error) => {
    if (!/already connecting|already connected/i.test(error.message)) throw error;
  });
  await redis.ping();
}

export const analysisQueue = new Queue("clip-analysis", {
  connection: redis,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export function missingProcessingConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.OPENAI_API_KEY) missing.push("OPENAI_API_KEY");
  if (!process.env.FFMPEG_PATH) missing.push("FFMPEG_PATH");
  if (!process.env.FFPROBE_PATH) missing.push("FFPROBE_PATH");
  return missing;
}
