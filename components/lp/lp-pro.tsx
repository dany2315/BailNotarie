"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { AppFrame } from "./ui/lp-product-mockups";

const PEOPLE = [
  { initials: "SM", name: "Mme Martin", from: "Dossier en cours" },
  { initials: "KB", name: "M. Benali", from: "Inscrit" },
  { initials: "PG", name: "M. Girard", from: "Invitation envoyée" },
];

/** Aperçu de l'Espace Pro : le bail de Mme Martin passe à « Signé » et le solde monte. Aucun montant affiché. */
export function ProPreview() {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [signed, setSigned] = React.useState(false);

  React.useEffect(() => {
    if (reduce) {
      setSigned(true);
      return;
    }
    const node = ref.current;
    if (!node) return;
    let timer: ReturnType<typeof setTimeout>;
    // Une seule fois, quand l'aperçu arrive à l'écran.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      timer = setTimeout(() => setSigned(true), 1300);
    }, { threshold: 0.6 });
    observer.observe(node);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [reduce]);

  return (
    <div ref={ref}>
      <AppFrame url="bailnotarie.fr/pro" bodyClassName="p-4 sm:p-6">
        <div className="rounded-2xl bg-gradient-to-br from-[#3f6cf0] to-[#2850cf] p-5 text-white">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-medium text-white/90">Votre solde</span>
            <span className={cn("text-[13px] font-semibold transition-opacity duration-500", signed ? "opacity-100" : "opacity-0")}>Un gain de plus</span>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/20">
            <div className="h-full origin-left rounded-full bg-white transition-transform duration-1000 ease-out" style={{ transform: `scaleX(${signed ? 0.82 : 0.58})` }} />
          </div>
        </div>
        <ul className="mt-3 divide-y divide-slate-100">
          {PEOPLE.map((person, index) => {
            const done = index === 0 && signed;
            return (
              <li key={person.name} className="flex items-center gap-3 py-3.5">
                <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold transition-colors duration-500", done ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}>{person.initials}</span>
                <span className="flex-1 text-[15px] font-semibold text-slate-900">{person.name}</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors duration-500", done ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}>
                  {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  {done ? "Signé" : person.from}
                </span>
              </li>
            );
          })}
        </ul>
      </AppFrame>
    </div>
  );
}
