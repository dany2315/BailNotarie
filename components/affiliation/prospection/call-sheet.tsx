"use client";

import * as React from "react";
import { ChevronDown, Phone } from "lucide-react";
import { toast } from "sonner";
import { callNoted, calls, setCalls, useCalls } from "@/components/notifications/live-call";
import { CopyButton } from "@/components/pro/pro-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addDays, afterCallMail, asksWhenBack, backDays, CALL_RESULTS, callStep, canSend, contactName, displayName, fill, isCall, lastNote, logCall, longDate, underName, useProspection, workday, type CallResult, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { Script } from "./message-editor";
import { MeetingFields, type When } from "./meeting";
import { postRecap, RecapFields, recapAddress } from "./recap";
import { Sheet, SheetFooter, useKept } from "./sheet";
import { HOME } from "./ui";

/** Ce qui reste à faire après cette personne, quand on enchaîne sa journée. */
export type Queue = { left: number; next: () => void };

const POST_KEY = "bn-poste";
/** Le poste de cet appareil, quand l'équipe en a plusieurs. */
export const myPost = () => { try { return localStorage.getItem(POST_KEY) ?? undefined; } catch { return undefined; } };
export const setMyPost = (post: string) => { try { localStorage.setItem(POST_KEY, post); } catch { /* navigation privée : le poste par défaut sert */ } };

/** Appeler, partout le même : l'appel part, et la feuille s'ouvre pour noter. `dial` à faux : l'appel a déjà lieu. */
export function CallSheet({ p, open, dial = true, onClose, queue }: { p: Prospect; open: boolean; dial?: boolean; onClose: () => void; queue?: Queue }) {
  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={displayName(p)} description={[underName(p, false), p.telephone].filter(Boolean).join(", ")}>
      <CallBody key={p.id} p={p} dial={dial} close={onClose} queue={queue} />
    </Sheet>
  );
}

const CHOICE = "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-2 py-2 text-center text-[15px] font-semibold leading-tight transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";
const CHOSEN = "border-primary bg-primary/[0.09] text-primary";
const GREEN = "h-12 w-full gap-2 bg-green-700 text-base text-white hover:bg-green-800";
const startCall = async (id: string): Promise<{ success: true } | { success: false; error: string }> => (await fetch(`${HOME}/appeler`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, post: myPost() }) })).json();
/** Lance l'appel et montre la bannière. Rend l'erreur, s'il y en a une. */
async function launch(p: Prospect): Promise<string | null> {
  const at = Date.now();
  setCalls({ out: { id: p.id, at, name: displayName(p), company: p.societe, phone: p.telephone, href: `${HOME}/contacts/${p.id}`, ended: null }, big: true });
  const result = await startCall(p.id).catch(() => ({ success: false as const, error: "La connexion a coupé." }));
  if (result.success) return null;
  if (calls().out?.at === at) setCalls({ out: null });
  return result.error;
}

