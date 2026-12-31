// Module serveur interne : lecture et écriture de la prospection en base. Les actions vérifient les droits avant.
import { Prisma, type Affiliate, type Prospect as ProspectRow, type ProspectionSettings } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parisDay } from "@/lib/affiliation/format";
import { isProductionEmailEnvironment } from "@/lib/email-test-marker";
import { resolveTeamNotificationsSafely } from "@/lib/notifications/notify";
import type { Patch } from "./patch";
import { phoneReady } from "@/lib/telephony/zadarma";
import { advance, canSend, displayName, isCall, DEFAULT_FALLBACKS, DEFAULT_TEMPLATES, matchesBlocked, sendDay, type Blocked, type Campaign, type CampaignDraft, type KnownPro, type MailMeta, type Prospect, type ProspectEvent, type ProspectionState, type Recipient, type Template } from "./rules";

export type Db = Prisma.TransactionClient | typeof prisma;

/* ---------- Réglages et modèles de départ ---------- */

const SETTINGS_ID = "default";
export async function prospectionSettings(db: Db = prisma): Promise<ProspectionSettings> {
  const found = await db.prospectionSettings.findUnique({ where: { id: SETTINGS_ID } });
  if (found) return found;
  // Première ouverture : réglages vides et messages de départ. Deux personnes à la fois : une seule création.
  await db.prospectionSettings.createMany({ data: [{ id: SETTINGS_ID, fallbacks: DEFAULT_FALLBACKS }], skipDuplicates: true });
  const at = Date.now();
  await db.prospectTemplate.createMany({ data: DEFAULT_TEMPLATES.map((t, i) => ({ ...t, createdAt: new Date(at + i) })), skipDuplicates: true });
  return db.prospectionSettings.findUniqueOrThrow({ where: { id: SETTINGS_ID } });
}
export const settingsState = (s: ProspectionSettings): Pick<ProspectionState, "limit" | "sender" | "fallbacks" | "replyCopy"> => ({
  limit: s.dailyLimit,
  replyCopy: s.replyCopy,
  sender: { name: s.senderName, role: s.senderRole, email: s.senderEmail },
  fallbacks: { ...DEFAULT_FALLBACKS, ...((s.fallbacks as Record<string, string> | null) ?? {}) },
});

export const toProspect = (p: ProspectRow): Prospect => ({
  id: p.id, societe: p.societe, metier: p.metier as Prospect["metier"], prenom: p.prenom, nom: p.nom, email: p.email, telephone: p.telephone, site: p.site, ville: p.ville,
  code_postal: p.codePostal, siret: p.siret, source: p.source, source_url: p.sourceUrl, collecte_le: p.collecteLe,
  status: p.status as Prospect["status"], relance: p.relance, heure: p.heure, waiting: p.waiting, optedOut: p.optedOut, proId: p.affiliateId ?? undefined, history: [],
});
const toBlocked = (b: { id: string; societe: string; ville: string; email: string; telephone: string; siret: string; day: string }): Blocked => ({ id: b.id, societe: b.societe, ville: b.ville, email: b.email, telephone: b.telephone, siret: b.siret, at: b.day });
export const loadBlocked = async (db: Db = prisma) => (await db.prospectBlocked.findMany({ orderBy: { createdAt: "desc" } })).map(toBlocked);

/* ---------- Lecture ---------- */

/** Les messages plus longs se lisent à l'ouverture de la fiche. */
const SHORT = 200;
const ALWAYS = new Set(["reponse", "note", "appel", "statut"]);
/** Ce qui se lit comme une conversation porte son heure. */
/** Un événement noté après coup est rangé à midi pile : son heure n'est pas connue. */
const timed = (d: Date) => { const gap = 12 * 3_600_000 - (d.getTime() % 86_400_000); return gap < 0 || gap >= 1000; };
function mailOf(meta: Prisma.JsonValue): Pick<ProspectEvent, "mail"> {
  if (!meta || typeof meta !== "object") return {};
  const { subject, from, files, quoted, unsure, signature, social } = meta as MailMeta;
  return { mail: { subject, from, files, quoted, unsure, signature, social } };
}

