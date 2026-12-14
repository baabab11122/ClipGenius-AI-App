import "dotenv/config";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { analysisQueue, CLIP_BUCKET, getSupabase, missingProcessingConfig, SOURCE_BUCKET } from "./shared.js";
import { fetchMetadata, parseVideoUrl } from "./providers.js";
import { redis } from "./shared.js";

const app = express();
const port = Number(process.env.API_PORT ?? 8787);
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES ?? 50 * 1024 * 1024);
const allowedOrigins = (process.env.APP_ORIGIN ?? "http://127.0.0.1:5173").split(",").map((origin) => origin.trim());

app.use(cors({ origin: allowedOrigins, credentials: false }));
app.use(express.json({ limit: "1mb" }));

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

async function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.header("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Meld je aan om deze actie uit te voeren." });
  try {
    const { data, error } = await getSupabase().auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ error: "Je sessie is verlopen. Meld je opnieuw aan." });
    req.userId = data.user.id;
    return next();
  } catch (error) {
    return next(error);
  }
}

app.get("/api/health", (_req, res) => {
  const missing = missingProcessingConfig();
  res.json({
    status: "ok",
    integrations: {
      supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      redis: Boolean(process.env.REDIS_URL),
      ffmpeg: Boolean(process.env.FFMPEG_PATH),
      ffprobe: Boolean(process.env.FFPROBE_PATH),
    },
    processingReady: missing.length === 0,
    missing,
  });
});

app.post("/api/metadata", async (req, res, next) => {
  try {
    const input = z.object({ url: z.string().url().max(2048) }).parse(req.body);
    res.json(await fetchMetadata(input.url));
  } catch (error) {
    next(error);
  }
});

const createProjectSchema = z.object({
  url: z.string().url().max(2048),
  durationSeconds: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]),
  fileName: z.string().min(1).max(160).regex(/^[\p{L}\p{N} _().-]+$/u),
  contentType: z.enum(["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"]),
  fileSize: z.number().int().positive(),
  rightsConfirmed: z.literal(true),
});

