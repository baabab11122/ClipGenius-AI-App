import { supabase } from "./supabase";

export type ProjectStatus = "uploading" | "queued" | "downloading" | "analyzing" | "rendering" | "completed" | "failed";
export type Project = {
  id: string;
  source_url: string;
  source_title: string | null;
  source_creator: string | null;
  source_thumbnail_url: string | null;
  platform: "youtube" | "twitch" | "kick";
  requested_clip_duration: number;
  status: ProjectStatus;
  progress?: number;
  clip_count?: number;
  error_message?: string | null;
  created_at: string;
};
export type Clip = {
  id: string;
  title: string;
  category: string;
  virality_score: number;
  start_seconds: number;
  end_seconds: number;
  duration_seconds: number;
  caption_text: string;
  videoUrl: string | null;
};
export type Metadata = {
  platform: "youtube" | "twitch" | "kick";
  canonicalUrl: string;
  externalId: string;
  title: string | null;
  creator: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  metadataNotice?: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await supabase!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Je sessie is verlopen. Meld je opnieuw aan.");
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error
      : `Aanvraag mislukt (HTTP ${response.status}).`;
    throw new Error(error);
  }
  return body as T;
}

export async function fetchMetadata(url: string): Promise<Metadata> {
  const response = await fetch("/api/metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Videogegevens ophalen is mislukt.");
  return body as Metadata;
}

export const api = {
  getHealth: () => fetch("/api/health").then(async (response) => {
    if (!response.ok) throw new Error("API-status kon niet worden opgehaald.");
    return response.json() as Promise<{ processingReady: boolean; missing: string[]; integrations: Record<string, boolean> }>;
  }),
  listProjects: () => request<{ projects: Project[] }>("/api/projects"),
  project: (id: string) => request<{ project: Project; clips: Clip[] }>(`/api/projects/${encodeURIComponent(id)}`),
  prepareClipZip: (id: string) => request<{ downloadUrl: string }>(`/api/projects/${encodeURIComponent(id)}/clips-zip`, { method: "POST" }),
  createProject: (body: {
    url: string;
    durationSeconds: number;
    fileName: string;
    contentType: string;
    fileSize: number;
    rightsConfirmed: true;
  }) => request<{
    project: Project;
    storagePath: string;
    uploadToken: string;
    metadataNotice: string | null;
  }>("/api/projects", { method: "POST", body: JSON.stringify(body) }),
  startProject: (id: string) => request<{ projectId: string; status: string }>(`/api/projects/${encodeURIComponent(id)}/start`, { method: "POST" }),
};

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return "—";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function statusLabel(status: ProjectStatus): string {
  const labels: Record<ProjectStatus, string> = {
    uploading: "Uploaden",
    queued: "In wachtrij",
    downloading: "Bron controleren",
    analyzing: "AI-analyse",
    rendering: "Clips renderen",
    completed: "Voltooid",
    failed: "Mislukt",
  };
  return labels[status];
}
