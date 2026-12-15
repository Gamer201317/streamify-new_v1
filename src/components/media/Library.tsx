import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight, Check, ChevronLeft, ChevronRight, Film, FolderOpen, Heart, Info, LoaderCircle, Play, Plus, Search, Settings2, Sparkles, Tv, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  buildLibrary, formatSize, loadFavorites, loadProgress, saveFavorites, saveProgress,
  type MediaItem, type Progress,
} from "@/lib/media";
import {
  clearLocalCache, clearStoredLibrary, getStorageInfo, loadStoredLibrary, readLocalCache, replaceStoredLibrary,
  writeLocalCache, type StorageInfo,
} from "@/lib/local-store";
import { getTitleRatings } from "@/lib/ratings.functions";
import { ratingsCacheKey, type TitleRatings } from "@/lib/ratings";
import { GlassNav } from "./GlassNav";
import { LiveTV } from "./LiveTV";
import { Player } from "./Player";
import { Ratings } from "./Ratings";
import { SettingsPanel } from "./SettingsPanel";
import { SwipeDeck, type SwipeDirection } from "./SwipeDeck";
import { useThumb, clearThumbCache } from "./useThumb";
import type { LibraryCard, Show, Sort, Tab } from "./types";

const routeApi = getRouteApi("/");
const tabs: Tab[] = ["alles", "films", "series", "live", "swipe", "favorieten"];
const sorts: Sort[] = ["recent", "titel", "jaar", "grootte"];
const DECK_KEY = "reelhouse:deck";

interface DeckEntry {
  key: string;
  direction: SwipeDirection;
}

function loadDeck(): DeckEntry[] {
  try {
    const value = JSON.parse(localStorage.getItem(DECK_KEY) ?? "[]") as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is DeckEntry => typeof entry === "object" && entry !== null && "key" in entry && "direction" in entry && typeof entry.key === "string" && (entry.direction === "left" || entry.direction === "right"));
  } catch {
    return [];
  }
}

