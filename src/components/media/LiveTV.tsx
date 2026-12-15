import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import { ArrowUpDown, Globe2, LoaderCircle, RefreshCw, Search, Signal, Tv, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { readLocalCache, writeLocalCache } from "@/lib/local-store";
import { EuropeMap } from "./EuropeMap";

const BASE = "https://iptv-org.github.io";
const PLAYLIST_TTL = 12 * 60 * 60 * 1000;
const PAGE_SIZE = 240;

interface Channel {
  name: string;
  url: string;
  logo?: string;
  group?: string;
  country: string;
  /** e.g. "1080p", or "SD" when the playlist gives no hint. */
  quality: string;
}

interface CountryMeta {
  name: string;
}

interface CachedPlaylist {
  at: number;
  items: Channel[];
}

type SortKey = "populariteit" | "kwaliteit" | "naam" | "land";

const PLAYS_KEY = "streamify:live-plays";

/** Resolution hint parsed from the playlist title, e.g. "NPO 1 HD (1080p)". */
function parseQuality(title: string): string {
  const match = /\((\d{3,4}p)\)/i.exec(title);
  return match?.[1]?.toLowerCase() ?? "SD";
}

function qualityRank(quality: string): number {
  const height = Number.parseInt(quality, 10);
  if (!Number.isFinite(height)) return 1;
  if (height >= 1080) return 6;
  if (height >= 720) return 5;
  if (height >= 576) return 4;
  if (height >= 480) return 3;
  if (height >= 360) return 2;
  return 1;
}

function readPlays(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PLAYS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function channelKey(channel: Channel): string {
  return `${channel.country}:${channel.url}`;
}

/**
 * There is no public popularity signal in the iptv-org catalogue, so this is deliberately
 * an honest blend of things we can actually observe: how often you watch a channel, then
 * the best resolution it offers. The UI says so, rather than implying external ratings.
 */
function popularityScore(channel: Channel, plays: Record<string, number>): number {
  return (plays[channelKey(channel)] ?? 0) * 100 + qualityRank(channel.quality);
}

function extractName(line: string): string {
  // #EXTINF attributes may contain commas inside quotes (e.g. user-agent="Mozilla/5.0 (...)"),
  // so the title is whatever follows the first comma that is NOT inside quotes.
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') inQuotes = !inQuotes;
    else if (char === "," && !inQuotes) return line.slice(i + 1);
  }
  return "";
}

function parseM3U(text: string, country: string): Channel[] {
  const out: Channel[] = [];
  const seen = new Set<string>();
  let pending: { name: string; logo?: string; group?: string; quality: string } | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const title = extractName(line);
      const quality = parseQuality(title);
      const name = title.replace(/\(.*?\)|\[.*?\]/g, "").trim();
      if (!name) { pending = undefined; continue; }
      const logo = /tvg-logo="([^"]*)"/.exec(line)?.[1];
      const group = /group-title="([^"]*)"/.exec(line)?.[1];
      pending = { name, quality, ...(logo ? { logo } : {}), ...(group ? { group } : {}) };
      continue;
    }
    if (line.startsWith("#") || !pending) continue;
    if (!/^https?:\/\//i.test(line)) { pending = undefined; continue; }
    const dedupe = `${pending.name}|${line}`;
    if (seen.has(dedupe)) { pending = undefined; continue; }
    seen.add(dedupe);
    out.push({ ...pending, url: line, country });
    pending = undefined;
  }
  return out;
}

async function loadCountryPlaylist(code: string): Promise<Channel[]> {
  const key = `iptv:v3:country:${code}`;
  const cached = await readLocalCache<CachedPlaylist>(key).catch(() => undefined);
  if (cached && Date.now() - cached.at < PLAYLIST_TTL && cached.items?.length) return cached.items;

  const response = await fetch(`${BASE}/iptv/countries/${code.toLowerCase()}.m3u`);
  if (!response.ok) throw new Error(`Land ${code}: HTTP ${response.status}`);
  const items = parseM3U(await response.text(), code);
  if (items.length) await writeLocalCache(key, { at: Date.now(), items }).catch(() => undefined);
  return items;
}

async function loadRegionMeta(): Promise<{ codes: string[]; countries: Record<string, CountryMeta> }> {
  const [regionsResponse, countriesResponse] = await Promise.all([
    fetch(`${BASE}/api/regions.json`),
    fetch(`${BASE}/api/countries.json`),
  ]);
  if (!regionsResponse.ok || !countriesResponse.ok) throw new Error("Landenlijst kon niet worden geladen.");
  const regions = (await regionsResponse.json()) as { name: string; countries: string[] }[];
  const countries = (await countriesResponse.json()) as { code: string; name: string }[];
  const europe = regions.find((region) => region.name === "Europe");
  const meta: Record<string, CountryMeta> = {};
  for (const country of countries) meta[country.code] = { name: country.name };
  return { codes: europe?.countries ?? [], countries: meta };
}