/** Notre téléphone sonne, puis la personne est appelée. Sans le numéro BailNotarie, c'est l'appareil qui compose. */
function Live({ p, dial, auto }: { p: Prospect; dial: boolean; auto: boolean }) {
  const { phone } = useProspection();
  const { out, in: received } = useCalls();
  const [error, setError] = React.useState<string | null>(null);
  const mine = out?.id === p.id ? out : null;
  const call = async () => { setError(null); setError(await launch(p)); };
  React.useEffect(() => {
    if (!dial || !phone) return;
    // Deux appuis rapprochés ne font pas sonner deux fois.
    const now = calls().out;
    if (auto && !(now?.id === p.id && Date.now() - now.at < 60_000)) void call();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Cette personne est au bout du fil : rien à lancer.
  if (received.some((c) => c.prospectId === p.id && c.answered && !c.ended)) return null;
  // La bannière dit où en est l'appel, et « Rappeler » vient sous les résultats.
  if (mine) return null;
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900"><span className="font-semibold">L&apos;appel n&apos;est pas parti.</span> {error}</p>}
      <div className="flex gap-2">
        {phone ? <Button type="button" className={GREEN} variant={dial ? "default" : "outline"} onClick={() => void call()}><Phone className="size-4" />{error ? "Réessayer" : "Appeler"}</Button>
          : <Button asChild className={GREEN}><a href={`tel:${p.telephone.replace(/\s/g, "")}`}><Phone className="size-4" />Appeler</a></Button>}
        <CopyButton text={p.telephone} label="Copier" done="Copié" className="h-12 shrink-0 rounded-md" />
      </div>
    </div>
  );
}

function CallBody({ p, dial, close, queue }: { p: Prospect; dial: boolean; close: () => void; queue?: Queue }) {
  const s = useProspection();
  const { out } = useCalls();
  const partner = p.status === "inscrit";
  const at = partner ? null : callStep(p.id, s);
  const after = at?.c.messages[at.step + 1];
  const script = at ? at.c.messages[at.step].body : partner ? "" : s.templates.find((t) => t.id === "appel1")?.body ?? "";
  const known = lastNote(p);
  const [result, setResult] = React.useState<CallResult | null>(null);
  const [note, setNote, forget] = useKept(`appel/${p.id}`, () => "");
  const [who, setWho, forgetWho] = useKept(`appel-qui/${p.id}`, () => "");
  // Le nom noté ne fait pas disparaître la case pendant l'appel.
  const [named] = React.useState(() => !!contactName(p));
  const [when, setWhen] = React.useState<When>({ day: workday(addDays(s.day, 1)), heure: "" });
  const [email, setEmail] = React.useState("");
  // Vide : pas de rappel. Rien n'est choisi d'avance.
  const [back, setBack] = React.useState<string | null>(null);
  const asks = result === "absent" && asksWhenBack(p, s);
  const [other, setOther] = React.useState(false);
  const address = recapAddress(p, email);
  const recap = result === "interesse" && !!address && canSend(s);
  const extra = React.useRef<HTMLDivElement>(null);
  const label = (k: CallResult, l: string) => (partner && k === "refus" ? "Personne pour l'instant" : l);
  const hint = !result ? "" : result === "absent"
    ? (asks ? "" : after ? (!isCall(after) && after.delay === 0 ? afterCallMail() : "La campagne continue toute seule.") : at ? "C'était la dernière étape : on s'arrête là." : p.status === "interesse" ? "Il revient dans la liste dans une semaine." : "La campagne continue toute seule.")
    : partner && result === "refus" ? "Il revient dans la liste dans un mois." : result === "interesse" || result === "rappeler" ? "" : `${CALL_RESULTS.find(([k]) => k === result)![2]}.`;
  const main = (partner ? ["absent", "envoi", "rappeler", "refus"] : ["absent", "interesse", "rappeler", "refus"]) as CallResult[];
  const choose = (k: CallResult) => { setResult(k); requestAnimationFrame(() => extra.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })); };
  const choice = (k: CallResult) => {
    const l = label(k, CALL_RESULTS.find(([x]) => x === k)![1]);
    return <label key={k} className={cn(CHOICE, result === k ? CHOSEN : "bg-card hover:bg-muted")}><input type="radio" name="resultat" className="sr-only" checked={result === k} onChange={() => choose(k)} />{l}</label>;
  };
  // La bannière de l'appel devient une petite barre dès qu'on écrit ici.
  React.useEffect(() => {
    setCalls({ noting: p.id, ...(dial ? {} : { big: false }) });
    return () => { if (calls().noting === p.id) setCalls({ noting: null, big: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);
  const shrink = () => { if (calls().big) setCalls({ big: false }); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || (asks && back === null)) return;
    const { mail } = logCall(p.id, result, note, result === "absent" ? { day: back ?? "", heure: "" } : when, who);
    callNoted(p.id);
    forget();
    forgetWho();
    if (result === "interesse" && recap) void postRecap(p, address);
    if (queue?.left) queue.next(); else { queue?.next(); close(); }
    toast.success(`${displayName(p)} : ${label(result, CALL_RESULTS.find(([k]) => k === result)![1]).toLowerCase()}`, { description: mail && canSend(s) ? (mail <= s.day ? afterCallMail() : `Prochain e-mail le ${longDate(mail)}.`) : undefined });
  };
  return (
    <form className="space-y-4" onSubmit={save} onClickCapture={shrink} onInputCapture={shrink}>
      {/* En enchaînant sa journée, on lit d'abord : l'appel attend un appui. */}
      <Live p={p} dial={dial} auto={!queue} />
      {known?.text && <div className="rounded-xl bg-amber-50 p-3 text-amber-950"><p className="text-[13px] font-semibold">À savoir</p><p className="line-clamp-4 whitespace-pre-line break-words text-[15px] leading-snug">{known.text}</p></div>}
      {partner ? <p className="rounded-xl border bg-card p-4 text-[15px] leading-relaxed">« Bonjour, votre compte est prêt. Avez-vous un propriétaire qui signe un bail ce mois-ci ? »</p>
        : script && <details className="group rounded-xl border bg-card"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-semibold [&::-webkit-details-marker]:hidden">Ce que vous pouvez dire<ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary><div className="border-t p-4"><Script text={fill(script, p, s)} /></div></details>}
      {!named && <div className="space-y-1.5"><Label htmlFor="a-qui">À qui avez-vous parlé ?<span className="font-normal text-muted-foreground"> Si vous le savez</span></Label><Input id="a-qui" autoComplete="off" maxLength={120} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Prénom, nom, ou les deux" className="h-11" /></div>}
      <div className="space-y-1.5"><Label htmlFor="a-note">Votre note</Label><Textarea id="a-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Écrivez pendant que vous parlez" /></div>
      <fieldset className="space-y-2"><legend className="mb-2 font-semibold">Qu&apos;est-ce que ça a donné ?</legend>
        <div className="grid grid-cols-2 gap-2">{main.map(choice)}</div>
        {other ? <div className="grid grid-cols-2 gap-2">{(["numero", "stop"] as const).map(choice)}</div>
          : <button type="button" onClick={() => setOther(true)} className="min-h-11 w-full text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Mauvais numéro, ou ne plus contacter</button>}
      </fieldset>
      {/* Sa place est gardée pendant l'appel : rien ne bouge sous le doigt au moment de raccrocher. */}
      {out?.id === p.id && <Button type="button" variant="outline" className={cn("h-11 w-full gap-2", !out.ended && "invisible")} onClick={() => void launch(p).then((error) => { if (error) toast.error("L'appel n'est pas parti", { description: error }); })}><Phone className="size-4" />Rappeler</Button>}
      <div ref={extra} className="scroll-mb-28 space-y-3">
        {result === "interesse" && <RecapFields p={p} email={email} onEmail={setEmail} />}
        {result === "rappeler" && <MeetingFields value={when} onChange={setWhen} />}
        {asks && <fieldset><legend className="mb-2 font-semibold">Quand le rappeler ?</legend>
          <div className="grid grid-cols-3 gap-2">{backDays(s.day, partner).map((d) => <label key={d.day} className={cn(CHOICE, back === d.day ? CHOSEN : "bg-card hover:bg-muted")}><input type="radio" name="rappel" className="sr-only" checked={back === d.day} onChange={() => setBack(d.day)} />{d.label}</label>)}</div>
        </fieldset>}
        <p aria-live="polite" className={cn("text-sm text-muted-foreground", !hint && "sr-only")}>{hint}</p>
      </div>
      <SheetFooter className="md:items-center"><Button type="submit" className="h-12 text-base md:flex-1" disabled={!result || (asks && back === null)}>{recap ? "Envoyer le récap" : result === "interesse" ? "Enregistrer sans e-mail" : "Enregistrer"}{queue?.left ? ", puis le suivant" : ""}</Button>{!!queue?.left && <Button type="button" variant="ghost" className="h-11" onClick={queue.next}>Passer, encore {queue.left} après</Button>}</SheetFooter>
    </form>
  );
}
