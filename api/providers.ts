import { z } from "zod";

export const platformSchema = z.enum(["youtube", "twitch", "kick"]);
export type Platform = z.infer<typeof platformSchema>;

export type VideoMetadata = {
  platform: Platform;
  canonicalUrl: string;
  externalId: string;
  title: string | null;
  creator: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  metadataNotice?: string;
};

const hosts: Record<Platform, string[]> = {
  youtube: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"],
  twitch: ["twitch.tv", "www.twitch.tv", "m.twitch.tv"],
  kick: ["kick.com", "www.kick.com"],
};

function isAllowedHost(hostname: string, platform: Platform): boolean {
  return hosts[platform].includes(hostname.toLowerCase());
}

export function parseVideoUrl(input: string): Omit<VideoMetadata, "title" | "creator" | "thumbnailUrl" | "durationSeconds" | "metadataNotice"> {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("Plak een volledige https-link van YouTube, Twitch of Kick.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    throw new Error("Alleen veilige https-links zonder inloggegevens of aangepaste poort zijn toegestaan.");
  }

  const hostname = url.hostname.toLowerCase();
  const platform = (Object.keys(hosts) as Platform[]).find((candidate) => isAllowedHost(hostname, candidate));
  if (!platform) throw new Error("Deze link komt niet van YouTube, Twitch of Kick.");

  let externalId = "";
  let canonicalUrl = url.toString();
  if (platform === "youtube") {
    externalId = url.hostname === "youtu.be"
      ? url.pathname.split("/").filter(Boolean)[0] ?? ""
      : url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] ?? "";
    if (!/^[\w-]{6,20}$/.test(externalId)) throw new Error("Deze YouTube-link bevat geen herkenbare video-ID.");
    canonicalUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(externalId)}`;
  } else if (platform === "twitch") {
    externalId = url.pathname.match(/^\/videos\/(\d+)/)?.[1] ?? "";
    if (!externalId) throw new Error("Gebruik een Twitch VOD-link (/videos/…). Livestreams moeten eerst als VOD beschikbaar zijn.");
    canonicalUrl = `https://www.twitch.tv/videos/${externalId}`;
  } else {
    externalId = url.pathname.match(/^\/video\/([a-zA-Z0-9-]+)/)?.[1] ?? "";
    if (!externalId) throw new Error("Gebruik een Kick VOD-link (/video/…). Livestreams moeten eerst als VOD beschikbaar zijn.");
    canonicalUrl = `https://kick.com/video/${externalId}`;
  }
  return { platform, externalId, canonicalUrl };
}

async function fetchJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Metadata-provider antwoordde met HTTP ${response.status}.`);
  const value: unknown = await response.json();
  if (!value || typeof value !== "object") throw new Error("Metadata-provider gaf een ongeldig antwoord.");
  return value as Record<string, unknown>;
}

export async function fetchMetadata(input: string): Promise<VideoMetadata> {
  const parsed = parseVideoUrl(input);
  if (parsed.platform === "youtube") {
    if (process.env.YOUTUBE_API_KEY) {
      const data = await fetchJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(parsed.externalId)}&key=${encodeURIComponent(process.env.YOUTUBE_API_KEY)}`);
      const item = (data.items as Array<Record<string, unknown>> | undefined)?.[0];
      const snippet = item?.snippet as Record<string, unknown> | undefined;
      const details = item?.contentDetails as Record<string, unknown> | undefined;
      const duration = typeof details?.duration === "string" ? parseIsoDuration(details.duration) : null;
      if (!snippet) throw new Error("De YouTube-video bestaat niet, is privé of is niet toegankelijk via de YouTube Data API.");
      return {
        ...parsed,
        title: typeof snippet.title === "string" ? snippet.title : null,
        creator: typeof snippet.channelTitle === "string" ? snippet.channelTitle : null,
        thumbnailUrl: getThumbnail(snippet.thumbnails),
        durationSeconds: duration,
      };
    }

    const data = await fetchJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`);
    return {
      ...parsed,
      title: typeof data.title === "string" ? data.title : null,
      creator: typeof data.author_name === "string" ? data.author_name : null,
      thumbnailUrl: typeof data.thumbnail_url === "string" ? data.thumbnail_url : null,
      durationSeconds: null,
      metadataNotice: "Duur is niet beschikbaar via oEmbed. Voeg YOUTUBE_API_KEY toe voor volledige metadata.",
    };
  }

  if (parsed.platform === "twitch") {
    const token = await getTwitchToken();
    const data = await fetchJson(`https://api.twitch.tv/helix/videos?id=${encodeURIComponent(parsed.externalId)}`, {
      headers: { "Client-ID": process.env.TWITCH_CLIENT_ID!, Authorization: `Bearer ${token}` },
    });
    const video = (data.data as Array<Record<string, unknown>> | undefined)?.[0];
    if (!video) throw new Error("Twitch kon deze VOD niet vinden of is niet toegankelijk.");
    return {
      ...parsed,
      title: typeof video.title === "string" ? video.title : null,
      creator: typeof video.user_name === "string" ? video.user_name : null,
      thumbnailUrl: typeof video.thumbnail_url === "string" ? video.thumbnail_url.replace("%{width}", "640").replace("%{height}", "360") : null,
      durationSeconds: typeof video.duration === "string" ? parseClockDuration(video.duration) : null,
      metadataNotice: "Metadata opgehaald via Twitch Helix. Video-import vereist een toegestane bronupload.",
    };
  }

  return {
    ...parsed,
    title: null,
    creator: null,
    thumbnailUrl: null,
    durationSeconds: null,
    metadataNotice: "De officiële Kick API biedt momenteel geen VOD-metadata-endpoint. De link wordt opgeslagen; de video moet je zelf uploaden.",
  };
}

function getThumbnail(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const thumbnails = Object.values(value as Record<string, unknown>);
  const item = thumbnails.at(-1);
  return item && typeof item === "object" && typeof (item as Record<string, unknown>).url === "string"
    ? (item as Record<string, string>).url
    : null;
}

function parseIsoDuration(value: string): number | null {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  return (Number(match[1] ?? 0) * 3600) + (Number(match[2] ?? 0) * 60) + Number(match[3] ?? 0);
}

function parseClockDuration(value: string): number | null {
  const parts = value.split(":").map(Number);
  if (!parts.length || parts.some(Number.isNaN)) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

let twitchToken: { value: string; expiresAt: number } | undefined;
async function getTwitchToken(): Promise<string> {
  const id = process.env.TWITCH_CLIENT_ID;
  const secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) throw new Error("Vul TWITCH_CLIENT_ID en TWITCH_CLIENT_SECRET in voor officiële Twitch-metadata.");
  if (!twitchToken || twitchToken.expiresAt < Date.now() + 60_000) {
    const data = await fetchJson("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }),
    });
    if (typeof data.access_token !== "string") throw new Error("Twitch-appauthenticatie is mislukt.");
    twitchToken = { value: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000 };
  }
  return twitchToken.value;
}

