import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Captions, Gauge, Maximize, Minimize, Pause, PictureInPicture2, Play,
  RotateCcw, RotateCw, SkipForward, Volume2, VolumeX,
} from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { formatTime, srtToVtt, type MediaItem, type Progress } from "@/lib/media";

interface Props {
  item: MediaItem;
  resumeAt: number;
  next: MediaItem | undefined;
  onClose: () => void;
  onNext: () => void;
  onProgress: (id: string, p: Progress) => void;
}

const SPEEDS = ["0.5", "0.75", "1", "1.25", "1.5", "2"];

export function Player({ item, resumeAt, next, onClose, onNext, onProgress }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState("");
  const [subSrc, setSubSrc] = useState<string | null>(null);
  const [subsOn, setSubsOn] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState("1");
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [error, setError] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const u = URL.createObjectURL(item.file);
    setSrc(u);
    setError(false);
    let su: string | null = null;
    if (item.subtitleFile) {
      const f = item.subtitleFile;
      void f.text().then((t) => {
        const vtt = f.name.toLowerCase().endsWith(".srt") ? srtToVtt(t) : t;
        su = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
        setSubSrc(su);
      });
    } else setSubSrc(null);
    return () => {
      URL.revokeObjectURL(u);
      if (su) URL.revokeObjectURL(su);
    };
  }, [item]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    for (const t of Array.from(v.textTracks)) t.mode = subsOn ? "showing" : "hidden";
  }, [subsOn, subSrc]);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);
  const seek = useCallback((d: number) => {
    const v = video.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + d));
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen();
  }, []);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 2800);
  }, []);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => {
      wake();
      const v = video.current;
      if (!v) return;
      if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowRight") seek(10);
      else if (e.key === "ArrowLeft") seek(-10);
      else if (e.key === "ArrowUp") { e.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); }
      else if (e.key === "f") toggleFull();
      else if (e.key === "m") v.muted = !v.muted;
      else if (e.key === "c") setSubsOn((s) => !s);
      else if (e.key === "Escape" && !document.fullscreenElement) onClose();
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
    };
  }, [toggle, seek, toggleFull, onClose, wake]);

  const lastSave = useRef(0);
  const heading = item.show ? `${item.show} · ${item.title}` : item.title;

  return (
    <div
      ref={wrap}
      onMouseMove={wake}
      className={`fixed inset-0 z-50 bg-background ${idle && playing ? "cursor-none" : ""}`}
    >
      <video
        ref={video}
        src={src || undefined}
        autoPlay
        className="h-full w-full"
        onClick={toggle}
        onDoubleClick={toggleFull}
        onLoadedMetadata={(e) => {
          setDur(e.currentTarget.duration);
          if (resumeAt > 5 && resumeAt < e.currentTarget.duration - 10) e.currentTarget.currentTime = resumeAt;
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setTime(v.currentTime);
          if (Date.now() - lastSave.current > 3000) {
            lastSave.current = Date.now();
            onProgress(item.id, { t: v.currentTime, d: v.duration, at: Date.now() });
          }
        }}
        onPlay={() => { setPlaying(true); wake(); }}
        onPause={() => { setPlaying(false); setIdle(false); }}
        onVolumeChange={(e) => { setVol(e.currentTarget.volume); setMuted(e.currentTarget.muted); }}
        onEnded={() => {
          onProgress(item.id, { t: dur, d: dur, at: Date.now() });
          if (next) onNext();
        }}
        onError={() => setError(true)}
      >
        {subSrc && <track kind="subtitles" src={subSrc} srcLang="nl" label="Ondertitels" default />}
      </video>

      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
          <div className="max-w-md rounded-lg bg-card p-6">
            <p className="font-semibold">Dit bestand kan je browser niet afspelen</p>
            <p className="mt-2 text-sm text-muted-foreground">
              MKV- of HEVC-bestanden werken niet in elke browser. Probeer Chrome of Edge, of zet het bestand om naar MP4 (H.264).
            </p>
          </div>
        </div>
      )}

      <div className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${idle && playing ? "opacity-0" : "opacity-100"}`}>
        <div className="pointer-events-auto flex items-center gap-4 bg-linear-to-b from-background/80 to-transparent p-6">
          <button onClick={onClose} aria-label="Terug" className="rounded-full p-2 hover:bg-foreground/10">
            <ArrowLeft className="size-6" />
          </button>
          <h2 className="truncate font-display text-3xl tracking-wide">{heading}</h2>
        </div>

        <div className="pointer-events-auto absolute inset-x-0 bottom-0 bg-linear-to-t from-background/90 via-background/60 to-transparent px-6 pb-5 pt-16">
          <div className="flex items-center gap-3 text-sm tabular-nums">
            <span>{formatTime(time)}</span>
            <Slider
              value={[time]}
              max={dur || 1}
              step={1}
              onValueChange={([v]) => { if (video.current && v !== undefined) video.current.currentTime = v; }}
              className="flex-1"
              aria-label="Tijdlijn"
            />
            <span className="text-muted-foreground">-{formatTime(dur - time)}</span>
          </div>
          <div className="mt-3 flex items-center gap-1">
            <Ctrl label={playing ? "Pauze" : "Afspelen"} onClick={toggle}>
              {playing ? <Pause className="size-7 fill-current" /> : <Play className="size-7 fill-current" />}
            </Ctrl>
            <Ctrl label="10 seconden terug" onClick={() => seek(-10)}><RotateCcw className="size-6" /></Ctrl>
            <Ctrl label="10 seconden vooruit" onClick={() => seek(10)}><RotateCw className="size-6" /></Ctrl>
            <div className="group flex items-center">
              <Ctrl label={muted ? "Geluid aan" : "Dempen"} onClick={() => { if (video.current) video.current.muted = !muted; }}>
                {muted || vol === 0 ? <VolumeX className="size-6" /> : <Volume2 className="size-6" />}
              </Ctrl>
              <Slider
                value={[muted ? 0 : vol]}
                max={1}
                step={0.05}
                onValueChange={([v]) => { if (video.current && v !== undefined) { video.current.volume = v; video.current.muted = false; } }}
                className="w-24"
                aria-label="Volume"
              />
            </div>
            <div className="flex-1" />
            {next && (
              <button onClick={onNext} className="mr-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-foreground/10">
                <SkipForward className="size-5" /> Volgende aflevering
              </button>
            )}
            {subSrc && (
              <Ctrl label="Ondertitels" onClick={() => setSubsOn((s) => !s)} active={subsOn}>
                <Captions className="size-6" />
              </Ctrl>
            )}
            <button
              aria-label="Snelheid"
              title="Afspeelsnelheid"
              onClick={() => {
                const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? "1";
                setSpeed(n);
                if (video.current) video.current.playbackRate = Number(n);
              }}
              className="flex items-center gap-1 rounded-full p-2.5 text-sm tabular-nums hover:bg-foreground/10"
            >
              <Gauge className="size-6" /> {speed}×
            </button>
            <Ctrl label="Beeld-in-beeld" onClick={() => void video.current?.requestPictureInPicture()}>
              <PictureInPicture2 className="size-6" />
            </Ctrl>
            <Ctrl label="Volledig scherm" onClick={toggleFull}>
              {full ? <Minimize className="size-6" /> : <Maximize className="size-6" />}
            </Ctrl>
          </div>
        </div>
      </div>
    </div>
  );
}

function Ctrl({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`rounded-full p-2.5 transition-colors hover:bg-foreground/10 ${active ? "text-primary" : ""}`}
    >
      {children}
    </button>
  );
}
