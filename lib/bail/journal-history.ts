import type { DataChange, PrismaClient } from "@prisma/client";
import { getClientDisplayName } from "@/lib/actions/bail-audit-log";
import { fieldLabel, formatJournalValue } from "@/lib/fiche/journal-fields";
import { documentKindLabels } from "@/lib/utils/document-labels";
import type { HistoryEvent } from "@/lib/bail/history";

/**
 * Journal des modifications d'un dossier, mis en forme pour l'historique : les modifications des données (fiches des
 * clients, bien, bail) regroupées par auteur et par moment, et ce qui touche les pièces (dépôt, retrait,
 * validation, décision sur un diagnostic). Lu par l'équipe et, en lecture seule, par le notaire du dossier.
 */

const DATA_ENTITIES = new Set(["person", "entreprise", "client", "property", "bail", "commercialTerms"]);
/** Écart au-delà duquel deux modifications du même auteur font deux événements. */
const DATA_WINDOW = 15 * 60 * 1000;
const PIECE_WINDOW = 2 * 60 * 1000;

const SOURCE_TITLES: Record<string, string> = {
  CLIENT_FORM: "Réponses au formulaire",
  CLIENT_COMPLEMENT: "Réponse à une demande",
  TEAM: "Modifié par l'équipe",
  NOTAIRE: "Corrigé par le notaire",
  AI: "Lu par l'IA dans une pièce",
  SYSTEM: "Mise à jour automatique",
};

export const SOURCE_LABELS: Record<string, string> = {
  CLIENT_FORM: "Client",
  CLIENT_COMPLEMENT: "Client, sur demande",
  TEAM: "Équipe",
  NOTAIRE: "Notaire",
  AI: "IA",
  SYSTEM: "Automatique",
};

type Row = Pick<
  DataChange,
  "id" | "action" | "entity" | "entityId" | "field" | "oldValue" | "newValue" | "label" | "clientId" | "personId" | "entrepriseId" | "source" | "documentId" | "actorId" | "actorName" | "createdAt"
>;

/** Point de contrôle sans libellé enregistré : on le devine de sa clé (« doc:ID_IDENTITY:… »). */
function checkLabel(row: Row): string {
  if (row.label) return row.label;
  const key = (row.newValue ?? "").replace(/^(notaire:|retire:)+/, "").split("#")[0];
  if (key.startsWith("doc:")) return documentKindLabels[key.split(":")[1]] ?? "Pièce";
  return "Point de contrôle";
}

function plural(count: number, one: string, many: string) {
  return count > 1 ? `${count} ${many}` : one;
}

interface Group {
  key: string;
  rows: Row[];
  last: number;
}

