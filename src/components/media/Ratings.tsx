import { Star } from "lucide-react";
import type { TitleRatings } from "@/lib/ratings";

export function Ratings({ ratings, compact = false }: { ratings?: TitleRatings | undefined; compact?: boolean }) {
  const imdb = ratings?.imdb?.score;
  const tmdb = ratings?.tmdb?.score;
  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-1.5" : "gap-2"}`} aria-label="IMDb- en TMDb-cijfers">
      <span className={`inline-flex items-center gap-1 rounded-full border border-border bg-background/55 font-semibold backdrop-blur-md ${compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs"}`}>
        <span className="text-primary">IMDb</span>
        <span className="tabular-nums">{imdb ? imdb.toFixed(1) : "—"}</span>
      </span>
      <span className={`inline-flex items-center gap-1 rounded-full border border-border bg-background/55 font-semibold backdrop-blur-md ${compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs"}`}>
        <Star className={compact ? "size-2.5 text-primary" : "size-3 text-primary"} />
        <span className="text-primary">TMDb</span>
        <span className="tabular-nums">{tmdb ? tmdb.toFixed(1) : "—"}</span>
      </span>
    </div>
  );
}
