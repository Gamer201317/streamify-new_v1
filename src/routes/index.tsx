import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Library } from "@/components/media/Library";

const librarySearch = z.object({
  tab: z.string().default("alles").catch("alles"),
  q: z.string().default("").catch(""),
  sort: z.string().default("recent").catch("recent"),
  folder: z.string().default("alle").catch("alle"),
});

export const Route = createFileRoute("/")({
  validateSearch: librarySearch,
  head: () => ({
    meta: [
      { title: "Streamify — jouw films. Jouw regels." },
      { name: "description", content: "Een stijlvolle lokale mediatheek met swipe-ontdekking, echte filmcijfers, TMDb-posters, live tv uit heel Europa en volledige controle over je browseropslag." },
      { property: "og:title", content: "Streamify — jouw films. Jouw regels." },
      { property: "og:description", content: "Ontdek en speel je eigen films en series in een luxe, lokale mediatheek." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <ClientOnly fallback={<div className="min-h-screen bg-background" />}>
      <Library />
    </ClientOnly>
  );
}
