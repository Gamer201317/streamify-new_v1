import type { MediaItem } from "@/lib/media";

export type Tab = "alles" | "films" | "series" | "live" | "swipe" | "favorieten";
export type Sort = "recent" | "titel" | "jaar" | "grootte";

export interface Show {
  name: string;
  episodes: MediaItem[];
}

export interface LibraryCard {
  key: string;
  item: MediaItem;
  show?: Show;
  label: string;
}
