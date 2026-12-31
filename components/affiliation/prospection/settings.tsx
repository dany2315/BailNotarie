"use client";

import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkReception, checkSenderDomain } from "@/lib/actions/prospection";
import { checkPhone, plugPhone, setPostMobile } from "@/lib/actions/telephony";
import { canSend, cleanEmail, patchProspection, useProspection } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { selectClass } from "./contact-form";
import { TestButton } from "./message-editor";
import { myPost, setMyPost } from "./call-sheet";
import { plural } from "./ui";

const MAX = 10_000;

export function Settings() {
  return <div className="max-w-3xl space-y-6"><Sending /><Receiving /><Telephone /><Signature /></div>;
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
        <div className="space-y-1.5"><Label htmlFor="g-mail">Adresse d&apos;envoi</Label><Input id="g-mail" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="david@votre-domaine.fr" /><p className="text-[13px] text-muted-foreground">Prenez un domaine à part de bailnotarie.fr, pour protéger les e-mails de vos clients.</p></div>
        <div className="space-y-1.5"><Label htmlFor="g-max">E-mails par jour, au maximum</Label><Input id="g-max" type="number" inputMode="numeric" min={1} max={MAX} value={max} onChange={(e) => setMax(e.target.value)} placeholder="30" /><p className="text-[13px] text-muted-foreground">Avec une adresse neuve, commencez par 20 à 30, puis augmentez chaque semaine. Les relances comptent aussi.</p></div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{error}</p>}
      {s.testSite && <p className="rounded-lg bg-muted p-3 text-sm">Site de test : les e-mails partent seulement vers l&apos;équipe, jamais vers un vrai professionnel.</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" className="h-11 md:h-10" disabled={!changed || busy}>{busy ? "Vérification…" : "Enregistrer"}</Button>{first && <TestButton draft={first} />}</div>
      {canSend(s) && <p className="text-sm text-muted-foreground">{plural(limit!, "e-mail")} par jour au maximum, à partir de 9 h. Rien ne part le week-end ni les jours fériés.</p>}
    </form>
  );
}

const STATES: Record<Awaited<ReturnType<typeof checkReception>>["state"], [string, (domain: string) => string]> = {
  active: ["Réception ouverte", () => "Chaque réponse arrive dans la Messagerie, et les relances de cette personne s'arrêtent."],
  adresse: ["Pas encore réglée", () => "Choisissez d'abord l'adresse d'envoi, juste au-dessus."],
  cle: ["Clé manquante", () => "Il manque la clé Resend « accès complet » (RESEND_INBOUND_API_KEY) dans Vercel. Elle sert à lire les réponses."],
  domaine: ["Domaine à ajouter", (d) => `Ajoutez ${d} dans Resend, avec la réception activée.`],
  attente: ["En attente du DNS", (d) => `Les lignes DNS de ${d} ne sont pas encore validées par Resend. Cela peut prendre quelques heures.`],
  webhook: ["À relier", () => "Dans Resend, le webhook de ce site doit aussi suivre l'événement « email.received »."],
  inconnu: ["Vérification impossible", () => "Resend ne répond pas. Réessayez dans un instant."],
};