export function Library() {
  const search = routeApi.useSearch();
  const navigate = useNavigate({ from: "/" });
  const tab: Tab = tabs.includes(search.tab as Tab) ? search.tab as Tab : "alles";
  const sort: Sort = sorts.includes(search.sort as Sort) ? search.sort as Sort : "recent";
  const query = search.q;
  const folder = search.folder;
  const [items, setItems] = useState<MediaItem[]>([]);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [favs, setFavs] = useState<string[]>([]);
  const [deck, setDeck] = useState<DeckEntry[]>([]);
  const [ratings, setRatings] = useState<Record<string, TitleRatings>>({});
  const [ratingsVersion, setRatingsVersion] = useState(0);
  const [playing, setPlaying] = useState<MediaItem | null>(null);
  const [detail, setDetail] = useState<LibraryCard | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exploreEmpty, setExploreEmpty] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState("");
  const [storage, setStorage] = useState<StorageInfo>({ usage: 0, quota: 0, persisted: false });
  const inputRef = useRef<HTMLInputElement>(null);

  const setTab = useCallback((value: Tab) => {
    void navigate({ search: (previous) => ({ ...previous, tab: value }), replace: true });
  }, [navigate]);
  const setQuery = useCallback((value: string) => {
    void navigate({ search: (previous) => ({ ...previous, q: value }), replace: true });
  }, [navigate]);
  const setSort = useCallback((value: Sort) => {
    void navigate({ search: (previous) => ({ ...previous, sort: value }), replace: true });
  }, [navigate]);
  const setFolder = useCallback((value: string) => {
    void navigate({ search: (previous) => ({ ...previous, folder: value }), replace: true });
  }, [navigate]);

  const goHome = useCallback(() => {
    void navigate({ search: { tab: "alles", q: "", sort: "recent", folder: "alle" }, replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [navigate]);

  const refreshStorage = useCallback(() => {
    void getStorageInfo().then(setStorage).catch(() => setSettingsStatus("Opslaginformatie is niet beschikbaar in deze browser."));
  }, []);

  useEffect(() => {
    setProgress(loadProgress());
    setFavs(loadFavorites());
    setDeck(loadDeck());
    void loadStoredLibrary().then((files) => {
      const library = buildLibrary(files);
      if (library.length) setItems(library);
    }).catch(() => {
      setSettingsStatus("Opgeslagen bestanden konden niet worden hersteld. Je kunt nog steeds een nieuwe map kiezen.");
    }).finally(() => {
      setReady(true);
      refreshStorage();
    });
  }, [refreshStorage]);

  const shows = useMemo(() => {
    const map = new Map<string, MediaItem[]>();
    for (const item of items) if (item.kind === "serie" && item.show) map.set(item.show, [...(map.get(item.show) ?? []), item]);
    return [...map.entries()].map(([name, episodes]) => ({
      name,
      episodes: episodes.sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0)),
    }));
  }, [items]);
  const films = useMemo(() => items.filter((item) => item.kind === "film"), [items]);
  const folders = useMemo(() => [...new Set(items.map((item) => item.folder))].sort(), [items]);

  const pct = useCallback((id: string) => {
    const value = progress[id];
    return value?.d ? value.t / value.d : 0;
  }, [progress]);
  const continueList = useMemo(() => items
    .filter((item) => { const value = pct(item.id); return value > 0.02 && value < 0.95; })
    .sort((a, b) => (progress[b.id]?.at ?? 0) - (progress[a.id]?.at ?? 0)), [items, pct, progress]);

  const allCards: LibraryCard[] = useMemo(() => [
    ...films.map((film) => ({ key: film.id, item: film, label: film.title })),
    ...shows.map((show) => ({ key: `show:${show.name}`, item: show.episodes[0]!, show, label: show.name })),
  ], [films, shows]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const size = (card: LibraryCard) => card.show ? card.show.episodes.reduce((total, episode) => total + episode.size, 0) : card.item.size;
    return allCards.filter((card) => {
      if (tab === "films" && card.show) return false;
      if (tab === "series" && !card.show) return false;
      if (tab === "favorieten" && !favs.includes(card.key)) return false;
      if (folder !== "alle" && card.item.folder !== folder) return false;
      if (normalized && !card.label.toLowerCase().includes(normalized) && !card.show?.episodes.some((episode) => episode.file.name.toLowerCase().includes(normalized))) return false;
      return true;
    }).sort((a, b) => {
      if (sort === "titel") return a.label.localeCompare(b.label);
      if (sort === "jaar") return (b.item.year ?? 0) - (a.item.year ?? 0);
      if (sort === "grootte") return size(b) - size(a);
      return b.item.added - a.item.added;
    });
  }, [allCards, tab, favs, folder, query, sort]);

  const featured = continueList[0] ?? allCards[0]?.item;
  const featuredCard = featured ? allCards.find((card) => card.item.id === featured.id || card.show?.name === featured.show) : undefined;
  const browsing = query !== "" || tab !== "alles" || folder !== "alle";
  const deckKeys = useMemo(() => new Set(deck.map((entry) => entry.key)), [deck]);
  const deckCards = useMemo(() => allCards.filter((card) => !deckKeys.has(card.key)), [allCards, deckKeys]);

  useEffect(() => {
    if (!ready || !allCards.length) return;
    let cancelled = false;
    const loadRatings = async () => {
      for (const card of allCards.slice(0, 60)) {
        if (cancelled) return;
        const input = { title: card.label, kind: card.item.kind, ...(card.item.year === undefined ? {} : { year: card.item.year }) };
        const cacheKey = ratingsCacheKey(input);
        try {
          const cached = await readLocalCache<TitleRatings>(cacheKey);
          if (cached) {
            if (!cancelled) setRatings((previous) => ({ ...previous, [card.key]: cached }));
            continue;
          }
          const result = await getTitleRatings({ data: input });
          if (cancelled) return;
          setRatings((previous) => ({ ...previous, [card.key]: result }));
          if (result.providers.tmdb || result.providers.omdb) await writeLocalCache(cacheKey, result);
        } catch {
          if (!cancelled) setSettingsStatus("Een metadata-verzoek is mislukt. Andere titels en lokale beelden blijven gewoon werken.");
          return;
        }
      }
    };
    void loadRatings();
    return () => { cancelled = true; };
  }, [allCards, ready, ratingsVersion]);

  const updateProgress = (id: string, value: Progress) => {
    setProgress((previous) => {
      const next = { ...previous, [id]: value };
      saveProgress(next);
      return next;
    });
  };
  const toggleFav = (key: string) => {
    setFavs((previous) => {
      const next = previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key];
      saveFavorites(next);
      return next;
    });
  };
  const updateDeck = (next: DeckEntry[]) => {
    setDeck(next);
    localStorage.setItem(DECK_KEY, JSON.stringify(next));
  };
  const nextEpisode = (item: MediaItem) => {
    const show = shows.find((entry) => entry.name === item.show);
    if (!show) return undefined;
    return show.episodes[show.episodes.indexOf(item) + 1];
  };
  const resumeShow = (show: Show) => show.episodes.find((episode) => { const value = pct(episode.id); return value > 0.02 && value < 0.95; })
    ?? show.episodes.find((episode) => pct(episode.id) < 0.95) ?? show.episodes[0]!;
  const playCard = (card: LibraryCard) => setPlaying(card.show ? resumeShow(card.show) : card.item);
  const onSwipe = (card: LibraryCard, direction: SwipeDirection) => {
    updateDeck([...deck, { key: card.key, direction }]);
    if (direction === "right" && !favs.includes(card.key)) toggleFav(card.key);
  };
  const undoSwipe = () => {
    const last = deck.at(-1);
    if (!last) return;
    updateDeck(deck.slice(0, -1));
    if (last.direction === "right" && favs.includes(last.key)) toggleFav(last.key);
  };

  const handleFiles = async (files: File[]) => {
    const library = buildLibrary(files);
    if (!library.length) {
      toast.error("Geen ondersteunde video's gevonden in deze map.");
      return;
    }
    setItems(library);
    setRatings({});
    setDetail(null);
    setPlaying(null);
    setBusy(true);
    setSettingsStatus("Bestanden lokaal bewaren…");
    try {
      const count = await replaceStoredLibrary(files);
      setSettingsStatus(`${count} bestanden veilig in deze browser bewaard.`);
      toast.success(`${library.length} titels toegevoegd aan je bibliotheek.`);
    } catch {
      setSettingsStatus("De map werkt in deze sessie, maar er is onvoldoende lokale ruimte om alles te bewaren.");
      toast.error("De map is geladen, maar kon niet volledig in deze browser worden bewaard.");
    } finally {
      setBusy(false);
      refreshStorage();
    }
  };

  const clearCache = async () => {
    setBusy(true);
    setSettingsStatus("Cache wissen…");
    try {
      await clearLocalCache();
      clearThumbCache();
      setRatings({});
      setRatingsVersion((value) => value + 1);
      setSettingsStatus("Cache gewist. Je bestanden, favorieten en kijkvoortgang zijn behouden.");
      toast.success("De Streamify-cache is gewist.");
    } catch {
      setSettingsStatus("Cache wissen is mislukt. Probeer het opnieuw.");
    } finally {
      setBusy(false);
      refreshStorage();
    }
  };

  const clearFiles = async () => {
    setBusy(true);
    setSettingsStatus("Alle lokale gegevens wissen…");
    try {
      await clearStoredLibrary();
      await clearLocalCache();
      clearThumbCache();
      localStorage.removeItem("reelhouse:progress");
      localStorage.removeItem("reelhouse:favorites");
      localStorage.removeItem(DECK_KEY);
      setItems([]);
      setProgress({});
      setFavs([]);
      setDeck([]);
      setRatings({});
      setPlaying(null);
      setDetail(null);
      setSettingsOpen(false);
      void navigate({ search: { tab: "alles", q: "", sort: "recent", folder: "alle" }, replace: true });
      setSettingsStatus("Alle bestanden en persoonlijke gegevens zijn uit deze browser verwijderd.");
      toast.success("Je browserbibliotheek is volledig gewist. Originele bestanden zijn onaangetast.");
    } catch {
      setSettingsStatus("Alles wissen is mislukt. Sluit andere Streamify-tabbladen en probeer opnieuw.");
    } finally {
      setBusy(false);
      refreshStorage();
    }
  };

  const picker = (
    <input
      ref={inputRef}
      type="file"
      multiple
      className="hidden"
      {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
      onChange={(event) => {
        void handleFiles(Array.from(event.target.files ?? []));
        event.target.value = "";
      }}
    />
  );

  const settings = (
    <SettingsPanel
      open={settingsOpen}
      onOpenChange={setSettingsOpen}
      itemCount={items.length}
      storage={storage}
      busy={busy}
      status={settingsStatus}
      onRefreshStorage={refreshStorage}
      onClearCache={() => void clearCache()}
      onRefreshRatings={() => void clearCache()}
      onClearFiles={() => void clearFiles()}
    />
  );

  if (!ready) {
    return <main className="flex min-h-screen items-center justify-center"><LoaderCircle className="size-8 animate-spin text-primary" /><span className="sr-only">Je lokale bibliotheek wordt geopend</span>{picker}{settings}</main>;
  }

  const isEmpty = items.length === 0;

  // Live TV works without any local folder, so a ?tab=live deep link must not be gated by the landing page.
  if (isEmpty && !exploreEmpty && tab !== "live") {
    return (
      <main className="relative min-h-screen overflow-hidden">
        {picker}
        <div aria-hidden="true" className="absolute inset-0" style={{ background: "radial-gradient(130% 100% at 72% 12%, color-mix(in oklab, var(--primary) 22%, transparent), transparent 62%), radial-gradient(90% 70% at 10% 90%, color-mix(in oklab, var(--primary) 10%, transparent), transparent 70%)" }} />
        <div className="absolute inset-0 bg-linear-to-r from-background via-background/85 to-background/20" />
        <div className="absolute inset-0 bg-linear-to-t from-background via-transparent to-background/50" />
        <div className="liquid-glass fixed inset-x-4 top-4 z-40 mx-auto flex max-w-7xl items-center justify-between rounded-full p-2 pl-5">
          <Logo onHome={goHome} />
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Opslag en instellingen" className="rounded-full"><Settings2 /></Button>
        </div>
        <div className="relative mx-auto flex min-h-screen w-full max-w-7xl items-center px-6 py-32 md:px-12">
          <div className="max-w-3xl">
            <p className="eyebrow"><Sparkles className="size-4" /> Jouw privé streamingstudio</p>
            <h1 className="mt-6 font-display text-7xl leading-[0.88] tracking-wide md:text-9xl">Jouw films.<br /><span className="text-primary">Jouw regels.</span></h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-muted-foreground">Een prachtige mediatheek zonder abonnement. Kies je map, ontdek door te swipen en speel alles rechtstreeks af — privé op je eigen apparaat.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button size="lg" onClick={() => inputRef.current?.click()} disabled={busy} className="h-14 gap-3 rounded-full px-8 text-base font-semibold shadow-xl shadow-primary/15">
                <FolderOpen className="size-5" /> Kies je mediamap
              </Button>
              <Button size="lg" variant="secondary" onClick={() => setExploreEmpty(true)} className="h-14 gap-3 rounded-full bg-secondary/75 px-7 text-base backdrop-blur-md">
                <ArrowRight className="size-5" /> Doorgaan zonder map
              </Button>
            </div>
            <div className="mt-14 grid max-w-3xl gap-6 text-sm text-muted-foreground sm:grid-cols-3">
              <div><span className="mb-2 block font-semibold text-foreground">Echte filmbeleving</span>TMDb-posters, IMDb- en TMDb-cijfers en een swipe-stapel.</div>
              <div><span className="mb-2 block font-semibold text-foreground">Slimme series</span>S01E02 wordt herkend, seizoenen gegroepeerd en de volgende aflevering start automatisch.</div>
              <div><span className="mb-2 block font-semibold text-foreground">Volledig lokaal</span>Bestanden blijven in je browseropslag. Jij bepaalt wat wordt bewaard of gewist.</div>
            </div>
          </div>
        </div>
        {settings}
      </main>
    );
  }

  return (
    <div className="min-h-screen pb-16">
      {picker}
      <header className={`liquid-glass fixed inset-x-3 top-3 z-40 mx-auto max-w-[1500px] md:inset-x-5 ${searchOpen ? "rounded-[30px]" : "rounded-[1.75rem] md:rounded-full"}`}>
        <div className="flex h-16 items-center gap-3 px-3 md:px-4">
          <Logo onHome={goHome} />
          <div className="hidden min-w-0 flex-1 md:flex"><GlassNav active={tab} onChange={setTab} /></div>
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="icon" onClick={() => setSearchOpen((value) => !value)} aria-label="Zoeken" title="Zoeken" aria-expanded={searchOpen} className="rounded-full"><Search /></Button>
            <Button variant="ghost" size="icon" onClick={() => inputRef.current?.click()} aria-label="Andere map kiezen" title="Andere map kiezen" className="rounded-full"><FolderOpen /></Button>
            <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Opslag en instellingen" className="rounded-full"><Settings2 /></Button>
          </div>
        </div>
        <div className="border-t border-border px-2 py-1 md:hidden"><GlassNav active={tab} onChange={setTab} /></div>
        {searchOpen && (
          <div className="border-t border-border p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setSearchOpen(false); }} placeholder="Zoek een titel…" aria-label="Zoeken" className="rounded-full border-border bg-background/30 pl-10" />
              <button onClick={() => { setQuery(""); setSearchOpen(false); }} aria-label="Zoeken sluiten" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="size-4" /></button>
            </div>
          </div>
        )}
      </header>

      {tab === "live" ? (
        <LiveTV />
      ) : isEmpty ? (
        <div className="relative z-10 px-6 pt-32 md:px-12 md:pt-28">
          <EmptyState onPick={() => inputRef.current?.click()} />
        </div>
      ) : tab === "swipe" ? (
        <SwipeDeck
          cards={deckCards}
          ratings={ratings}
          canUndo={deck.length > 0}
          onSwipe={onSwipe}
          onUndo={undoSwipe}
          onReset={() => updateDeck([])}
          onOpen={setDetail}
          onPlay={playCard}
        />
      ) : (
        <>
          {!browsing && featuredCard && (
            <Hero
              card={featuredCard}
              ratings={ratings[featuredCard.key]}
              progress={pct(featuredCard.item.id)}
              onPlay={() => playCard(featuredCard)}
              onInfo={() => setDetail(featuredCard)}
            />
          )}

          <div className={browsing ? "pt-56 sm:pt-52 md:pt-28" : "relative z-10 -mt-20"}>
            <div className="flex flex-wrap items-center gap-3 px-6 pb-7 md:px-12">
              <p className="mr-auto text-sm text-muted-foreground"><span className="font-semibold text-foreground">{films.length}</span> films · <span className="font-semibold text-foreground">{shows.length}</span> series · {items.length} bestanden</p>
              <Select value={folder} onValueChange={setFolder}>
                <SelectTrigger className="w-40 rounded-full border-border bg-card/70" aria-label="Map"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="alle">Alle mappen</SelectItem>{folders.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={sort} onValueChange={(value) => setSort(value as Sort)}>
                <SelectTrigger className="w-44 rounded-full border-border bg-card/70" aria-label="Sorteren"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Recent toegevoegd</SelectItem><SelectItem value="titel">Titel A–Z</SelectItem><SelectItem value="jaar">Jaar (nieuwst)</SelectItem><SelectItem value="grootte">Bestandsgrootte</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {browsing ? (
              filtered.length ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-8 px-6 sm:grid-cols-3 md:px-12 lg:grid-cols-4 xl:grid-cols-5">
                  {filtered.map((card) => <Tile key={card.key} card={card} ratings={ratings[card.key]} progress={card.show ? 0 : pct(card.item.id)} fav={favs.includes(card.key)} onOpen={() => setDetail(card)} onFav={() => toggleFav(card.key)} />)}
                </div>
              ) : <div className="mx-6 rounded-3xl border border-dashed border-border py-20 text-center md:mx-12"><p className="text-lg font-semibold">Geen titels gevonden</p><p className="mt-2 text-sm text-muted-foreground">Probeer een andere zoekterm, map of categorie.</p></div>
            ) : (
              <div className="space-y-12">
                {continueList.length > 0 && <Row title="Verder kijken" eyebrow="Pak de draad op">{continueList.map((item) => {
                  const card = allCards.find((entry) => entry.item.id === item.id || entry.show?.name === item.show) ?? { key: item.id, item, label: item.show ?? item.title };
                  return <Tile key={item.id} card={card} ratings={ratings[card.key]} landscape progress={pct(item.id)} onOpen={() => setPlaying(item)} />;
                })}</Row>}
                {favs.length > 0 && <Row title="Mijn lijst" eyebrow="Door jou bewaard">{allCards.filter((card) => favs.includes(card.key)).map((card) => <Tile key={card.key} card={card} ratings={ratings[card.key]} fav onOpen={() => setDetail(card)} onFav={() => toggleFav(card.key)} />)}</Row>}
                {shows.length > 0 && <Row title="Series" eyebrow="Nog één aflevering">{filtered.filter((card) => card.show).map((card) => <Tile key={card.key} card={card} ratings={ratings[card.key]} fav={favs.includes(card.key)} onOpen={() => setDetail(card)} onFav={() => toggleFav(card.key)} />)}</Row>}
                {films.length > 0 && <Row title="Films" eyebrow="Groot scherm, groot plezier">{filtered.filter((card) => !card.show).map((card) => <Tile key={card.key} card={card} ratings={ratings[card.key]} progress={pct(card.item.id)} fav={favs.includes(card.key)} onOpen={() => setDetail(card)} onFav={() => toggleFav(card.key)} />)}</Row>}
                {folders.length > 1 && folders.filter((name) => !/^(films?|movies?|series|tv|shows?)$/i.test(name)).map((name) => <Row key={name} title={name} eyebrow="Uit je eigen map">{filtered.filter((card) => card.item.folder === name).map((card) => <Tile key={card.key} card={card} ratings={ratings[card.key]} fav={favs.includes(card.key)} onOpen={() => setDetail(card)} onFav={() => toggleFav(card.key)} />)}</Row>)}
              </div>
            )}
          </div>
        </>
      )}

      <footer className="mx-6 mt-16 border-t border-border pt-6 text-xs leading-5 text-muted-foreground md:mx-12">Streamify gebruikt de TMDb API, maar wordt niet door TMDb onderschreven of gecertificeerd. IMDb-scores komen via OMDb. Je videobestanden worden nooit naar deze diensten gestuurd.</footer>

      <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="w-full overflow-y-auto border-l-border bg-background/95 p-0 backdrop-blur-2xl sm:max-w-xl">
          {detail && <Detail card={detail} ratings={ratings[detail.key]} pct={pct} fav={favs.includes(detail.key)} onFav={() => toggleFav(detail.key)} onPlay={(item) => { setDetail(null); setPlaying(item); }} resume={detail.show ? resumeShow(detail.show) : detail.item} />}
        </SheetContent>
      </Sheet>
      {settings}
      {playing && <Player item={playing} resumeAt={progress[playing.id]?.t ?? 0} next={nextEpisode(playing)} onClose={() => setPlaying(null)} onNext={() => { const next = nextEpisode(playing); if (next) setPlaying(next); }} onProgress={updateProgress} />}
    </div>
  );
}

