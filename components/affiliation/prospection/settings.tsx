"use client";

import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkSenderDomain } from "@/lib/actions/prospection";
import { canSend, cleanEmail, patchProspection, useProspection } from "@/lib/prospection/store";
import { TestButton } from "./message-editor";
import { plural } from "./ui";

const MAX = 10_000;

export function Settings() {
  return <div className="max-w-3xl space-y-6"><Sending /><Signature /></div>;
}

/** Sans adresse ni maximum, aucun e-mail ne part. */
function Sending() {
  const s = useProspection();
  const { sender, limit } = s;
  const [email, setEmail] = React.useState(sender.email);
  const [max, setMax] = React.useState(limit === null ? "" : String(limit));
  React.useEffect(() => setEmail(sender.email), [sender.email]);
  React.useEffect(() => setMax(limit === null ? "" : String(limit)), [limit]);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const first = s.templates.find((t) => t.id === "premier") ?? s.templates.find((t) => t.kind === "email");
  const count = Math.floor(Number(max));
  const changed = email.trim() !== sender.email || max !== (limit === null ? "" : String(limit));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = cleanEmail(email);
    if (email.trim() && !address) return setError("Cette adresse e-mail n'est pas complète.");
    if (max && !(count >= 1 && count <= MAX)) return setError(`Écrivez un nombre entre 1 et ${MAX.toLocaleString("fr-FR")}.`);
    setError("");
    if (address && address !== sender.email) {
      setBusy(true);
      const { ready } = await checkSenderDomain(address).catch(() => ({ ready: null }));
      setBusy(false);
      if (ready === false) return setError(`Le domaine ${address.split("@")[1]} n'est pas encore validé dans Resend. Validez-le d'abord, puis revenez ici.`);
      if (ready === null) toast.info("Le domaine n'a pas pu être vérifié", { description: "Envoyez-vous un test avant de lancer une campagne." });
    }
    patchProspection({ sender: { ...sender, email: address }, limit: max ? count : null });
    toast.success(address && max ? "L'envoi est ouvert" : "Réglages enregistrés");
  };
  return (
    <form noValidate className="space-y-5 rounded-xl border bg-card p-5" onSubmit={save}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="font-semibold">Envoi des e-mails</h2><p className="text-sm text-muted-foreground">Tant que ces deux cases sont vides, aucun e-mail ne part.</p></div>
        <span className={canSend(s) ? "inline-flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-md bg-green-100 px-2.5 text-xs font-semibold text-green-900" : "inline-flex h-7 w-fit shrink-0 items-center rounded-md bg-amber-100 px-2.5 text-xs font-semibold text-amber-900"}>{canSend(s) ? <><CheckCircle2 className="size-3.5" />Envoi ouvert</> : "Envoi fermé"}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="g-mail">Adresse d&apos;envoi</Label><Input id="g-mail" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="david@votre-domaine.fr" /><p className="text-[13px] text-muted-foreground">Prenez un domaine à part de bailnotarie.fr, pour protéger les e-mails de vos clients. Les réponses arrivent à cette adresse.</p></div>
        <div className="space-y-1.5"><Label htmlFor="g-max">E-mails par jour, au maximum</Label><Input id="g-max" type="number" inputMode="numeric" min={1} max={MAX} value={max} onChange={(e) => setMax(e.target.value)} placeholder="30" /><p className="text-[13px] text-muted-foreground">Avec une adresse neuve, commencez par 20 à 30, puis augmentez chaque semaine. Les relances comptent aussi.</p></div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{error}</p>}
      {s.testSite && <p className="rounded-lg bg-muted p-3 text-sm">Site de test : les e-mails partent seulement vers l&apos;équipe, jamais vers un vrai professionnel.</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" className="h-11 md:h-10" disabled={!changed || busy}>{busy ? "Vérification…" : "Enregistrer"}</Button>{first && <TestButton draft={first} />}</div>
      {canSend(s) && <p className="text-sm text-muted-foreground">{plural(limit!, "e-mail")} par jour au maximum, à partir de 9 h. Rien ne part le week-end ni les jours fériés.</p>}
    </form>
  );
}

function Signature() {
  const { sender } = useProspection();
  const [v, setV] = React.useState(sender);
  React.useEffect(() => setV(sender), [sender]);
  return (
    <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={(e) => { e.preventDefault(); if (!v.name.trim()) return; patchProspection({ sender: { ...sender, name: v.name.trim(), role: v.role.trim() } }); toast.success("Signature enregistrée"); }}>
      <div><h2 className="font-semibold">Qui écrit</h2><p className="text-sm text-muted-foreground">Ce nom signe chaque e-mail. La ligne qui dit d&apos;où vient l&apos;adresse et le lien de désinscription s&apos;ajoutent toujours : ils ne peuvent pas être retirés.</p></div>
      <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="q-nom">Votre nom</Label><Input id="q-nom" maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div><div className="space-y-1.5"><Label htmlFor="q-role">Votre rôle</Label><Input id="q-role" maxLength={120} value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} /></div></div>
      <Button type="submit" variant="outline" className="h-11 md:h-10" disabled={!v.name.trim() || (v.name === sender.name && v.role === sender.role)}>Enregistrer la signature</Button>
    </form>
  );
}
