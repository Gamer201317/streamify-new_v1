import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { RatingValue, TitleRatings } from "./ratings";

const GATEWAY_URL = "http://localhost:3000";
const ratingInput = z.object({
  title: z.string().trim().min(1).max(180),
  year: z.number().int().optional(),
  kind: z.enum(["film", "serie"]),
});

interface TmdbSearchResult {
  id: number;
  title?: string;
  name?: string;
  vote_average: number;
  vote_count: number;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
}

interface TmdbSearchResponse {
  results?: TmdbSearchResult[];
}

interface OmdbResponse {
  Response?: string;
  Title?: string;
  imdbID?: string;
  imdbRating?: string;
  imdbVotes?: string;
}

async function gatewayJson<T>(connector: string, path: string, connectionSecret: string): Promise<T> {
  const apiKey = process.env["TMDB_API_KEY"] || 'default-tmdb-key';
  const connectionKey = process.env[connectionSecret];
  if (!apiKey || !connectionKey) throw new Error("De metadata-koppeling is niet beschikbaar");
  const response = await fetch(`${GATEWAY_URL}/${connector}/${path}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Connection-Api-Key": connectionKey,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Metadata-gateway [${response.status}]: ${body}`);
    throw new Error(`Metadata-verzoek mislukt [${response.status}]: ${body}`);
  }
  return await response.json() as T;
}

function validScore(value: number) {
  return Number.isFinite(value) && value > 0 && value <= 10;
}

function tmdbImage(path: string | null | undefined, size: "w780" | "w1280") {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
}

export const getTitleRatings = createServerFn({ method: "GET" })
  .inputValidator((data) => ratingInput.parse(data))
  .handler(async ({ data }): Promise<TitleRatings> => {
    const providers = {
      tmdb: Boolean(process.env["UDC_TMDB_API_KEY"]),
      omdb: Boolean(process.env["UDC_OMDB_2_API_KEY"]),
    };
    let tmdb: RatingValue | null = null;
    let imdb: RatingValue | null = null;
    let matchedTitle: string | null = null;
    let overview: string | null = null;
    let poster: string | null = null;
    let backdrop: string | null = null;

    if (providers.tmdb) {
      const query = new URLSearchParams({ query: data.title, language: "nl-NL", include_adult: "false" });
      if (data.year) query.set(data.kind === "film" ? "year" : "first_air_date_year", String(data.year));
      const type = data.kind === "film" ? "movie" : "tv";
      let result = await gatewayJson<TmdbSearchResponse>("udc_tmdb", `search/${type}?${query.toString()}`, "UDC_TMDB_API_KEY");
      if (!result.results?.length && data.year) {
        query.delete(data.kind === "film" ? "year" : "first_air_date_year");
        result = await gatewayJson<TmdbSearchResponse>("udc_tmdb", `search/${type}?${query.toString()}`, "UDC_TMDB_API_KEY");
      }
      const match = result.results?.[0];
      if (match) {
        matchedTitle = match.title ?? match.name ?? null;
        overview = match.overview?.trim() || null;
        poster = tmdbImage(match.poster_path, "w780");
        backdrop = tmdbImage(match.backdrop_path, "w1280");
        if (validScore(match.vote_average)) {
          tmdb = { score: match.vote_average, votes: match.vote_count, id: String(match.id) };
        }
      }
    }

    if (providers.omdb) {
      const query = new URLSearchParams({
        t: matchedTitle ?? data.title,
        type: data.kind === "film" ? "movie" : "series",
      });
      if (data.year) query.set("y", String(data.year));
      const result = await gatewayJson<OmdbResponse>("udc_omdb_2", `?${query.toString()}`, "UDC_OMDB_2_API_KEY");
      if (result.Response === "True") {
        matchedTitle = result.Title ?? matchedTitle;
        const score = Number(result.imdbRating);
        const votes = Number((result.imdbVotes ?? "").replaceAll(",", ""));
        if (result.imdbID && validScore(score)) {
          imdb = { score, votes: Number.isFinite(votes) ? votes : 0, id: result.imdbID };
        }
      }
    }

    return { imdb, tmdb, matchedTitle, overview, poster, backdrop, providers };
  });
