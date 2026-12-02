"use client";

import * as React from "react";
import { Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComplementComposer, type ComplementPreselect } from "@/components/complements/complement-composer";
import { REASON_LABELS, type ComplementReasonValue } from "@/lib/utils/complement";

/**
 * Le panier des demandes : ce que l'équipe met de côté en contrôlant le dossier (pièce manquante, pièce ou
 * réponse à refaire), demandé ensuite en une seule fois par personne, e-mail relu avant l'envoi.
 * Partagé par la fiche (section « Demandes » et vérification guidée) : rien n'est enregistré tant qu'on n'envoie pas.
 */
export interface BasketEntry {
  /** Même clé que la ligne de la fenêtre « Demander ». */
  key: string;
  target: "OWNER" | "TENANT";
  label: string;
  reason: ComplementReasonValue;
  note: string;
  /** Réponse reçue d'une demande en cours, à refaire : elle repart dans cette demande. */
  itemId?: string;
  type?: "DOCUMENT" | "FIELD";
}

type BasketValue = {
  bailId: string;
  basket: BasketEntry[];
  setBasket: React.Dispatch<React.SetStateAction<BasketEntry[]>>;
};

const BasketContext = React.createContext<BasketValue | null>(null);

export function ComplementBasketProvider({ bailId, children }: { bailId: string; children: React.ReactNode }) {
  const [basket, setBasket] = React.useState<BasketEntry[]>([]);
  const value = React.useMemo(() => ({ bailId, basket, setBasket }), [bailId, basket]);
  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}

export function useComplementBasket() {
  return React.useContext(BasketContext);
}

/** Les lignes du panier telles que la fenêtre de demande les attend. */
export function basketPreselect(entries: BasketEntry[]): ComplementPreselect {
  return {
    items: entries.filter((entry) => !entry.itemId).map((entry) => ({ key: entry.key, reason: entry.reason, note: entry.note })),
    redo: entries
      .filter((entry) => entry.itemId)
      .map((entry) => ({ itemId: entry.itemId!, key: entry.key, label: entry.label, type: entry.type ?? "DOCUMENT", reason: entry.reason, note: entry.note })),
  };
}

const WHO = { OWNER: "au propriétaire", TENANT: "au locataire" } as const;

/**
 * En tête de la section « Demandes » : ce qui a été mis de côté, par personne, et « Préparer la demande »
 * (une seule demande, e-mail relu avant l'envoi). Rien n'est affiché quand le panier est vide.
 */
export function BasketBar() {
  const ctx = useComplementBasket();
  const [composer, setComposer] = React.useState<"OWNER" | "TENANT" | null>(null);
  if (!ctx || ctx.basket.length === 0) return null;
  const { bailId, basket, setBasket } = ctx;
  const targets = (["OWNER", "TENANT"] as const).filter((target) => basket.some((entry) => entry.target === target));
  return (
    <div className="flex flex-col gap-3">
      {targets.map((target) => {
        const entries = basket.filter((entry) => entry.target === target);
        return (
          <section key={target} className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <p className="text-[15px] font-semibold text-red-950">
                  À demander {WHO[target]} · {entries.length}
                </p>
                <p className="text-[12.5px] text-red-900/80">Rien n&apos;est parti : tout part dans un seul e-mail, que vous relisez avant l&apos;envoi.</p>
              </div>
              <Button type="button" className="h-10 gap-1.5" onClick={() => setComposer(target)}>
                <Send className="size-4" />
                Préparer la demande ({entries.length})
              </Button>
            </div>
            <ul className="flex flex-col divide-y divide-red-200/70 overflow-hidden rounded-lg border border-red-200 bg-white">
              {entries.map((entry) => (
                <li key={entry.key} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13.5px] font-semibold">{entry.label}</span>
                    <span className="truncate text-[12.5px] text-muted-foreground">
                      {entry.itemId ? "À refaire" : entry.reason === "MISSING" ? "À demander" : "À redemander"} · {REASON_LABELS[entry.reason].toLowerCase()}
                      {entry.note ? ` · « ${entry.note} »` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Retirer ${entry.label}`}
                    className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => setBasket((current) => current.filter((b) => b.key !== entry.key))}
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {composer && (
        <ComplementComposer
          bailId={bailId}
          target={composer}
          open
          onOpenChange={(open) => !open && setComposer(null)}
          preselect={basketPreselect(basket.filter((entry) => entry.target === composer))}
          onSent={(keys) => {
            setBasket((current) => current.filter((b) => !keys.includes(b.key)));
            setComposer(null);
          }}
        />
      )}
    </div>
  );
}
