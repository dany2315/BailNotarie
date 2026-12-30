"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ChevronDown, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { contactName, displayName, eventAgo, getProspection, isBlocked, lastNote, loadRest, loadTexts, longDate, removeProspects, restoreProspection, setStatus, situation, underName, useProspection, useWholeList, type Do } from "@/lib/prospection/store";
import { ContactForm } from "./contact-form";
import { hasTalk } from "./conversation";
import { History } from "./history";
import { ACTIONS, ProspectActions, type Action } from "./prospect-actions";
import { RichText } from "./rich-text";
import { Waiting } from "./shell";
import { Confirm, Sheet } from "./sheet";
import { ActionBar, BackLink, HOME, keepPicked, StatusPill, talkHref, WITH_ACTIONS } from "./ui";

/* La fiche dit d'abord quoi faire, puis ce qu'il faut savoir. Le reste vient dessous. */

type Doing = Action | "modifier" | "supprimer" | "bloquer" | null;

export function ProspectFiche({ id }: { id: string }) {
  const s = useProspection();
  const whole = useWholeList();
  const router = useRouter();
  const p = s.prospects.find((x) => x.id === id);
  const [doing, setDoing] = React.useState<Doing>(null);
  const more = !!p?.history.some((e) => e.more);
  React.useEffect(() => { if (more) loadTexts([id]).catch(() => toast.error("Les messages complets ne se chargent pas")); }, [id, more]);
  // Ouvert depuis l'écran d'appel, parfois alors que la fiche est déjà affichée : il reste à écrire ce qui s'est dit.
  const toNote = useSearchParams().get("faire") === "appel";
  React.useEffect(() => {
    if (!toNote) return;
    setDoing("noter");
    window.history.replaceState(null, "", window.location.pathname);
  }, [toNote]);
  if (!p && whole === "charge") return <Waiting />;
  if (!p && whole === "erreur") return <div role="alert" className="space-y-3"><BackLink href={`${HOME}/contacts`}>Prospects</BackLink><p>Cette fiche ne se charge pas. Vérifiez votre connexion, puis réessayez.</p><Button className="h-11 md:h-10" onClick={() => void loadRest()}>Réessayer</Button></div>;
  if (!p) return <div className="space-y-3"><BackLink href={`${HOME}/contacts`}>Prospects</BackLink><p>Ce prospect n&apos;est plus dans la liste.</p></div>;

  const blocked = isBlocked(p, s) || !!p.optedOut;
  const partner = p.status === "inscrit";
  const now = situation(p, s);
  const known = lastNote(p);
  const reply = p.waiting ? p.history.find((e) => e.kind === "reponse") : null;
  const close = (v: boolean) => { if (!v) setDoing(null); };
  const act = (a: Do) => {
    if (a === "numero") return setDoing("modifier");
    if (a === "campagne") { keepPicked([p.id]); return router.push(`${HOME}/campagnes/nouvelle`); }
    if (a === "reprendre") { setStatus([p.id], "contacte"); return void toast.success("Prospect repris", { description: "Choisissez la suite." }); }
    setDoing(a);
  };
  const details = ([["Contact", contactName(p)], ["Métier", p.metier], ["E-mail", p.email], ["Téléphone", p.telephone], ["Ville", [p.code_postal, p.ville].filter(Boolean).join(" ")], ["Site", p.site], ["SIRET", p.siret], ["Trouvé via", [p.source, /^\d{4}-\d\d-\d\d$/.test(p.collecte_le) ? `le ${longDate(p.collecte_le)}` : p.collecte_le].filter(Boolean).join(", ")]] as const).filter(([, v]) => v);
  return (
    <div className={cn(WITH_ACTIONS, "md:mb-0 md:min-h-0 md:pb-16")}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <BackLink href={`${HOME}/contacts`}>Prospects</BackLink>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11" aria-label="Autres actions"><MoreHorizontal className="size-5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11 md:[&_[role=menuitem]]:min-h-9">
              <DropdownMenuItem onSelect={() => setDoing("modifier")}>Modifier les coordonnées</DropdownMenuItem>
              {!blocked && !partner && p.status !== "interesse" && <DropdownMenuItem onSelect={() => setDoing("interesse")}>Il est intéressé</DropdownMenuItem>}
              {!blocked && !now.actions.some((a) => a === "rappel" || a === "deplacer") && <DropdownMenuItem onSelect={() => setDoing("rappel")}>Fixer un rappel</DropdownMenuItem>}
              <DropdownMenuSeparator />
              {!blocked && !partner && <DropdownMenuItem onSelect={() => setDoing("bloquer")}>Ne plus contacter</DropdownMenuItem>}
              {p.status === "stop" && !p.optedOut && <DropdownMenuItem onSelect={() => act("reprendre")}>Autoriser à nouveau</DropdownMenuItem>}
              <DropdownMenuItem className="text-red-700 focus:text-red-800" onSelect={() => setDoing("supprimer")}>Supprimer la fiche</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5"><h1 className="min-w-0 break-words text-2xl font-bold leading-tight sm:text-3xl">{displayName(p)}</h1><StatusPill status={p.status} /></div>
        {underName(p) && <p className="text-sm text-muted-foreground sm:text-base">{underName(p)}</p>}
        {partner && p.proId && <Link href={`/interface/affiliation/${p.proId}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline md:min-h-9">Voir son compte partenaire<ArrowRight className="size-4" /></Link>}
      </div>

      <section aria-label="Maintenant" className={cn("rounded-2xl border p-4 sm:p-5", blocked ? "border-red-200 bg-red-50 text-red-950" : now.lead ? "border-primary/25 bg-primary/[0.05]" : "bg-card")}>
        <p className={cn("text-[13px] font-semibold", blocked ? "text-red-800" : now.lead ? "text-primary" : "text-muted-foreground")}>Maintenant</p>
        <h2 className="mt-0.5 break-words text-xl font-semibold leading-snug">{now.title}</h2>
        {now.why && <p className="mt-1 break-words text-[15px] leading-relaxed">{now.why}</p>}
        {reply && <div className="mt-3 rounded-xl bg-card p-3.5"><p className="text-[13px] text-muted-foreground">Reçu {eventAgo(reply, s.day)}</p><div className="mt-1 max-h-64 overflow-y-auto whitespace-pre-line break-words text-[15px] leading-relaxed"><RichText text={reply.text ?? "Il a envoyé une pièce jointe."} plain={reply.mail?.unsure} /></div></div>}
        <div className="mt-4 flex flex-wrap gap-2 max-md:hidden">{now.actions.map((a, i) => { const [label, Icon] = ACTIONS[a]; return <Button key={a} variant={i === 0 && now.lead ? "default" : "outline"} className="h-11 gap-2 px-4" onClick={() => act(a)}><Icon className="size-4" />{label}</Button>; })}</div>
      </section>

      {known?.text && <section aria-label="À savoir" className="rounded-2xl bg-amber-50 p-4 text-amber-950 sm:p-5"><p className="text-[13px] font-semibold">À savoir avant d&apos;appeler</p><p className="mt-0.5 whitespace-pre-line break-words text-[15px] leading-relaxed">{known.text}</p><p className="mt-1 text-[13px] text-amber-900">Noté {eventAgo(known, s.day)}</p></section>}

      <details className="group rounded-2xl border bg-card"><summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden sm:px-5"><span className="font-semibold">Coordonnées</span><span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground group-open:invisible">{p.telephone || p.email}</span><ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary>
        <div className="border-t px-4 py-3 text-sm sm:px-5"><dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5">{details.map(([l, v]) => <React.Fragment key={l}><dt className="text-muted-foreground">{l}</dt><dd className="break-words">{v}</dd></React.Fragment>)}</dl><Button variant="outline" className="mt-4 h-11 md:h-10" onClick={() => setDoing("modifier")}>Modifier</Button></div>
      </details>

      <section className="space-y-3 pb-4">
        <div className="flex min-h-11 items-center justify-between gap-3"><h2 className="text-lg font-semibold">Historique</h2>{hasTalk(p) && !now.actions.includes("repondre") && <Link href={talkHref(p.id)} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Voir la conversation</Link>}</div>
        <History p={p} />
      </section>

      <ActionBar className="md:hidden">{now.actions.map((a, i) => { const [label, Icon] = ACTIONS[a]; const lead = i === 0 && now.lead; return <Button key={a} variant={lead ? "default" : "outline"} className={cn("h-16 min-w-0 flex-col gap-1 whitespace-normal px-1 text-center text-[13px] leading-[1.1]", lead ? "flex-[1.4]" : "flex-1")} onClick={() => act(a)}><Icon className="size-[18px]" />{label}</Button>; })}</ActionBar>

      <ProspectActions p={p} action={doing === "modifier" || doing === "supprimer" || doing === "bloquer" ? null : doing} onClose={() => setDoing(null)} />
      <ContactForm open={doing === "modifier"} onOpenChange={close} prospect={p} />
      <Sheet open={doing === "bloquer"} onOpenChange={close} title={`Ne plus contacter ${displayName(p)} ?`} description="Plus aucun appel ni e-mail, même si la personne revient dans un import."><Confirm><Button variant="outline" onClick={() => setDoing(null)}>Annuler</Button><Button variant="destructive" onClick={() => { setStatus([p.id], "stop"); setDoing(null); toast.success("Cette personne ne sera plus contactée"); }}>Ne plus contacter</Button></Confirm></Sheet>
      <Sheet open={doing === "supprimer"} onOpenChange={close} title={`Supprimer ${displayName(p)} ?`} description={`Ses notes et son historique sont effacés.${blocked ? " Cette personne reste dans « Ne plus contacter »." : ""}`}><Confirm><Button variant="outline" onClick={() => setDoing(null)}>Annuler</Button><Button variant="destructive" onClick={() => { const before = getProspection(); removeProspects([p.id]); router.push(`${HOME}/contacts`); toast.success("Fiche supprimée", { duration: 10_000, action: { label: "Annuler", onClick: () => restoreProspection(before) } }); }}>Supprimer</Button></Confirm></Sheet>
    </div>
  );
}
