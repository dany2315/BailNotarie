"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useProspection, weekDate } from "@/lib/prospection/store";
import { Campaigns } from "./campaigns";
import { ContactForm } from "./contact-form";
import { ImportFlow } from "./import-flow";
import { ProspectList } from "./prospect-list";
import { Replies } from "./replies";
import { SendFlow } from "./send-flow";
import { Settings } from "./settings";
import { Templates } from "./templates";
import { Today } from "./today";
import { campaignHref, ficheHref, HOME, plural, type View } from "./ui";

/** Les personnes choisies dans une page, reprises par la page « Nouvelle campagne ». */
const PICKED = "prospection-choix";
const readPicked = (): string[] | null => { try { return JSON.parse(window.sessionStorage.getItem(PICKED) ?? "null"); } catch { return null; } };

export function ProspectionPage({ view }: { view: View }) {
  const router = useRouter();
  const go = (path: string) => router.push(`${HOME}${path}`);
  const write = (ids: string[] | null) => { try { window.sessionStorage.setItem(PICKED, JSON.stringify(ids)); } catch {} go("/campagnes/nouvelle"); };
  // Lu après l'affichage : le serveur ne connaît pas ce choix.
  const [picked, setPicked] = React.useState<string[] | null | undefined>(undefined);
  const [draftId, setDraftId] = React.useState<string | null>(null);
  React.useEffect(() => { setDraftId(new URLSearchParams(window.location.search).get("brouillon")); setPicked(readPicked()); }, []);

  if (view === "importer") return <ImportFlow onBack={() => go("/contacts")} onDone={() => go("/contacts")} />;
  if (view === "nouvelle") return picked === undefined ? null : <SendFlow draftId={draftId} initial={picked} onBack={() => go("/campagnes")} onSent={(id) => router.replace(campaignHref(id))} />;
  return (
    <div className="space-y-6 pb-16">
      <Header view={view} onWrite={() => write(null)} />
      {view === "aujourdhui" && <Today onWrite={write} />}
      {view === "reponses" && <React.Suspense fallback={null}><Replies /></React.Suspense>}
      {view === "contacts" && <><Counters /><ProspectList onWrite={write} onImport={() => go("/importer")} /></>}
      {view === "campagnes" && <Campaigns onWrite={() => write(null)} />}
      {view === "modeles" && <Templates />}
      {view === "reglages" && <Settings />}
    </div>
  );
}

function Header({ view, onWrite }: { view: View; onWrite: () => void }) {
  const s = useProspection();
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const titles: Partial<Record<View, [string, string]>> = {
    aujourdhui: ["À faire aujourd'hui", weekDate(s.day).replace(/^./, (c) => c.toUpperCase())],
    reponses: ["Réponses", "Ce que les professionnels vous écrivent."],
    contacts: ["Contacts", "Les professionnels à qui proposer le programme."],
    campagnes: ["Campagnes", "Vos e-mails à plusieurs personnes, avec leurs relances."],
    modeles: ["Modèles", "Vos messages prêts à envoyer."],
    reglages: ["Réglages", "D'où partent vos e-mails, combien par jour, et où arrivent les réponses."],
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div><h1 className="text-2xl font-bold sm:text-3xl">{titles[view]?.[0]}</h1><p className="mt-1 text-sm text-muted-foreground sm:text-base">{titles[view]?.[1]}</p></div>
        {view === "contacts" && <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button className="h-11 md:h-10 gap-2 max-sm:col-span-2 sm:order-3" onClick={onWrite}><Mail className="size-4" />Créer une campagne</Button>
          <Button asChild variant="outline" className="h-11 md:h-10"><Link href={`${HOME}/importer`}><Upload className="mr-2 size-4" />Importer</Link></Button>
          <Button variant="outline" className="h-11 md:h-10 gap-2" onClick={() => setAdding(true)}><Plus className="size-4" />Ajouter</Button>
        </div>}
        {view === "campagnes" && s.campaigns.length + s.drafts.length > 0 && <Button className="h-11 md:h-10 gap-2" onClick={onWrite}><Plus className="size-4" />Créer une campagne</Button>}
      </div>
      <ContactForm open={adding} onOpenChange={setAdding} onAdded={(id) => { toast.success("Contact ajouté"); router.push(ficheHref(id)); }} />
    </div>
  );
}

function Counters() {
  const { prospects } = useProspection();
  const count = (status: string) => prospects.filter((p) => p.status === status).length;
  return (
    <dl aria-label={plural(prospects.length, "contact")} className="grid grid-cols-4 divide-x overflow-hidden rounded-xl border bg-card">
      {([["À contacter", "a_contacter"], ["Contactés", "contacte"], ["Intéressés", "interesse"], ["Inscrits", "inscrit"]] as const).map(([label, status]) => (
        <div key={status} className="flex min-w-0 flex-col-reverse justify-end gap-0.5 px-2.5 py-3 sm:p-4"><dt className="text-[13px] tracking-tight text-muted-foreground sm:text-sm sm:tracking-normal">{label}</dt><dd className="text-xl font-semibold tabular-nums sm:text-2xl">{count(status)}</dd></div>
      ))}
    </dl>
  );
}