export function LiveTV() {
  const [codes, setCodes] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, CountryMeta>>({});
  const [channels, setChannels] = useState<Channel[]>([]);
  const [scope, setScope] = useState("EU");
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("alle");
  const [sort, setSort] = useState<SortKey>("populariteit");
  const [plays, setPlays] = useState<Record<string, number>>({});
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [message, setMessage] = useState("");
  const [playing, setPlaying] = useState<Channel | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void loadRegionMeta()
      .then((result) => {
        if (cancelled) return;
        setCodes(result.codes);
        setMeta(result.countries);
      })
      .catch(() => { if (!cancelled) setMessage("De Europese zenderlijst kon niet worden geladen. Controleer je verbinding."); });
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async (nextScope: string) => {
    const id = ++runId.current;
    const targets = nextScope === "EU" ? codes : [nextScope];
    if (!targets.length) return;

    setStatus("loading");
    setMessage("");
    setChannels([]);
    setVisible(PAGE_SIZE);
    setProgress({ done: 0, total: targets.length });

    const collected: Channel[] = [];
    let failures = 0;

    for (const [index, code] of targets.entries()) {
      if (runId.current !== id) return;
      try {
        collected.push(...(await loadCountryPlaylist(code)));
      } catch {
        failures += 1;
      }
      if (runId.current !== id) return;
      setProgress({ done: index + 1, total: targets.length });
      setChannels([...collected]);
    }

    if (runId.current !== id) return;
    setStatus(collected.length ? "ready" : "error");
    setMessage(
      collected.length
        ? failures ? `${failures} van ${targets.length} landen konden niet worden geladen.` : ""
        : "Er zijn geen kanalen gevonden. Probeer het opnieuw.",
    );
  }, [codes]);

  useEffect(() => {
    if (!codes.length) return;
    setPlays(readPlays());
  }, [codes]);

  useEffect(() => {
    if (codes.length) void load(scope);
  }, [codes, scope, load]);

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = channels.filter((channel) => {
      if (countryFilter !== "alle" && channel.country !== countryFilter) return false;
      if (term && !channel.name.toLowerCase().includes(term) && !(channel.group ?? "").toLowerCase().includes(term)) return false;
      return true;
    });

    const byName = (a: Channel, b: Channel) => a.name.localeCompare(b.name, "nl");
    const sorted = [...filtered];
    if (sort === "naam") sorted.sort(byName);
    else if (sort === "land") sorted.sort((a, b) => a.country.localeCompare(b.country) || byName(a, b));
    else if (sort === "kwaliteit") sorted.sort((a, b) => qualityRank(b.quality) - qualityRank(a.quality) || byName(a, b));
    else sorted.sort((a, b) => popularityScore(b, plays) - popularityScore(a, plays) || byName(a, b));
    return sorted;
  }, [channels, countryFilter, query, sort, plays]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const channel of channels) out[channel.country] = (out[channel.country] ?? 0) + 1;
    return out;
  }, [channels]);

  const names = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [code, value] of Object.entries(meta)) out[code] = value.name;
    return out;
  }, [meta]);

  const rememberPlay = useCallback((channel: Channel) => {
    const key = channelKey(channel);
    setPlays((current) => {
      const next = { ...current, [key]: (current[key] ?? 0) + 1 };
      try {
        localStorage.setItem(PLAYS_KEY, JSON.stringify(next));
      } catch {
        // storage may be full or blocked; the in-memory count still works
      }
      return next;
    });
  }, []);

  const play = useCallback((channel: Channel) => {
    rememberPlay(channel);
    setPlaying(channel);
  }, [rememberPlay]);

  const activeCodes = useMemo(() => {
    const found = new Set(channels.map((channel) => channel.country));
    return codes.filter((code) => found.has(code));
  }, [channels, codes]);

  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section className="px-6 pb-16 pt-28 md:px-12 md:pt-24">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow"><Signal className="size-4" /> Live televisie</p>
            <h1 className="mt-2 font-display text-5xl tracking-wide md:text-6xl">Kijk live</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              Publieke en regionale zenders uit heel Europa, rechtstreeks uit de IPTV-org catalogus. Premiumzenders met DRM (RTL, SBS, ESPN) zitten hier niet bij.
            </p>
          </div>
          <Button variant="ghost" onClick={() => void load(scope)} disabled={status === "loading"} className="gap-2 rounded-full">
            <RefreshCw className={status === "loading" ? "size-4 animate-spin" : "size-4"} /> Vernieuwen
          </Button>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger className="w-56 rounded-full border-border bg-card/70" aria-label="Regio">
              <Globe2 className="size-4" /><SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="EU">Heel Europa</SelectItem>
              {codes.map((code) => (
                <SelectItem key={code} value={code}>{meta[code]?.name ?? code}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek een zender…" aria-label="Zenders zoeken" className="rounded-full border-border bg-card/70 pl-10" />
          </div>

          <Select value={countryFilter} onValueChange={setCountryFilter}>
            <SelectTrigger className="w-44 rounded-full border-border bg-card/70" aria-label="Land">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="alle">Alle landen</SelectItem>
              {activeCodes.map((code) => (
                <SelectItem key={code} value={code}>{meta[code]?.name ?? code}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
            <SelectTrigger className="w-52 rounded-full border-border bg-card/70" aria-label="Sorteren">
              <ArrowUpDown className="size-4" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="populariteit">Populariteit</SelectItem>
              <SelectItem value="kwaliteit">Beeldkwaliteit</SelectItem>
              <SelectItem value="naam">Naam (A–Z)</SelectItem>
              <SelectItem value="land">Land</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Populariteit is een eigen score: hoe vaak jij een zender al bekeek, daarna de beschikbare beeldkwaliteit.
          De catalogus publiceert geen kijkcijfers, dus er worden geen externe cijfers verzonnen.
        </p>

        <div className="mt-6">
          <EuropeMap
            codes={codes}
            names={names}
            counts={counts}
            selected={countryFilter}
            onSelect={(code) => setCountryFilter(code)}
          />
        </div>

        {status === "loading" && (
          <div className="mt-6">
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin text-primary" />
              {scope === "EU" ? `Landen laden… ${progress.done}/${progress.total}` : "Zenders laden…"}
              <span className="ml-auto font-semibold text-foreground">{channels.length} zenders</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/15"><div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} /></div>
          </div>
        )}

        {message && <p className="mt-6 rounded-2xl border border-border bg-card/50 px-4 py-3 text-sm text-muted-foreground">{message}</p>}

        <p className="mt-8 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{shown.length}</span> zenders{countryFilter !== "alle" ? ` in ${meta[countryFilter]?.name ?? countryFilter}` : ""}
          {progress.total > 0 && status !== "loading" ? ` · ${progress.total} landen doorzocht` : ""}
        </p>

        {shown.length ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {shown.slice(0, visible).map((channel) => (
                <button
                  key={`${channel.country}:${channel.url}`}
                  onClick={() => play(channel)}
                  className="group flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-card"
                  aria-label={`${channel.name} live kijken`}
                >
                  <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-background/60">
                    {channel.logo ? <img src={channel.logo} alt="" loading="lazy" className="h-full w-full object-contain" /> : <Tv className="size-5 text-muted-foreground" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{channel.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{channel.group ?? meta[channel.country]?.name ?? channel.country}</span>
                  </span>
                  <span
                    className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                    title={plays[channelKey(channel)] ? `${plays[channelKey(channel)]}× bekeken` : "Nog niet bekeken"}
                  >
                    {channel.quality}
                  </span>
                </button>
              ))}
            </div>
            {shown.length > visible && (
              <div className="mt-6 text-center">
                <Button variant="secondary" onClick={() => setVisible((value) => value + PAGE_SIZE)} className="rounded-full">
                  Meer zenders ({shown.length - visible})
                </Button>
              </div>
            )}
          </>
        ) : status === "ready" ? (
          <div className="mt-6 rounded-3xl border border-dashed border-border py-16 text-center">
            <p className="text-lg font-semibold">Geen zenders gevonden</p>
            <p className="mt-2 text-sm text-muted-foreground">Probeer een andere zoekterm of een ander land.</p>
          </div>
        ) : null}
      </div>

      {playing && <LivePlayer channel={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

function LivePlayer({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: Hls | undefined;

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setError("Deze stream is momenteel niet bereikbaar. Probeer een andere zender.");
      });
      hls.loadSource(channel.url);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = channel.url;
    } else {
      setError("Deze browser kan geen HLS-streams afspelen.");
    }

    void video.play().catch(() => undefined);
    return () => { hls?.destroy(); };
  }, [channel.url]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-xl">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="flex size-9 items-center justify-center overflow-hidden rounded-lg bg-card">
          {channel.logo ? <img src={channel.logo} alt="" className="h-full w-full object-contain" /> : <Tv className="size-4 text-muted-foreground" />}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{channel.name}</p>
          <p className="truncate text-xs text-muted-foreground">{channel.group ?? "Live"}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Speler sluiten" className="ml-auto rounded-full"><X /></Button>
      </div>
      <div className="flex flex-1 items-center justify-center px-4 pb-6">
        {error ? (
          <p className="max-w-md text-center text-sm text-muted-foreground">{error}</p>
        ) : (
          <video ref={videoRef} controls autoPlay playsInline className="max-h-full w-full max-w-6xl rounded-2xl bg-black" />
        )}
      </div>
    </div>
  );
}
