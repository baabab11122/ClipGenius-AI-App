import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { ZipFile } from "yazl";
import { clipZipEntryName } from "./zip.js";

describe("clipZipEntryName", () => {
  it("creates distinct, safe MP4 filenames from clip titles", () => {
    const first = clipZipEntryName(0, "../private\\clip:01");
    const second = clipZipEntryName(1, "../private\\clip:01");

    expect(first).toBe("01-private-clip-01.mp4");
    expect(second).toBe("02-private-clip-01.mp4");
    expect(first).not.toMatch(/[\\/]/);
  });

  it("limits long titles and uses a fallback for empty names", () => {
    expect(clipZipEntryName(0, "x".repeat(150))).toBe(`01-${"x".repeat(100)}.mp4`);
    expect(clipZipEntryName(1, "///")).toBe("02-clip.mp4");
  });

  it("streams a valid ZIP containing clip data", async () => {
    const zipFile = new ZipFile();
    const archive = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      zipFile.on("error", reject);
      zipFile.outputStream.on("error", reject);
      zipFile.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
      zipFile.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
      zipFile.addReadStreamLazy("01-highlights.mp4", { compress: false }, (callback) => {
        callback(null, Readable.from([Buffer.from("clip data")]));
      });
      zipFile.end();
    });

    expect(archive.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(archive.includes(Buffer.from("01-highlights.mp4"))).toBe(true);
    expect(archive.includes(Buffer.from("clip data"))).toBe(true);
    expect(archive.subarray(-22, -18)).toEqual(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  });
});
