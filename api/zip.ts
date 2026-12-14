export function clipZipEntryName(index: number, title: string): string {
  const safeTitle = title
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} _().-]/gu, "-")
    .replace(/-+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 100)
    .trim();

  return `${String(index + 1).padStart(2, "0")}-${safeTitle || "clip"}.mp4`;
}