function EmptyState({ onPick }: { onPick: () => void }) {
  return (
    <div className="rounded-3xl border border-dashed border-border bg-card/40 px-6 py-20 text-center">
      <FolderOpen className="mx-auto size-9 text-primary" />
      <h1 className="mt-4 font-display text-4xl tracking-wide md:text-5xl">Je bibliotheek is nog leeg</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        Kies een mediamap met video's om te beginnen. Je bestanden blijven lokaal in deze browser en worden nooit geüpload.
      </p>
      <Button onClick={onPick} className="mt-7 gap-2 rounded-full px-6 font-semibold">
        <FolderOpen className="size-4" /> Kies je mediamap
      </Button>
      <p className="mt-4 text-xs text-muted-foreground">Je kunt later altijd een andere map kiezen via het mappictogram rechtsboven.</p>
    </div>
  );
}

function sub(card: LibraryCard) {
  if (card.show) {
    const seasons = new Set(card.show.episodes.map((episode) => episode.season)).size;
    return `${seasons} seizoen${seasons > 1 ? "en" : ""} · ${card.show.episodes.length} afl.`;
  }
  return [card.item.year, formatSize(card.item.size)].filter(Boolean).join(" · ");
}

function Logo({ onHome }: { onHome: () => void }) {
  return <button type="button" onClick={onHome} className="shrink-0 font-display text-3xl tracking-wider" aria-label="Streamify — naar home">Stream<span className="text-primary">ify</span><span className="text-primary">.</span></button>;
}

