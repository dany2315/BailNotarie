"use client";

import * as React from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { campaignStats, deleteDraft, departures, eventDate, getProspection, isCall, longDate, patchProspection, SAMPLE, useProspection, type Campaign, type CampaignDraft } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { MailThumb } from "./campaign-mail";
import { campaignHref, draftHref, plural } from "./ui";

export function CampaignPill({ c }: { c: Campaign }) {
  const [label, color] = c.status === "arrete" ? ["Arrêtée", "bg-slate-100 text-slate-700"] : !campaignStats(c).pending ? ["Terminée", "bg-green-100 text-green-900"] : c.status === "pause" ? ["En pause", "bg-amber-100 text-amber-900"] : ["En cours", "bg-blue-100 text-blue-900"];
  return <span className={cn("inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-xs font-semibold", color)}>{label}</span>;
}

/** Étapes faites, sur celles qui restent si personne ne répond. */
export function Progress({ c }: { c: Campaign }) {
  const s = useProspection();
  const n = campaignStats(c);
  const done = n.mails + n.calls;
  const all = done + c.recipients.reduce((k, r) => k + (r.state === "en_cours" ? c.messages.length - r.sent.length : 0), 0);
  const next = departures(c, s)[0];
  return (
    <div className="space-y-2 text-sm">
      <div role="progressbar" aria-label="Avancement" aria-valuemin={0} aria-valuemax={all} aria-valuenow={done} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-muted"><div className="h-full origin-left rounded-full bg-primary transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${all ? done / all : 0})` }} /></div>
      <p className="flex flex-wrap justify-between gap-x-4"><span>{plural(n.mails, "e-mail envoyé", "e-mails envoyés")}{c.messages.some(isCall) && `, ${plural(n.calls, "appel passé", "appels passés")}`}</span><span className="text-muted-foreground">{next ? (next.day === s.day ? "Prochaine étape aujourd'hui" : `Prochaine étape le ${longDate(next.day)}`) : c.status === "pause" && n.pending ? "Rien ne part" : "Tout est fait"}</span></p>
    </div>
  );
}

export function Campaigns({ onWrite }: { onWrite: () => void }) {
  const s = useProspection();
  if (!s.campaigns.length && !s.drafts.length) return <div className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Aucune campagne pour l&apos;instant</p><p className="mt-1 text-sm text-muted-foreground">Écrivez à plusieurs personnes, avec des relances qui partent toutes seules.</p><Button className="mt-4 h-11 md:h-10" onClick={onWrite}>Créer une campagne</Button></div>;
  return (
    <div className="space-y-6">
      {s.drafts.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Brouillons</h2><ul className="divide-y rounded-xl border bg-card">{s.drafts.map((d) => <DraftRow key={d.id} d={d} />)}</ul></section>}
      {s.campaigns.length > 0 && <section className="space-y-3">{s.drafts.length > 0 && <h2 className="text-lg font-semibold">Lancées</h2>}<ul className="grid gap-3 xl:grid-cols-2">{s.campaigns.map((c) => <CampaignCard key={c.id} c={c} />)}</ul></section>}
    </div>
  );
}

function CampaignCard({ c }: { c: Campaign }) {
  const s = useProspection();
  const n = campaignStats(c);
  return (
    <li>
      <Link href={campaignHref(c.id)} className="block overflow-hidden rounded-xl border bg-card outline-none transition-[transform,border-color] duration-150 hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.985] motion-reduce:active:scale-100">
        <span className="flex gap-4 p-4">
          <MailThumb draft={c.messages[0]} p={s.prospects.find((p) => p.id === c.recipients[0]?.id) ?? SAMPLE} className="h-28 w-24 shrink-0 rounded-lg border sm:w-28" />
          <span className="min-w-0 flex-1"><CampaignPill c={c} /><span className="mt-1.5 block break-words text-lg font-semibold leading-snug">{c.name}</span><span className="mt-0.5 block text-sm text-muted-foreground">{eventDate({ at: c.created, time: c.time }).replace(/^./, (x) => x.toUpperCase())}, {plural(n.total, "personne")}</span>
            <span className="mt-1 block text-sm">{[n.replied && plural(n.replied, "réponse"), n.registered && plural(n.registered, "inscrit")].filter(Boolean).join(", ") || "Pas encore de réponse"}</span></span>
        </span>
        <span className="block border-t px-4 py-3"><Progress c={c} /></span>
      </Link>
    </li>
  );
}

function DraftRow({ d }: { d: CampaignDraft }) {
  const remove = () => { const before = getProspection().drafts; deleteDraft(d.id); toast.success("Brouillon supprimé", { duration: 10_000, action: { label: "Annuler", onClick: () => patchProspection({ drafts: before }) } }); };
  return (
    <li className="flex items-center gap-2 p-4">
      <div className="min-w-0 flex-1 text-sm"><p className="break-words font-semibold">{d.name || "Campagne sans nom"}</p><p className="text-muted-foreground">{["Choix des destinataires", "Écriture des messages", "Prête à vérifier"][d.step]}{d.ids && `, ${plural(d.ids.length, "personne")}`}{d.messages?.some(isCall) && `. ${plural(d.messages.filter((m) => !isCall(m)).length, "e-mail")} et ${plural(d.messages.filter(isCall).length, "appel")}`}</p></div>
      <Button asChild variant="outline" className="h-11 md:h-10"><Link href={draftHref(d.id)}>Reprendre</Link></Button>
      <Button variant="ghost" size="icon" className="size-11 md:size-10" aria-label={`Supprimer le brouillon ${d.name}`} onClick={remove}><Trash2 className="size-4" /></Button>
    </li>
  );
}