/** Jamais contactés et rien de prévu : ils ne servent qu'à la liste et aux nouvelles campagnes. */
const ASLEEP = Prisma.sql`(p."status" = 'a_contacter' AND p."relance" IS NULL AND NOT p."waiting" AND NOT p."optedOut" AND p."affiliateId" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "ProspectRecipient" r WHERE r."prospectId" = p."id")
  AND NOT EXISTS (SELECT 1 FROM "ProspectEvent" e WHERE e."prospectId" = p."id" AND e."kind" NOT IN ('import', 'note')))`;
/** Combien ils sont, et une empreinte : tant qu'elle ne change pas, le navigateur garde ceux qu'il a déjà. */
async function asleep() {
  const [row] = await prisma.$queryRaw<Array<{ n: number; stamp: string }>>`
    SELECT COUNT(*)::int AS n, COALESCE(md5(string_agg(x.k, ',' ORDER BY x.k)), '') AS stamp
    FROM (SELECT p."id" || p."updatedAt"::text || (SELECT COUNT(*) FROM "ProspectEvent" e WHERE e."prospectId" = p."id")::text AS k FROM "Prospect" p WHERE ${ASLEEP}) x`;
  return row;
}
/** Les plus récents partent avec la première réponse : la première page de la liste est complète tout de suite. */
const FIRST = 50;

type EventLine = { id: string; prospectId: string; day: string; kind: string; title: string; text: string | null; createdAt: Date; meta: Prisma.JsonValue };
const eventsFor = (ids: string[]) => prisma.$queryRaw<EventLine[]>`SELECT "id", "prospectId", "day", "kind", "title", "text", "createdAt", "meta" FROM "ProspectEvent" WHERE "prospectId" = ANY(${ids}) ORDER BY "createdAt" DESC`;

/** Les fiches telles que le navigateur les reçoit. Les cases vides et les longs messages ne sont pas envoyés. */
async function people(rows: ProspectRow[]) {
  const events = rows.length ? await eventsFor(rows.map((p) => p.id)) : [];
  const history = new Map<string, ProspectEvent[]>();
  for (const e of events) {
    const list = history.get(e.prospectId) ?? [];
    const keep = !!e.text && (e.text.length <= SHORT || ALWAYS.has(e.kind));
    list.push({ id: e.id, at: e.day, kind: e.kind as ProspectEvent["kind"], title: e.title, ...(keep ? { text: e.text! } : e.text ? { more: true } : {}), ...(timed(e.createdAt) ? { time: e.createdAt.toISOString() } : {}), ...mailOf(e.meta) });
    history.set(e.prospectId, list);
  }
  return rows.map((row) => {
    const p = toProspect(row);
    return { ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false)), cree: row.createdAt.getTime(), history: history.get(p.id) ?? [] };
  });
}

/** Le reste de la liste : les personnes jamais contactées. */
export async function loadAsleep() {
  const { stamp } = await asleep();
  return { stamp, prospects: await people(await prisma.$queryRaw<ProspectRow[]>`SELECT p.* FROM "Prospect" p WHERE ${ASLEEP} ORDER BY p."createdAt" DESC, p."id" ASC`) };
}

