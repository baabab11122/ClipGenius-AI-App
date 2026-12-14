import { describe, expect, it } from "vitest";
import { fetchMetadata, parseVideoUrl } from "./providers.js";

describe("parseVideoUrl", () => {
  it("normalizes YouTube watch and short links", () => {
    expect(parseVideoUrl("https://youtu.be/AbCdEf12345?t=25")).toEqual({
      platform: "youtube",
      externalId: "AbCdEf12345",
      canonicalUrl: "https://www.youtube.com/watch?v=AbCdEf12345",
    });
    expect(parseVideoUrl("https://www.youtube.com/watch?v=AbCdEf12345")).toMatchObject({
      platform: "youtube",
      externalId: "AbCdEf12345",
    });
  });

  it("accepts Twitch VODs and rejects live channels", () => {
    expect(parseVideoUrl("https://www.twitch.tv/videos/123456789")).toMatchObject({
      platform: "twitch",
      externalId: "123456789",
    });
    expect(() => parseVideoUrl("https://www.twitch.tv/somechannel")).toThrow(/VOD-link/);
  });

  it("supports Kick VODs without trusting unverified hosts", () => {
    expect(parseVideoUrl("https://kick.com/video/1234abcd")).toMatchObject({
      platform: "kick",
      externalId: "1234abcd",
    });
    expect(() => parseVideoUrl("https://kick.com.example.org/video/1234abcd")).toThrow(/YouTube, Twitch of Kick/);
  });

  it("does not claim undocumented Kick VOD metadata exists", async () => {
    const metadata = await fetchMetadata("https://kick.com/video/1234abcd");
    expect(metadata.title).toBeNull();
    expect(metadata.metadataNotice).toMatch(/geen VOD-metadata-endpoint/);
  });

  it("rejects insecure, credentialed, and unsupported links", () => {
    expect(() => parseVideoUrl("http://youtu.be/AbCdEf12345")).toThrow(/https/);
    expect(() => parseVideoUrl("https://user:pass@youtu.be/AbCdEf12345")).toThrow(/inloggegevens/);
    expect(() => parseVideoUrl("https://example.com/video")).toThrow(/YouTube, Twitch of Kick/);
  });
});
