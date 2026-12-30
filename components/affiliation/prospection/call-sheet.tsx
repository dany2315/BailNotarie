"use client";

import * as React from "react";
import { ChevronDown, Phone } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/pro/pro-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addDays, afterCallMail, CALL_RESULTS, callStep, canSend, contactName, displayName, eventTime, fill, isCall, lastNote, logCall, longDate, underName, useProspection, workday, type CallResult, type Prospect } from "@/lib/prospection/store";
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

const GREEN = "h-12 w-full gap-2 bg-green-700 text-base text-white hover:bg-green-800";
const startCall = async (id: string): Promise<{ success: true } | { success: false; error: string }> => (await fetch(`${HOME}/appeler`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, post: myPost() }) })).json();
/** Le dernier appel lancé : deux appuis rapprochés ne font pas sonner deux fois. */
let last = { id: "", at: 0 };

/** Où en est l'appel lancé à `at`. La fin vient de Zadarma ; sans nouvelle, on ne prétend pas que l'appel dure encore. */
function useCallEnd(id: string, at: number | null) {
  const [ringing, setRinging] = React.useState(true);
  const [ended, setEnded] = React.useState<string | null>(null);
  React.useEffect(() => {
    setRinging(true);
    setEnded(null);
    if (!at) return;
    let done = false;
    const ask = async () => {
      if (done || document.visibilityState !== "visible") return;
      // L'heure du serveur peut avoir quelques secondes d'écart avec celle de l'appareil.
      const { ended: title } = await fetch(`${HOME}/appeler?${new URLSearchParams({ id, depuis: String(at - 5_000) })}`).then((r) => r.json()).catch(() => ({ ended: null }));
      if (done || !title) return;
      done = true;
      setEnded(title);
    };
    const later = setTimeout(() => setRinging(false), Math.max(0, at + 45_000 - Date.now()));
    const every = setInterval(() => void ask(), 5_000);
    const onShow = () => void ask();
    document.addEventListener("visibilitychange", onShow);
    return () => { done = true; clearTimeout(later); clearInterval(every); document.removeEventListener("visibilitychange", onShow); };
  }, [id, at]);
  return { ringing, ended };
}