/** Tout ce qui sert dès l'ouverture : les personnes suivies, les campagnes et les réglages. */
export async function loadProspectionState() {
  const settings = await prospectionSettings();
  const [rest, awake, first, templates, campaigns, recipients, drafts, blocked, pros] = await Promise.all([
    asleep(),
    prisma.$queryRaw<ProspectRow[]>`SELECT p.* FROM "Prospect" p WHERE NOT ${ASLEEP}`,
    prisma.$queryRaw<ProspectRow[]>`SELECT p.* FROM "Prospect" p WHERE ${ASLEEP} ORDER BY p."createdAt" DESC, p."id" ASC LIMIT ${FIRST}`,
    prisma.prospectTemplate.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.prospectCampaign.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.prospectRecipient.findMany({ orderBy: { position: "asc" } }),
    prisma.prospectDraft.findMany({ orderBy: { createdAt: "desc" } }),
    loadBlocked(),
    prisma.affiliate.findMany({ select: { id: true, company: true, email: true, code: true, createdAt: true, status: true, _count: { select: { referrals: true } } } }),
  ]);
  // Contacté entre deux lectures : une seule fiche par personne.
  const seen = new Set(awake.map((p) => p.id));
  const shown = [...awake, ...first.filter((p) => !seen.has(p.id))].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1));
  const targets = new Map<string, Recipient[]>();
  for (const r of recipients) {
    const list = targets.get(r.campaignId) ?? [];
    list.push({ id: r.prospectId, company: r.company, sent: r.sent, next: r.next, state: r.state as Recipient["state"], ...(r.reason ? { reason: r.reason } : {}), ...(r.opened ? { opened: true } : {}), ...(r.replied ? { replied: true } : {}), ...(r.registered ? { registered: true } : {}) });
    targets.set(r.campaignId, list);
  }
  return {
    day: parisDay(),
    ...settingsState(settings),
    testSite: !isProductionEmailEnvironment(),
    phone: phoneReady(),
    templates: templates.map((t): Template => ({ id: t.id, kind: t.kind as Template["kind"], name: t.name, subject: t.subject, body: t.body })),
    campaigns: campaigns.map((c): Campaign => ({ id: c.id, name: c.name, created: c.day, time: c.createdAt.toISOString(), messages: c.messages as Campaign["messages"], status: c.status as Campaign["status"], recipients: targets.get(c.id) ?? [] })),
    drafts: drafts.map((d) => ({ ...(d.data as object), id: d.id, at: d.day }) as CampaignDraft),
    blocked,
    pros: pros.map((x): KnownPro => ({ id: x.id, company: x.company, email: x.email, code: x.code, day: parisDay(x.createdAt), owners: x._count.referrals, ...(x.status === "SUSPENDED" || x.status === "REFUSED" ? { off: true } : {}) })),
    prospects: await people(shown),
    stamp: rest.stamp,
    later: Math.max(0, rest.n - first.length),
  };
}

export async function loadEventTexts(prospectIds: string[]): Promise<Record<string, string>> {
  const rows = await prisma.prospectEvent.findMany({ where: { prospectId: { in: prospectIds }, text: { not: null } }, select: { id: true, text: true } });
  return Object.fromEntries(rows.map((r) => [r.id, r.text!]));
}

/* ---------- Écriture ---------- */

const COLUMNS = { code_postal: "codePostal", source_url: "sourceUrl", collecte_le: "collecteLe" } as const;
const columns = (fields: object) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [COLUMNS[k as keyof typeof COLUMNS] ?? k, v]));
function groupBy<T>(list: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of list) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return Array.from(groups.values());
}

export class PatchError extends Error {}

