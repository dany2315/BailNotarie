import type { Blocked, Campaign, CampaignDraft, Contact, Prospect, ProspectEvent, ProspectionState, ProspectStatus, Recipient, Template } from "./rules";

/* Ce qui a changé entre deux états : le navigateur l'envoie au serveur, qui n'écrit que ces lignes. */

export type ProspectFields = Contact & { status: ProspectStatus; relance: string | null; heure: string | null; waiting: boolean };
export type EventRow = Omit<ProspectEvent, "more" | "time" | "mail"> & { prospectId: string };
/** Seulement ce qui a changé : une ouverture arrivée entre-temps n'est jamais effacée. */
export type RecipientFields = Pick<Recipient, "state" | "next"> & { reason: string | null; opened: boolean; replied: boolean; registered: boolean };
/** Une étape « Appel » vient d'être faite, ou ne peut pas l'être : le serveur calcule la suite. */
export type CallDone = { campaignId: string; id: string; step: number; made: boolean };
export type RecipientChange = { campaignId: string; id: string; fields: Partial<RecipientFields> };
export type CampaignCreate = Pick<Campaign, "id" | "name" | "created" | "messages"> & { ids: string[] };
export type Patch = {
  settings?: { sender?: ProspectionState["sender"]; limit?: number | null; fallbacks?: Record<string, string>; replyCopy?: string };
  templates?: Template[];
  templatesRemoved?: string[];
  drafts?: CampaignDraft[];
  draftsRemoved?: string[];
  blocked?: Blocked[];
  blockedRemoved?: string[];
  /** `optedOut`, `proId` : quand on annule une suppression. */
  prospectsAdded?: Array<ProspectFields & { id: string; optedOut?: boolean; proId?: string }>;
  prospectsChanged?: Array<{ id: string; fields: Partial<ProspectFields> }>;
  prospectsRemoved?: string[];
  events?: EventRow[];
  recipients?: RecipientChange[];
  calls?: CallDone[];
  campaignsChanged?: Array<{ id: string; status?: Campaign["status"]; messages?: Campaign["messages"] }>;
  campaignsCreated?: CampaignCreate[];
  campaignsRemoved?: string[];
};

const FIELDS: Array<keyof ProspectFields> = ["societe", "metier", "prenom", "nom", "email", "telephone", "site", "ville", "code_postal", "siret", "source", "source_url", "collecte_le", "status", "relance", "heure", "waiting"];
const fieldsOf = (p: Prospect) => Object.fromEntries(FIELDS.map((k) => [k, k === "waiting" ? !!p.waiting : p[k]])) as ProspectFields;
const eventsOf = (p: Prospect, known?: Set<string>): EventRow[] => p.history.filter((e) => !known?.has(e.id)).map(({ id, at, kind, title, text }) => ({ id, at, kind, title, ...(text ? { text } : {}), prospectId: p.id }));

const recipientFields = (r: Recipient): RecipientFields => ({ state: r.state, next: r.next, reason: r.reason ?? null, opened: !!r.opened, replied: !!r.replied, registered: !!r.registered });

function byId<T extends { id: string }>(before: T[], after: T[]) {
  if (before === after) return { added: [], changed: [], removed: [] };
  const old = new Map(before.map((x) => [x.id, x]));
  const added: T[] = [];
  const changed: Array<[T, T]> = [];
  for (const x of after) {
    const y = old.get(x.id);
    if (!y) added.push(x);
    else if (y !== x) changed.push([y, x]);
    old.delete(x.id);
  }
  return { added, changed, removed: Array.from(old.keys()) };
}
const differs = (a: unknown, b: unknown) => a !== b && JSON.stringify(a) !== JSON.stringify(b);

const PROSPECTS = 500;
const ROWS = 2000;
function slices<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

