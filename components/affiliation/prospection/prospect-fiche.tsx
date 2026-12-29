"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bot, Eye, FileInput, Mail, MessageCircle, MessageSquareReply, Pencil, Phone, PhoneCall, StickyNote, Tag, UserCheck, UserX, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { addDays, addNote, autoNext, contactName, editProspect, isBlocked, isCall, isMobile, loadTexts, longDate, meetingDate, prospectReplies, relativeDay, removeProspects, setStatus, stepName, STATUS_LABELS, STATUSES, useProspection, workday, type EventKind, type ProspectStatus, getProspection, restoreProspection } from "@/lib/prospection/store";
import { ContactForm, selectClass } from "./contact-form";
import { MeetingSheet } from "./meeting";
import { hasReply } from "./conversation";
import { ProspectActions } from "./prospect-actions";
import { Confirm, Sheet, SheetFooter, useKept } from "./sheet";
import { BackLink, HOME, StatusPill, talkHref } from "./ui";
import { RichText, Signature } from "./rich-text";

const ICONS: Record<EventKind, LucideIcon> = { import: FileInput, email: Mail, whatsapp: MessageCircle, appel: Phone, note: StickyNote, statut: Tag, reponse: MessageSquareReply, ouvert: Eye, stop: UserX, inscrit: UserCheck, absence: Bot, ligne: PhoneCall };
type Doing = "email" | "whatsapp" | "appel" | "modifier" | "supprimer" | "reponse" | "rappel" | null;

