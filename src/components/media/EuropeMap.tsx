import { useMemo, useState } from "react";
import { MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EUROPE_MAP_DOTS, EUROPE_MAP_PATHS, EUROPE_MAP_VIEWBOX } from "./europe-map-data";

interface EuropeMapProps {
  /** All European country codes, used for the accessible label list. */
  codes: string[];
  /** code → display name */
  names: Record<string, string>;
  /** code → number of loaded channels */
  counts: Record<string, number>;
  /** currently filtered code, or "alle" */
  selected: string;
  onSelect: (code: string) => void;
}

/** Channel-count buckets tuned to the actual distribution of the catalogue (min 4, median 38, max 452). */
const BUCKETS = [20, 55, 140] as const;
const BUCKET_MIX = [8, 20, 33, 47, 62];
const BUCKET_LABELS = ["1–20", "21–55", "56–140", "140+"];

function bucketFor(count: number): number {
  if (count === 0) return 0;
  if (count <= BUCKETS[0]) return 1;
  if (count <= BUCKETS[1]) return 2;
  if (count <= BUCKETS[2]) return 3;
  return 4;
}

export function EuropeMap({ codes, names, counts, selected, onSelect }: EuropeMapProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const known = useMemo(() => new Set([...codes, ...Object.keys(EUROPE_MAP_PATHS), ...Object.keys(EUROPE_MAP_DOTS)]), [codes]);

  const label = (code: string) => names[code] ?? code;
  const count = (code: string) => counts[code] ?? 0;

  const fillFor = (code: string) => {
    if (selected === code) return "color-mix(in oklab, var(--primary) 92%, transparent)";
    return `color-mix(in oklab, var(--primary) ${BUCKET_MIX[bucketFor(count(code))]}%, transparent)`;
  };

  const activate = (code: string) => {
    onSelect(selected === code ? "alle" : code);
  };

  const hoveredName = hovered && known.has(hovered) ? label(hovered) : null;

  return (
    <div className="rounded-3xl border border-border bg-card/50 p-3">
      <div className="flex flex-wrap items-center gap-2 px-1 pb-2">
        <p className="mr-auto flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4 text-primary" />
          Kies een land op de kaart
        </p>
        {selected !== "alle" && (
          <Button variant="ghost" size="sm" onClick={() => onSelect("alle")} className="h-8 gap-1.5 rounded-full text-xs">
            <X className="size-3.5" /> {label(selected)} wissen
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {hoveredName ? `${hoveredName} · ${count(hovered!)} zenders` : "Klik nogmaals om te wissen"}
        </span>
      </div>

      <svg
        viewBox={EUROPE_MAP_VIEWBOX}
        className="mx-auto block h-[clamp(200px,32vh,360px)] w-full overflow-hidden rounded-2xl bg-background/40"
        role="group"
        aria-label="Kaart van Europa met klikbare landen"
      >
        <g fillRule="evenodd">
          {Object.entries(EUROPE_MAP_PATHS).map(([code, d]) => {
            return (
              <path
                key={code}
                d={d}
                data-country={code}
                role="button"
                tabIndex={0}
                aria-label={`${label(code)}, ${count(code)} zenders${selected === code ? ", geselecteerd" : ""}`}
                aria-pressed={selected === code}
                onClick={() => activate(code)}
                onMouseEnter={() => setHovered(code)}
                onMouseLeave={() => setHovered((value) => (value === code ? null : value))}
                onFocus={() => setHovered(code)}
                onBlur={() => setHovered((value) => (value === code ? null : value))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    activate(code);
                  }
                }}
                fill={fillFor(code)}
                stroke="color-mix(in oklab, var(--background) 82%, var(--foreground))"
                strokeWidth={selected === code ? 2.5 : 1.2}
                className="cursor-pointer transition-[fill] duration-150 focus-visible:outline-none focus-visible:stroke-primary focus-visible:stroke-2"
              >
                <title>{`${label(code)} — ${count(code)} zenders`}</title>
              </path>
            );
          })}
          {Object.entries(EUROPE_MAP_DOTS).map(([code, [cx, cy]]) => {
            return (
              <g
                key={code}
                data-country={code}
                role="button"
                tabIndex={0}
                aria-label={`${label(code)}, ${count(code)} zenders`}
                aria-pressed={selected === code}
                onClick={() => activate(code)}
                onMouseEnter={() => setHovered(code)}
                onMouseLeave={() => setHovered((value) => (value === code ? null : value))}
                onFocus={() => setHovered(code)}
                onBlur={() => setHovered((value) => (value === code ? null : value))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    activate(code);
                  }
                }}
                className="cursor-pointer focus-visible:outline-none"
              >
                {/* generous invisible hit area: these countries are only a few pixels wide */}
                <circle cx={cx} cy={cy} r={9} fill="transparent" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={selected === code ? 5 : 3.5}
                  fill={fillFor(code)}
                  stroke="var(--background)"
                  strokeWidth={1}
                />
                <title>{`${label(code)} — ${count(code)} zenders`}</title>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-1 pb-1 pt-2 text-[11px] text-muted-foreground">
        <span>zenders per land</span>
        {BUCKET_LABELS.map((text, index) => (
          <span key={text} className="flex items-center gap-1.5">
            <span
              className="inline-block size-2.5 rounded-[3px]"
              style={{ background: `color-mix(in oklab, var(--primary) ${BUCKET_MIX[index + 1]}%, transparent)` }}
            />
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
