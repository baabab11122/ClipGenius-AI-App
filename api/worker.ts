import "dotenv/config";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import OpenAI from "openai";
import { Worker, type Job } from "bullmq";
import { getSupabase, redis, SOURCE_BUCKET, CLIP_BUCKET } from "./shared.js";

type AnalysisJob = {
  projectId: string;
  userId: string;
  storagePath: string;
  clipDurationSeconds: number;
};
type TranscriptSegment = { start: number; end: number; text: string };
type ClipIdea = {
  start: number;
  end: number;
  title: string;
  category: string;
  viralityScore: number;
  reason: string;
};

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH ?? "ffprobe";
const maxDurationSeconds = 8 * 60 * 60;

const worker = new Worker<AnalysisJob>("clip-analysis", processJob, {
  connection: redis,
  concurrency: Number(process.env.WORKER_CONCURRENCY ?? 1),
  lockDuration: 30 * 60 * 1000,
});

worker.on("completed", (job) => console.log(`Project ${job.data.projectId} verwerkt.`));
worker.on("failed", (job, error) => console.error(`Project ${job?.data.projectId ?? "onbekend"} mislukt: ${error.message}`));
console.log("ClipGenius-verwerkingsworker gestart.");

async function processJob(job: Job<AnalysisJob>): Promise<void> {
  const { projectId, userId, storagePath, clipDurationSeconds } = job.data;
  const supabase = getSupabase();
  const workingDir = await mkdtemp(join(tmpdir(), "clipgenius-"));
  try {
    const update = async (values: Record<string, unknown>) => {
      const { error } = await supabase.from("projects").update(values).eq("id", projectId).eq("user_id", userId);
      if (error) throw new Error(`Projectstatus opslaan is mislukt: ${error.message}`);
    };

    await update({ status: "downloading", progress: 5, error_message: null });
    const { data: signedSource, error: signedError } = await supabase.storage
      .from(SOURCE_BUCKET)
      .createSignedUrl(storagePath, 60 * 30);
    if (signedError || !signedSource?.signedUrl) throw new Error(`Bronvideo ophalen is mislukt: ${signedError?.message ?? "video ontbreekt"}`);
    const inputPath = join(workingDir, "source-video");
    const sourceResponse = await fetch(signedSource.signedUrl, { signal: AbortSignal.timeout(30 * 60 * 1000) });
    if (!sourceResponse.ok || !sourceResponse.body) throw new Error(`Bronvideo downloaden is mislukt (HTTP ${sourceResponse.status}).`);
    await pipeline(Readable.from(readWebStream(sourceResponse.body)), createWriteStream(inputPath));

    await update({ status: "analyzing", progress: 12 });
    const duration = await probeDuration(inputPath);
    if (duration <= 0 || duration > maxDurationSeconds) throw new Error("Video moet langer dan 0 seconden en maximaal 8 uur duren.");
    const segments = await transcribeVideo(inputPath, duration, workingDir, async (chunkIndex, chunkCount) => {
      const progress = 12 + Math.round((chunkIndex / chunkCount) * 35);
      await update({ progress });
    });
    if (!segments.length) throw new Error("In deze video is geen verstaanbare spraak gevonden; er zijn geen clips gemaakt.");

    const ideas = await selectMoments(segments, duration, clipDurationSeconds, async (completed, total) => {
      await update({ progress: 47 + Math.round((completed / total) * 3) });
    });
    if (!ideas.length) throw new Error("De analyse heeft geen geschikte momenten gevonden. Er zijn geen clips gemaakt.");

    await update({ status: "rendering", progress: 50, clip_count: 0 });
    await mkdir(join(workingDir, "clips"));
    for (let index = 0; index < ideas.length; index += 1) {
      const idea = ideas[index]!;
      const start = Math.max(0, Math.min(idea.start, duration - 1));
      const end = Math.min(duration, start + clipDurationSeconds, Math.max(idea.end, start + 5));
      const captionSegments = segments.filter((segment) => segment.end > start && segment.start < end);
      const localFile = join(workingDir, "clips", `${String(index + 1).padStart(2, "0")}.mp4`);
      const captionFile = join(workingDir, "clips", `${String(index + 1).padStart(2, "0")}.ass`);
      await writeFile(captionFile, createAss(captionSegments, start, end), "utf8");
      await renderClip(inputPath, localFile, captionFile, start, end - start);

      const objectPath = `${userId}/${projectId}/${String(index + 1).padStart(2, "0")}.mp4`;
      const file = await import("node:fs/promises").then((fs) => fs.readFile(localFile));
      const { error: uploadError } = await supabase.storage.from(CLIP_BUCKET).upload(objectPath, file, {
        contentType: "video/mp4",
        upsert: true,
      });
      if (uploadError) throw new Error(`Clip ${index + 1} opslaan is mislukt: ${uploadError.message}`);

      const { error: insertError } = await supabase.from("clips").insert({
        project_id: projectId,
        user_id: userId,
        title: idea.title,
        category: idea.category,
        virality_score: idea.viralityScore,
        start_seconds: start,
        end_seconds: end,
        duration_seconds: Math.round(end - start),
        caption_text: captionSegments.map((segment) => segment.text).join(" "),
        storage_path: objectPath,
      });
      if (insertError) throw new Error(`Clipmetadata opslaan is mislukt: ${insertError.message}`);
      await update({ progress: 50 + Math.round(((index + 1) / ideas.length) * 49), clip_count: index + 1 });
    }

    await update({ status: "completed", progress: 100, clip_count: ideas.length, completed_at: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Onbekende verwerkingsfout.";
    const { error: updateError } = await supabase.from("projects").update({
      status: "failed",
      error_message: message,
      failed_at: new Date().toISOString(),
    }).eq("id", projectId).eq("user_id", userId);
    if (updateError) console.error(`Projectfout kon niet worden opgeslagen: ${updateError.message}`);
    throw error;
  } finally {
    await rm(workingDir, { recursive: true, force: true });
  }
}

async function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 32_000) stderr = stderr.slice(-32_000);
    });
    child.on("error", (error) => reject(new Error(`${command} kon niet worden gestart: ${error.message}`)));
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} is gestopt met foutcode ${code}: ${stderr.trim().slice(-1800)}`));
    });
  });
}

async function* readWebStream(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

async function probeDuration(inputPath: string): Promise<number> {
  const output = await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", inputPath]);
  const duration = Number(output.trim());
  if (!Number.isFinite(duration)) throw new Error("FFprobe kon de video niet lezen. Controleer het bestandsformaat.");
  return duration;
}

async function transcribeVideo(
  inputPath: string,
  duration: number,
  workingDir: string,
  onProgress: (completed: number, total: number) => Promise<void>,
): Promise<TranscriptSegment[]> {
  const chunkSeconds = 8 * 60;
  const chunkCount = Math.ceil(duration / chunkSeconds);
  const segments: TranscriptSegment[] = [];

  for (let index = 0; index < chunkCount; index += 1) {
    const offset = index * chunkSeconds;
    const audioPath = join(workingDir, `audio-${index}.mp3`);
    await run(ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-ss", String(offset), "-i", inputPath,
      "-t", String(Math.min(chunkSeconds, duration - offset)), "-vn", "-ac", "1", "-ar", "16000",
      "-b:a", "48k", "-y", audioPath,
    ]);
    const audio = await import("node:fs").then((fs) => fs.createReadStream(audioPath));
    const response = await openai.audio.transcriptions.create({
      file: audio,
      model: "whisper-1",
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
    });
    const result = response as unknown as { segments?: Array<{ start: number; end: number; text: string }> };
    for (const segment of result.segments ?? []) {
      if (typeof segment.start === "number" && typeof segment.end === "number" && segment.text.trim()) {
        segments.push({ start: segment.start + offset, end: segment.end + offset, text: segment.text.trim() });
      }
    }
    await onProgress(index + 1, chunkCount);
  }
  return segments;
}

async function selectMoments(
  segments: TranscriptSegment[],
  duration: number,
  clipLength: number,
  onProgress: (completed: number, total: number) => Promise<void>,
): Promise<ClipIdea[]> {
  const maxClips = Math.min(30, Math.floor(duration / clipLength));
  if (maxClips < 1) return [];

  const analysisWindowSeconds = 15 * 60;
  const windowCount = Math.ceil(duration / analysisWindowSeconds);
  const candidates: ClipIdea[] = [];

  for (let windowIndex = 0; windowIndex < windowCount; windowIndex += 1) {
    const windowStart = windowIndex * analysisWindowSeconds;
    const windowEnd = Math.min(duration, windowStart + analysisWindowSeconds);
    const windowSegments = segments.filter((segment) => segment.end > windowStart && segment.start < windowEnd);
    if (windowSegments.length) {
      const transcript = windowSegments
        .map((segment) => `[${formatTime(segment.start)}-${formatTime(segment.end)}] ${segment.text}`)
        .join("\n");
      const localLimit = Math.min(30, Math.max(1, Math.ceil(maxClips * ((windowEnd - windowStart) / duration) * 1.5)));
      const completion = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: 0.3,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "clip_moments",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["clips"],
              properties: {
                clips: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["start", "end", "title", "category", "viralityScore", "reason"],
                    properties: {
                      start: { type: "number" },
                      end: { type: "number" },
                      title: { type: "string" },
                      category: { type: "string", enum: ["Humor", "Reactie", "Spanning", "Gesprek", "Emotie", "Moment"] },
                      viralityScore: { type: "integer" },
                      reason: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
        messages: [
          {
            role: "system",
            content: "Je selecteert korte momenten voor sociale video uit een tijdgestempeld transcript. Kies alleen echte, onderbouwde momenten; verzin geen uitspraken of gebeurtenissen. Beoordeel hook, duidelijkheid en entertainmentwaarde, niet gegarandeerd bereik. Geef start en einde als absolute seconden binnen het aangegeven analysevenster, en ongeveer de gevraagde lengte.",
          },
          {
            role: "user",
            content: `Selecteer maximaal ${localLimit} verschillende momenten van ongeveer ${clipLength} seconden. Video duurt ${duration.toFixed(1)} seconden; analysevenster loopt van ${windowStart.toFixed(1)} tot ${windowEnd.toFixed(1)} seconden. Transcript:\n${transcript}`,
          },
        ],
      });
      const content = completion.choices[0]?.message.content;
      if (!content) throw new Error(`De AI-momentanalyse gaf geen resultaten terug voor venster ${windowIndex + 1}.`);
      const parsed = JSON.parse(content) as { clips?: ClipIdea[] };
      for (const clip of parsed.clips ?? []) {
        if (!Number.isFinite(clip.start) || !Number.isFinite(clip.end) || clip.end <= clip.start) continue;
        if (clip.start < windowStart || clip.start >= windowEnd) continue;
        const start = Math.max(0, Math.min(duration - 1, clip.start));
        const end = Math.min(duration, start + clipLength, Math.max(clip.end, start + 5));
        const title = clip.title.trim().slice(0, 120);
        if (end - start < 5 || !title) continue;
        candidates.push({
          ...clip,
          start,
          end,
          title,
          viralityScore: Math.max(1, Math.min(100, Math.round(clip.viralityScore))),
        });
      }
    }
    await onProgress(windowIndex + 1, windowCount);
  }

  const unique: ClipIdea[] = [];
  for (const clip of candidates.sort((a, b) => b.viralityScore - a.viralityScore)) {
    const overlaps = unique.some((existing) => clip.start < existing.end && clip.end > existing.start);
    if (!overlaps) unique.push(clip);
    if (unique.length >= maxClips) break;
  }
  unique.sort((a, b) => a.start - b.start);
  return unique;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  return `${mins}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
}

