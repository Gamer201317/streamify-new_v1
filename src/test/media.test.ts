import { describe, expect, it } from "vitest";
import { parseEpisode, srtToVtt } from "@/lib/media";

describe("media parsing", () => {
  it("herkent seizoen en aflevering", () => {
    expect(parseEpisode("Breaking.Bad.S02E05.720p")).toEqual({ show: "Breaking Bad", season: 2, episode: 5 });
    expect(parseEpisode("Dark 1x03")).toEqual({ show: "Dark", season: 1, episode: 3 });
    expect(parseEpisode("Inception 2010")).toBeNull();
  });
  it("zet srt om naar vtt", () => {
    expect(srtToVtt("1\n00:00:01,500 --> 00:00:02,000\nHoi")).toContain("00:00:01.500");
  });
});