/** Regroupe les lignes d'un même auteur proches dans le temps (ordre chronologique). */
function groupRows(rows: Row[], keyOf: (row: Row) => string, window: number): Group[] {
  const open = new Map<string, Group>();
  const groups: Group[] = [];
  for (const row of rows) {
    const key = keyOf(row);
    const at = +row.createdAt;
    const current = open.get(key);
    if (current && at - current.last <= window) {
      current.rows.push(row);
      current.last = at;
    } else {
      const group = { key, rows: [row], last: at };
      open.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}

export async function buildJournalEvents(db: PrismaClient, bailId: string): Promise<HistoryEvent[]> {
  const bail = await db.bail.findUnique({
    where: { id: bailId },
    select: {
      propertyId: true,
      property: { select: { ownerId: true } },
      parties: {
        select: {
          id: true,
          type: true,
          persons: { orderBy: { isPrimary: "desc" }, select: { id: true, firstName: true, lastName: true, email: true } },
          entreprise: { select: { id: true, legalName: true, name: true, email: true } },
        },
      },
    },
  });
  if (!bail) return [];

  const clientIds = [...new Set([...bail.parties.map((p) => p.id), bail.property?.ownerId].filter((id): id is string => !!id))];
  const personIds = bail.parties.flatMap((p) => p.persons.map((person) => person.id));
  const entrepriseIds = bail.parties.map((p) => p.entreprise?.id).filter((id): id is string => !!id);
  const outside = { propertyId: null, bailId: null };

  const rows: Row[] = await db.dataChange.findMany({
    where: {
      OR: [
        { bailId },
        { propertyId: bail.propertyId, bailId: null },
        { clientId: { in: clientIds }, ...outside },
        ...(personIds.length ? [{ personId: { in: personIds }, ...outside }] : []),
        ...(entrepriseIds.length ? [{ entrepriseId: { in: entrepriseIds }, ...outside }] : []),
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 5000,
  });
  if (rows.length === 0) return [];

  // Noms actuels : la ligne garde le nom d'avant la modification (ou l'e-mail, à la création).
  const personNames = new Map<string, string>();
  const clientNames = new Map<string, string>();
  for (const party of bail.parties) {
    const name = getClientDisplayName(party);
    if (name) clientNames.set(party.id, name);
    for (const person of party.persons) {
      const full = [person.firstName, person.lastName].filter(Boolean).join(" ") || person.email;
      if (full) personNames.set(person.id, full);
    }
    if (party.entreprise) personNames.set(party.entreprise.id, party.entreprise.legalName || party.entreprise.name || party.entreprise.email);
  }

  const documentIds = [...new Set(rows.map((row) => row.documentId).filter((id): id is string => !!id))];
  const documents = documentIds.length
    ? await db.document.findMany({ where: { id: { in: documentIds } }, select: { id: true, label: true, kind: true } })
    : [];
  const documentLabel = (id: string | null) => {
    const doc = documents.find((d) => d.id === id);
    return doc ? doc.label || documentKindLabels[doc.kind] || doc.kind : null;
  };

  const subjectOf = (row: Row): string => {
    switch (row.entity) {
      case "person":
        return personNames.get(row.entityId ?? "") || row.label || "Une personne";
      case "entreprise":
        return personNames.get(row.entityId ?? "") || row.label || "La société";
      case "client":
        return clientNames.get(row.clientId ?? "") || "Le foyer";
      case "property":
        return "Le logement";
      case "bail":
        return "Le bail";
      case "commercialTerms":
        return "Conditions commerciales";
      default:
        return row.label || "";
    }
  };

  const events: HistoryEvent[] = [];
  const actorKey = (row: Row) => `${row.source}|${row.actorId ?? row.actorName ?? ""}`;

  // Données : une ligne par champ, la première valeur et la dernière de l'événement.
  const dataRows = rows.filter((row) => DATA_ENTITIES.has(row.entity));
  for (const group of groupRows(dataRows, (row) => `${actorKey(row)}|${row.documentId ?? ""}`, DATA_WINDOW)) {
    const first = group.rows[0];
    const last = group.rows[group.rows.length - 1];
    const fields = new Map<string, { subject: string; field: string; from: string | null; to: string | null }>();
    const removed: string[] = [];
    const created = new Set<string>();
    for (const row of group.rows) {
      const subject = subjectOf(row);
      if (row.action === "DELETE") {
        removed.push(row.label || subject);
        continue;
      }
      if (!row.field) {
        created.add(subject);
        continue;
      }
      // Formulaire du client, enregistré au fil de la saisie : seule la valeur finale compte. Ailleurs (équipe,
      // notaire, IA), chaque enregistrement est gardé, même s'il revient à l'ancienne valeur.
      const key = row.source === "CLIENT_FORM" ? `${row.entity}|${row.entityId ?? ""}|${row.field}` : row.id;
      const entry = fields.get(key);
      if (entry) entry.to = row.newValue;
      else fields.set(key, { subject, field: row.field, from: row.oldValue, to: row.newValue });
    }
    const changes = [...fields.values()].filter((change) => change.from !== change.to);
    const subjects = [...new Set(changes.map((change) => change.subject))];
    if (changes.length === 0 && removed.length === 0 && created.size === 0) continue;

    const many = subjects.length > 1;
    const single = subjects.length === 1 && removed.length === 0 ? subjects[0] : null;
    events.push({
      id: `journal-${first.id}`,
      at: last.createdAt.toISOString(),
      category: "modifications",
      icon: first.source === "AI" ? "ai" : "edit",
      tone: first.source === "AI" ? "violet" : first.source === "NOTAIRE" ? "violet" : first.source === "TEAM" ? "primary" : "sky",
      title: `${SOURCE_TITLES[first.source] ?? "Modification"}${single ? ` · ${single}` : ""}`,
      actor: first.source === "SYSTEM" ? null : first.actorName,
      source: SOURCE_LABELS[first.source],
      detail: first.documentId ? `Pièce : ${documentLabel(first.documentId) ?? "pièce supprimée depuis"}` : null,
      changes: changes.map((change) => ({
        label: many ? `${change.subject} · ${fieldLabel(change.field)}` : fieldLabel(change.field),
        from: formatJournalValue(change.field, change.from),
        to: formatJournalValue(change.field, change.to),
      })),
      items: [
        ...[...created].filter((subject) => !subjects.includes(subject)).map((subject) => `Fiche créée : ${subject}`),
        ...removed.map((label) => `Retiré : ${label}`),
      ],
    });
  }

  // Pièces, validations et décisions : regroupées par geste (plusieurs pièces déposées d'un coup = un événement).
  const pieceRows = rows.filter((row) => !DATA_ENTITIES.has(row.entity));
  const kindOf = (row: Row) => {
    if (row.entity === "document" && row.action === "UPDATE") {
      if (row.field === "document.archivedAt") return row.newValue ? "doc-archived" : "doc-restored";
      return "doc-updated";
    }
    return `${row.entity}-${row.action}`;
  };
  for (const group of groupRows(pieceRows, (row) => `${kindOf(row)}|${actorKey(row)}`, PIECE_WINDOW)) {
    const first = group.rows[0];
    const last = group.rows[group.rows.length - 1];
    const kind = kindOf(first);
    const labels = [...new Set(group.rows.map((row) => (row.entity === "check" ? checkLabel(row) : row.label || "Pièce")))];
    const byNotaire = first.source === "NOTAIRE";
    const base = {
      id: `journal-${first.id}`,
      at: last.createdAt.toISOString(),
      category: "pieces" as const,
      actor: first.source === "SYSTEM" ? null : first.actorName,
      source: SOURCE_LABELS[first.source],
      items: labels,
    };
    const count = labels.length;
    switch (kind) {
      case "document-CREATE":
        events.push({ ...base, icon: "document", tone: "sky", title: plural(count, "Pièce ajoutée", "pièces ajoutées") });
        break;
      case "doc-updated":
        events.push({ ...base, icon: "document", tone: "sky", title: plural(count, "Pièce remplacée", "pièces remplacées") });
        break;
      case "doc-archived":
        events.push({ ...base, icon: "documentRemoved", tone: "slate", title: plural(count, "Pièce retirée du dossier", "pièces retirées du dossier") });
        break;
      case "doc-restored":
        events.push({ ...base, icon: "document", tone: "sky", title: plural(count, "Pièce remise dans le dossier", "pièces remises dans le dossier") });
        break;
      case "document-DELETE":
        events.push({ ...base, icon: "documentRemoved", tone: "red", title: plural(count, "Pièce supprimée", "pièces supprimées") });
        break;
      case "check-CREATE":
        events.push({
          ...base,
          icon: "check",
          tone: "green",
          title: byNotaire ? plural(count, "Validé par le notaire", "points validés par le notaire") : plural(count, "Point validé", "points validés"),
        });
        break;
      case "check-DELETE":
        events.push({
          ...base,
          icon: "uncheck",
          tone: "amber",
          title: byNotaire ? plural(count, "Validation du notaire retirée", "validations du notaire retirées") : plural(count, "Validation retirée", "validations retirées"),
        });
        break;
      case "diagnosticDecision-CREATE":
        events.push({ ...base, icon: "decision", tone: "primary", title: plural(count, "Décision sur un diagnostic", "décisions sur les diagnostics") });
        break;
      case "diagnosticDecision-UPDATE":
        events.push({ ...base, icon: "uncheck", tone: "amber", title: plural(count, "Décision sur un diagnostic annulée", "décisions sur les diagnostics annulées") });
        break;
      default:
        break;
    }
  }

  return events;
}