/** Écrit ce que le navigateur a changé. Renvoie si une campagne doit partir, et si un e-mail suivra un appel. */
export async function applyPatch(patch: Patch, author: string): Promise<{ launch: boolean; called: boolean }> {
  const today = parisDay();
  // Un historique remis en place garde ses dates, mais rien ne peut être daté du futur.
  const past = (day: string) => (day > today ? today : day);
  const settings = await prospectionSettings();
  let launch = false;
  let called = false;
  await prisma.$transaction(async (db) => {
    if (patch.settings) {
      const { sender, limit, fallbacks, replyCopy } = patch.settings;
      await db.prospectionSettings.update({
        where: { id: SETTINGS_ID },
        data: { ...(sender ? { senderName: sender.name, senderRole: sender.role, senderEmail: sender.email } : {}), ...(limit !== undefined ? { dailyLimit: limit } : {}), ...(fallbacks ? { fallbacks } : {}), ...(replyCopy !== undefined ? { replyCopy } : {}) },
      });
    }
    for (const t of patch.templates ?? []) await db.prospectTemplate.upsert({ where: { id: t.id }, create: t, update: { name: t.name, subject: t.subject, body: t.body } });
    if (patch.templatesRemoved?.length) await db.prospectTemplate.deleteMany({ where: { id: { in: patch.templatesRemoved } } });
    for (const { id, at: _at, ...data } of patch.drafts ?? []) await db.prospectDraft.upsert({ where: { id }, create: { id, day: today, data }, update: { day: today, data } });
    if (patch.draftsRemoved?.length) await db.prospectDraft.deleteMany({ where: { id: { in: patch.draftsRemoved } } });

    if (patch.blockedRemoved?.length) {
      // Une désinscription faite par la personne elle-même ne se lève jamais d'ici.
      const own = (await db.prospect.findMany({ where: { optedOut: true } })).map(toProspect);
      const rows = (await db.prospectBlocked.findMany({ where: { id: { in: patch.blockedRemoved } } })).map(toBlocked);
      await db.prospectBlocked.deleteMany({ where: { id: { in: rows.filter((b) => !own.some((p) => matchesBlocked(p, b))).map((b) => b.id) } } });
    }
    if (patch.blocked?.length) await db.prospectBlocked.createMany({ data: patch.blocked.map(({ at, ...b }) => ({ ...b, day: past(at) })), skipDuplicates: true });

    for (const group of groupBy(patch.recipients ?? [], (r) => `${r.campaignId}|${JSON.stringify(r.fields)}`)) {
      await db.prospectRecipient.updateMany({ where: { campaignId: group[0].campaignId, prospectId: { in: group.map((r) => r.id) } }, data: group[0].fields });
    }
    for (const call of patch.calls ?? []) {
      const key = { campaignId: call.campaignId, prospectId: call.id };
      const [r, p] = await Promise.all([db.prospectRecipient.findUnique({ where: { campaignId_prospectId: key }, include: { campaign: true } }), db.prospect.findUnique({ where: { id: call.id }, select: { telephone: true } })]);
      const messages = (r?.campaign.messages ?? []) as Campaign["messages"];
      // Noté deux fois, ou la personne a répondu entre-temps : rien à refaire.
      if (!r || r.sent.length !== call.step || !isCall(messages[call.step])) continue;
      if (r.state !== "en_cours") {
        if (call.made) await db.prospectRecipient.updateMany({ where: { ...key, state: { not: "en_cours" }, sent: { equals: r.sent } }, data: { sent: [...r.sent, today] } });
        continue;
      }
      const then = advance(messages, [...r.sent, call.made ? today : ""], call.made && !!p?.telephone);
      await db.prospectRecipient.updateMany({ where: { ...key, state: "en_cours", sent: { equals: r.sent } }, data: then });
      if (then.next && then.next <= today) { if (call.made) called = true; else launch = true; }
    }
    // Ses personnes et leur historique restent : seul le parcours disparaît.
    if (patch.campaignsRemoved?.length) await db.prospectCampaign.deleteMany({ where: { id: { in: patch.campaignsRemoved } } });
    for (const c of patch.campaignsChanged ?? []) {
      const old = await db.prospectCampaign.findUnique({ where: { id: c.id }, include: { recipients: { select: { sent: true } } } });
      if (!old || old.status === "arrete") continue;
      let messages: Campaign["messages"] | undefined;
      if (c.messages) {
        // Un message déjà parti chez quelqu'un ne change plus.
        const sent = Math.max(0, ...old.recipients.map((r) => r.sent.length));
        messages = (old.messages as Campaign["messages"]).map((m, i) => {
          const now = c.messages![i];
          if (!now || (i < sent && !isCall(m))) return m;
          // Le script d'un appel se corrige même après les premiers appels. Une étape ne change jamais de nature.
          return isCall(m) ? { ...m, body: now.body, delay: i < sent ? m.delay : now.delay } : { subject: now.subject, body: now.body, delay: now.delay };
        });
      }
      await db.prospectCampaign.update({ where: { id: c.id }, data: { ...(c.status ? { status: c.status } : {}), ...(messages ? { messages } : {}) } });
      if (c.status === "en_cours") launch = true;
    }

    if (patch.prospectsRemoved?.length) await db.prospect.deleteMany({ where: { id: { in: patch.prospectsRemoved } } });
    const now = Date.now();
    if (patch.prospectsAdded?.length) {
      const pros = new Set((await db.affiliate.findMany({ select: { id: true } })).map((a) => a.id));
      await db.prospect.createMany({
        data: patch.prospectsAdded.map(({ id, optedOut, proId, ...fields }, i) => ({ id, ...(columns(fields) as Omit<Prisma.ProspectCreateManyInput, "id">), optedOut: !!optedOut, affiliateId: proId && pros.has(proId) ? proId : null, createdAt: new Date(now - i) })),
        skipDuplicates: true,
      });
    }
    for (const group of groupBy(patch.prospectsChanged ?? [], (p) => JSON.stringify(p.fields))) {
      const ids = group.map((p) => p.id);
      const { status, relance, heure, waiting, ...contact } = group[0].fields;
      const follow = { ...(status !== undefined ? { status } : {}), ...(relance !== undefined ? { relance } : {}), ...(heure !== undefined ? { heure } : {}), ...(waiting !== undefined ? { waiting } : {}) };
      if (Object.keys(contact).length) await db.prospect.updateMany({ where: { id: { in: ids } }, data: columns(contact) });
      // Le suivi d'une personne désinscrite ou inscrite ne change plus à la main.
      if (Object.keys(follow).length) await db.prospect.updateMany({ where: { id: { in: ids }, optedOut: false, ...(status !== undefined ? { affiliateId: null } : {}) }, data: follow });
    }
    if (patch.events?.length) {
      const known = new Set((await db.prospect.findMany({ where: { id: { in: Array.from(new Set(patch.events.map((e) => e.prospectId))) } }, select: { id: true } })).map((p) => p.id));
      const rank = new Map<string, number>();
      await db.prospectEvent.createMany({
        data: patch.events.filter((e) => known.has(e.prospectId)).map((e) => {
          // Du plus récent au plus ancien : une milliseconde d'écart garde l'ordre.
          const i = rank.get(e.prospectId) ?? 0;
          rank.set(e.prospectId, i + 1);
          return { id: e.id, prospectId: e.prospectId, day: past(e.at), kind: e.kind, title: e.title, text: e.text ?? null, authorName: author, createdAt: new Date((e.at < today ? Date.parse(`${e.at}T12:00:00Z`) : now) - i) };
        }),
        skipDuplicates: true,
      });
    }

    for (const c of patch.campaignsCreated ?? []) {
      if (!canSend(settingsState(settings))) throw new PatchError("Remplissez d'abord l'adresse d'envoi et le nombre d'e-mails par jour, dans Réglages.");
      const [rows, busy] = await Promise.all([
        db.prospect.findMany({ where: { id: { in: c.ids }, email: { not: "" }, optedOut: false, waiting: false, status: { in: ["a_contacter", "contacte"] } }, select: { id: true, societe: true, prenom: true, nom: true, email: true, telephone: true } }),
        // Lancée au même moment par quelqu'un d'autre : personne n'est dans deux campagnes à la fois.
        db.prospectRecipient.findMany({ where: { prospectId: { in: c.ids }, state: "en_cours", campaign: { status: { not: "arrete" } } }, select: { prospectId: true } }),
      ]);
      const taken = new Set(busy.map((r) => r.prospectId));
      const names = new Map(rows.filter((p) => !taken.has(p.id)).map((p) => [p.id, displayName(p)]));
      const ids = c.ids.filter((id) => names.has(id));
      if (!ids.length) throw new PatchError("Ces personnes sont déjà dans une campagne, ou ne peuvent plus recevoir d'e-mail.");
      await db.prospectCampaign.create({ data: { id: c.id, name: c.name, day: today, messages: c.messages, status: "en_cours" } });
      const next = sendDay(today);
      await db.prospectRecipient.createMany({ data: ids.map((id, position) => ({ campaignId: c.id, prospectId: id, company: names.get(id)!, position, next })) });
      launch = true;
    }
  }, { timeout: 60_000, maxWait: 10_000 });
  // Réponse traitée par quelqu'un de l'équipe : l'alerte se ferme pour tous.
  const treated = (patch.prospectsChanged ?? []).filter((p) => p.fields.waiting === false).slice(0, 50);
  for (const p of treated) await resolveTeamNotificationsSafely({ targetType: "PROSPECT", targetId: p.id });
  return { launch, called };
}

