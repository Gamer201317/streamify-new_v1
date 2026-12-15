export interface RatingValue {
  score: number;
  votes: number;
  id: string;
}

export interface TitleRatings {
  imdb: RatingValue | null;
  tmdb: RatingValue | null;
  matchedTitle: string | null;
  overview: string | null;
  poster: string | null;
  backdrop: string | null;
  providers: {
    tmdb: boolean;
    omdb: boolean;
  };
}

export function ratingsCacheKey(input: { title: string; year?: number; kind: "film" | "serie" }) {
  return `rating:${input.kind}:${input.title.toLocaleLowerCase().trim()}:${input.year ?? ""}`;
}
