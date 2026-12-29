"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Copy, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { campaignStats, departures, eventDate, isCall, longDate, reuseCampaign, SAMPLE, setCampaignStatus, stepName, useProspection, weekDate, type Campaign, type Recipient } from "@/lib/prospection/store";
import { CampaignMailSheet, MailCards, messageState, personMessageState, type Opened } from "./campaign-mail";
import { CampaignPill, Progress } from "./campaigns";
import { Confirm, Sheet } from "./sheet";
import { BackLink, draftHref, HOME, plural, Tabs } from "./ui";

type Group = "tous" | "attente" | "ouvert" | "reponse" | "arrete";
const GROUPS: Array<[Group, string, (r: Recipient) => boolean]> = [
  ["tous", "Tous", () => true],
  ["attente", "À venir", (r) => r.state === "en_cours"],
  ["ouvert", "Ouverts", (r) => !!r.opened],
  ["reponse", "Réponses", (r) => !!r.replied],
  ["arrete", "Arrêtés", (r) => r.state === "arrete"],
];
const SHOWN = 50;

/** Une campagne : où elle en est, ses e-mails, et chaque personne. */
export function CampaignPage({ id }: { id: string }) {
  const s = useProspection();
  const router = useRouter();
  const c = s.campaigns.find((x) => x.id === id);
  const [opened, setOpened] = React.useState<Opened | null>(null);
  const [stopping, setStopping] = React.useState(false);
  if (!c) return <div className="space-y-3"><BackLink href={`${HOME}/campagnes`}>Campagnes</BackLink><p>Cette campagne n&apos;existe plus.</p></div>;
  const n = campaignStats(c);
  const running = n.pending > 0 && c.status !== "arrete";
  const paused = c.status === "pause";
  const next = departures(c, s);
  const example = s.prospects.find((p) => p.id === c.recipients[0]?.id) ?? SAMPLE;
  const stepsOf = (steps: number[]) => steps.map((k, i) => (k ? `${stepName(c.messages, i)} : ${plural(k, "personne")}` : "")).filter(Boolean).join(", ");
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
        <dl className="grid grid-cols-4 divide-x border-t">{([["Contactés", n.reached], ["Ouverts", n.opened], ["Réponses", n.replied], ["Inscrits", n.registered]] as const).map(([l, v]) => <div key={l} className="flex min-w-0 flex-col-reverse justify-end p-3 sm:p-4"><dt className="text-[13px] tracking-tight text-muted-foreground sm:text-sm sm:tracking-normal">{l}</dt><dd className="text-xl font-semibold tabular-nums sm:text-2xl">{v}</dd></div>)}</dl>
      </div>

      <section className="space-y-3"><h2 className="text-lg font-semibold">{c.messages.some(isCall) ? "Le parcours" : c.messages.length > 1 ? "Les e-mails" : "L'e-mail"}</h2>
        <MailCards messages={c.messages} p={example} note={(i) => messageState(c, i, s)} onOpen={(index) => setOpened({ index })} />
      </section>

      {running && <section className="space-y-3"><h2 className="text-lg font-semibold">{c.messages.some(isCall) ? "Prochaines étapes" : "Prochains départs"}</h2>
        <div className="rounded-xl border bg-card px-4 text-sm">
          {paused ? <p className="py-4">En pause : rien ne part.</p> : <ul className="divide-y">{next.slice(0, 5).map((d) => <li key={d.day} className="flex flex-col py-3 sm:flex-row sm:justify-between sm:gap-4"><span className="inline-block font-medium first-letter:uppercase">{d.day === s.day ? "Aujourd'hui" : weekDate(d.day)}</span><span className="text-muted-foreground sm:text-right">{stepsOf(d.steps)}</span></li>)}{next.length > 5 && <li className="py-3 text-muted-foreground">Puis {plural(next.length - 5, "autre jour", "autres jours")}, jusqu&apos;au {longDate(next[next.length - 1].day)}.</li>}</ul>}
        </div>
      </section>}

      <People c={c} onOpen={(r) => setOpened({ index: Math.min(Math.max(r.sent.length - 1, 0), c.messages.length - 1), person: r.id })} />

      <p className="text-sm text-muted-foreground">Les ouvertures sont une estimation : certaines messageries les cachent, d&apos;autres les comptent en trop.</p>
      {running && <Button variant="ghost" className="-ml-3 h-11 text-red-700 hover:text-red-800" onClick={() => setStopping(true)}>Arrêter cette campagne</Button>}

      <CampaignMailSheet c={c} opened={opened} onChange={setOpened} />
      <Sheet open={stopping} onOpenChange={setStopping} title="Arrêter cette campagne ?" description="Plus aucun e-mail ne partira, et ses appels quittent la liste du jour. Une campagne arrêtée ne peut pas reprendre."><Confirm><Button variant="outline" onClick={() => setStopping(false)}>Annuler</Button><Button variant="destructive" onClick={() => { setCampaignStatus(c.id, "arrete"); setStopping(false); toast.success("Campagne arrêtée"); }}>Arrêter la campagne</Button></Confirm></Sheet>
    </div>
  );
}

function People({ c, onOpen }: { c: Campaign; onOpen: (r: Recipient) => void }) {
  const s = useProspection();
  const [group, setGroup] = React.useState<Group>("tous");
  const [shown, setShown] = React.useState(SHOWN);
  const known = React.useMemo(() => new Set(s.prospects.map((p) => p.id)), [s.prospects]);
  const rows = c.recipients.filter(GROUPS.find(([k]) => k === group)![2]);
  const last = c.messages.length - 1;
  const mails = (r: Recipient) => r.sent.filter((d, i) => d && !isCall(c.messages[i])).length;
  return (
    <section className="space-y-3"><h2 className="text-lg font-semibold">Chaque personne</h2>
      <Tabs label="Personnes" value={group} onChange={(g) => { setGroup(g); setShown(SHOWN); }} items={GROUPS.map(([k, l, f]) => [k, l, c.recipients.filter(f).length] as const)} />
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {rows.slice(0, shown).map((r) => {
          const state = r.state === "fini" ? "Parcours terminé" : r.state === "arrete" ? `${r.reason ?? "Arrêté"}, plus rien ne part` : `${stepName(c.messages, r.sent.length)} : ${personMessageState(c, r, Math.min(r.sent.length, last), s).toLowerCase()}`;
          const inside = <><span className="min-w-0 flex-1"><span className="block break-words font-semibold">{r.company}</span><span className="block text-muted-foreground">{state}</span></span><span className="shrink-0 pt-0.5 text-right text-[13px] text-muted-foreground">{mails(r) ? plural(mails(r), "e-mail") : ""}{r.opened && <span className="block">Ouvert</span>}</span></>;
          return <li key={r.id}>{known.has(r.id) ? <button type="button" onClick={() => onOpen(r)} className="flex min-h-14 w-full items-start gap-3 p-4 text-left text-sm hover:bg-muted/60 active:!scale-100 active:bg-slate-100 dark:active:bg-muted">{inside}<ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" /></button> : <div className="flex min-h-14 items-start gap-3 p-4 text-sm">{inside}</div>}</li>;
        })}
        {!rows.length && <li className="p-6 text-center text-sm text-muted-foreground">Personne pour l&apos;instant.</li>}
      </ul>
      {rows.length > shown && <Button variant="outline" className="h-11 w-full md:h-10" onClick={() => setShown(shown + SHOWN)}>Afficher {Math.min(SHOWN, rows.length - shown)} de plus</Button>}
    </section>
  );
}