/* ---------- Ce que la personne fait de son côté ---------- */

/** Arrête la suite automatique de cette personne, dans toutes les campagnes. */
export async function stopFollowUps(prospectId: string, reason: string, extra: { opened?: boolean; replied?: boolean; registered?: boolean } = {}, db: Db = prisma) {
  if (Object.keys(extra).length) await db.prospectRecipient.updateMany({ where: { prospectId, sent: { isEmpty: false } }, data: extra });
  await db.prospectRecipient.updateMany({ where: { prospectId, state: "en_cours" }, data: { state: "arrete", reason, next: null } });
}

/** Désinscription : tout de suite, sans condition, et pour toujours. */
export async function optOut(prospectId: string, title = "Il s'est désinscrit avec le lien de l'e-mail"): Promise<boolean> {
  const p = await prisma.prospect.findUnique({ where: { id: prospectId } });
  if (!p) return false;
  if (p.optedOut) return true;
  const day = parisDay();
  await prisma.$transaction(async (db) => {
    const { count } = await db.prospect.updateMany({ where: { id: p.id, optedOut: false }, data: { optedOut: true, status: "stop", waiting: false, relance: null, heure: null } });
    if (!count) return;
    await db.prospectBlocked.createMany({ data: [{ id: `n-${p.id}`, societe: p.societe, ville: p.ville, email: p.email, telephone: p.telephone, siret: p.siret, day }], skipDuplicates: true });
    await db.prospectEvent.create({ data: { id: `stop-${p.id}`, prospectId: p.id, day, kind: "stop", title } });
    await stopFollowUps(p.id, "S'est désinscrit", { opened: true }, db);
  });
  return true;
}

