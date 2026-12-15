import { useState } from "react";
import { AlertTriangle, Database, Eraser, HardDrive, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { formatSize } from "@/lib/media";
import type { StorageInfo } from "@/lib/local-store";

export function SettingsPanel({ open, onOpenChange, itemCount, storage, busy, status, onRefreshStorage, onClearCache, onRefreshRatings, onClearFiles }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemCount: number;
  storage: StorageInfo;
  busy: boolean;
  status: string;
  onRefreshStorage: () => void;
  onClearCache: () => void;
  onRefreshRatings: () => void;
  onClearFiles: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const percentage = storage.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto border-l-border bg-background/95 p-0 backdrop-blur-2xl sm:max-w-lg">
        <SheetHeader className="border-b border-border px-6 pb-6 pt-8 text-left">
          <p className="eyebrow">Jouw apparaten, jouw gegevens</p>
          <SheetTitle className="font-display text-4xl font-normal tracking-wide">Opslag & instellingen</SheetTitle>
          <SheetDescription>Beheer wat Streamify in deze browser bewaart. Je originele mediabestanden op je computer worden nooit aangepast.</SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-6 py-6">
          <section className="rounded-2xl border border-border bg-card/55 p-5">
            <div className="flex items-start gap-4">
              <span className="rounded-xl bg-primary/10 p-3 text-primary"><HardDrive className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">Browseropslag</h2>
                <p className="mt-1 text-sm text-muted-foreground">{itemCount} mediabestanden · {formatSize(storage.usage)} gebruikt van {storage.quota ? formatSize(storage.quota) : "onbekend"}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={onRefreshStorage} aria-label="Vernieuw opslaginfo" className="rounded-full"><RefreshCw /></Button>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percentage}%` }} /></div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 text-primary" />{storage.persisted ? "Blijvende opslag is toegestaan" : "De browser beheert hoe lang opslag bewaard blijft"}</p>
          </section>

          <section className="rounded-2xl border border-border bg-card/55 p-5">
            <div className="flex items-start gap-4">
              <span className="rounded-xl bg-primary/10 p-3 text-primary"><Database className="size-5" /></span>
              <div>
                <h2 className="font-semibold">IMDb & TMDb</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">De gekoppelde TMDb- en OMDb-accounts leveren echte scores; TMDb levert ook posters, achtergronden en beschrijvingen. Als opzoeken mislukt, blijven je lokale beelden zichtbaar.</p>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">Deze app gebruikt de TMDb API, maar wordt niet door TMDb onderschreven of gecertificeerd.</p>
              </div>
            </div>
            <Button variant="secondary" onClick={onRefreshRatings} disabled={busy} className="mt-4 w-full rounded-xl"><RefreshCw /> Cijfers vernieuwen</Button>
          </section>

          <section className="rounded-2xl border border-border bg-card/55 p-5">
            <div className="flex items-start gap-4">
              <span className="rounded-xl bg-primary/10 p-3 text-primary"><Eraser className="size-5" /></span>
              <div>
                <h2 className="font-semibold">Cache wissen</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Verwijdert tijdelijke posters, filmcijfers en Streamify-cache. Je bestanden, favorieten en kijkvoortgang blijven behouden.</p>
              </div>
            </div>
            <Button variant="secondary" onClick={onClearCache} disabled={busy} className="mt-4 w-full rounded-xl"><Eraser /> Cache wissen</Button>
          </section>

          <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
            <div className="flex items-start gap-4">
              <span className="rounded-xl bg-destructive/10 p-3 text-destructive"><Trash2 className="size-5" /></span>
              <div>
                <h2 className="font-semibold">Alle bestanden wissen</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Leegt de IndexedDB-bibliotheek en verwijdert ook favorieten, swipes en kijkvoortgang uit deze browser. Dit verwijdert nooit je originele bestanden.</p>
              </div>
            </div>
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogTrigger asChild><Button variant="destructive" disabled={busy} className="mt-4 w-full rounded-xl"><Trash2 /> Alle bestanden wissen</Button></AlertDialogTrigger>
              <AlertDialogContent className="z-[80] rounded-2xl">
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2"><AlertTriangle className="text-destructive" /> Browserbibliotheek leegmaken?</AlertDialogTitle>
                  <AlertDialogDescription>Alle kopieën in IndexedDB, je favorieten, swipes en kijkvoortgang worden verwijderd. Je originele bestanden op je computer blijven onaangetast.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="rounded-xl">Annuleren</AlertDialogCancel>
                  <AlertDialogAction onClick={onClearFiles} className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90">Ja, alles wissen</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>

          <p aria-live="polite" className="min-h-5 text-center text-sm text-primary">{status}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