app.post("/api/projects", authenticate, async (req, res, next) => {
  try {
    const input = createProjectSchema.parse(req.body);
    if (input.fileSize > maxUploadBytes) {
      return res.status(413).json({ error: `Dit bestand is groter dan de uploadlimiet van ${Math.floor(maxUploadBytes / 1024 / 1024 / 1024)} GB.` });
    }

    const extension = input.fileName.split(".").pop()?.toLowerCase();
    const allowedContentTypes: Record<string, string> = {
      mp4: "video/mp4",
      mov: "video/quicktime",
      webm: "video/webm",
      m4v: "video/x-m4v",
    };
    if (!extension || allowedContentTypes[extension] !== input.contentType) {
      return res.status(400).json({ error: "De bestandsextensie en het videotype komen niet overeen. Gebruik MP4, MOV, WebM of M4V." });
    }

    const metadata = await fetchMetadata(input.url);
    const userId = req.userId;
    if (!userId) return res.status(401).json({ error: "Meld je aan om deze actie uit te voeren." });
    const supabase = getSupabase();
    const { data: project, error: insertError } = await supabase
      .from("projects")
      .insert({
        user_id: userId,
        source_url: metadata.canonicalUrl,
        platform: metadata.platform,
        source_title: metadata.title,
        source_creator: metadata.creator,
        source_thumbnail_url: metadata.thumbnailUrl,
        requested_clip_duration: input.durationSeconds,
        status: "uploading",
      })
      .select("id,source_url,source_title,source_creator,source_thumbnail_url,platform,requested_clip_duration,status,created_at")
      .single();
    if (insertError) throw new Error(`Project opslaan is mislukt: ${insertError.message}`);

    const storagePath = `${userId}/${project.id}/source.${extension}`;
    const { data: upload, error: uploadError } = await supabase.storage
      .from(SOURCE_BUCKET)
      .createSignedUploadUrl(storagePath, { upsert: false });
    if (uploadError || !upload) {
      await supabase.from("projects").delete().eq("id", project.id).eq("user_id", userId);
      throw new Error(`Beveiligde uploadlink maken is mislukt: ${uploadError?.message ?? "onbekende fout"}`);
    }

    res.status(201).json({
      project,
      storagePath,
      uploadToken: upload.token,
      metadataNotice: metadata.metadataNotice ?? null,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects/:id/start", authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ error: "Meld je aan om deze actie uit te voeren." });
    const { data: project, error } = await getSupabase()
      .from("projects")
      .select("id,status,requested_clip_duration")
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .single();
    if (error || !project) return res.status(404).json({ error: "Project niet gevonden." });
    if (project.status !== "uploading") return res.status(409).json({ error: "Dit project is al gestart of verwerkt." });

    const { count, error: countError } = await getSupabase()
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["queued", "downloading", "analyzing", "rendering"]);
    if (countError) throw new Error(`Actieve projecten controleren is mislukt: ${countError.message}`);
    if ((count ?? 0) >= 2) {
      return res.status(429).json({ error: "Je hebt al twee projecten in verwerking. Wacht tot er één klaar is voordat je een nieuwe start." });
    }

    const folders = await getSupabase().storage.from(SOURCE_BUCKET).list(`${userId}/${project.id}`, { limit: 10 });
    if (folders.error) throw new Error(`Geüploade video controleren is mislukt: ${folders.error.message}`);
    const sourceFile = folders.data?.find((file) => file.name.startsWith("source."));
    if (!sourceFile) return res.status(409).json({ error: "De upload is nog niet compleet. Upload de video opnieuw en probeer het nog eens." });

    const missing = missingProcessingConfig();
    if (missing.length) {
      return res.status(503).json({
        error: `AI-verwerking is nog niet ingesteld. Ontbrekende configuratie: ${missing.join(", ")}.`,
        missing,
      });
    }

    await redis.connect().catch((err: Error) => {
      if (!/already connecting|already connected/i.test(err.message)) throw err;
    });
    await redis.ping();
    const { error: updateError } = await getSupabase()
      .from("projects")
      .update({ status: "queued", progress: 0, error_message: null })
      .eq("id", project.id);
    if (updateError) throw new Error(`Project in de wachtrij zetten is mislukt: ${updateError.message}`);
    await analysisQueue.add("analyze", {
      projectId: project.id,
      userId,
      storagePath: `${userId}/${project.id}/${sourceFile.name}`,
      clipDurationSeconds: project.requested_clip_duration,
    }, { jobId: project.id });
    res.status(202).json({ projectId: project.id, status: "queued" });
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects", authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ error: "Meld je aan om deze actie uit te voeren." });
    const { data, error } = await getSupabase()
      .from("projects")
      .select("id,source_url,source_title,source_creator,source_thumbnail_url,platform,requested_clip_duration,status,progress,error_message,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Projecten ophalen is mislukt: ${error.message}`);
    res.json({ projects: data ?? [] });
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects/:id", authenticate, async (req, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) return res.status(401).json({ error: "Meld je aan om deze actie uit te voeren." });
    const supabase = getSupabase();
    const { data: project, error } = await supabase.from("projects").select("*").eq("id", req.params.id).eq("user_id", userId).single();
    if (error || !project) return res.status(404).json({ error: "Project niet gevonden." });
    const { data: clips, error: clipsError } = await supabase
      .from("clips")
      .select("id,title,category,virality_score,start_seconds,end_seconds,duration_seconds,caption_text,storage_path,created_at")
      .eq("project_id", project.id)
      .order("virality_score", { ascending: false });
    if (clipsError) throw new Error(`Clips ophalen is mislukt: ${clipsError.message}`);
    const clipPaths = (clips ?? []).map((clip) => clip.storage_path);
    const signed = clipPaths.length
      ? await supabase.storage.from(CLIP_BUCKET).createSignedUrls(clipPaths, 60 * 60)
      : { data: [] };
    const clipUrls = new Map((signed.data ?? []).map((item) => [item.path, item.signedUrl]));
    res.json({ project, clips: (clips ?? []).map(({ storage_path, ...clip }) => ({ ...clip, videoUrl: clipUrls.get(storage_path) ?? null })) });
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues.map((issue) => issue.message).join(" ") });
  const message = error instanceof Error ? error.message : "Er is een onverwachte fout opgetreden.";
  console.error(message);
  return res.status(500).json({ error: message });
});

const host = process.env.API_HOST ?? "0.0.0.0";
const server = app.listen(port, host, () => {
  console.log(`ClipGenius API luistert op ${host}:${port}`);
});

async function shutdown() {
  server.close();
  await Promise.all([analysisQueue.close(), redis.quit().catch(() => undefined)]);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