function Hero({ card, ratings, progress, onPlay, onInfo }: { card: LibraryCard; ratings?: TitleRatings | undefined; progress: number; onPlay: () => void; onInfo: () => void }) {
  const thumb = useThumb(card.item, ratings?.backdrop ?? ratings?.poster);
  return (
    <section className="relative h-[76vh] max-h-[860px] min-h-[620px] overflow-hidden">
      {thumb ? <img src={thumb} alt="" fetchPriority="high" width={1280} height={720} className="absolute inset-0 h-full w-full scale-105 object-cover" /> : <div aria-hidden="true" className="absolute inset-0" style={{ background: "radial-gradient(120% 100% at 70% 15%, color-mix(in oklab, var(--primary) 28%, transparent), transparent 65%)" }} />}
      <div className="absolute inset-0 bg-linear-to-r from-background via-background/65 to-background/5" />
      <div className="absolute inset-0 bg-linear-to-t from-background via-background/5 to-background/30" />
      <div className="relative flex h-full max-w-3xl flex-col justify-end px-6 pb-40 md:px-12">
        <p className="eyebrow mb-4">{card.item.kind === "serie" ? <Tv className="size-4" /> : <Film className="size-4" />}{progress > 0.02 ? "Verder kijken" : "Uitgelicht voor jou"}</p>
        <h1 className="font-display text-7xl leading-[0.9] tracking-wide md:text-9xl">{card.label}</h1>
        <div className="mt-5"><Ratings ratings={ratings} /></div>
        <p className="mt-4 text-sm font-medium text-muted-foreground">{[card.item.show ? card.item.title : null, card.item.year, card.item.folder, card.show ? sub(card) : formatSize(card.item.size)].filter(Boolean).join("  ·  ")}</p>
        {ratings?.overview && <p className="mt-4 line-clamp-3 max-w-xl text-sm leading-6 text-muted-foreground">{ratings.overview}</p>}
        {progress > 0.02 && <div className="mt-5 h-1 w-64 overflow-hidden rounded-full bg-foreground/20"><div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} /></div>}
        <div className="mt-7 flex flex-wrap gap-3">
          <Button size="lg" onClick={onPlay} className="h-12 gap-2 rounded-full px-7 text-base font-semibold"><Play className="size-5 fill-current" /> {progress > 0.02 ? "Hervatten" : "Afspelen"}</Button>
          <Button size="lg" variant="secondary" onClick={onInfo} className="h-12 gap-2 rounded-full bg-secondary/75 px-6 text-base backdrop-blur-md"><Info className="size-5" /> Meer info</Button>
        </div>
      </div>
    </section>
  );
}

