import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Heart, Info, Play, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatSize } from "@/lib/media";
import type { TitleRatings } from "@/lib/ratings";
import { Ratings } from "./Ratings";
import type { LibraryCard } from "./types";
import { useThumb } from "./useThumb";

export type SwipeDirection = "left" | "right";

export function SwipeDeck({ cards, ratings, canUndo, onSwipe, onUndo, onReset, onOpen, onPlay }: {
  cards: LibraryCard[];
  ratings: Record<string, TitleRatings>;
  canUndo: boolean;
  onSwipe: (card: LibraryCard, direction: SwipeDirection) => void;
  onUndo: () => void;
  onReset: () => void;
  onOpen: (card: LibraryCard) => void;
  onPlay: (card: LibraryCard) => void;
}) {
  const active = cards[0];
  const thumb = useThumb(active?.item);
  const [drag, setDrag] = useState({ x: 0, y: 0, dragging: false });
  const pointerStart = useRef({ x: 0, y: 0 });

  const swipe = (direction: SwipeDirection) => {
    if (!active) return;
    setDrag({ x: 0, y: 0, dragging: false });
    onSwipe(active, direction);
  };
  const release = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.dragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (Math.abs(drag.x) > 90) swipe(drag.x > 0 ? "right" : "left");
    else setDrag({ x: 0, y: 0, dragging: false });
  };

  return (
    <section className="px-6 pb-16 pt-36 md:px-12 md:pt-32">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Jouw filmavond begint hier</p>
            <h1 className="mt-2 font-display text-5xl tracking-wide md:text-6xl">Wat kijk je vanavond?</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">Veeg rechts om te bewaren, links om over te slaan. Alles komt uit je eigen bibliotheek.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onUndo} disabled={!canUndo} className="gap-2 rounded-full"><RotateCcw /> Ongedaan maken</Button>
            <Button variant="ghost" onClick={onReset} className="rounded-full">Stapel opnieuw</Button>
          </div>
        </div>

        {active ? (
          <div className="mt-8 grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_26rem_minmax(0,1fr)]">
            <div className="hidden self-center lg:block">
              <p className="eyebrow">Veeg naar links</p>
              <h2 className="mt-2 text-2xl font-semibold">Niet voor nu</h2>
              <p className="mt-2 max-w-56 text-sm leading-6 text-muted-foreground">De titel verdwijnt uit deze stapel. Je bestand en kijkvoortgang blijven gewoon bewaard.</p>
            </div>
            <div>
              <div className="relative mx-auto h-[34rem] w-full max-w-[24rem] select-none">
                {cards.slice(2, 3).map((card) => <div key={card.key} className="absolute inset-0 scale-[0.92] rounded-[2rem] border border-border bg-card opacity-45" />)}
                {cards.slice(1, 2).map((card) => <div key={card.key} className="absolute inset-0 scale-[0.96] rounded-[2rem] border border-border bg-card opacity-70" />)}
                <div
                  role="group"
                  aria-label={`${active.label}. Veeg links om over te slaan en rechts om te bewaren.`}
                  tabIndex={0}
                  className="absolute inset-0 cursor-grab touch-pan-y overflow-hidden rounded-[2rem] border border-border bg-card shadow-2xl outline-ring transition-transform duration-200 focus-visible:ring-2 active:cursor-grabbing"
                  style={{ transform: `translate(${drag.x}px, ${drag.y * 0.18}px) rotate(${drag.x / 22}deg)`, transitionDuration: drag.dragging ? "0ms" : undefined }}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    pointerStart.current = { x: event.clientX, y: event.clientY };
                    setDrag({ x: 0, y: 0, dragging: true });
                  }}
                  onPointerMove={(event) => {
                    if (!drag.dragging) return;
                    setDrag({ x: event.clientX - pointerStart.current.x, y: event.clientY - pointerStart.current.y, dragging: true });
                  }}
                  onPointerUp={release}
                  onPointerCancel={() => setDrag({ x: 0, y: 0, dragging: false })}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowLeft") swipe("left");
                    if (event.key === "ArrowRight") swipe("right");
                  }}
                >
                  {thumb ? <img src={thumb} alt="" width={480} height={640} className="pointer-events-none absolute inset-0 h-full w-full object-cover" draggable={false} /> : <div className="absolute inset-0 bg-linear-to-br from-secondary via-card to-background" />}
                  <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-background via-background/15 to-background/10" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between p-5 text-sm font-bold uppercase tracking-[0.2em]">
                    <span className="rounded-full border border-destructive bg-background/60 px-3 py-2 text-destructive backdrop-blur-md" style={{ opacity: Math.max(0, -drag.x / 100) }}>Overslaan</span>
                    <span className="rounded-full border border-primary bg-background/60 px-3 py-2 text-primary backdrop-blur-md" style={{ opacity: Math.max(0, drag.x / 100) }}>Bewaren</span>
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 p-6">
                    <Ratings ratings={ratings[active.key]} />
                    <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-primary">{active.show ? "Serie" : "Film"} · {active.item.folder}</p>
                    <h2 className="mt-1 font-display text-5xl leading-none tracking-wide">{active.label}</h2>
                    <p className="mt-2 text-sm text-muted-foreground">{[active.item.year, active.show ? `${active.show.episodes.length} afleveringen` : formatSize(active.item.size)].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
              </div>
              <div className="mx-auto mt-6 flex max-w-[24rem] items-center justify-center gap-3">
                <Button variant="secondary" size="icon" onClick={() => swipe("left")} aria-label="Overslaan" className="size-12 rounded-full"><X className="size-5" /></Button>
                <Button variant="secondary" size="icon" onClick={() => onOpen(active)} aria-label="Meer informatie" className="size-11 rounded-full"><Info className="size-5" /></Button>
                <Button size="icon" onClick={() => onPlay(active)} aria-label="Afspelen" className="size-14 rounded-full"><Play className="size-6 fill-current" /></Button>
                <Button variant="secondary" size="icon" onClick={() => swipe("right")} aria-label="Bewaar in Mijn lijst" className="size-12 rounded-full text-primary"><Heart className="size-5 fill-current" /></Button>
              </div>
            </div>
            <div className="hidden self-center text-right lg:block">
              <p className="eyebrow">Veeg naar rechts</p>
              <h2 className="mt-2 text-2xl font-semibold">Zet hem in Mijn lijst</h2>
              <p className="ml-auto mt-2 max-w-56 text-sm leading-6 text-muted-foreground">Bewaar titels voor later en vind ze terug onder Mijn lijst. Gebruik Ongedaan maken bij een misgreep.</p>
            </div>
          </div>
        ) : (
          <div className="mt-10 rounded-3xl border border-dashed border-border bg-card/40 px-6 py-20 text-center">
            <Heart className="mx-auto size-8 text-primary" />
            <h2 className="mt-4 text-2xl font-semibold">Je hebt de hele stapel gezien</h2>
            <p className="mt-2 text-muted-foreground">Begin opnieuw of open Mijn lijst om je bewaarde titels te bekijken.</p>
            <Button onClick={onReset} className="mt-6 rounded-full"><RotateCcw /> Stapel opnieuw</Button>
          </div>
        )}
      </div>
    </section>
  );
}
