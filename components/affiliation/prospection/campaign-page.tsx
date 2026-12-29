"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Copy, Mail, Pause, Phone, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { campaignStats, displayName, eventDate, isCall, removeCampaign, reuseCampaign, setCampaignStatus, stepName, useProspection, type Campaign, type Prospect, type Recipient } from "@/lib/prospection/store";
import { CampaignMailSheet, InOut, messageState, outOf, personMessageState, type Opened } from "./campaign-mail";
import { CampaignPill, Progress } from "./campaigns";
import { Confirm, Sheet } from "./sheet";
import { BackLink, draftHref, HOME, plural } from "./ui";
import { cn } from "@/lib/utils";

const SHOWN = 30;

/** Une campagne : où elle en est, ses e-mails, et chaque personne. */
export function CampaignPage({ id }: { id: string }) {
  const s = useProspection();
  const router = useRouter();
  const c = s.campaigns.find((x) => x.id === id);
  const [opened, setOpened] = React.useState<Opened | null>(null);
  const [removing, setRemoving] = React.useState(false);
  if (!c) return <div className="space-y-3"><BackLink href={`${HOME}/campagnes`}>Campagnes</BackLink><p>Cette campagne n&apos;existe plus.</p></div>;
  const n = campaignStats(c);
  const running = n.pending > 0 && c.status !== "arrete";
  const paused = c.status === "pause";
  const byId = new Map(s.prospects.map((p) => [p.id, p]));
  const interested = c.recipients.filter((r) => byId.get(r.id)?.status === "interesse").length;
  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-2">
        <BackLink href={`${HOME}/campagnes`}>Campagnes</BackLink>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2.5"><h1 className="break-words text-2xl font-bold sm:text-3xl">{c.name}</h1><CampaignPill c={c} /></div><p className="mt-1 text-sm text-muted-foreground sm:text-base">Lancée le {eventDate({ at: c.created, time: c.time })}, {plural(n.total, "personne")}</p></div>
          <div className="flex flex-wrap gap-2 max-sm:[&>button]:flex-1">
            {running && <Button className="h-11 gap-2 md:h-10" variant={paused ? "default" : "outline"} onClick={() => { setCampaignStatus(c.id, paused ? "en_cours" : "pause"); toast.success(paused ? "Campagne reprise" : "Campagne en pause"); }}>{paused ? <Play className="size-4" /> : <Pause className="size-4" />}{paused ? "Reprendre" : "Mettre en pause"}</Button>}
            <Button variant="outline" className="h-11 gap-2 md:h-10" onClick={() => router.push(draftHref(reuseCampaign(c)))}><Copy className="size-4" />Réutiliser</Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card">
        <div className="p-5"><Progress c={c} /></div>
        <dl className="grid grid-cols-3 divide-x border-t">{([["Réponse", n.replied], ["Intéressé", interested], ["Inscrit", n.registered]] as const).map(([l, v]) => <div key={l} className="flex min-w-0 flex-col-reverse justify-end p-3 sm:p-4"><dt className="text-sm text-muted-foreground">{l}{v > 1 ? "s" : ""}</dt><dd className="text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
      </div>

      <section className="space-y-3"><h2 className="text-lg font-semibold">Le parcours</h2><Path c={c} people={byId} onOpen={setOpened} /></section>

      <Button variant="ghost" className="-ml-3 h-11 text-red-700 hover:text-red-800" onClick={() => setRemoving(true)}>Supprimer cette campagne</Button>

      <CampaignMailSheet c={c} opened={opened} onChange={setOpened} />
      <Sheet open={removing} onOpenChange={setRemoving} title={`Supprimer « ${c.name} » ?`} description={`${running ? "Plus aucun e-mail ne partira, et ses appels quittent la liste du jour. " : ""}Les personnes et leur historique restent dans Prospects. La campagne et ses chiffres ne se récupèrent pas.`}><Confirm><Button variant="outline" onClick={() => setRemoving(false)}>Annuler</Button><Button variant="destructive" onClick={() => { setRemoving(false); router.push(`${HOME}/campagnes`); removeCampaign(c.id); toast.success("Campagne supprimée"); }}>Supprimer</Button></Confirm></Sheet>
    </div>
  );
}

/** Les étapes dans l'ordre. Toucher une étape montre ses personnes ; toucher une personne, où elle en est. */
function Path({ c, people, onOpen }: { c: Campaign; people: Map<string, Prospect>; onOpen: (o: Opened) => void }) {
  const s = useProspection();
  const [at, setAt] = React.useState<number | null>(null);
  const [shown, setShown] = React.useState(SHOWN);
  const pick = (i: number) => { setAt(at === i ? null : i); setShown(SHOWN); };
  const out = c.recipients.filter((r) => r.state === "arrete");
  const list = (rows: Recipient[], state: (r: Recipient) => string) => (<>
    <ul className="divide-y">{rows.slice(0, shown).map((r) => {
      const p = people.get(r.id);
      const inside = <><span className="min-w-0 flex-1"><span className={cn("block break-words font-medium", outOf(r) && "text-muted-foreground")}>{p ? displayName(p) : r.company}</span><span className="block text-[13px] text-muted-foreground">{state(r)}</span></span><InOut r={r} />{p && <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}</>;
      const cls = "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left text-sm";
      return <li key={r.id}>{!p ? <div className={cls}>{inside}</div> : <button type="button" onClick={() => onOpen({ person: r.id })} className={cn(cls, "hover:bg-muted/60")}>{inside}</button>}</li>;
    })}</ul>
    {rows.length > shown && <button type="button" className="min-h-12 w-full border-t text-sm font-semibold text-primary hover:bg-muted/60" onClick={() => setShown(shown + SHOWN)}>Voir la suite ({rows.length - shown})</button>}
  </>);
  const head = "flex w-full items-center gap-3 p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  const arrow = (open: boolean) => <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />;
  return (
    <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
      {c.messages.map((m, i) => {
        const call = isCall(m);
        const rows = c.recipients.filter((r) => r.sent[i] || (r.state === "en_cours" && r.sent.length === i)).sort((a, b) => Number(!!outOf(a)) - Number(!!outOf(b)) || Number(!!a.sent[i]) - Number(!!b.sent[i]));
        const done = c.recipients.filter((r) => r.sent[i]).length;
        const reach = c.recipients.filter((r) => r.sent[i] || (r.state === "en_cours" && r.sent.length <= i)).length;
        const open = at === i;
        return (
          <li key={i}>
            <button type="button" aria-expanded={open} onClick={() => pick(i)} className={head}>
              <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", call ? "bg-green-100 text-green-900" : "bg-blue-100 text-blue-900")}>{call ? <Phone className="size-[18px]" /> : <Mail className="size-[18px]" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{stepName(c.messages, i)}</span><span className="shrink-0 text-sm tabular-nums text-muted-foreground">{done} sur {reach}</span></span>
                <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-muted"><span className={cn("block h-full origin-left rounded-full", call ? "bg-green-600" : "bg-primary")} style={{ transform: `scaleX(${reach ? done / reach : 0})` }} /></span>
                <span className="mt-1.5 block text-[13px] text-muted-foreground">{messageState(c, i, s)}</span>
              </span>
              {arrow(open)}
            </button>
            {open && <div className="border-t bg-muted/20 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-sm"><span className="min-w-0 break-words text-muted-foreground">{i === 0 ? "Au lancement" : m.delay ? `${plural(m.delay, "jour")} après, sans réponse${call ? "" : ", à 9 h"}` : "30 min après l'appel, sans réponse"}</span><Button variant="outline" className="h-11 md:h-9" onClick={() => onOpen({ index: i })}>{call ? "Voir le script" : "Voir l'e-mail"}</Button></div>
              {rows.length ? list(rows, (r) => { const out = outOf(r); return `${personMessageState(c, r, i, s)}${out ? `. Depuis : ${out.replace(/^./, (x) => x.toLowerCase())}` : ""}`; }) : <p className="p-4 text-sm text-muted-foreground">Personne à cette étape pour l&apos;instant.</p>}
            </div>}
          </li>
        );
      })}
      {out.length > 0 && <li><button type="button" aria-expanded={at === -1} onClick={() => pick(-1)} className={head}><span className="min-w-0 flex-1"><span className="block font-semibold">{plural(out.length, "personne sortie", "personnes sorties")} du parcours</span><span className="block text-[13px] text-muted-foreground">Réponse, refus ou inscription : plus rien ne part</span></span>{arrow(at === -1)}</button>{at === -1 && <div className="border-t bg-muted/20">{list(out, (r) => outOf(r) ?? "")}</div>}</li>}
    </ol>
  );
}
