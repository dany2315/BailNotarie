"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUp, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useProspection, weekDate } from "@/lib/prospection/store";
import { Campaigns } from "./campaigns";
import { ContactForm } from "./contact-form";
import { ImportFlow } from "./import-flow";
import { ProspectList } from "./prospect-list";
import { Messages } from "./replies";
import { SendFlow } from "./send-flow";
import { Settings } from "./settings";
import { Templates } from "./templates";
import { Today } from "./today";
import { BackLink, campaignHref, ficheHref, HOME, keepPicked, readPicked, SettingsMenu, type View } from "./ui";

export function ProspectionPage({ view }: { view: View }) {
  const router = useRouter();
  const go = (path: string) => router.push(`${HOME}${path}`);
  const write = (ids: string[] | null) => { keepPicked(ids); go("/campagnes/nouvelle"); };
  // Lu après l'affichage : le serveur ne connaît pas ce choix.
  const [picked, setPicked] = React.useState<string[] | null | undefined>(undefined);
  const [draftId, setDraftId] = React.useState<string | null>(null);
  React.useEffect(() => { setDraftId(new URLSearchParams(window.location.search).get("brouillon")); setPicked(readPicked()); }, []);

  if (view === "importer") return <ImportFlow onBack={() => go("/contacts")} onDone={() => go("/contacts")} />;
  if (view === "nouvelle") return picked === undefined ? null : <SendFlow draftId={draftId} initial={picked} onBack={() => go("/campagnes")} onSent={(id) => router.replace(campaignHref(id))} />;
  return (
    <div className={view === "messagerie" ? "space-y-4" : "space-y-5 pb-16"}>
      <Header view={view} onWrite={() => write(null)} />
      {view === "aujourdhui" && <Today />}
      {view === "messagerie" && <React.Suspense fallback={null}><Messages /></React.Suspense>}
      {view === "contacts" && <ProspectList onWrite={write} onImport={() => go("/importer")} />}
      {view === "campagnes" && <Campaigns onWrite={() => write(null)} />}
      {view === "modeles" && <Templates />}
      {view === "reglages" && <Settings />}
    </div>
  );
}

const TITLES: Partial<Record<View, string>> = { messagerie: "Messagerie", contacts: "Prospects", campagnes: "Campagnes", modeles: "Modèles", reglages: "Réglages" };
const UNDER: Partial<Record<View, string>> = { modeles: "Vos messages prêts à envoyer.", reglages: "D'où partent vos e-mails, combien par jour, et votre téléphone." };

function Header({ view, onWrite }: { view: View; onWrite: () => void }) {
  const s = useProspection();
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const title = view === "aujourdhui" ? weekDate(s.day).replace(/^./, (c) => c.toUpperCase()) : TITLES[view];
  return (
    <div>
      {UNDER[view] && <BackLink>Prospection</BackLink>}
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-bold sm:text-3xl">{title}</h1>
        <div className="flex shrink-0 items-center gap-1">
        {view === "contacts" && s.prospects.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button className="h-11 shrink-0 gap-2 md:h-10"><Plus className="size-4" />Ajouter</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11"><DropdownMenuItem onSelect={() => setAdding(true)}><UserPlus className="size-4" />Un prospect</DropdownMenuItem><DropdownMenuItem asChild><Link href={`${HOME}/importer`}><FileUp className="size-4" />Un fichier</Link></DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>}
        {view === "campagnes" && s.campaigns.length + s.drafts.length > 0 && <Button className="h-11 shrink-0 gap-2 md:h-10" onClick={onWrite}><Plus className="size-4" />Créer<span className="-ml-1 max-sm:sr-only">une campagne</span></Button>}
        {!UNDER[view] && <SettingsMenu />}
        </div>
      </div>
      {UNDER[view] && <p className="text-sm text-muted-foreground sm:text-base">{UNDER[view]}</p>}
      <ContactForm open={adding} onOpenChange={setAdding} onAdded={(id) => { toast.success("Prospect ajouté"); router.push(ficheHref(id)); }} />
    </div>
  );
}
