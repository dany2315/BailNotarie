"use client";

import * as React from "react";
import { toast } from "sonner";
import { sendProspectEmail } from "@/lib/actions/prospection";
import { parisDay } from "@/lib/affiliation/format";
import { patchesBetween, type Patch } from "./patch";
import { addDays, advance, AFTER_CALL_MINUTES, asksWhenBack, CALL_RESULTS, displayName, RETRY_DAYS, splitName, callStep, canEditMessage, DEFAULT_FALLBACKS, dueDate, isCall, matchesBlocked, NUDGE_DAYS, nudgeOf, meetingDate, recapOf, sendDay, STATUS_LABELS, workday, type Blocked, type CallResult, type Campaign, type CampaignDraft, type Contact, type EventKind, type ImportLine, type Prospect, type ProspectEvent, type ProspectionState, type ProspectStatus, type Recipient } from "./rules";

export * from "./rules";

/* L'état de la prospection dans le navigateur. Un changement s'affiche tout de suite, puis part au serveur ;
   s'il n'est pas enregistré, tout est relu et un message le dit. */

// Une date quelconque mais valable : elle ne sert que le temps du chargement.
const EMPTY: ProspectionState = { day: "2026-01-01", limit: null, sender: { name: "", role: "", email: "" }, fallbacks: DEFAULT_FALLBACKS, replyCopy: "", prospects: [], templates: [], campaigns: [], drafts: [], blocked: [], pros: [] };
let state = EMPTY;
/** Dernier état que le serveur connaît, ou va connaître. */
let base = EMPTY;
let status: "vide" | "charge" | "pret" | "erreur" = "vide";
let loadedAt = 0;
const listeners = new Set<() => void>();
const emit = () => Array.from(listeners).forEach((l) => l());

let queue: Promise<unknown> = Promise.resolve();
let saving = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Requête directe plutôt qu'une action : une action attendrait la fin du changement de page en cours. */
async function save(patch: Patch) {
  const body = JSON.stringify(patch);
  // Les petits changements partent même si la page se ferme aussitôt.
  const res = await fetch("/interface/affiliation/prospection/donnees", { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 15_000 });
  const result = (await res.json().catch(() => null)) as { success: boolean; error?: string } | null;
  if (!result?.success) throw new Error(result?.error ?? "");
}

/** Envoie ce qui a changé depuis le dernier envoi. */
export function flush(): Promise<unknown> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (base === state) return queue;
  const patches = patchesBetween(base, state);
  base = state;
  if (!patches.length) return queue;
  saving++;
  queue = queue.then(async () => {
    try {
      for (const patch of patches) await save(patch);
      saving--;
    } catch (error) {
      saving--;
      toast.error("Le dernier changement n'est pas enregistré", { description: error instanceof Error && /[éèà ]/.test(error.message) && error.message.length < 160 ? error.message : "Vérifiez votre connexion, puis recommencez." });
      await loadProspection(true);
    }
  });
  return queue;
}
const busy = () => saving > 0 || timer !== null;

type Row = Partial<Prospect> & Pick<Prospect, "id" | "history">;
type Loaded = Omit<ProspectionState, "prospects"> & { prospects: Row[]; stamp: string; later: number };
const BLANK: Omit<Prospect, "id" | "history"> = { societe: "", metier: "Autre", prenom: "", nom: "", email: "", telephone: "", site: "", ville: "", code_postal: "", siret: "", source: "", source_url: "", collecte_le: "", status: "a_contacter", relance: null, heure: null };
const full = (rows: Row[]): Prospect[] => rows.map((p) => ({ ...BLANK, ...p }));