/** Notre téléphone sonne, puis la personne est appelée. Sans le numéro BailNotarie, c'est l'appareil qui compose. */
function Live({ p, dial, auto }: { p: Prospect; dial: boolean; auto: boolean }) {
  const { phone } = useProspection();
  const [state, setState] = React.useState<{ at: number } | { error: string } | null>(null);
  const call = async () => {
    const at = Date.now();
    last = { id: p.id, at };
    setState({ at });
    const result = await startCall(p.id).catch(() => ({ success: false as const, error: "La connexion a coupé." }));
    if (result.success) return;
    last = { id: "", at: 0 };
    setState({ error: result.error });
  };
  React.useEffect(() => {
    if (!dial || !phone) return;
    if (last.id === p.id && Date.now() - last.at < 60_000) setState({ at: last.at });
    else if (auto) void call();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const at = state && "at" in state ? state.at : null;
  const { ringing, ended } = useCallEnd(p.id, at);
  if (at) {
    const live = ringing && !ended;
    return (
      <div role="status" className={cn("flex items-center gap-3 rounded-xl p-4", live ? "bg-green-50 text-green-950" : "bg-muted")}>
        {live && <span aria-hidden className="size-3 shrink-0 rounded-full bg-green-600 motion-safe:animate-pulse" />}
        <div className="min-w-0 flex-1"><p className="font-semibold">{ended ? ended.replace("Appel passé", "Appel terminé") : live ? `Vous appelez ${displayName(p)}` : `Appel lancé à ${eventTime({ at: "", time: new Date(at).toISOString() })}`}</p><p className="text-sm">{live ? `${p.telephone}. Votre téléphone sonne : décrochez et restez en ligne pendant que ça sonne chez cette personne.` : "Choisissez le résultat plus bas : l'appel compte une fois enregistré."}</p></div>
        {!live && <Button type="button" variant="outline" className="h-11 shrink-0 bg-background" onClick={() => void call()}>Rappeler</Button>}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {state && "error" in state && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900"><span className="font-semibold">L&apos;appel n&apos;est pas parti.</span> {state.error}</p>}
      <div className="flex gap-2">
        {phone ? <Button type="button" className={GREEN} variant={dial ? "default" : "outline"} onClick={() => void call()}><Phone className="size-4" />{state ? "Réessayer" : "Appeler"}</Button>
          : <Button asChild className={GREEN}><a href={`tel:${p.telephone.replace(/\s/g, "")}`}><Phone className="size-4" />Appeler</a></Button>}
        <CopyButton text={p.telephone} label="Copier" done="Copié" className="h-12 shrink-0 rounded-md" />
      </div>
    </div>
  );
}

function CallBody({ p, dial, close, queue }: { p: Prospect; dial: boolean; close: () => void; queue?: Queue }) {
  const s = useProspection();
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
  const [other, setOther] = React.useState(false);
  const address = recapAddress(p, email);
  const recap = result === "interesse" && !!address && canSend(s);
  const extra = React.useRef<HTMLDivElement>(null);
  const label = (k: CallResult, l: string) => (partner && k === "refus" ? "Personne pour l'instant" : l);
  const hint = !result ? "" : result === "absent"
    ? (partner ? "Il revient dans la liste dans 2 jours." : after ? (!isCall(after) && after.delay === 0 ? afterCallMail() : "La campagne continue toute seule.") : at ? "C'était la dernière étape : on s'arrête là." : p.status === "a_rappeler" ? "Il reste à rappeler le prochain jour ouvré." : p.status === "interesse" ? "Il revient dans la liste dans une semaine." : "Il revient dans la liste dans 2 jours.")
    : partner && result === "refus" ? "Il revient dans la liste dans un mois." : result === "interesse" || result === "rappeler" ? "" : `${CALL_RESULTS.find(([k]) => k === result)![2]}.`;
  const main = (partner ? ["absent", "envoi", "rappeler", "refus"] : ["absent", "interesse", "rappeler", "refus"]) as CallResult[];
  const choose = (k: CallResult) => { setResult(k); requestAnimationFrame(() => extra.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })); };
  const choice = (k: CallResult) => {
    const l = label(k, CALL_RESULTS.find(([x]) => x === k)![1]);
    return <label key={k} className={cn("flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-2 py-2 text-center text-[15px] font-semibold leading-tight transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", result === k ? "border-primary bg-primary/[0.09] text-primary" : "bg-card hover:bg-muted")}><input type="radio" name="resultat" className="sr-only" checked={result === k} onChange={() => choose(k)} />{l}</label>;
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!result) return;
    const { mail } = logCall(p.id, result, note, when, who);
    forget();
    forgetWho();
    if (result === "interesse" && recap) void postRecap(p, address);
    if (queue?.left) queue.next(); else { queue?.next(); close(); }
    toast.success(`${displayName(p)} : ${label(result, CALL_RESULTS.find(([k]) => k === result)![1]).toLowerCase()}`, { description: mail && canSend(s) ? (mail <= s.day ? afterCallMail() : `Prochain e-mail le ${longDate(mail)}.`) : undefined });
  };
  return (
    <form className="space-y-4" onSubmit={save}>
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
      <div ref={extra} className="scroll-mb-28 space-y-3">
        {result === "interesse" && <RecapFields p={p} email={email} onEmail={setEmail} />}
        {result === "rappeler" && <MeetingFields value={when} onChange={setWhen} />}
        <p aria-live="polite" className={cn("text-sm text-muted-foreground", !hint && "sr-only")}>{hint}</p>
      </div>
      <SheetFooter className="md:items-center"><Button type="submit" className="h-12 text-base md:flex-1" disabled={!result}>{recap ? "Envoyer le récap" : result === "interesse" ? "Enregistrer sans e-mail" : "Enregistrer"}{queue?.left ? ", puis le suivant" : ""}</Button>{!!queue?.left && <Button type="button" variant="ghost" className="h-11" onClick={queue.next}>Passer, encore {queue.left} après</Button>}</SheetFooter>
    </form>
  );
}