function Row({ title, eyebrow, children }: { title: string; eyebrow: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) => ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className="group/row relative">
      <div className="mb-4 flex items-end justify-between px-6 md:px-12"><div><p className="eyebrow text-[10px]">{eyebrow}</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h2></div><span className="text-xs text-muted-foreground">Veeg om te ontdekken</span></div>
      <div ref={ref} className="flex snap-x gap-4 overflow-x-auto scroll-smooth px-6 pb-3 scrollbar-none md:px-12 [&>*]:w-[46%] [&>*]:shrink-0 sm:[&>*]:w-[31%] lg:[&>*]:w-[23%] xl:[&>*]:w-[18.5%]">
        {children}
      </div>
      <button onClick={() => scroll(-1)} aria-label={`${title} naar links`} className="absolute bottom-16 left-0 top-16 hidden w-12 items-center justify-center bg-background/60 opacity-0 backdrop-blur-sm transition-opacity group-hover/row:opacity-100 md:flex"><ChevronLeft className="size-8" /></button>
      <button onClick={() => scroll(1)} aria-label={`${title} naar rechts`} className="absolute bottom-16 right-0 top-16 hidden w-12 items-center justify-center bg-background/60 opacity-0 backdrop-blur-sm transition-opacity group-hover/row:opacity-100 md:flex"><ChevronRight className="size-8" /></button>
    </section>
  );
}