/** Les réponses arrivent dans la Messagerie. Tant que ce n'est pas prêt, elles vont dans la boîte de l'adresse d'envoi. */
function Receiving() {
  const { sender, replyCopy } = useProspection();
  const [info, setInfo] = React.useState<Awaited<ReturnType<typeof checkReception>> | null>(null);
  const [checking, setChecking] = React.useState(true);
  const check = React.useCallback(async () => {
    setChecking(true);
    setInfo(await checkReception().catch(() => ({ state: "inconnu" as const, domain: "" })));
    setChecking(false);
  }, []);
  // L'adresse d'envoi vient de changer : son enregistrement passe d'abord.
  React.useEffect(() => { const t = setTimeout(() => void check(), 900); return () => clearTimeout(t); }, [check, sender.email]);
  const [copy, setCopy] = React.useState(replyCopy);
  React.useEffect(() => setCopy(replyCopy), [replyCopy]);
  const [error, setError] = React.useState("");
  const ok = info?.state === "active";
  return (
    <form noValidate className="space-y-5 rounded-xl border bg-card p-5" onSubmit={(e) => {
      e.preventDefault();
      const address = cleanEmail(copy);
      if (copy.trim() && !address) return setError("Cette adresse e-mail n'est pas complète.");
      setError("");
      patchProspection({ replyCopy: address });
      toast.success(address ? "Vous recevrez une copie de chaque réponse" : "Plus de copie par e-mail");
    }}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="font-semibold">Réception des réponses</h2><p role="status" className="mt-0.5 text-sm text-muted-foreground">{info ? STATES[info.state][1](info.domain) : "Vérification en cours…"}</p></div>
        {info && <span className={cn("inline-flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold", ok ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900")}>{ok && <CheckCircle2 className="size-3.5" />}{STATES[info.state][0]}</span>}
      </div>
      {info && !ok && <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" className="h-11 md:h-10" disabled={checking} onClick={() => void check()}>{checking ? "Vérification…" : "Vérifier à nouveau"}</Button>{!!sender.email && <p className="text-sm text-muted-foreground">En attendant, les réponses vont dans la boîte {sender.email}.</p>}</div>}
      <div className="space-y-1.5"><Label htmlFor="g-copie">Recevoir une copie par e-mail</Label>
        <div className="flex flex-col gap-2 sm:flex-row"><Input id="g-copie" type="email" inputMode="email" autoComplete="email" value={copy} onChange={(e) => setCopy(e.target.value)} placeholder="Votre adresse habituelle" className="min-w-0 flex-1" /><Button type="submit" variant="outline" className="h-11 md:h-10" disabled={copy.trim() === replyCopy}>Enregistrer</Button></div>
        <p className="text-[13px] text-muted-foreground">Facultatif. La cloche et votre téléphone vous préviennent déjà.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{error}</p>}
    </form>
  );
}

const PHONE: Record<Awaited<ReturnType<typeof checkPhone>>["state"], [string, string]> = {
  absent: ["Pas encore relié", "En attendant, « Appeler » ouvre le téléphone de votre appareil, avec votre propre numéro."],
  erreur: ["Vérification impossible", "Zadarma n'a pas accepté la demande."],
  relais: ["Relié par le vrai site", "Les appels de vos prospects d'essai arrivent ici. Ceux des vrais prospects restent sur le vrai site."],
  ailleurs: ["Relié à un autre site", "Zadarma prévient un seul site à la fois. Le brancher ici le débranche de l'autre."],
  a_brancher: ["À brancher", "Les clés sont bonnes. Il reste à dire à Zadarma de prévenir ce site à chaque appel."],
  branche: ["Relié", "« Appeler » fait sonner votre téléphone, puis appelle la personne avec le numéro BailNotarie. Chaque appel est noté dans la fiche, et un appel manqué vous prévient avec le nom."],
};
const STEPS = [
  "Créez un compte Zadarma au nom de votre société, puis prenez un numéro français en 01 ou en 09.",
  "Activez leur standard gratuit et créez un poste par personne : 100, 101, 102. Faites-les sonner ensemble quand on appelle votre numéro.",
  "Chaque personne installe l'application Zadarma avec son poste. Son iPhone sonne comme un vrai appel, avec le nom du prospect.",
  "Dans Zadarma, réglages puis API : copiez les deux clés dans Vercel, sous les noms ZADARMA_KEY et ZADARMA_SECRET. Redéployez, puis revenez ici.",
];

/** Le numéro BailNotarie : appeler depuis une fiche, et savoir qui rappelle. */
function Telephone() {
  const [info, setInfo] = React.useState<Awaited<ReturnType<typeof checkPhone>> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(async (action: typeof checkPhone) => {
    setBusy(true);
    const next = await action().catch(() => ({ state: "erreur" as const, error: "La connexion a coupé." }));
    setInfo(next);
    setBusy(false);
    return next;
  }, []);
  React.useEffect(() => { void run(checkPhone); }, [run]);
  const ok = info?.state === "branche" || info?.state === "relais";
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="font-semibold">Téléphone</h2><p role="status" className="mt-0.5 text-sm text-muted-foreground">{info ? PHONE[info.state][1] : "Vérification en cours…"}</p></div>
        {info && <span className={cn("inline-flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold", ok ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900")}>{ok && <CheckCircle2 className="size-3.5" />}{PHONE[info.state][0]}</span>}
      </div>
      {info?.state === "absent" && <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">{STEPS.map((x) => <li key={x}>{x}</li>)}</ol>}
      {info?.error && <p className="rounded-lg bg-muted p-3 text-sm">Réponse de Zadarma : {info.error}</p>}
      {(info?.number || info?.balance || info?.last) && <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">{info.number && <div><dt className="text-muted-foreground">Votre numéro</dt><dd className="font-semibold tabular-nums">{info.number}</dd></div>}{info.balance && <div><dt className="text-muted-foreground">Crédit restant</dt><dd className="font-semibold tabular-nums">{info.balance}</dd></div>}{info.last && <div><dt className="text-muted-foreground">Dernier appel passé</dt><dd className="font-semibold tabular-nums">{info.last.phone} : <span title={info.last.code}>{info.last.result}</span></dd></div>}</dl>}
      {!!info?.posts?.length && <Phones posts={info.posts} reload={() => void run(checkPhone)} />}
      {info && info.state !== "branche" && info.state !== "relais" && <Button type="button" variant="outline" className="h-11 md:h-10" disabled={busy} onClick={() => void (info.state === "a_brancher" || info.state === "ailleurs" ? run(plugPhone).then((next) => { if (next.state === "branche") toast.success("Le téléphone est relié"); }) : run(checkPhone))}>{busy ? "Un instant…" : info.state === "a_brancher" ? "Brancher" : info.state === "ailleurs" ? "Brancher sur ce site" : "Vérifier à nouveau"}</Button>}
    </section>
  );
}

/** Un numéro, plusieurs personnes : chaque poste sonne dans l'application Zadarma, ou sur un portable. */
function Phones({ posts, reload }: { posts: Array<{ id: string; mobile: string }>; reload: () => void }) {
  const [mine, setMine] = React.useState("");
  React.useEffect(() => setMine(myPost() ?? posts[0].id), [posts]);
  return (
    <div className="space-y-3 border-t pt-4">
      <div><h3 className="text-sm font-semibold">Les téléphones qui sonnent</h3><p className="text-sm text-muted-foreground">Avec l'application Zadarma, laissez la case vide : le nom s'affiche pendant la sonnerie, et recevoir est gratuit. Sans elle, écrivez un numéro de portable : il sonne aussi, et le nom arrive dans une alerte à côté. Ce transfert coûte environ 3 centimes la minute vers un portable français.</p></div>
      <ul className="space-y-3">{posts.map((x, i) => <PhoneRow key={x.id} post={x} n={i + 1} reload={reload} />)}</ul>
      {posts.length > 1 && <div className="max-w-xs space-y-1.5"><Label htmlFor="g-poste">Quand vous appelez depuis cet appareil</Label><select id="g-poste" className={selectClass} value={mine} onChange={(e) => { setMine(e.target.value); setMyPost(e.target.value); toast.success("C'est noté pour cet appareil"); }}>{posts.map((x, i) => <option key={x.id} value={x.id}>Le téléphone {i + 1} sonne{x.mobile ? ` (${x.mobile})` : ""}</option>)}</select></div>}
    </div>
  );
}
function PhoneRow({ post, n, reload }: { post: { id: string; mobile: string }; n: number; reload: () => void }) {
  const [value, setValue] = React.useState(post.mobile);
  React.useEffect(() => setValue(post.mobile), [post.mobile]);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await setPostMobile(post.id, value).catch(() => ({ success: false as const, error: "La connexion a coupé." }));
    setBusy(false);
    setError(result.success ? "" : result.error);
    if (result.success) { toast.success(value.trim() ? "Ce téléphone sonnera à chaque appel" : "Ce téléphone ne sonne plus"); reload(); }
  };
  return (
    <li><form noValidate onSubmit={(e) => void save(e)} className="space-y-1.5">
      <Label htmlFor={`g-tel-${post.id}`}>Téléphone {n} (poste {post.id})</Label>
      <div className="flex gap-2"><Input id={`g-tel-${post.id}`} type="tel" inputMode="tel" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Application Zadarma" className="min-w-0 flex-1 sm:max-w-xs" /><Button type="submit" variant="outline" className="h-11 md:h-10" disabled={busy || value.trim() === post.mobile}>{busy ? "Un instant…" : "Enregistrer"}</Button></div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </form></li>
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
