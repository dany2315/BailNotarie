"use client";

import * as React from "react";
import Link from "next/link";
import { Mail, Phone, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, canSend, contactName, createCampaign, DEFAULT_PATH, deleteDraft, fold, getProspection, isCall, JOBS, longDate, newId, plan, saveDraft, splitRecipients, STATUS_LABELS, STATUSES, stepName, useProspection, weekDate, workday, type Step, citiesOf, searchText } from "@/lib/prospection/store";
import { selectClass } from "./contact-form";
import { draftError, MessageEditor, PreviewCard, SaveTemplateButton, TestButton } from "./message-editor";
import { DelayInput, MailCards } from "./campaign-mail";
import { BackLink, draftHref, FilterChip, HOME, plural, SendingOff, StatusPill, StepLine, Tabs } from "./ui";
import { Confirm, Sheet } from "./sheet";

type Message = Step & { templateId: string };
const SHOWN = 50;

/** Destinataires, message, vérification, puis confirmation. */
export function SendFlow({ draftId, initial, onBack, onSent }: { draftId: string | null; initial: string[] | null; onBack: () => void; onSent: (id: string) => void }) {
  // Figé au moment d'envoyer, pour ne pas recompter pendant le changement de page.
  const live = useProspection();
  const [frozen, setFrozen] = React.useState<typeof live | null>(null);
  const s = frozen ?? live;
  const [saved] = React.useState(() => getProspection().drafts.find((d) => d.id === draftId));
  const [id] = React.useState(() => saved?.id ?? newId("b"));
  const [step, setStep] = React.useState(saved?.step ?? 0);
  const [ids, setIds] = React.useState<Set<string> | null>(() => { const from = saved ? saved.ids : initial; return from ? new Set(from) : null; });
  // Sans choix fait avant : tous ceux qui n'ont encore rien reçu.
  const picked = React.useMemo(() => ids ?? new Set(s.prospects.filter((p) => p.status === "a_contacter").map((p) => p.id)), [ids, s.prospects]);
  const chosen = React.useMemo(() => s.prospects.filter((p) => picked.has(p.id)), [s.prospects, picked]);
  const { ok, out } = React.useMemo(() => splitRecipients(chosen, s), [s, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const [messages, setMessages] = React.useState<Message[] | null>(saved?.messages?.filter((m) => (m as { on?: boolean }).on !== false) ?? null);
  const load = (id: string, delay: number, kind?: "appel"): Message => { const t = s.templates.find((x) => x.id === id) ?? s.templates.find((x) => x.kind === (kind ?? "email")); return { templateId: t?.id ?? "", subject: t?.subject ?? "", body: t?.body ?? "", delay, ...(kind ? { kind } : {}) }; };
  const list = messages ?? DEFAULT_PATH.map(([t, delay]) => load(t, delay, t.startsWith("appel") ? "appel" : undefined));
  const calls = list.filter(isCall).length;
  const silent = calls ? ok.filter((p) => !p.telephone).length : 0;
  const bad = list.findIndex((m) => draftError(m, m.kind));
  const [name, setName] = React.useState(saved?.name ?? "");
  const [seeing, setSeeing] = React.useState<number | null>(null);
  // Garde l'e-mail affiché pendant que le panneau se referme.
  const lastSeen = React.useRef(0);
  if (seeing !== null) lastSeen.current = seeing;
  const shownMail = lastSeen.current;
  const [confirming, setConfirming] = React.useState(false);
  const go = (n: number) => { setStep(n); window.scrollTo({ top: 0 }); };
  // Brouillon gardé tout seul, dès le premier changement et même si on quitte la page.
  const work = JSON.stringify({ id, name: name.trim(), ids: ids && Array.from(ids), messages, step });
  const kept = React.useRef(work);
  const latest = React.useRef(work);
  latest.current = work;
  const closed = React.useRef(false);
  const keep = React.useCallback(() => {
    if (closed.current || latest.current === kept.current) return;
    kept.current = latest.current;
    saveDraft(JSON.parse(latest.current));
    if (window.location.pathname.endsWith("/nouvelle")) window.history.replaceState(null, "", draftHref(id));
  }, [id]);
  React.useEffect(() => { const timer = setTimeout(keep, 500); return () => clearTimeout(timer); }, [work, keep]);
  React.useEffect(() => { window.addEventListener("pagehide", keep); return () => { window.removeEventListener("pagehide", keep); keep(); }; }, [keep]);
  // Le calendrier dépend des étapes et de leurs délais, pas du texte : écrire ne le recalcule pas.
  const shape = list.map((m) => `${m.kind ?? "email"} ${m.delay}`).join();
  const days = React.useMemo(() => (step < 2 ? [] : plan(ok, s, list)), [ok, s, shape, step < 2]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = step === 0 ? { label: ok.length ? `Écrire à ${plural(ok.length, "personne")}` : "Personne à qui écrire", off: !ok.length, run: () => go(1) } : step === 1 ? { label: "Vérifier la campagne", off: bad >= 0, run: () => go(2) } : { label: `Envoyer à ${plural(ok.length, "personne")}`, off: !ok.length || bad >= 0 || !canSend(s), run: () => setConfirming(true) };

  const send = () => {
    if (frozen) return;
    setFrozen(live);
    closed.current = true;
    const title = name.trim() || `Campagne du ${longDate(s.day)}`;
    const sent = createCampaign(title, list.map(({ subject, body, delay, kind }) => ({ subject, body, delay, ...(kind ? { kind } : {}) })), ok);
    setConfirming(false);
    deleteDraft(id);
    toast.success("Campagne lancée", { description: days[0]?.day === s.day ? "Les premiers e-mails partent aujourd'hui." : `Premier départ ${weekDate(days[0].day)}.` });
    onSent(sent);
  };
  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-3"><BackLink onClick={() => (step ? go(step - 1) : onBack())}>{step ? ["Destinataires", "Message"][step - 1] : "Campagnes"}</BackLink><h1 className="text-2xl font-bold sm:text-3xl">{saved?.name || "Nouvelle campagne"}</h1><StepLine steps={["Destinataires", "Message", "Vérification"]} current={step} /></div>
      {step === 0 && <Recipients picked={picked} onChange={setIds} excluded={new Map(out.map((x) => [x.p.id, x.reason]))} />}
      {step === 1 && <Messages list={list} onChange={setMessages} load={load} people={ok} bad={bad} />}
      {step === 2 && ok.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">{calls ? "Le parcours" : list.length > 1 ? "Les e-mails" : "L'e-mail"}</h2>
        <MailCards messages={list} p={ok[0]} onOpen={setSeeing} />
        {list.length > 1 && <p className="text-sm text-muted-foreground">Une réponse, une inscription, un refus ou une désinscription arrête la suite.{calls > 0 && " Les appels arrivent dans « À faire aujourd'hui » : vous les passez vous-même, un par un."}</p>}
        {silent > 0 && <p className="rounded-lg bg-muted p-3 text-sm">{plural(silent, "personne")} sans téléphone : {silent > 1 ? "elles recevront" : "elle recevra"} seulement les e-mails qui ne parlent pas d&apos;un appel.</p>}
        <Sheet size="md" open={seeing !== null} onOpenChange={(v) => !v && setSeeing(null)} title={stepName(list, Math.min(shownMail, list.length - 1))} description="Passez d'une personne à l'autre avec les flèches."><PreviewCard kind={(list[shownMail] ?? list[0]).kind ?? "email"} draft={list[shownMail] ?? list[0]} people={ok} /></Sheet>
      </section>}
      {step === 2 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border bg-card p-5">
            <div><p className="text-3xl font-bold tabular-nums">{plural(ok.length, "personne")}</p><p className="text-sm text-muted-foreground">{ok.length > 1 ? "recevront" : "recevra"} le premier e-mail, sur {plural(chosen.length, "personne choisie", "personnes choisies")}.</p></div>
            <details className="text-sm"><summary className="inline-flex min-h-11 md:min-h-9 cursor-pointer items-center font-semibold text-primary">Voir la liste</summary><ul className="mt-1 max-h-64 space-y-1.5 overflow-y-auto">{ok.slice(0, 200).map((p) => <li key={p.id} className="break-words">{p.societe}<span className="text-muted-foreground">, {p.email}</span></li>)}{ok.length > 200 && <li className="text-muted-foreground">Et {plural(ok.length - 200, "autre")}.</li>}</ul></details>
            <div className="border-t pt-4"><h2 className="font-semibold">Exclus : {out.length}</h2>
              {out.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">Tout le monde peut recevoir l&apos;e-mail.</p> : <dl className="mt-2 space-y-2.5 text-sm">{Array.from(new Set(out.map((x) => x.reason))).map((reason) => { const g = out.filter((x) => x.reason === reason); return <div key={reason}><dt className="flex justify-between gap-3 font-medium"><span>{reason}</span><span className="tabular-nums">{g.length}</span></dt><dd className="line-clamp-3 text-muted-foreground">{g.slice(0, 20).map((x) => x.p.societe).join(", ")}</dd></div>; })}</dl>}
            </div>
          </div>
          <div className="space-y-4 rounded-xl border bg-card p-5">
            <div className="space-y-1.5"><Label htmlFor="v-nom">Nom de la campagne, pour vous</Label><Input id="v-nom" value={name} onChange={(e) => setName(e.target.value)} placeholder={`Campagne du ${longDate(s.day)}`} /></div>
            {s.limit !== null && <div className="flex items-center justify-between gap-3 text-sm"><p>{plural(s.limit, "e-mail")} par jour au maximum</p><Link href={`${HOME}/reglages`} className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline md:min-h-9">Changer</Link></div>}
            <div className="border-t pt-4 text-sm"><h2 className="text-base font-semibold">Calendrier</h2>
              <ul className="mt-2 space-y-1.5">{days.slice(0, 5).map((d, i) => <li key={d.day} className="flex justify-between gap-3"><span className="inline-block first-letter:uppercase">{d.day === s.day ? "Aujourd'hui" : weekDate(d.day)}</span><span>{plural(d.count, "e-mail")}{i === 0 && d.day === s.day ? " maintenant" : ""}</span></li>)}</ul>
              {days.length > 5 && <p className="mt-1.5 text-muted-foreground">Puis {plural(days.length - 5, "autre jour", "autres jours")}, jusqu&apos;au {longDate(days[days.length - 1].day)}.</p>}
              <p className="mt-2 text-muted-foreground">Rien ne part le week-end ni les jours fériés.{s.limit !== null && " Les relances déjà prévues passent avant."}</p>
            </div>
          </div>
        </div>
      )}
      {step === 2 && !canSend(s) && <SendingOff />}
      {step === 2 && canSend(s) && s.testSite && <p className="rounded-lg bg-muted p-3 text-sm">Site de test : les e-mails partent seulement vers l&apos;équipe. Les autres personnes sont marquées comme non envoyées.</p>}
      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
        {step > 0 && <TestButton draft={list[0]} p={ok[0]} />}
        <Button className="h-11" disabled={next.off} onClick={next.run}>{next.label}</Button>
      </div>
      <Sheet open={confirming} onOpenChange={setConfirming} title={`Envoyer à ${plural(ok.length, "personne")} ?`} description={<>{days[0]?.day === s.day ? `${plural(days[0].count, "e-mail part", "e-mails partent")} tout de suite` : `Le premier départ est ${days[0] ? weekDate(days[0].day) : "à venir"}`}{days.length > 1 && `, le reste d'ici le ${longDate(days[days.length - 1].day)}`}. Un e-mail parti ne peut pas être repris. Vous pouvez arrêter la suite à tout moment.</>}><Confirm><Button variant="outline" onClick={() => setConfirming(false)}>Revenir</Button><Button onClick={send}>Oui, envoyer</Button></Confirm></Sheet>
    </div>
  );
}

function Recipients({ picked, onChange, excluded }: { picked: Set<string>; onChange: (v: Set<string>) => void; excluded: Map<string, string> }) {
  const s = useProspection();
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<string | null>(null);
  const [job, setJob] = React.useState<string | null>(null);
  const [city, setCity] = React.useState<string | null>(null);
  const [only, setOnly] = React.useState(false);
  const [shown, setShown] = React.useState(SHOWN);
  const wanted = React.useDeferredValue(search);
  const rows = React.useMemo(() => { const q = fold(wanted); return s.prospects.filter((p) => (!only || picked.has(p.id)) && (!status || p.status === status) && (!job || p.metier === job) && (!city || fold(p.ville) === city) && (!q || searchText(p).text.includes(q))); }, [s.prospects, wanted, status, job, city, only, picked]);
  const all = rows.length > 0 && rows.every((p) => picked.has(p.id));
  const set = (ids: string[], on: boolean) => { const next = new Set(picked); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); onChange(next); };
  const cities = citiesOf(s.prospects);
  return (
    <div className="space-y-4">
      <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Société, nom, e-mail..." className="h-11 md:h-10 pl-9" /></div>
      <div className="flex flex-wrap gap-2">
        <FilterChip label="Statut" value={status} onChange={setStatus} options={STATUSES.map((x) => ({ value: x, label: STATUS_LABELS[x] }))} />
        <FilterChip label="Métier" value={job} onChange={setJob} options={JOBS.filter((x) => s.prospects.some((p) => p.metier === x)).map((x) => ({ value: x, label: x }))} />
        <FilterChip label="Ville" value={city} onChange={setCity} options={cities} />
      </div>
      <div className="flex min-h-11 md:min-h-9 flex-wrap items-center justify-between gap-x-4 text-sm"><label className="flex min-h-11 md:min-h-9 cursor-pointer items-center gap-2.5 pl-4 font-medium"><Checkbox checked={all} onCheckedChange={() => set(rows.map((p) => p.id), !all)} />Tout choisir ({rows.length})</label><button type="button" aria-pressed={only} onClick={() => setOnly(!only)} className="min-h-11 md:min-h-9 font-semibold text-primary hover:underline">{only ? "Voir tout le monde" : `Voir les ${picked.size} choisis`}</button></div>
      <ul className="divide-y rounded-xl border bg-card">
        {rows.slice(0, shown).map((p) => { const why = picked.has(p.id) ? excluded.get(p.id) : undefined; return (
          <li key={p.id}><label className="flex cursor-pointer items-start gap-3 p-4 hover:bg-muted/50"><Checkbox className="mt-1" aria-label={p.societe} checked={picked.has(p.id)} onCheckedChange={(v) => set([p.id], v === true)} /><span className="min-w-0 flex-1 text-sm"><span className="block break-words font-semibold">{p.societe}</span><span className="block text-muted-foreground">{[contactName(p), p.metier, p.ville].filter(Boolean).join(", ")}</span>{why && <span className="block font-medium text-amber-800">Ne recevra rien : {why.charAt(0).toLowerCase() + why.slice(1)}</span>}</span><StatusPill status={p.status} /></label></li>); })}
        {!rows.length && <li className="p-8 text-center text-sm text-muted-foreground">Aucun contact avec ces filtres.</li>}
      </ul>
      {rows.length > shown && <Button variant="outline" className="h-11 md:h-10 w-full" onClick={() => setShown(shown + SHOWN)}>Afficher {Math.min(SHOWN, rows.length - shown)} de plus</Button>}
    </div>
  );
}

const MAX_FOLLOW_UPS = 6;
function Messages({ list, onChange, load, people, bad }: { list: Message[]; onChange: (m: Message[]) => void; load: (id: string, delay: number, kind?: "appel") => Message; people: React.ComponentProps<typeof MessageEditor>["people"]; bad: number }) {
  const s = useProspection();
  const [tab, setTab] = React.useState("0");
  const i = Math.min(Number(tab), list.length - 1);
  const m = list[i];
  const set = (patch: Partial<Message>, at = i) => onChange(list.map((x, k) => (k === at ? { ...x, ...patch } : x)));
  const add = (kind?: "appel") => { onChange([...list, kind ? load(list.some(isCall) ? "appel2" : "appel1", 2, "appel") : list.length === 1 ? load("relance1", 5) : { templateId: "", subject: "", body: "", delay: 3 }]); setTab(String(list.length)); };
  const remove = (k: number) => { onChange(list.filter((_, x) => x !== k).map((x, n, all) => (n && x.delay === 0 && !isCall(all[n - 1]) ? { ...x, delay: Math.max(1, list[k].delay) } : x))); setTab(String(i > k ? i - 1 : Math.min(i, list.length - 2))); };
  // Dates d'une personne qui recevrait le premier e-mail aujourd'hui.
  const dates = list.reduce<string[]>((d, x, k) => [...d, workday(k ? addDays(d[k - 1], x.delay) : s.day)], []);
  return (
    <div className="space-y-6">
      <section className="space-y-3"><h2 className="text-lg font-semibold">Rythme</h2>
        <div className="rounded-xl border bg-card">
          <ul className="divide-y">{list.map((x, k) => (
            <li key={k} className="flex items-center gap-2 px-4 py-3">
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4"><p className="flex items-center gap-2 text-sm font-semibold sm:w-40">{isCall(x) ? <Phone aria-hidden className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" /> : <Mail aria-hidden className="size-4 shrink-0 text-muted-foreground" />}{stepName(list, k)}</p>
                {k > 0 ? <div className="mt-1 sm:mt-0 sm:flex-1"><DelayInput key={list.length} min={!isCall(x) && isCall(list[k - 1]) ? 0 : 1} value={x.delay} onChange={(delay) => set({ delay }, k)} /></div> : <p className="mt-1 text-sm sm:mt-0 sm:flex-1">Au lancement</p>}
                <p className="mt-1 text-sm text-muted-foreground sm:mt-0">{dates[k] === s.day ? "aujourd'hui" : weekDate(dates[k])}</p></div>
              {k > 0 && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 md:size-10" aria-label={`Retirer : ${stepName(list, k)}`} onClick={() => remove(k)}><X className="size-4" /></Button>}
            </li>))}</ul>
          <div className="border-t p-3">{list.length <= MAX_FOLLOW_UPS ? <><Button type="button" variant="ghost" className="h-11 gap-2 md:h-10" onClick={() => add()}><Plus className="size-4" />Ajouter un e-mail</Button><Button type="button" variant="ghost" className="h-11 gap-2 md:h-10" onClick={() => add("appel")}><Plus className="size-4" />Ajouter un appel</Button></> : <p className="p-2 text-sm text-muted-foreground">{MAX_FOLLOW_UPS + 1} étapes au maximum.</p>}</div>
        </div>
        <p className="text-sm text-muted-foreground">Une réponse, une inscription, un refus ou une désinscription arrête la suite. Rien ne part le week-end ni les jours fériés.{list.some((x, k) => k > 0 && x.delay === 0) && " L'e-mail qui suit un appel part dès que vous notez « Pas de réponse », jamais avant."}</p>
      </section>
      <section className="space-y-4"><h2 className="text-lg font-semibold">Messages</h2>
        {list.length > 1 && <Tabs label="Messages" value={String(i)} onChange={setTab} items={list.map((_, k) => [String(k), stepName(list, k)] as const)} />}
        {bad >= 0 && bad !== i && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{stepName(list, bad)} : {draftError(list[bad], list[bad].kind)}</p>}
        <div className="space-y-1.5 sm:w-64"><Label htmlFor="m-modele">Modèle</Label><select id="m-modele" className={selectClass} value={m.templateId} onChange={(e) => { const { subject, body, templateId } = load(e.target.value, m.delay, m.kind); set({ subject, body, templateId }); }}>{!m.templateId && <option value="">Choisir un modèle</option>}{s.templates.filter((x) => x.kind === (m.kind ?? "email")).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <MessageEditor key={`${i}/${list.length}`} kind={m.kind ?? "email"} draft={m} onChange={(d) => set({ subject: d.subject, body: d.body })} people={people} /><SaveTemplateButton draft={{ subject: m.subject, body: m.body }} kind={m.kind ?? "email"} templateId={m.templateId} onSaved={(templateId) => set({ templateId })} />
      </section>
    </div>
  );
}