function createAss(segments: TranscriptSegment[], start: number, end: number): string {
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,Arial,52,&H00FFFFFF,&H000000FF,&H00101010,&HA0000000,-1,0,1,4,1,2,70,70,260,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ].join("\n");
  const rows = segments.map((segment) => {
    const from = Math.max(0, segment.start - start);
    const to = Math.min(end - start, segment.end - start);
    const text = segment.text.replace(/[{}\r\n]/g, " ").replace(/\\/g, "／").trim();
    return `Dialogue: 0,${assTime(from)},${assTime(to)},Default,,0,0,0,,${text}`;
  });
  return `${header}\n${rows.join("\n")}\n`;
}

function assTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.floor(seconds * 100));
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const secs = (centiseconds % 6000) / 100;
  return `${hours}:${String(minutes).padStart(2, "0")}:${secs.toFixed(2).padStart(5, "0")}`;
}

async function renderClip(input: string, output: string, subtitles: string, start: number, duration: number): Promise<void> {
  const safeSubtitlePath = subtitles
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/,/g, "\\,")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
  const filter = `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,subtitles='${safeSubtitlePath}'`;
  await run(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-ss", String(start), "-i", input, "-t", String(duration),
    "-vf", filter, "-map", "0:v:0", "-map", "0:a?", "-c:v", "libx264", "-preset", "veryfast",
    "-crf", "24", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-y", output,
  ]);
  const result = await stat(output);
  if (result.size === 0) throw new Error("FFmpeg heeft een lege clip gemaakt.");
}

async function shutdown() {
  await worker.close();
  await redis.quit().catch(() => undefined);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
