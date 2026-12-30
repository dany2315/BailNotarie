"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addProspect, displayName, cleanEmail, cleanPhone, cleanSiret, editProspect, findSame, JOBS, knownPro, loadRest, useProspection, useWholeList, type Contact, type Job, type Prospect } from "@/lib/prospection/store";
import { Sheet, SheetFooter, useKept } from "./sheet";
import { ficheHref } from "./ui";

export const selectClass = "h-11 md:h-10 w-full rounded-md border border-input bg-background px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm";
const EMPTY: Contact = { societe: "", metier: "Agence immobilière", prenom: "", nom: "", email: "", telephone: "", site: "", ville: "", code_postal: "", siret: "", source: "", source_url: "", collecte_le: "" };
const SOURCES = ["Site de la société", "Annuaire public", "Donnée par la personne", "Rencontre", "Recommandation"];

/** Ajouter un prospect à la main, ou corriger ses coordonnées. */
export function ContactForm({ open, onOpenChange, prospect, onAdded }: { open: boolean; onOpenChange: (v: boolean) => void; prospect?: Prospect; onAdded?: (id: string) => void }) {
  return (
    <Sheet size="md" open={open} onOpenChange={onOpenChange} title={prospect ? "Modifier les coordonnées" : "Ajouter un prospect"} description="Une société ou une personne, avec un e-mail ou un téléphone. Le reste peut attendre.">
      <Form prospect={prospect} onAdded={onAdded} close={() => onOpenChange(false)} />
    </Sheet>
  );
}

function Form({ prospect, onAdded, close }: { prospect?: Prospect; onAdded?: (id: string) => void; close: () => void }) {
  const s = useProspection();
  const [v, setV, forget] = useKept<Contact>(`contact/${prospect?.id ?? "nouveau"}`, () => (prospect ? (Object.fromEntries(Object.keys(EMPTY).map((k) => [k, prospect[k as keyof Contact]])) as Contact) : { ...EMPTY, collecte_le: s.day }));
  const [notes, setNotes, forgetNotes] = useKept(`contact-note/${prospect?.id ?? "nouveau"}`, () => "");
  const cancel = () => { forget(); forgetNotes(); close(); };
  const [tried, setTried] = React.useState(false);
  const clean: Contact = { ...v, societe: v.societe.trim(), ville: v.ville.trim(), prenom: v.prenom.trim(), nom: v.nom.trim(), email: cleanEmail(v.email), telephone: cleanPhone(v.telephone), siret: cleanSiret(v.siret), source: v.source.trim() };
  const errors: Partial<Record<keyof Contact, string>> = {
    ...(!clean.societe && !clean.prenom && !clean.nom ? { societe: "Écrivez la société, ou le nom de la personne." } : {}),
    ...(v.email.trim() && !clean.email ? { email: "Cet e-mail n'est pas complet." } : {}),
    ...(v.telephone.trim() && !clean.telephone ? { telephone: "Il faut un numéro français à 10 chiffres." } : {}),
    ...(v.siret.trim() && !clean.siret ? { siret: "Un SIRET a 14 chiffres." } : {}),
    ...(!v.email.trim() && !v.telephone.trim() ? { email: "Ajoutez un e-mail ou un téléphone." } : {}),
    ...(!clean.source ? { source: "Dites d'où vient ce prospect : c'est écrit dans l'e-mail." } : {}),
  };
  const others = s.prospects.filter((p) => p.id !== prospect?.id);
  const twin = others.map((p) => ({ p, why: findSame(clean, p) })).find((x) => x.why);
  const blocked = !prospect && s.blocked.some((b) => findSame(clean, b));
  const pro = !prospect && clean.societe ? knownPro(clean, s) : undefined;
  // Un doublon se cherche dans toute la liste : tant qu'elle arrive, on n'enregistre pas.
  const whole = useWholeList();
  const stop = blocked || !!twin || !!pro || whole !== "pret";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length || stop) return;
    if (prospect) editProspect(prospect.id, clean, { kind: "note", title: "Coordonnées modifiées" });
    else onAdded?.(addProspect(clean, notes.trim()));
    cancel();
  };
  const field = (key: keyof Contact, label: string, props: React.ComponentProps<typeof Input> = {}, wide = false) => (
    <div className={wide ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
      <Label htmlFor={`c-${key}`}>{label}</Label>
      <Input id={`c-${key}`} autoComplete="off" value={v[key]} aria-invalid={tried && !!errors[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...props} />
      {tried && errors[key] && <p role="alert" className="text-[13px] font-medium text-red-700">{errors[key]}</p>}
    </div>
  );
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field("societe", "Société", {}, true)}
        <div className="space-y-1.5"><Label htmlFor="c-metier">Métier</Label><select id="c-metier" className={selectClass} value={v.metier} onChange={(e) => setV({ ...v, metier: e.target.value as Job })}>{JOBS.map((j) => <option key={j}>{j}</option>)}</select></div>
        {field("ville", "Ville")}
        {field("prenom", "Prénom")}
        {field("nom", "Nom")}
        {field("email", "E-mail", { type: "email", inputMode: "email" })}
        {field("telephone", "Téléphone", { type: "tel", inputMode: "tel" })}
        {field("site", "Site", { inputMode: "url" })}
        {field("siret", "SIRET", { inputMode: "numeric" })}
        {field("source", "D'où vient ce prospect ?", { list: "c-sources", placeholder: "Site de la société" }, true)}
        <datalist id="c-sources">{SOURCES.map((x) => <option key={x} value={x} />)}</datalist>
        {!prospect && <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="c-notes">Note</Label><Textarea id="c-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>}
      </div>
      {blocked ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">Cette personne est dans « Ne plus contacter ». Elle ne peut pas être ajoutée.</p>
        : twin ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Déjà dans la liste ({twin.why}) : <Link className="font-semibold underline" href={ficheHref(twin.p.id)}>{displayName(twin.p)}</Link></p>
        : pro ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Déjà partenaire : <Link className="font-semibold underline" href={`/interface/affiliation/${pro.id}`}>{pro.company}</Link></p>
        : whole === "erreur" ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">La liste n&apos;a pas pu être lue en entier, pour vérifier les doublons.<Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => void loadRest()}>Réessayer</Button></div>
        : whole === "charge" ? <p role="status" className="text-sm text-muted-foreground">Vérification des doublons…</p> : null}
      <SheetFooter className="max-md:flex-col-reverse"><Button type="button" variant="outline" onClick={cancel}>Annuler</Button><Button type="submit" disabled={stop}>{prospect ? "Enregistrer" : "Ajouter le prospect"}</Button></SheetFooter>
    </form>
  );
}
