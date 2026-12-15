import { useCallback, useEffect, useRef, useState } from "react";
import { Clapperboard, Film, Heart, Signal, Tv } from "lucide-react";
import type { Tab } from "./types";

const tabs: { id: Tab; label: string; icon: typeof Film }[] = [
  { id: "films", label: "Films", icon: Film },
  { id: "series", label: "Series", icon: Tv },
  { id: "live", label: "Live", icon: Signal },
  { id: "swipe", label: "Swipe", icon: Clapperboard },
  { id: "favorieten", label: "Mijn lijst", icon: Heart },
];

export function GlassNav({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  const navRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef(new Map<Tab, HTMLButtonElement>());
  const [indicator, setIndicator] = useState({ x: 0, width: 0, visible: false });
  const drag = useRef({ active: false, id: 0, startX: 0, origin: 0, moved: false });
  const suppressClick = useRef(false);

  const updateIndicator = useCallback(() => {
    const nav = navRef.current;
    const button = buttonRefs.current.get(active);
    if (!nav || !button) {
      setIndicator((value) => (value.visible ? { ...value, visible: false } : value));
      return;
    }
    if (!drag.current.active) {
      setIndicator({ x: button.offsetLeft, width: button.offsetWidth, visible: true });
    }
  }, [active]);

  useEffect(() => {
    updateIndicator();
    const nav = navRef.current;
    if (!nav) return;
    const observer = new ResizeObserver(updateIndicator);
    observer.observe(nav);
    for (const button of buttonRefs.current.values()) observer.observe(button);
    return () => observer.disconnect();
  }, [updateIndicator]);

  return (
    <div
      ref={navRef}
      className="glass-nav relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto p-1 scrollbar-none"
      onPointerDownCapture={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const nav = navRef.current;
        if (!nav || !indicator.visible) return;
        const pill = {
          left: nav.getBoundingClientRect().left + indicator.x - nav.scrollLeft,
          right: nav.getBoundingClientRect().left + indicator.x - nav.scrollLeft + indicator.width,
        };
        const top = nav.getBoundingClientRect().top;
        const bottom = nav.getBoundingClientRect().bottom;
        if (event.clientX < pill.left || event.clientX > pill.right || event.clientY < top || event.clientY > bottom) return;
        drag.current = { active: true, id: event.pointerId, startX: event.clientX, origin: indicator.x, moved: false };
        nav.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        const nav = navRef.current;
        if (!current.active || current.id !== event.pointerId || !nav) return;
        const delta = event.clientX - current.startX;
        if (Math.abs(delta) > 5) current.moved = true;
        if (!current.moved) return;
        event.preventDefault();
        const max = Math.max(0, nav.scrollWidth - indicator.width - 8);
        setIndicator((value) => ({ ...value, x: Math.max(4, Math.min(max, current.origin + delta)) }));
      }}
      onPointerUp={(event) => {
        const current = drag.current;
        const nav = navRef.current;
        if (!current.active || current.id !== event.pointerId || !nav) return;
        if (current.moved) {
          const center = indicator.x + indicator.width / 2;
          let nearest: Tab = active;
          let distance = Number.POSITIVE_INFINITY;
          for (const [tab, button] of buttonRefs.current) {
            const nextDistance = Math.abs(button.offsetLeft + button.offsetWidth / 2 - center);
            if (nextDistance < distance) {
              nearest = tab;
              distance = nextDistance;
            }
          }
          onChange(nearest);
          suppressClick.current = true;
        }
        drag.current.active = false;
        updateIndicator();
      }}
      onPointerCancel={() => {
        drag.current.active = false;
        updateIndicator();
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <span
        aria-hidden="true"
        className="glass-nav-indicator pointer-events-none absolute bottom-1 left-0 top-1 rounded-full transition-[transform,width,opacity] duration-300 ease-out"
        style={{
          width: indicator.width,
          opacity: indicator.visible ? 1 : 0,
          transform: `translateX(${indicator.x}px)`,
          transitionDuration: drag.current.active ? "0ms" : undefined,
        }}
      />
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node) buttonRefs.current.set(tab.id, node);
              else buttonRefs.current.delete(tab.id);
            }}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-current={active === tab.id ? "page" : undefined}
            className={`relative z-10 flex min-w-max flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors md:px-4 ${active === tab.id ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className={`size-4 ${active === tab.id ? "text-primary" : ""}`} />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
