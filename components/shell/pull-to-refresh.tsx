"use client";

/**
 * Tirer la page vers le bas pour la recharger (écrans tactiles : téléphone, tablette, appli de l'écran d'accueil où
 * Safari n'en propose pas). La page suit le doigt avec une résistance, une pastille descend de sous l'en-tête et son
 * anneau se remplit ; au-delà du seuil la flèche se retourne, au lâcher la page se recharge (données du serveur, et la
 * cloche via REFRESH_EVENT) sans perdre la position ni l'état de l'écran.
 *
 * Ne se déclenche que si tout est déjà en haut (page et listes qui défilent sous le doigt), jamais dans une fenêtre
 * ouverte, et pas pour un geste horizontal.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Envoyé au rechargement : les composants qui chargent eux-mêmes leurs données (cloche…) les rechargent. */
export const REFRESH_EVENT = "bailnotarie:refresh";

const MAX = 120; // descente maximale (px)
const THRESHOLD = 64; // au-delà : rechargement au lâcher
const HOLD = 52; // position pendant le rechargement
const RING = 2 * Math.PI * 9; // circonférence de l'anneau (rayon 9)
const PAD = 24; // marge du haut de la page (py-6 du cadre)

type Phase = "idle" | "pulling" | "refreshing" | "done";

/** Le doigt est-il sur une zone déjà tout en haut (page et conteneurs qui défilent) ? */
function atTop(target: EventTarget | null): boolean {
  if ((document.scrollingElement?.scrollTop ?? window.scrollY) > 0) return false;
  if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return false;
  let el = target instanceof Element ? target : null;
  if (el?.closest("input, textarea, select, [contenteditable='true'], [data-no-pull]")) return false;
  while (el && el !== document.body) {
    if (el.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return false;
    el = el.parentElement;
  }
  return true;
}

/** Résistance : la page suit de moins en moins le doigt. */
const rubber = (dy: number) => MAX * (1 - Math.exp(-dy / 160));

export function PullToRefresh({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pull, setPull] = React.useState(0);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [isPending, startTransition] = React.useTransition();
  const phaseRef = React.useRef<Phase>("idle");
  phaseRef.current = phase;
  const startedAt = React.useRef(0);

  const refresh = React.useCallback(() => {
    startedAt.current = Date.now();
    setPhase("refreshing");
    setPull(HOLD);
    window.dispatchEvent(new CustomEvent(REFRESH_EVENT));
    startTransition(() => router.refresh());
  }, [router]);
  const refreshRef = React.useRef(refresh);
  refreshRef.current = refresh;

  // Fin du rechargement : un court « fait », puis la page remonte.
  React.useEffect(() => {
    if (phase !== "refreshing" || isPending) return;
    const timer = setTimeout(() => setPhase("done"), Math.max(0, 650 - (Date.now() - startedAt.current)));
    return () => clearTimeout(timer);
  }, [phase, isPending]);
  React.useEffect(() => {
    if (phase !== "done") return;
    const timer = setTimeout(() => {
      setPull(0);
      setPhase("idle");
    }, 550);
    return () => clearTimeout(timer);
  }, [phase]);

  React.useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    // Pas de « rebond » ni de rechargement du navigateur en concurrence avec le nôtre.
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "none";

    let start: { x: number; y: number } | null = null;
    let active = false;
    let armed = false;
    let distance = 0;

    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1 || phaseRef.current === "refreshing" || phaseRef.current === "done") return;
      if (!atTop(e.target)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      active = false;
      armed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      const dx = e.touches[0].clientX - start.x;
      if (!active) {
        // Geste vers le haut ou horizontal : ce n'est pas pour nous.
        if (dy < 0 || Math.abs(dx) > Math.abs(dy)) {
          if (Math.abs(dx) > 8 || dy < -4) start = null;
          return;
        }
        if (dy < 8) return;
        active = true;
      }
      if (e.cancelable) e.preventDefault();
      distance = rubber(Math.max(0, dy - 8));
      setPull(distance);
      setPhase("pulling");
      const nowArmed = distance >= THRESHOLD;
      if (nowArmed && !armed) navigator.vibrate?.(8);
      armed = nowArmed;
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      if (!active) return;
      active = false;
      if (distance >= THRESHOLD) refreshRef.current();
      else {
        setPull(0);
        setPhase("idle");
      }
      distance = 0;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      root.style.overscrollBehaviorY = previous;
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const progress = Math.min(1, pull / THRESHOLD);
  const armed = phase === "pulling" && pull >= THRESHOLD;
  const following = phase === "pulling"; // pendant le geste : pas d'animation, la page colle au doigt
  const visible = pull > 0 || phase !== "idle";

  // L'espace qui s'ouvre au-dessus de la page (marge du haut comprise) : la pastille y apparaît, centrée.
  const gap = PAD + pull;

  return (
    <div className="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 z-10 overflow-hidden"
        style={{ top: -PAD, height: visible ? gap : 0 }}
      >
        <div
          className={cn(
            "absolute left-1/2 flex size-10 items-center justify-center rounded-full bg-background shadow-[0_4px_16px_rgba(15,23,42,0.12)] ring-1 ring-black/5",
            !following && "transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
          )}
          style={{
            top: 0,
            transform: `translate(-50%, ${gap / 2 - 20}px) scale(${phase === "done" ? 0.9 : 0.6 + 0.4 * progress})`,
            opacity: visible ? Math.min(1, progress * 1.4) : 0,
          }}
        >
          {phase === "done" ? (
            <Check className="size-[18px] text-emerald-600 motion-safe:animate-in motion-safe:zoom-in-50" strokeWidth={2.5} />
          ) : (
            <>
              <svg viewBox="0 0 24 24" className={cn("absolute size-7 -rotate-90", phase === "refreshing" && "motion-safe:animate-spin")}>
                <circle cx="12" cy="12" r="9" fill="none" className="stroke-muted" strokeWidth="2" />
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  className="stroke-primary"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={phase === "refreshing" ? RING * 0.7 : RING * (1 - progress)}
                />
              </svg>
              {phase !== "refreshing" && (
                <ArrowDown
                  className={cn("size-3.5 transition-transform duration-200", armed ? "rotate-180 text-primary" : "text-muted-foreground")}
                  strokeWidth={2.5}
                />
              )}
            </>
          )}
        </div>
      </div>
      <p role="status" className="sr-only">
        {phase === "refreshing" ? "Actualisation de la page…" : phase === "done" ? "Page actualisée" : ""}
      </p>
      <div
        className={cn(!following && "transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none")}
        // Pas de transformation au repos : elle casserait les éléments « fixed » des pages.
        style={pull > 0 ? { transform: `translateY(${pull}px)` } : undefined}
      >
        {children}
      </div>
    </div>
  );
}