/** Les personnes jamais contactées, relues seulement quand leur empreinte change. */
let rest: { stamp: string; rows: Prospect[] } | null = null;
let restFailed = false;
let restLoading: Promise<void> | null = null;
async function fetchRest() {
  const res = await fetch("/interface/affiliation/prospection/donnees?partie=reste", { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json()) as { stamp: string; prospects: Row[] };
  return { stamp: data.stamp, rows: full(data.prospects) };
}
/** Ajoute ceux qui manquent, sans toucher aux fiches déjà là. Les plus récents d'abord ; ajouté à l'instant : tout en haut. */
function withRest(prospects: Prospect[], rows: Prospect[], known = new Set(prospects.map((p) => p.id))): Prospect[] {
  const date = (p: Prospect) => p.cree ?? Number.MAX_SAFE_INTEGER;
  return [...prospects, ...rows.filter((p) => !known.has(p.id))].sort((a, b) => date(b) - date(a));
}
/** Complète la liste derrière la page déjà affichée. */
export function loadRest(): Promise<void> {
  restLoading ??= (async () => {
    if (restFailed) { restFailed = false; emit(); }
    // Une fiche supprimée pendant la lecture ne doit pas revenir avec elle.
    const already = state.prospects.map((p) => p.id);
    try {
      const got = await fetchRest();
      if (!state.later) return;
      rest = got;
      const known = new Set([...already, ...[...base.prospects, ...state.prospects].map((p) => p.id)]);
      const complete = (s: ProspectionState): ProspectionState => ({ ...s, later: 0, prospects: withRest(s.prospects, got.rows, known) });
      // Lecture seule : rien à renvoyer au serveur.
      if (base === state) base = state = complete(state);
      else { base = complete(base); state = complete(state); }
    } catch {
      restFailed = true;
    } finally {
      restLoading = null;
      emit();
    }
  })();
  return restLoading;
}

/** Une lecture à la fois : au retour sur l'onglet, plusieurs écrans la demandent ensemble. */
let reading = false;
/** Relit la base. Sans `force`, ne remplace jamais un changement en cours d'enregistrement. */
export async function loadProspection(force = false) {
  if (!force && (busy() || reading)) return;
  reading = true;
  if (status !== "pret") { status = "charge"; emit(); }
  try {
    const res = await fetch("/interface/affiliation/prospection/donnees", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as Loaded;
    // Déjà complète à l'écran, elle le reste : les personnes ajoutées ou parties sont relues avant de la remplacer.
    if (data.later && rest?.stamp !== data.stamp && status === "pret" && !state.later) rest = await fetchRest();
    const rows = !data.later ? [] : rest?.stamp === data.stamp || (status === "pret" && !state.later) ? rest!.rows : null;
    if (!force && busy()) return;
    if (timer) clearTimeout(timer);
    timer = null;
    // Les longs messages déjà ouverts restent affichés.
    const texts = new Map(state.prospects.flatMap((p) => p.history.flatMap((e) => (e.text ? [[e.id, e.text] as const] : []))));
    const { stamp: _stamp, prospects, ...others } = data;
    const shown = full(prospects).map((p) => (p.history.some((e) => e.more && texts.has(e.id)) ? { ...p, history: p.history.map((e) => (e.more && texts.has(e.id) ? { ...e, text: texts.get(e.id), more: undefined } : e)) } : p));
    state = { ...others, later: rows ? 0 : data.later, prospects: rows ? withRest(shown, rows) : shown };
    base = state;
    if (!rows) void loadRest();
    status = "pret";
    loadedAt = Date.now();
  } catch {
    if (status !== "pret") status = "erreur";
  } finally {
    reading = false;
  }
  emit();
}

/** Lit les messages complets de ces fiches : à l'ouverture d'une fiche, ou avant de supprimer pour pouvoir annuler. */
export async function loadTexts(ids: string[]) {
  const wanted = new Set(ids);
  const missing = state.prospects.filter((p) => wanted.has(p.id) && p.history.some((e) => e.more)).map((p) => p.id);
  for (let i = 0; i < missing.length; i += 500) {
    const res = await fetch("/interface/affiliation/prospection/donnees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: missing.slice(i, i + 500) }) });
    if (!res.ok) throw new Error("Messages non lus");
    const texts = new Map(Object.entries((await res.json()) as Record<string, string>));
    const complete = (s: ProspectionState): ProspectionState => ({ ...s, prospects: s.prospects.map((p) => (p.history.some((e) => e.more && texts.has(e.id)) ? { ...p, history: p.history.map((e) => (texts.has(e.id) ? { ...e, text: texts.get(e.id), more: undefined } : e)) } : p)) });
    // Lecture seule : rien à renvoyer au serveur.
    if (base === state) base = state = complete(state);
    else { base = complete(base); state = complete(state); }
  }
  if (missing.length) emit();
}

function subscribe(listener: () => void) {
  if (status === "vide" && !listeners.size) {
    queueMicrotask(() => void loadProspection());
    // Au retour sur l'onglet, des e-mails ont pu partir ou être ouverts.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - loadedAt > 30_000 && listeners.size) void loadProspection(); else if (document.visibilityState === "hidden") void flush(); });
    window.addEventListener("beforeunload", (e) => { if (busy()) { void flush(); e.preventDefault(); } });
  } else if (status === "erreur" || (Date.now() - loadedAt > 60_000 && !listeners.size)) queueMicrotask(() => void loadProspection());
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const useProspection = () => React.useSyncExternalStore(subscribe, () => state, () => EMPTY);
/** La liste entière est là, arrive encore, ou n'a pas pu être lue. */
export const useWholeList = () => React.useSyncExternalStore(subscribe, () => (!state.later ? "pret" : restFailed ? "erreur" : "charge"), () => "charge" as const);
export const useProspectionStatus = () => React.useSyncExternalStore(subscribe, () => status, () => "vide" as const);

function commit(next: ProspectionState) {
  state = next;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), 300);
  emit();
}
export const getProspection = () => state;
export const patchProspection = (patch: Partial<ProspectionState>) => commit({ ...state, ...patch });
/** Annuler ne touche pas aux campagnes créées ou supprimées entre-temps : en recréer une renverrait ses e-mails. */
export const restoreProspection = (previous: ProspectionState) => commit({ ...previous,
  // Retenu avant l'arrivée du reste de la liste : il ne doit pas passer pour supprimé.
  ...(previous.later && !state.later && rest ? { later: 0, prospects: withRest(previous.prospects, rest.rows) } : {}),
  campaigns: state.campaigns.map((c) => previous.campaigns.find((x) => x.id === c.id) ?? c), pros: state.pros, day: state.day });

/** Envoie un e-mail écrit pour une seule personne, puis relit la fiche. */
export async function sendEmail(id: string, draft: { subject: string; body: string }) {
  await flush();
  const result = await sendProspectEmail({ id, subject: draft.subject, body: draft.body });
  if (result.success) await loadProspection();
  return result;
}

/** Au partenaire inscrit : le lien à donner à ses propriétaires. */
export const shareMail = (link: string) => ({ subject: "Votre lien à partager avec vos propriétaires", body: `Bonjour {{prenom}},\n\nVoici votre lien à donner à vos propriétaires :\n\n${link}\n\nChacun prépare son bail en ligne, et nous l'accompagnons jusqu'au notaire. Vous suivez tout dans votre Espace Pro.\n\nUn propriétaire signe bientôt ? Envoyez-lui ce lien dès aujourd'hui. Une question ? Répondez à cet e-mail.` });
/** Récap et lien d'inscription à une personne qui vient de dire oui. */
export const sendRecap = (id: string) => { const { subject, body } = recapOf(state); return sendEmail(id, { subject, body }); };

/** Relance choisie par l'équipe. La personne quitte la liste du jour dès l'appui : un deuxième appui n'écrit pas deux fois. */
export async function sendNudge(id: string, draft: { subject: string; body: string } = nudgeOf(state)) {
  const before = state.prospects.find((p) => p.id === id)?.relance ?? null;
  editProspect(id, { relance: workday(addDays(state.day, NUDGE_DAYS)) });
  const result = await sendEmail(id, { subject: draft.subject, body: draft.body }).catch(() => ({ success: false as const, error: "La connexion a coupé. Regardez l'historique de la fiche avant de recommencer." }));
  if (!result.success) editProspect(id, { relance: before });
  return result;
}

export const newId = (prefix: string) => `${prefix}${crypto.randomUUID()}`;
const event = (kind: EventKind, title: string, text?: string): ProspectEvent => ({ id: newId("e"), at: status === "pret" ? state.day : parisDay(), kind, title, time: new Date().toISOString(), ...(text ? { text } : {}) });

const STOP_REASON: Partial<Record<ProspectStatus, string>> = { a_rappeler: "À rappeler", interesse: "Intéressé", inscrit: "Inscrit", pas_interesse: "Refus", stop: "Ne plus contacter" };

const halt = (campaigns: Campaign[], ids: string[], reason: string, extra: Partial<Recipient> = {}): Campaign[] =>
  campaigns.map((c) => ({
    ...c,
    recipients: c.recipients.map((r) => (!ids.includes(r.id) ? r : { ...r, ...(r.sent.length ? extra : {}), ...(r.state === "en_cours" ? { state: "arrete" as const, reason, next: null } : {}) })),
  }));

const block = (list: Blocked[], ps: Prospect[]): Blocked[] => [
  ...ps.map(({ societe, ville, email, telephone, siret }) => ({ id: newId("n"), societe, ville, email, telephone, siret, at: state.day })),
  ...list,
];

/** Change une fiche et ajoute ce qui a été fait à son historique. */
export function editProspect(id: string, patch: Partial<Prospect>, done?: { kind: EventKind; title: string; text?: string }) {
  commit({ ...state, prospects: state.prospects.map((p) => (p.id === id ? { ...p, ...patch, history: done ? [event(done.kind, done.title, done.text), ...p.history] : p.history } : p)) });
}

export function setStatus(ids: string[], status: ProspectStatus, note?: string) {
  const targets = state.prospects.filter((p) => ids.includes(p.id) && p.status !== status && !p.optedOut && p.status !== "inscrit");
  const moved = targets.map((p) => p.id);
  const freed = targets.filter((p) => p.status === "stop");
  let blocked = state.blocked.filter((b) => !freed.some((p) => matchesBlocked(p, b)));
  if (status === "stop") blocked = block(blocked, targets);
  const reason = STOP_REASON[status];
  commit({
    ...state,
    blocked,
    campaigns: reason ? halt(state.campaigns, moved, reason) : state.campaigns,
    prospects: state.prospects.map((p) => (!moved.includes(p.id) ? p : {
      ...p, status, waiting: false,
      relance: status === "interesse" ? workday(addDays(state.day, NUDGE_DAYS)) : status === "pas_interesse" ? workday(addDays(state.day, RETRY_DAYS)) : status === "stop" || p.status === "pas_interesse" || p.status === "a_rappeler" ? null : p.relance,
      heure: null,
      history: [event(status === "stop" ? "stop" : "statut", status === "stop" ? "Marqué « Ne plus contacter »" : `Statut : ${STATUS_LABELS[status]}`, note), ...p.history],
    })),
  });
  return moved.length;
}

/** Rendez-vous téléphonique : la personne passe « À rappeler », et plus rien ne part tout seul. */
export function setMeeting(id: string, day: string, heure: string | null, note = "") {
  commit({
    ...state,
    campaigns: halt(state.campaigns, [id], "À rappeler"),
    prospects: state.prospects.map((p) => (p.id !== id || p.optedOut || p.status === "stop" ? p : { ...p, status: p.status === "inscrit" ? p.status : "a_rappeler", relance: day, heure, waiting: false, history: [event("statut", `À rappeler : ${fixedDate(day, heure)}`, note.trim() || undefined), ...p.history] })),
  });
}
/** Dans l'historique, la date se lit toujours en entier. */
const fixedDate = (day: string, heure: string | null) => meetingDate(day, heure, "2000-01-01");

export function removeProspects(ids: string[]) {
  commit({ ...state, prospects: state.prospects.filter((p) => !ids.includes(p.id)), campaigns: halt(state.campaigns, ids, "Fiche supprimée") });
}

export function addNote(id: string, text: string) {
  editProspect(id, {}, { kind: "note", title: "Note", text });
}

/** Message WhatsApp écrit à une seule personne : la suite automatique s'arrête, l'équipe a la main. */
export function logWhatsapp(id: string, text: string) {
  const p = state.prospects.find((x) => x.id === id);
  if (!p) return;
  commit({
    ...state,
    campaigns: halt(state.campaigns, [id], "Vous avez pris le relais"),
    prospects: state.prospects.map((x) => (x.id !== id ? x : { ...x, waiting: false, status: x.status === "a_contacter" ? "contacte" : x.status, relance: x.status === "a_rappeler" ? x.relance : workday(addDays(state.day, x.status === "interesse" ? NUDGE_DAYS : 4)), history: [event("whatsapp", "WhatsApp envoyé", text), ...x.history] })),
  });
}

/** Note un appel. Sans réponse, la campagne passe à l'étape suivante ; s'il a décroché, elle s'arrête. */
export function logCall(id: string, result: CallResult, note: string, when: { day: string; heure: string }, who = ""): { mail: string | null } {
  const p = state.prospects.find((x) => x.id === id);
  if (!p) return { mail: null };
  // Un partenaire inscrit garde son statut : l'appel sert à l'aider, plus à le convaincre.
  const partner = p.status === "inscrit";
  const label = partner && result === "refus" ? "Personne pour l'instant" : CALL_RESULTS.find(([k]) => k === result)![1];
  const history = [event("appel", `Appel : ${label.toLowerCase()}${result === "rappeler" ? ` ${fixedDate(when.day, when.heure || null)}` : ""}`, note.trim() || undefined), ...p.history];
  const soon = workday(addDays(state.day, 2));
  // Pas de réponse : le jour vient de la personne qui a appelé, ou rien.
  const back = asksWhenBack(p, state) ? when.day || null : null;
  const reached = result !== "absent" && result !== "numero";
  const at = callStep(id, state);
  const then = at && (reached ? { sent: [...at.r.sent, state.day], next: null, state: "en_cours" as const } : result === "numero" ? advance(at.c.messages, [...at.r.sent, ""], false) : advance(at.c.messages, [...at.r.sent, state.day], !!p.telephone));
  let campaigns = at && then ? state.campaigns.map((c) => (c.id !== at.c.id ? c : { ...c, recipients: c.recipients.map((r) => (r.id === id ? { ...r, ...then } : r)) })) : state.campaigns;
  if (reached) campaigns = halt(campaigns, [id], result === "refus" ? "Refus" : result === "stop" ? "Ne plus contacter" : "Vous l'avez eu au téléphone");
  const patch: Partial<Prospect> = { history, heure: null, ...(reached ? { waiting: false } : {}), ...(who.trim() && !p.prenom && !p.nom ? splitName(who) : {}) };
  if (result === "absent") Object.assign(patch, { relance: then ? null : p.status === "interesse" ? workday(addDays(state.day, NUDGE_DAYS)) : back, status: p.status === "a_contacter" || (p.status === "a_rappeler" && !back) ? "contacte" : p.status });
  if (result === "rappeler") Object.assign(patch, { relance: when.day || soon, heure: when.heure || null, status: "a_rappeler" });
  if (result === "interesse") Object.assign(patch, { relance: workday(addDays(state.day, NUDGE_DAYS)), status: "interesse" });
  if (result === "refus") Object.assign(patch, { relance: workday(addDays(state.day, RETRY_DAYS)), status: "pas_interesse" });
  if (result === "stop") Object.assign(patch, { relance: null, status: "stop" });
  if (result === "numero") Object.assign(patch, { telephone: "" });
  if (partner && result !== "stop") Object.assign(patch, { status: p.status, relance: result === "rappeler" ? when.day || soon : result === "absent" ? back : workday(addDays(state.day, result === "refus" ? 30 : 7)) });
  commit({
    ...state,
    blocked: result === "stop" ? block(state.blocked, [p]) : state.blocked,
    campaigns,
    prospects: state.prospects.map((x) => (x.id === id ? { ...x, ...patch } : x)),
  });
  // Un e-mail suit cet appel le jour même : la fiche se met à jour quand il est parti.
  const mail = !reached && then?.next && at?.c.status === "en_cours" && !isCall(at.c.messages[then.sent.length]) ? then.next : null;
  if (mail && mail <= state.day) void flush().then(() => setTimeout(() => void loadProspection(), (AFTER_CALL_MINUTES + 1) * 60_000));
  return { mail };
}

/** Réponse reçue dans la messagerie, recopiée par l'équipe : les relances s'arrêtent. */
export function prospectReplies(id: string, text: string) {
  commit({
    ...state,
    campaigns: halt(state.campaigns, [id], "A répondu", { replied: true, opened: true }),
    prospects: state.prospects.map((p) => (p.id === id ? { ...p, waiting: true, history: [event("reponse", "Il a répondu", text), ...p.history] } : p)),
  });
}
export function createCampaign(name: string, messages: Campaign["messages"], ps: Prospect[]) {
  const campaign: Campaign = {
    id: newId("c"), name, created: state.day, messages, status: "en_cours",
    recipients: ps.map((p) => ({ id: p.id, company: displayName(p), sent: [], next: sendDay(state.day), state: "en_cours" })),
  };
  const ids = new Set(ps.map((p) => p.id));
  commit({ ...state, campaigns: [campaign, ...state.campaigns], prospects: state.prospects.map((p) => (ids.has(p.id) && p.relance ? { ...p, relance: null } : p)) });
  // Le serveur envoie juste après : les écrans se mettent à jour quand les premiers e-mails sont partis.
  void flush().then(() => { for (const wait of [20_000, 75_000]) setTimeout(() => void loadProspection(), wait); });
  return campaign.id;
}
export function saveDraft(draft: Omit<CampaignDraft, "at">) {
  const next = { ...draft, at: state.day };
  commit({ ...state, drafts: state.drafts.some((d) => d.id === draft.id) ? state.drafts.map((d) => (d.id === draft.id ? next : d)) : [next, ...state.drafts] });
}
export const deleteDraft = (id: string) => { if (state.drafts.some((d) => d.id === id)) commit({ ...state, drafts: state.drafts.filter((d) => d.id !== id) }); };
/** Mêmes messages, autres personnes. */
export function reuseCampaign(c: Campaign) {
  const id = newId("b");
  const steps = c.messages.map((m) => ({ ...m, templateId: state.templates.find((t) => t.body === m.body && t.subject === m.subject)?.id ?? "" }));
  saveDraft({ id, name: `${c.name} (suite)`, ids: null, messages: steps, step: 0 });
  return id;
}

export function editCampaignMessage(id: string, i: number, draft: { subject: string; body: string; delay: number }) {
  commit({ ...state, campaigns: state.campaigns.map((c) => (c.id !== id || !canEditMessage(c, i) ? c : {
    ...c,
    messages: c.messages.map((m, k) => (k === i ? { ...m, ...draft } : m)),
    // Nouveau délai : la date de ceux qui attendent ce message change aussi.
    recipients: c.recipients.map((r) => (i > 0 && r.state === "en_cours" && r.sent.length === i ? { ...r, next: dueDate(c.messages.map((m, k) => (k === i ? { ...m, delay: draft.delay } : m)), r.sent) ?? r.next } : r)),
  })) });
}

/** Le parcours disparaît, rien d'autre ne part. Les personnes et leur historique restent. */
export const removeCampaign = (id: string) => commit({ ...state, campaigns: state.campaigns.filter((c) => c.id !== id) });

export function setCampaignStatus(id: string, status: Campaign["status"]) {
  const campaigns = state.campaigns.map((c) => (c.id !== id ? c : {
    ...c, status,
    recipients: status === "arrete" ? c.recipients.map((r) => (r.state === "en_cours" ? { ...r, state: "arrete" as const, reason: "Campagne arrêtée", next: null } : r)) : c.recipients,
  }));
  commit({ ...state, campaigns });
  if (status === "en_cours") void flush().then(() => setTimeout(() => void loadProspection(), 20_000));
}
export function importLines(lines: ImportLine[], complete: boolean) {
  const fresh = lines.filter((l) => l.kind === "nouveau");
  const extra = new Map(complete ? lines.filter((l) => l.existing).map((l) => [l.existing!, l]) : []);
  let completed = 0;
  const prospects = state.prospects.map((p) => {
    const line = extra.get(p.id);
    if (!line) return p;
    const missing = (Object.keys(line.contact) as Array<keyof Contact>).filter((k) => !p[k] && line.contact[k]);
    if (!missing.length) return p;
    completed++;
    return { ...p, ...Object.fromEntries(missing.map((k) => [k, line.contact[k]])), history: [event("import", "Fiche complétée par un import"), ...p.history] };
  });
  const added = fresh.map((l) => newProspect(l.contact, "Ajouté par un import", l.notes));
  commit({ ...state, prospects: [...added, ...prospects] });
  return { added: added.length, completed };
}
function newProspect(contact: Contact, how: string, notes: string): Prospect {
  return { ...contact, id: newId("p"), status: "a_contacter", relance: null, heure: null, history: [...(notes ? [event("note", "Note", notes)] : []), event("import", how, contact.source ? `Source : ${contact.source}` : undefined)] };
}
export function addProspect(contact: Contact, notes: string) {
  const p = newProspect(contact, "Ajouté à la main", notes);
  commit({ ...state, prospects: [p, ...state.prospects] });
  return p.id;
}


export function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
