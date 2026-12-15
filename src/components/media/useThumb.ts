import { useEffect, useState } from "react";
import type { MediaItem } from "@/lib/media";
import { readLocalCache, writeLocalCache } from "@/lib/local-store";

const cache = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();

function captureFrame(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    video.src = url;
    let finished = false;
    const done = (result: string | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(result);
    };
    const timer = setTimeout(() => done(null), 8000);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(video.duration * 0.15 || 5, 300);
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = Math.round((480 * video.videoHeight) / (video.videoWidth || 16)) || 270;
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL("image/jpeg", 0.72));
    };
    video.onerror = () => done(null);
  });
}

export function clearThumbCache() {
  for (const value of cache.values()) if (value.startsWith("blob:")) URL.revokeObjectURL(value);
  cache.clear();
  window.dispatchEvent(new Event("reelhouse:clear-thumbs"));
}

export function useThumb(item: MediaItem | undefined, remoteImage?: string | null) {
  const [version, setVersion] = useState(0);
  const cacheKey = item ? `${item.id}:${remoteImage ?? "local"}` : "";
  const [src, setSrc] = useState<string | null>(item ? (remoteImage ?? cache.get(cacheKey) ?? null) : null);

  useEffect(() => {
    const update = () => setVersion((value) => value + 1);
    window.addEventListener("reelhouse:clear-thumbs", update);
    return () => window.removeEventListener("reelhouse:clear-thumbs", update);
  }, []);

  useEffect(() => {
    if (!item) {
      setSrc(null);
      return;
    }
    if (remoteImage) {
      cache.set(cacheKey, remoteImage);
      setSrc(remoteImage);
      return;
    }
    const hit = cache.get(cacheKey);
    if (hit) {
      setSrc(hit);
      return;
    }
    let alive = true;
    if (item.posterFile) {
      const url = URL.createObjectURL(item.posterFile);
      cache.set(cacheKey, url);
      setSrc(url);
      return () => { alive = false; };
    }
    const persistentKey = `thumb:${item.id}`;
    void readLocalCache<string>(persistentKey).then((stored) => {
      if (!alive) return;
      if (stored) {
        cache.set(cacheKey, stored);
        setSrc(stored);
        return;
      }
      queue = queue.then(async () => {
        if (!alive) return;
        const result = await captureFrame(item.file);
        if (result) {
          cache.set(cacheKey, result);
          void writeLocalCache(persistentKey, result).catch(() => undefined);
        }
        if (alive) setSrc(result);
      });
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [item, remoteImage, cacheKey, version]);

  return src;
}