export function ProspectFiche({ id }: { id: string }) {
  const s = useProspection();
  const router = useRouter();
  const p = s.prospects.find((x) => x.id === id);
  const [doing, setDoing] = React.useState<Doing>(null);
  const [note, setNote] = React.useState("");
  const more = !!p?.history.some((e) => e.more);
  React.useEffect(() => { if (more) loadTexts([id]).catch(() => toast.error("Les messages complets ne se chargent pas")); }, [id, more]);
  // Ouvert depuis « Aujourd'hui » : l'action demandée s'affiche tout de suite.
  React.useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("faire");
    if (asked !== "email" && asked !== "whatsapp" && asked !== "appel") return;
    setDoing(asked);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (!p) return <div className="space-y-3"><BackLink href={`${HOME}/contacts`}>Contacts</BackLink><p>Ce contact n&apos;est plus dans la liste.</p></div>;

  const blocked = isBlocked(p, s);
  const registered = p.status === "inscrit";
  const auto = autoNext(p.id, s);
  const reply = p.waiting ? p.history.find((e) => e.kind === "reponse") : null;
  const change = (status: ProspectStatus) => { setStatus([p.id], status); toast.success(`Statut : ${STATUS_LABELS[status]}`); };
  const close = (v: boolean) => { if (!v) setDoing(null); };

  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-2">
        <BackLink href={`${HOME}/contacts`}>Contacts</BackLink>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2.5"><h1 className="break-words text-2xl font-bold sm:text-3xl">{p.societe}</h1><StatusPill status={p.status} /></div><p className="mt-1 text-sm text-muted-foreground sm:text-base">{[contactName(p), p.metier, p.ville].filter(Boolean).join(", ")}</p></div>
          {registered ? (p.proId && <Button asChild className="h-11"><Link href={`/interface/affiliation/${p.proId}`}>Ouvrir sa fiche pro<ArrowRight className="ml-2 size-4" /></Link></Button>) : (
            <div className="grid grid-cols-3 gap-2 lg:flex">
              <Button className="h-11 gap-2 px-3" disabled={blocked || !p.email} onClick={() => setDoing("email")}><Mail className="size-4" />E-mail</Button>
              <Button variant="outline" className="h-11 gap-2 px-3" disabled={blocked || !isMobile(p.telephone)} onClick={() => setDoing("whatsapp")}><MessageCircle className="size-4" />WhatsApp</Button>
              <Button variant="outline" className="h-11 gap-2 px-3" disabled={blocked || !p.telephone} onClick={() => setDoing("appel")}><Phone className="size-4" />Appeler</Button>
            </div>
          )}
        </div>
        {!registered && !blocked && <p className="text-sm text-muted-foreground">{[!p.email && "Pas d'e-mail.", !p.telephone ? "Pas de téléphone." : !isMobile(p.telephone) && "WhatsApp demande un mobile (06 ou 07)."].filter(Boolean).join(" ")}</p>}
      </div>

      {blocked && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><p className="font-semibold">Ne plus contacter</p><p className="mt-0.5">{p.optedOut ? "Cette personne s'est désinscrite. Personne ne peut annuler ce choix à sa place." : "Aucun message ne peut partir. Un import ne la remettra pas dans la liste."}</p></div>}
      {reply && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="font-semibold text-amber-950">{contactName(p) || p.societe} a répondu {relativeDay(reply.at, s.day)}</p>
          <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-900"><RichText text={reply.text ?? ""} plain={reply.mail?.unsure} /></p>
          {reply.mail && <Signature mail={reply.mail} />}
          <div className="flex flex-wrap gap-2"><Button asChild className="h-11 md:h-10"><Link href={talkHref(p.id)}>Répondre</Link></Button><Button variant="outline" className="h-11 md:h-10" onClick={() => change("interesse")}>Marquer intéressé</Button><Button variant="outline" className="h-11 md:h-10" onClick={() => change("pas_interesse")}>Marquer pas intéressé</Button></div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Suivi</h2>
          <div className="space-y-1.5"><Label htmlFor="f-statut">Statut</Label>
            {registered || p.optedOut ? <p className="text-sm">{registered ? "Inscrit. Ce statut se met tout seul." : "Ne plus contacter, à sa demande."}</p> : <select id="f-statut" className={selectClass} value={p.status} onChange={(e) => (e.target.value === "a_rappeler" ? setDoing("rappel") : change(e.target.value as ProspectStatus))}>{STATUSES.filter((x) => x !== "inscrit").map((x) => <option key={x} value={x}>{STATUS_LABELS[x]}</option>)}</select>}
          </div>
          {p.status === "a_rappeler" && p.relance ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-violet-50 p-3 text-violet-950"><div><p className="text-[13px]">Rendez-vous téléphonique</p><p className="font-semibold first-letter:uppercase">{meetingDate(p.relance, p.heure, s.day)}</p></div><Button variant="outline" className="h-11 bg-background text-foreground md:h-10" onClick={() => setDoing("rappel")}>Déplacer</Button></div>
          : !registered && !blocked && <div className="space-y-1.5"><Label htmlFor="f-relance">Prochaine relance</Label>
            <div className="flex gap-2"><Input id="f-relance" type="date" min={s.day} value={p.relance ?? ""} onChange={(e) => editProspect(p.id, { relance: e.target.value || null })} className="h-11 md:h-10 min-w-0 flex-1" />{p.relance && <Button variant="ghost" className="h-11 md:h-10" onClick={() => editProspect(p.id, { relance: null })}>Retirer</Button>}</div>
            <div className="flex flex-wrap gap-2 pt-1">{([["Demain", 1], ["Dans 3 jours", 3], ["Dans une semaine", 7]] as const).map(([l, n]) => <button key={l} type="button" onClick={() => editProspect(p.id, { relance: workday(addDays(s.day, n)) })} className="min-h-11 md:min-h-9 rounded-full border px-3 text-[13px] font-medium hover:bg-muted">{l}</button>)}</div>
            <Button variant="outline" className="mt-1 h-11 gap-2 md:h-10" onClick={() => setDoing("rappel")}><Phone className="size-4" />Fixer un rendez-vous téléphonique</Button>
          </div>}
          {auto && <p className="rounded-lg bg-muted p-3 text-sm">{stepName(auto.campaign.messages, auto.step)} : {auto.campaign.status === "pause" ? "à la reprise de la campagne" : isCall(auto.campaign.messages[auto.step]) ? `à passer le ${longDate(auto.date)}` : `départ automatique le ${longDate(auto.date)}`}. Une réponse, une inscription ou un refus l&apos;annule.</p>}
        </div>
        <div className="rounded-xl border bg-card p-5 text-sm">
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Coordonnées</h2><Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setDoing("modifier")}><Pencil className="size-3.5" />Modifier</Button></div>
          <dl className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5">
            {([["Contact", contactName(p)], ["E-mail", p.email], ["Téléphone", p.telephone], ["Ville", [p.code_postal, p.ville].filter(Boolean).join(" ")], ["Site", p.site], ["SIRET", p.siret], ["Trouvé via", [p.source, /^\d{4}-\d\d-\d\d$/.test(p.collecte_le) ? `le ${longDate(p.collecte_le)}` : p.collecte_le].filter(Boolean).join(", ")]] as const).map(([l, v]) => <React.Fragment key={l}><dt className="text-muted-foreground">{l}</dt><dd className={cn("break-words", !v && "text-muted-foreground")}>{v || "Manquant"}</dd></React.Fragment>)}
          </dl>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Notes et historique</h2><div className="flex flex-wrap gap-2">{hasReply(p) && <Button asChild variant="outline" className="h-11 md:h-10"><Link href={talkHref(p.id)}><MessageCircle className="mr-2 size-4" />Voir la conversation</Link></Button>}{!registered && !p.optedOut && <Button variant="outline" className="h-11 gap-2 md:h-10" onClick={() => setDoing("reponse")}><MessageSquareReply className="size-4" />Il a répondu ailleurs</Button>}</div></div>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; addNote(p.id, note.trim()); setNote(""); toast.success("Note ajoutée"); }}>
          <Label htmlFor="f-note" className="sr-only">Nouvelle note</Label>
          <Textarea id="f-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Écrire une note" />
          <Button type="submit" variant="outline" className="h-11 md:h-10" disabled={!note.trim()}>Ajouter la note</Button>
        </form>
        <ol className="divide-y rounded-xl border bg-card">
          {p.history.map((e) => {
            const Icon = ICONS[e.kind];
            const long = (e.kind === "email" || e.kind === "whatsapp") && !!e.text;
            return (
              <li key={e.id} className="flex gap-3 p-4">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:gap-4"><p className="break-words font-medium">{e.title}</p><time dateTime={e.at} className="shrink-0 text-muted-foreground">{longDate(e.at)}</time></div>
                  {long ? <details className="mt-1"><summary className="inline-flex min-h-8 cursor-pointer items-center font-medium text-primary">Lire le message</summary><p className="mt-1 whitespace-pre-line break-words text-muted-foreground">{e.text}</p></details> : e.more ? <p className="mt-1 text-muted-foreground">Chargement du message…</p> : e.text && <p className="mt-0.5 whitespace-pre-line break-words text-muted-foreground">{e.text}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <Button variant="ghost" className="-ml-3 h-11 text-red-700 hover:text-red-800" onClick={() => setDoing("supprimer")}>Supprimer cette fiche</Button>

      <ProspectActions p={p} action={doing === "email" || doing === "whatsapp" || doing === "appel" ? doing : null} onClose={() => setDoing(null)} />
      <Sheet open={doing === "reponse"} onOpenChange={close} title="Il a répondu ailleurs" description="Par WhatsApp, SMS ou une autre messagerie. Collez sa réponse : les relances automatiques s'arrêtent."><ReplyForm id={p.id} close={() => { setDoing(null); window.scrollTo({ top: 0 }); }} /></Sheet>
      <MeetingSheet p={p} open={doing === "rappel"} onClose={() => setDoing(null)} />
      <ContactForm open={doing === "modifier"} onOpenChange={close} prospect={p} />
      <Sheet open={doing === "supprimer"} onOpenChange={close} title={`Supprimer ${p.societe} ?`} description={`Ses notes et son historique sont effacés.${blocked ? " Cette personne reste dans « Ne plus contacter »." : ""}`}><Confirm><Button variant="outline" onClick={() => setDoing(null)}>Annuler</Button><Button variant="destructive" onClick={() => { const before = getProspection(); removeProspects([p.id]); router.push(`${HOME}/contacts`); toast.success("Fiche supprimée", { duration: 10_000, action: { label: "Annuler", onClick: () => restoreProspection(before) } }); }}>Supprimer</Button></Confirm></Sheet>
    </div>
  );
}

/** Les réponses par e-mail arrivent toutes seules. Les autres se recopient ici, pour garder le fil. */
function ReplyForm({ id, close }: { id: string; close: () => void }) {
  const [text, setText, forget] = useKept(`reponse/${id}`, () => "");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); prospectReplies(id, text.trim() || "Il a répondu."); forget(); close(); toast.success("Réponse notée", { description: "Plus aucune relance automatique ne part." }); }}>
      <div className="space-y-1.5"><Label htmlFor="r-texte">Sa réponse</Label><Textarea id="r-texte" rows={6} maxLength={15000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Collez son message ici" /></div>
      <SheetFooter><Button type="submit" className="h-11 md:h-10">Enregistrer la réponse</Button></SheetFooter>
    </form>
  );
}
