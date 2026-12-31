"use client";

/** L'appel en cours sur cet appareil, passé ou reçu : la bannière et la feuille d'appel lisent la même chose. */
import * as React from "react";
import type { LiveCall } from "@/lib/actions/telephony";

export type OutCall = { id: string; at: number; name: string; company: string; phone: string; href: string; ended: string | null };
/** `at` : l'heure de cet appareil où le compteur part. */
export type InCall = LiveCall & { at: number };
type State = { out: OutCall | null; in: InCall[]; closed: string[]; /** La personne dont la feuille d'appel est ouverte. */ noting: string | null; big: boolean };

const EMPTY: State = { out: null, in: [], closed: [], noting: null, big: true };
const KEY = "bn-appel";
const HOUR = 3_600_000;
/** Un appel passé sans nouvelle de sa fin après une heure n'est plus montré en cours. */
export const LONGEST = HOUR;

let state = EMPTY;
let read = false;
const listeners = new Set<() => void>();

export function setCalls(patch: Partial<State>) {
  state = { ...state, ...patch };
  // L'application peut être fermée pendant l'appel : il reste à noter quand elle se rouvre.
  try { localStorage.setItem(KEY, JSON.stringify({ out: state.out, closed: state.closed.slice(-20) })); } catch { /* navigation privée */ }
  listeners.forEach((l) => l());
}
export const calls = () => state;

export function restoreCalls() {
  if (read) return;
  read = true;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Pick<State, "out" | "closed"> | null;
    if (kept) setCalls({ out: state.out ?? (kept.out && Date.now() - kept.out.at < 12 * HOUR ? kept.out : null), closed: kept.closed ?? [] });
  } catch { /* rien de lisible : on repart de zéro */ }
}

export const useCalls = () => React.useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => state, () => EMPTY);

/** Le temps de décrocher, puis que ça sonne chez la personne. */
export function useRinging(at: number | null) {
  const [ringing, setRinging] = React.useState(true);
  React.useEffect(() => {
    if (!at) return;
    const left = at + 45_000 - Date.now();
    setRinging(left > 0);
    const t = setTimeout(() => setRinging(false), Math.max(0, left));
    return () => clearTimeout(t);
  }, [at]);
  return ringing;
}

export const outKey = (c: OutCall) => `${c.id}/${c.at}`;
export const closeCall = (key: string) => setCalls({ closed: [...state.closed, key] });
/** L'appel avec cette personne est noté : il n'y a plus rien à rappeler à l'écran. */
export function callNoted(id: string) {
  setCalls({
    out: state.out?.id === id ? null : state.out,
    in: state.in.filter((c) => c.prospectId !== id),
    closed: [...state.closed, ...state.in.filter((c) => c.prospectId === id).map((c) => c.id)],
  });
}