/** Un professionnel vient de s'inscrire : sa fiche de prospect passe en « Inscrit », les relances s'arrêtent. */
export async function linkProspectToAffiliate(pro: Affiliate, prospectId: string | null) {
  const p =
    (prospectId ? await prisma.prospect.findUnique({ where: { id: prospectId } }) : null) ??
    (await prisma.prospect.findFirst({ where: { OR: [{ email: pro.email.toLowerCase() }, { siret: pro.siret }] }, orderBy: { createdAt: "desc" } }));
  if (!p || (p.affiliateId && p.affiliateId !== pro.id)) return;
  const day = parisDay();
  await prisma.$transaction(async (db) => {
    await db.prospect.update({ where: { id: p.id }, data: { affiliateId: pro.id, waiting: false, relance: null, heure: null, ...(p.optedOut ? {} : { status: "inscrit" }) } });
    await db.affiliate.update({ where: { id: pro.id }, data: { prospectId: p.id } });
    await db.prospectEvent.createMany({ data: [{ id: `inscrit-${p.id}`, prospectId: p.id, day, kind: "inscrit", title: "Il a créé son compte pro" }], skipDuplicates: true });
    await stopFollowUps(p.id, "Inscrit", { opened: true, registered: true }, db);
  });
}

/** Retour de Resend sur un e-mail de prospection. « false » : cet e-mail n'en est pas un. */
export async function handleProspectMailEvent(messageId: string | undefined, type: string, why: string): Promise<boolean> {
  if (!messageId) return false;
  const mail = await prisma.prospectEvent.findUnique({ where: { messageId }, include: { prospect: true } });
  if (!mail) return false;
  const p = mail.prospect;
  const day = parisDay();
  if (type === "email.opened" || type === "email.clicked") {
    const { count } = await prisma.prospectEvent.createMany({ data: [{ id: `ouvert-${mail.id}`, prospectId: p.id, day, kind: "ouvert", title: "E-mail ouvert" }], skipDuplicates: true });
    // L'identifiant d'un e-mail de campagne commence par celui de la campagne.
    if (count) await prisma.prospectRecipient.updateMany({ where: { prospectId: p.id, campaignId: mail.id.split(":")[0] }, data: { opened: true } });
  } else if (type === "email.complained") {
    await optOut(p.id, "Il a signalé l'e-mail comme indésirable");
  } else if (type === "email.bounced" && why) {
    await prisma.$transaction(async (db) => {
      const { count } = await db.prospectEvent.createMany({ data: [{ id: `erreur-${mail.id}`, prospectId: p.id, day, kind: "statut", title: "Adresse e-mail en erreur, retirée", text: `${p.email} : ${why}.` }], skipDuplicates: true });
      if (!count) return;
      await db.prospect.update({ where: { id: p.id }, data: { email: "" } });
      await stopFollowUps(p.id, "Adresse en erreur", {}, db);
    });
  }
  return true;
}
