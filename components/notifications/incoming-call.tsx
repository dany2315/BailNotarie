"use client";

/** L'appel en cours, reçu ou passé, en haut de l'écran et partout dans l'interface. Il y reste jusqu'à ce qu'il soit noté ou fermé. */
import * as React from "react";
import Link from "next/link";
import { PhoneIncoming, PhoneOutgoing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { currentCalls } from "@/lib/actions/telephony";
import { cn } from "@/lib/utils";
import { calls, closeCall, LONGEST, outKey, restoreCalls, setCalls, useCalls, useRinging, type InCall, type OutCall } from "./live-call";
import { TEAM_NOTIFICATION_EVENT } from "./team-live";

type Shown = { key: string; prospectId: string | null; name: string | null; company: string | null; phone: string; href: string | null; at: number; out: boolean; answered: boolean; ended: string | null };
const fromIn = (c: InCall): Shown => ({ key: c.id, prospectId: c.prospectId, name: c.name, company: c.company, phone: c.phone, href: c.href, at: c.at, out: false, answered: c.answered, ended: c.ended });
const fromOut = (c: OutCall): Shown => ({ key: outKey(c), prospectId: c.id, name: c.name, company: c.company, phone: c.phone, href: c.href, at: c.at, out: true, answered: true, ended: c.ended });

/** Demande si l'appel passé est fini. Zadarma l'annonce, et la fin est notée dans la fiche. */
async function askEnd() {
  const c = calls().out;
  if (!c || c.ended || document.visibilityState !== "visible") return;
  const finish = (ended: string) => { const now = calls().out; if (now && outKey(now) === outKey(c)) setCalls({ out: { ...now, ended } }); };
  if (Date.now() - c.at > LONGEST) return finish("Appel passé");
  // L'heure du serveur peut avoir quelques secondes d'écart avec celle de l'appareil.
  const answer = await fetch(`/interface/affiliation/prospection/appeler?${new URLSearchParams({ id: c.id, depuis: String(c.at - 5_000) })}`).then((r) => r.json()).catch(() => null) as { ended?: string | null } | null;
  if (answer?.ended) finish(answer.ended);
}

function Clock({ from }: { from: number }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1_000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - from) / 1_000));
  // Lu une seule fois par un lecteur d'écran, pas à chaque seconde.
  return <span aria-hidden className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