/** Les changements, coupés en envois assez petits et rangés dans l'ordre où les écrire. */
export function patchesBetween(a: ProspectionState, b: ProspectionState): Patch[] {
  const out: Patch[] = [];
  const settings: Patch["settings"] = {
    ...(differs(a.sender, b.sender) ? { sender: b.sender } : {}),
    ...(a.limit !== b.limit ? { limit: b.limit } : {}),
    ...(differs(a.fallbacks, b.fallbacks) ? { fallbacks: b.fallbacks } : {}),
    ...(a.replyCopy !== b.replyCopy ? { replyCopy: b.replyCopy } : {}),
  };
  const templates = byId(a.templates, b.templates);
  const drafts = byId(a.drafts, b.drafts);
  const blocked = byId(a.blocked, b.blocked);
  const prospects = byId(a.prospects, b.prospects);
  const campaigns = byId(a.campaigns, b.campaigns);

  const small: Patch = {};
  if (Object.keys(settings).length) small.settings = settings;
  if (templates.added.length || templates.changed.length) small.templates = [...templates.added, ...templates.changed.map(([, x]) => x)];
  if (templates.removed.length) small.templatesRemoved = templates.removed;
  if (drafts.removed.length) small.draftsRemoved = drafts.removed;
  const campaignsChanged = campaigns.changed.flatMap(([x, y]) => {
    const change = { id: y.id, ...(x.status !== y.status ? { status: y.status } : {}), ...(differs(x.messages, y.messages) ? { messages: y.messages } : {}) };
    return Object.keys(change).length > 1 ? [change] : [];
  });
  if (campaignsChanged.length) small.campaignsChanged = campaignsChanged;
  if (campaigns.removed.length) small.campaignsRemoved = campaigns.removed;
  if (Object.keys(small).length) out.push(small);
  for (const d of [...drafts.added, ...drafts.changed.map(([, x]) => x)]) out.push({ drafts: [d] });

  for (const part of slices(blocked.removed, ROWS)) out.push({ blockedRemoved: part });
  for (const part of slices(blocked.added, ROWS)) out.push({ blocked: part });
  const calls = campaigns.changed.flatMap(([x, y]) => byId(x.recipients, y.recipients).changed.flatMap(([p, q]): CallDone[] => (q.sent.length > p.sent.length ? [{ campaignId: y.id, id: q.id, step: p.sent.length, made: !!q.sent[p.sent.length] }] : [])));
  const recipients = campaigns.changed.flatMap(([x, y]) =>
    byId(x.recipients, y.recipients).changed.flatMap(([p, q]): RecipientChange[] => {
      // Appel fait et suite en cours : la date de la suite vient du serveur.
      if (q.sent.length > p.sent.length && q.state !== "arrete") return [];
      const [old, now] = [recipientFields(p), recipientFields(q)];
      const fields = Object.fromEntries(Object.entries(now).filter(([k, v]) => old[k as keyof RecipientFields] !== v)) as Partial<RecipientFields>;
      return Object.keys(fields).length ? [{ campaignId: y.id, id: q.id, fields }] : [];
    }),
  );
  // Les arrêts d'abord : un appel noté peut faire partir l'e-mail suivant aussitôt.
  for (const part of slices(recipients, ROWS)) out.push({ recipients: part });
  if (calls.length) out.push({ calls });

  for (const part of slices(prospects.removed, ROWS)) out.push({ prospectsRemoved: part });
  for (const part of slices(prospects.added, PROSPECTS)) out.push({ prospectsAdded: part.map((p) => ({ id: p.id, ...fieldsOf(p), ...(p.optedOut ? { optedOut: true } : {}), ...(p.proId ? { proId: p.proId } : {}) })), events: part.flatMap((p) => eventsOf(p)) });
  const changed = prospects.changed.flatMap(([x, y]) => {
    const [old, now] = [fieldsOf(x), fieldsOf(y)];
    const fields = Object.fromEntries(FIELDS.filter((k) => old[k] !== now[k]).map((k) => [k, now[k]])) as Partial<ProspectFields>;
    const events = x.history === y.history ? [] : eventsOf(y, new Set(x.history.map((e) => e.id)));
    return Object.keys(fields).length || events.length ? [{ id: y.id, fields, events }] : [];
  });
  for (const part of slices(changed, PROSPECTS)) {
    out.push({ prospectsChanged: part.filter((p) => Object.keys(p.fields).length).map(({ id, fields }) => ({ id, fields })), events: part.flatMap((p) => p.events) });
  }
  for (const c of campaigns.added) out.push({ campaignsCreated: [{ id: c.id, name: c.name, created: c.created, messages: c.messages, ids: c.recipients.map((r) => r.id) }] });
  return out;
}
