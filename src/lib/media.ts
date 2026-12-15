export type MediaKind = "film" | "serie";

export interface MediaItem {
  id: string;
  file: File;
  title: string;
  show?: string;
  season?: number;
  episode?: number;
  year?: number;
  folder: string;
  kind: MediaKind;
  size: number;
  added: number;
  posterFile?: File;
  subtitleFile?: File;
}

const VIDEO_EXT = ["mp4", "webm", "mkv", "mov", "m4v", "ogv"];
const IMAGE_EXT = ["jpg", "jpeg", "png", "webp"];

const ext = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";
const base = (n: string) => n.replace(/\.[^.]+$/, "");
const pathOf = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;

function cleanTitle(raw: string) {
  return raw
    .replace(/[._]+/g, " ")
    .replace(/\b(1080p|720p|2160p|4k|x264|x265|h264|hevc|bluray|web[- ]?dl|webrip|hdr|aac|dts)\b.*$/i, "")
    .replace(/[[(].*?[\])]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseEpisode(name: string) {
  const m = name.match(/^(.*?)[\s._-]*S(\d{1,2})[\s._-]*E(\d{1,3})/i) ?? name.match(/^(.*?)[\s._-]*(\d{1,2})x(\d{2})/i);
  if (!m) return null;
  return { show: cleanTitle(m[1] ?? ""), season: Number(m[2]), episode: Number(m[3]) };
}

export function buildLibrary(files: File[]): MediaItem[] {
  const byDirBase = new Map<string, File>();
  const dirPosters = new Map<string, File>();
  for (const f of files) {
    const p = pathOf(f);
    const dir = p.split("/").slice(0, -1).join("/");
    const e = ext(f.name);
    if (IMAGE_EXT.includes(e) || e === "vtt" || e === "srt") {
      byDirBase.set(`${dir}/${base(f.name).toLowerCase()}.${e === "vtt" || e === "srt" ? "sub" : "img"}`, f);
      if (IMAGE_EXT.includes(e) && /^(poster|cover|folder)$/i.test(base(f.name))) dirPosters.set(dir, f);
    }
  }
  const items: MediaItem[] = [];
  for (const f of files) {
    if (!VIDEO_EXT.includes(ext(f.name))) continue;
    const p = pathOf(f);
    const parts = p.split("/");
    const dir = parts.slice(0, -1).join("/");
    const folder = parts.length > 2 ? (parts[1] ?? "") : "Overig";
    const b = base(f.name);
    const ep = parseEpisode(b);
    const yearMatch = b.match(/\b(19|20)\d{2}\b/);
    const title = ep
      ? `S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`
      : cleanTitle(b.replace(/\b(19|20)\d{2}\b.*$/, "")) || cleanTitle(b);
    const key = `${dir}/${b.toLowerCase()}`;
    const item: MediaItem = {
      id: p,
      file: f,
      title,
      folder,
      kind: ep ? "serie" : "film",
      size: f.size,
      added: f.lastModified,
    };
    if (ep) {
      item.show = ep.show || cleanTitle(parts[parts.length - 2] ?? "Serie");
      item.season = ep.season;
      item.episode = ep.episode;
    }
    if (yearMatch) item.year = Number(yearMatch[0]);
    const poster = byDirBase.get(`${key}.img`) ?? dirPosters.get(dir);
    if (poster) item.posterFile = poster;
    const sub = byDirBase.get(`${key}.sub`);
    if (sub) item.subtitleFile = sub;
    items.push(item);
  }
  return items;
}

export function formatSize(bytes: number) {
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

export function formatTime(s: number) {
  if (!isFinite(s)) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Convert SRT text to WebVTT so the browser can show it. */
export function srtToVtt(srt: string) {
  return "WEBVTT\n\n" + srt.replace(/\r/g, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
}

export interface Progress {
  t: number;
  d: number;
  at: number;
}

const PKEY = "reelhouse:progress";
const FKEY = "reelhouse:favorites";

export function loadProgress(): Record<string, Progress> {
  try {
    return JSON.parse(localStorage.getItem(PKEY) ?? "{}") as Record<string, Progress>;
  } catch {
    return {};
  }
}
export function saveProgress(p: Record<string, Progress>) {
  localStorage.setItem(PKEY, JSON.stringify(p));
}
export function loadFavorites(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FKEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}
export function saveFavorites(f: string[]) {
  localStorage.setItem(FKEY, JSON.stringify(f));
}