export function IncomingCall() {
  const s = useCalls();
  const box = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    restoreCalls();
    let last = 0;
    const load = async () => {
      const mine = ++last;
      const next = await currentCalls().catch(() => []);
      // Deux nouvelles d'affilée : seule la plus récente compte.
      if (mine === last) setCalls({ in: next.map((c) => ({ ...c, at: Date.now() - c.seconds * 1_000 })) });
    };
    const both = () => { void load(); void askEnd(); };
    const onLive = (e: Event) => { if ((e as CustomEvent<{ eventKey?: string }>).detail?.eventKey?.startsWith("PROSPECT_CALL:")) both(); };
    // L'application s'ouvre pendant que ça sonne, souvent depuis l'alerte.
    const onShow = () => { if (document.visibilityState === "visible") both(); };
    both();
    window.addEventListener(TEAM_NOTIFICATION_EVENT, onLive);
    document.addEventListener("visibilitychange", onShow);
    return () => { last = -1; window.removeEventListener(TEAM_NOTIFICATION_EVENT, onLive); document.removeEventListener("visibilitychange", onShow); };
  }, []);
  // Personne n'a décroché et la fin n'est pas arrivée : l'écran ne reste pas.
  React.useEffect(() => {
    if (s.in.every((c) => c.answered)) return;
    const t = setTimeout(() => setCalls({ in: calls().in.filter((c) => c.answered) }), 90_000);
    return () => clearTimeout(t);
  }, [s.in]);
  const launched = s.out && !s.out.ended ? s.out.at : null;
  const ringing = useRinging(launched);
  React.useEffect(() => {
    if (!launched) return;
    const every = setInterval(() => void askEnd(), 5_000);
    return () => clearInterval(every);
  }, [launched]);

  // Double appel : celui qui sonne d'abord, puis celui en cours, puis les appels finis, le plus récent en tête.
  const rank = (c: Shown) => (c.ended ? 2 : c.answered ? 1 : 0);
  const [call, ...others] = [...s.in.map(fromIn), ...(s.out ? [fromOut(s.out)] : [])].filter((c) => !s.closed.includes(c.key)).sort((a, b) => rank(a) - rank(b) || b.at - a.at);
  const held = others.find((c) => !c.ended);
  // Un nouvel appel qui sonne se montre en grand, même pendant qu'on note.
  const slim = !!s.noting && !s.big && !!call && rank(call) > 0;
  const shown = call?.key;
  // Une feuille ouverte en dessous se fait plus basse, pour ne rien cacher.
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement.style;
    const measure = () => root.setProperty("--call-room", `${el.offsetTop + el.offsetHeight + 8}px`);
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();
    return () => { watch.disconnect(); root.removeProperty("--call-room"); };
  }, [shown, slim]);
  if (!call) return null;

  const live = !call.ended;
  // Reçu : vert, la flèche entre. Passé : bleu, la flèche sort. Le mot le dit aussi.
  const Icon = call.out ? PhoneOutgoing : PhoneIncoming;
  const way = call.out ? "Appel sortant" : "Appel entrant";
  const tone = !live ? "bg-slate-700" : call.out ? "bg-blue-600" : "bg-green-600";
  const waiting = live && (call.out ? ringing : !call.answered);
  const title = call.ended ? `${way} terminé${call.ended.replace(/^Appel (passé|reçu)/, "")}` : waiting ? (call.out ? `${way}, ça sonne` : `${way}, on vous appelle`) : `${way} en cours`;
  // La petite barre n'a pas la place de tout dire : l'icône montre le sens.
  const short = call.ended ? "Terminé" : waiting ? "Ça sonne" : "En cours";
  const clock = live && call.answered && <> · <Clock key={call.key} from={call.at} /></>;
  const place = cn("pointer-events-auto fixed inset-x-3 z-[60] mx-auto max-w-md bg-slate-950 text-white shadow-2xl duration-300 ease-out animate-in fade-in slide-in-from-top-4 motion-reduce:slide-in-from-top-0", s.noting && "lg:left-auto lg:right-4 lg:mx-0 lg:w-96");
  if (slim) {
    return (
      <section ref={box} data-call-banner role="status" aria-live="polite" className={cn(place, "top-[calc(env(safe-area-inset-top)+0.25rem)] flex min-h-10 items-center gap-2 rounded-full py-2 pl-2 pr-4 text-sm")}>
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full", tone)}><Icon aria-hidden className="size-3.5" /><span className="sr-only">{way}</span></span>
        <span className="min-w-0 flex-1 truncate font-semibold">{call.name ?? call.phone}</span>
        <span className="shrink-0 text-slate-300">{short}{clock}</span>
      </section>
    );
  }
  const note = !!call.prospectId && call.answered;
  return (
    <section ref={box} data-call-banner role="status" aria-live="assertive" className={cn(place, "top-[calc(env(safe-area-inset-top)+0.75rem)] rounded-2xl p-4")}>
      <div className="flex items-start gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", tone, waiting && "motion-safe:animate-pulse")}><Icon aria-hidden className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-slate-300">{title}{clock}</p>
          <p className="break-words text-lg font-semibold leading-snug">{call.name ?? "Numéro inconnu"}</p>
          {call.company && call.company !== call.name && <p className="break-words text-sm text-slate-300">{call.company}</p>}
          <p className="text-sm tabular-nums text-slate-300">{call.phone}</p>
          {held && <p className="mt-1 break-words text-sm">{rank(call) === 0 ? "Vous êtes déjà en ligne avec" : "Autre appel en cours :"} {held.name ?? held.phone}.</p>}
          {!held && others.length > 0 && <p className="mt-1 text-sm text-slate-300">{others.length === 1 ? "1 autre appel à noter ensuite." : `${others.length} autres appels à noter ensuite.`}</p>}
          {call.out && waiting && <p className="mt-1 text-sm">Votre téléphone sonne : décrochez et restez en ligne.</p>}
        </div>
        <button type="button" aria-label="Masquer" onClick={() => closeCall(call.key)} className="-mr-2 -mt-2 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 active:bg-white/20"><X className="size-4" /></button>
      </div>
      {call.href && (
        <Button asChild className="mt-3 h-11 w-full bg-white text-slate-950 transition-transform duration-150 hover:bg-slate-100 active:scale-[0.98] motion-reduce:active:scale-100">
          <Link href={note ? `${call.href}?faire=appel` : call.href} onClick={(e) => {
            // La feuille de cette personne est déjà ouverte : la bannière lui laisse la place.
            if (note && s.noting === call.prospectId) { e.preventDefault(); setCalls({ big: false }); }
          }}>{note ? "Noter l'appel" : "Voir la fiche"}</Link>
        </Button>
      )}
    </section>
  );
}
