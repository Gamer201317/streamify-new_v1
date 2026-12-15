import { describe, expect, it } from "vitest";
import { isLibraryAsset } from "@/lib/local-store";
import { ratingsCacheKey } from "@/lib/ratings";

describe("lokale mediabestanden", () => {
  it("bewaart video's, posters en ondertitels maar geen losse documenten", () => {
    const file = (name: string) => new File(["test"], name);
    expect(isLibraryAsset(file("Film.MP4"))).toBe(true);
    expect(isLibraryAsset(file("Film.srt"))).toBe(true);
    expect(isLibraryAsset(file("poster.jpg"))).toBe(true);
    expect(isLibraryAsset(file("notities.txt"))).toBe(false);
    expect(isLibraryAsset(file("resume.docx"))).toBe(false);
  });
});

describe("metadata-cache", () => {
  it("maakt per type, titel en jaar een voorspelbare lokale sleutel", () => {
    expect(ratingsCacheKey({ title: " Inception ", year: 2010, kind: "film" })).toBe("rating:film:inception:2010");
    expect(ratingsCacheKey({ title: "Dark", kind: "serie" })).toBe("rating:serie:dark:");
    expect(ratingsCacheKey({ title: "Dark", kind: "film" })).not.toBe(ratingsCacheKey({ title: "Dark", kind: "serie" }));
  });
});
