"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveComedecCommune } from "@/lib/actions/comedec";
import { COMEDEC_OFFICIAL_URL, type BirthCertificateInfo } from "@/lib/utils/birth-commune";
import { cn } from "@/lib/utils";

const STATE: Record<BirthCertificateInfo["state"], { label: string; tone: string }> = {
  CONNECTED: { label: "Commune raccordée", tone: "bg-green-100 text-green-800" },
  NOT_CONNECTED: { label: "Commune non raccordée", tone: "bg-amber-100 text-amber-900" },
  ABROAD: { label: "Né(e) à l'étranger", tone: "bg-amber-100 text-amber-900" },
  UNKNOWN: { label: "Commune à vérifier", tone: "bg-slate-100 text-slate-700" },
};

/**
 * Actes de naissance du dossier, pour l'équipe et le notaire : la commune transmet-elle l'acte au notaire (COMEDEC) ?
 * Sinon, le client l'a-t-il fourni ? Une commune jamais vérifiée se vérifie en un clic, pour tous les dossiers.
 */
export function BirthCertificatesCard({ items }: { items: BirthCertificateInfo[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="actes-title" className="flex flex-col gap-1 rounded-xl border bg-card p-[18px]">
      <h2 id="actes-title" className="text-base font-semibold">Actes de naissance</h2>
      <p className="text-[13px] text-muted-foreground">
        Commune raccordée à COMEDEC : le notaire obtient l&apos;acte lui-même. Sinon, le client le fournit (moins de 3 mois).
      </p>
      <ul className="flex flex-col divide-y">
        {items.map((item) => (
          <CertificateRow key={item.personId} item={item} />
        ))}
      </ul>
    </section>
  );
}

function CertificateRow({ item }: { item: BirthCertificateInfo }) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const save = async (connected: boolean) => {
    setSaving(true);
    const result = await saveComedecCommune({ birthPlace: item.birthPlace, connected }).catch(() => ({ success: false as const, error: "Enregistrement impossible" }));
    setSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Réponse gardée pour tous les dossiers");
    setEditing(false);
    router.refresh();
  };
  const state = STATE[item.state];
  const known = item.state === "CONNECTED" || item.state === "NOT_CONNECTED";
  return (
    <li className="flex flex-col gap-2 py-3 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="min-w-0 flex-1 basis-48">
          <span className="block break-words text-[14px] font-semibold">{item.personName}</span>
          <span className="block break-words text-[12.5px] text-muted-foreground">Né(e) à {item.birthPlace}</span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", state.tone)}>{state.label}</span>
          {(item.state !== "CONNECTED" || item.provided) && (
            <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", item.provided ? "bg-green-100 text-green-800" : "bg-red-50 text-red-800")}>
              {item.provided ? "Acte fourni" : "Acte pas fourni"}
            </span>
          )}
        </span>
      </div>
      {(item.state === "UNKNOWN" && item.commune) || editing ? (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={COMEDEC_OFFICIAL_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
          >
            Chercher la commune sur le site officiel
            <ExternalLink className="size-3.5" />
          </a>
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => save(true)}>
              Raccordée
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => save(false)}>
              Non raccordée
            </Button>
          </span>
        </div>
      ) : (
        known && (
          <p className="text-[12px] text-muted-foreground">
            {item.checked}
            {" · "}
            <button type="button" className="font-semibold hover:underline" onClick={() => setEditing(true)}>
              Corriger
            </button>
          </p>
        )
      )}
    </li>
  );
}