function Tile({ card, ratings, progress = 0, fav, landscape = false, onOpen, onFav }: {
  card: LibraryCard; ratings?: TitleRatings | undefined; progress?: number; fav?: boolean; landscape?: boolean; onOpen: () => void; onFav?: () => void;
}) {
  const thumb = useThumb(card.item, landscape ? ratings?.backdrop ?? ratings?.poster : ratings?.poster ?? ratings?.backdrop);
  return (
    <div className="group snap-start">
      <button onClick={onOpen} className={`relative block w-full overflow-hidden rounded-xl border border-border bg-card ring-primary transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:ring-2 focus-visible:ring-2 ${landscape ? "aspect-video" : "aspect-[2/3]"}`} aria-label={`${card.label} openen`}>
        {thumb ? <img src={thumb} alt="" loading="lazy" width={landscape ? 640 : 480} height={landscape ? 360 : 720} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center bg-linear-to-br from-secondary via-card to-background p-4"><span className="text-center font-display text-3xl tracking-wide text-muted-foreground">{card.label}</span></div>}
        <div className="absolute inset-0 bg-linear-to-t from-background/85 via-transparent to-transparent opacity-70" />
        <div className="absolute inset-0 flex items-center justify-center bg-background/35 opacity-0 backdrop-blur-[2px] transition-opacity group-hover:opacity-100"><span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl"><Play className="ml-0.5 size-6 fill-current" /></span></div>
        <div className="absolute left-2 top-2"><Ratings ratings={ratings} compact /></div>
        {progress > 0.02 && <div className="absolute inset-x-0 bottom-0 h-1 bg-foreground/20"><div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} /></div>}
      </button>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0"><p className="truncate text-sm font-semibold">{card.label}</p><p className="mt-1 truncate text-xs text-muted-foreground">{sub(card)}</p></div>
        {onFav && <button onClick={onFav} aria-label={fav ? `${card.label} uit Mijn lijst` : `${card.label} aan Mijn lijst toevoegen`} className={`shrink-0 rounded-full p-1.5 transition-colors ${fav ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}><Heart className={`size-4 ${fav ? "fill-current" : ""}`} /></button>}
      </div>
    </div>
  );
}

function Detail({ card, ratings, pct, fav, onFav, onPlay, resume }: {
  card: LibraryCard; ratings?: TitleRatings | undefined; pct: (id: string) => number; fav: boolean; onFav: () => void; onPlay: (item: MediaItem) => void; resume: MediaItem;
}) {
  const { item, show } = card;
  const thumb = useThumb(item, ratings?.backdrop ?? ratings?.poster);
  const seasons = show ? [...new Set(show.episodes.map((episode) => episode.season ?? 1))].sort((a, b) => a - b) : [];
  const [season, setSeason] = useState(resume.season ?? seasons[0] ?? 1);
  return (
    <div>
      <div className="relative aspect-video bg-card">{thumb && <img src={thumb} alt="" width={1280} height={720} className="h-full w-full object-cover" />}<div className="absolute inset-0 bg-linear-to-t from-background via-background/10 to-transparent" /></div>
      <div className="relative -mt-20 px-6 pb-8">
        <SheetHeader className="p-0 text-left"><p className="eyebrow">{show ? "Serie" : "Film"} · {item.folder}</p><SheetTitle className="font-display text-6xl font-normal leading-none tracking-wide">{card.label}</SheetTitle></SheetHeader>
        <div className="mt-4"><Ratings ratings={ratings} /></div>
        <p className="mt-3 text-sm text-muted-foreground">{show ? `${seasons.length} seizoen${seasons.length > 1 ? "en" : ""} · ${show.episodes.length} afleveringen` : [item.year, formatSize(item.size)].filter(Boolean).join(" · ")}</p>
        {ratings?.overview && <p className="mt-4 text-sm leading-6 text-muted-foreground">{ratings.overview}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => onPlay(resume)} className="gap-2 rounded-full font-semibold"><Play className="size-4 fill-current" />{pct(resume.id) > 0.02 ? "Hervatten" : "Afspelen"}{show ? ` ${resume.title}` : ""}</Button>
          <Button variant="secondary" onClick={onFav} className="gap-2 rounded-full">{fav ? <Check className="size-4" /> : <Plus className="size-4" />} Mijn lijst</Button>
        </div>
        {!show && <dl className="mt-7 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-2xl border border-border bg-card/50 p-4 text-sm"><dt className="text-muted-foreground">Bestand</dt><dd className="truncate">{item.file.name}</dd><dt className="text-muted-foreground">Ondertitels</dt><dd>{item.subtitleFile ? "Beschikbaar" : "Niet gevonden"}</dd><dt className="text-muted-foreground">Opslag</dt><dd>Lokaal in deze browser</dd></dl>}
        {show && <><div className="mt-8 flex gap-2 overflow-x-auto scrollbar-none">{seasons.map((value) => <button key={value} onClick={() => setSeason(value)} className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${season === value ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>Seizoen {value}</button>)}</div><ol className="mt-4 divide-y">{show.episodes.filter((episode) => (episode.season ?? 1) === season).map((episode) => <Episode key={episode.id} item={episode} pct={pct(episode.id)} onPlay={() => onPlay(episode)} />)}</ol></>}
      </div>
    </div>
  );
}

function Episode({ item, pct, onPlay }: { item: MediaItem; pct: number; onPlay: () => void }) {
  const thumb = useThumb(item);
  return (
    <li><button onClick={onPlay} className="grid w-full grid-cols-[2rem_7rem_minmax(0,1fr)] items-center gap-3 rounded-xl p-3 text-left hover:bg-accent/50"><span className="text-center text-lg text-muted-foreground">{item.episode}</span><div className="relative aspect-video overflow-hidden rounded-lg bg-card">{thumb && <img src={thumb} alt="" loading="lazy" width={240} height={135} className="h-full w-full object-cover" />}{pct > 0.02 && <div className="absolute inset-x-0 bottom-0 h-1 bg-foreground/20"><div className="h-full bg-primary" style={{ width: `${pct * 100}%` }} /></div>}</div><div className="min-w-0"><p className="truncate text-sm font-medium">Aflevering {item.episode}</p><p className="truncate text-xs text-muted-foreground">{item.file.name}</p><p className="mt-1 text-xs text-muted-foreground">{pct >= 0.95 ? "Gezien" : formatSize(item.size)}</p></div></button></li>
  );
}
