// Côté serveur uniquement : état de la comparution d'un dossier du notaire, lu dans la fiche client (remplie par
// le client, complétée par la lecture des pièces et par le notaire) et son journal, et contrôle d'accès.

import { ClientType, DataChangeSource, DocumentKind, ProfilType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { SENT_DOCUMENTS } from "@/lib/complements/sent";
import { getMaritalDocumentKind } from "@/lib/rules/dossier-rules";
import { isDiagnosticAnalysisConfigured } from "@/lib/diagnostics/openai";
import { PACS_FROM_COLUMN, fromColumn, journalField, niceName } from "./fiche";
import {
  COMPANY_FIELDS,
  HOUSEHOLD_FIELDS,
  PERSON_FIELDS,
  sameText,
  upperName,
  type CompanyFieldKey,
  type ComparutionFoyer,
  type ComparutionPiece,
  type ComparutionState,
  type FieldValue,
  type HouseholdFieldKey,
  type PersonFieldKey,
  type ReadingStatus,
  type ValueSource,
} from "./model";

/** Taille totale envoyée à OpenAI pour une partie (fichiers encodés en base64). */
export const MAX_READING_BYTES = 40 * 1024 * 1024;
/** Lecture « en cours » depuis plus longtemps : interrompue (la fonction serveur s'arrête à 5 minutes). */
export const READING_STALE_MS = 6 * 60 * 1000;

/* -------------------------------------------------------------------------- */
/*                                   Accès                                    */
/* -------------------------------------------------------------------------- */

/** Notaire assigné au dossier (ou administrateur, comme le reste de l'espace notaire). */
export async function comparutionAccess(assignmentId: string) {
  const user = await getCurrentUser();
  if (!user || (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR)) return null;
  const assignment = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: assignmentId },
    select: { id: true, notaireId: true, bailId: true },
  });
  if (!assignment?.bailId) return null;
  if (user.role === Role.NOTAIRE && assignment.notaireId !== user.id) return null;
  return { user, assignmentId: assignment.id, bailId: assignment.bailId };
}

/* -------------------------------------------------------------------------- */
/*                                 Chargement                                 */
/* -------------------------------------------------------------------------- */

const docSelect = { id: true, kind: true, label: true, fileKey: true, mimeType: true, size: true, createdAt: true } as const;

export async function loadBailForComparution(bailId: string) {
  return prisma.bail.findUnique({
    where: { id: bailId },
    select: {
      id: true,
      bailFamily: true,
      property: { select: { fullAddress: true } },
      parties: {
        orderBy: { createdAt: "asc" },
        include: {
          persons: {
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
            include: { documents: { where: SENT_DOCUMENTS, select: docSelect } },
          },
          entreprise: { include: { documents: { where: SENT_DOCUMENTS, select: docSelect } } },
          documents: { where: { personId: null, entrepriseId: null, propertyId: null, bailId: null, ...SENT_DOCUMENTS }, select: docSelect },
          comparutionAnalyses: { orderBy: { createdAt: "desc" }, take: 10 },
        },
      },
    },
  });
}
type LoadedBail = NonNullable<Awaited<ReturnType<typeof loadBailForComparution>>>;
export type LoadedParty = LoadedBail["parties"][number];
type LoadedDoc = { id: string; kind: DocumentKind; label: string | null; fileKey: string; mimeType: string | null; size: number | null };

const fullName = (p: { firstName?: string | null; lastName?: string | null }) => [p.firstName, p.lastName].filter(Boolean).join(" ").trim();

/* -------------------------------------------------------------------------- */
/*                          Pièces à lire pour une partie                     */
/* -------------------------------------------------------------------------- */

export interface ReadingPlan {
  /** Personnes de la fiche, avec la référence donnée au modèle (P1, P2…). */
  persons: Array<{ ref: string; personId: string; name: string }>;
  /** Fichiers à lire, avec le nom donné au modèle. */
  files: Array<{ doc: LoadedDoc; name: string }>;
  /** Pièces nécessaires absentes (« Pièce d'identité de Jean Dupont »). */
  missing: string[];
  pieces: ComparutionPiece[];
  totalBytes: number;
}

const extensionOf = (doc: LoadedDoc) => {
  const fromKey = doc.fileKey.split("?")[0].split(".").pop()?.toLowerCase();
  if (fromKey && fromKey.length <= 5) return fromKey;
  if (doc.mimeType === "application/pdf") return "pdf";
  if (doc.mimeType?.startsWith("image/")) return doc.mimeType.slice(6).replace("jpeg", "jpg");
  return "pdf";
};

/**
 * Pièces dont la comparution a besoin : pièce d'identité de chaque personne, contrat de mariage ou
 * convention de PACS quand le dossier en demande un, Kbis d'une société immatriculée. Le livret de
 * famille, s'il a été envoyé avant, est lu en plus (date et lieu du mariage).
 */
export function readingPlan(party: LoadedParty): ReadingPlan {
  const files: ReadingPlan["files"] = [];
  const missing: string[] = [];
  const pieces: ComparutionPiece[] = [];
  const persons = party.persons.map((p, index) => ({ ref: `P${index + 1}`, personId: p.id, name: fullName(p) || `Personne ${index + 1}` }));
  const clientDocs = (kind: DocumentKind) => [...party.documents, ...party.persons.flatMap((p) => p.documents)].filter((d) => d.kind === kind);
  const add = (doc: LoadedDoc, name: string, label: string) => {
    if (files.some((f) => f.doc.id === doc.id)) return;
    const count = files.filter((f) => f.name.startsWith(name)).length;
    files.push({ doc, name: `${name}${count > 0 ? ` (${count + 1})` : ""}.${extensionOf(doc)}` });
    pieces.push({ id: doc.id, kind: doc.kind, label, mimeType: doc.mimeType });
  };

  if (party.type === ClientType.PERSONNE_MORALE && party.entreprise) {
    const kbis = [...party.entreprise.documents, ...party.documents].filter((d) => d.kind === DocumentKind.KBIS);
    kbis.forEach((doc) => add(doc, "Kbis", "Extrait Kbis"));
    if (kbis.length === 0 && party.entreprise.isRegistered !== false) missing.push("Extrait Kbis de la société");
  } else {
    party.persons.forEach((person, index) => {
      const ids = person.documents.filter((d) => d.kind === DocumentKind.ID_IDENTITY);
      const ref = persons[index];
      ids.forEach((doc) => add(doc, `${ref.ref} - piece d'identite`, `Pièce d'identité · ${ref.name}`));
      if (ids.length === 0) missing.push(`Pièce d'identité de ${ref.name}`);
    });
    const primary = party.persons[0];
    const maritalKind = getMaritalDocumentKind(primary?.familyStatus, primary?.matrimonialRegime);
    if (maritalKind) {
      const docs = clientDocs(maritalKind);
      const label = maritalKind === DocumentKind.CONTRAT_DE_PACS ? "Convention de PACS" : "Contrat de mariage";
      docs.forEach((doc) => add(doc, label.toLowerCase(), label));
      if (docs.length === 0) missing.push(label);
    }
    // Pièces d'état civil envoyées sans être exigées (livret de famille d'avant, contrat d'un mariage
    // sous la communauté…) : lues aussi, elles précisent le mariage.
    for (const [kind, label] of [
      [DocumentKind.CONTRAT_DE_MARIAGE, "Contrat de mariage"],
      [DocumentKind.CONTRAT_DE_PACS, "Convention de PACS"],
      [DocumentKind.LIVRET_DE_FAMILLE, "Livret de famille"],
    ] as const) {
      if (kind !== maritalKind) clientDocs(kind).forEach((doc) => add(doc, label.toLowerCase(), label));
    }
  }
  const totalBytes = files.reduce((n, f) => n + (f.doc.size ?? 0), 0);
  return { persons, files, missing, pieces, totalBytes };
}

/* -------------------------------------------------------------------------- */
/*                              Lecture de l'IA                               */
/* -------------------------------------------------------------------------- */

/** Données lues par le modèle (voir le schéma de lib/comparution/reading.ts). */
export interface ComparutionExtraction {
  persons: Array<{
    ref: string;
    /** Ajouté au retour du modèle : personne de la fiche. */
    personId?: string | null;
    civility: "M" | "MME" | null;
    firstNames: string | null;
    lastName: string | null;
    birthName: string | null;
    birthDate: string | null;
    birthCity: string | null;
    birthCountry: string | null;
    nationality: string | null;
    idExpiryDate: string | null;
  }>;
  union: {
    kind: "MARIAGE" | "PACS" | null;
    place: string | null;
    date: string | null;
    regime: string | null;
    contractDate: string | null;
    contractNotary: string | null;
    partyNames: string[];
  };
  company: {
    legalName: string | null;
    legalForm: string | null;
    capital: string | null;
    address: string | null;
    siren: string | null;
    rcsCity: string | null;
    representative: string | null;
    representativeRole: string | null;
  };
  notes: string[];
}

function readingStatus(party: LoadedParty, plan: ReadingPlan): ComparutionFoyer["reading"] {
  const analyses = party.comparutionAnalyses;
  const currentIds = plan.files.map((f) => f.doc.id).sort().join(",");
  const current = analyses.find((a) => [...a.documentIds].sort().join(",") === currentIds);
  const lastDone = analyses.find((a) => a.status === "SUCCEEDED");
  const notes = ((lastDone?.extracted as ComparutionExtraction | null)?.notes ?? []).filter((n) => typeof n === "string" && n.trim());
  const base = { at: lastDone?.completedAt?.toISOString() ?? null, error: null as string | null, notes };

  let status: ReadingStatus;
  if (plan.missing.length > 0) status = "MISSING_DOCUMENTS";
  else if (!isDiagnosticAnalysisConfigured()) status = "NOT_CONFIGURED";
  else if (plan.totalBytes > MAX_READING_BYTES) status = "TOO_LARGE";
  else if (!current) status = "TO_READ";
  else if (current.status === "RUNNING") {
    if (Date.now() - current.createdAt.getTime() < READING_STALE_MS) status = "RUNNING";
    else return { ...base, status: "FAILED", error: "La lecture a été interrompue : relancez-la." };
  } else if (current.status === "FAILED") return { ...base, status: "FAILED", error: current.error ?? "La lecture a échoué." };
  else status = "SUCCEEDED";
  return { ...base, status };
}

/* -------------------------------------------------------------------------- */
/*                     Valeur de la fiche, origine et historique              */
/* -------------------------------------------------------------------------- */

const clean = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "boolean" ? String(v) : null);

interface JournalEntry {
  at: Date;
  source: DataChangeSource;
  actorName: string | null;
  oldValue: string | null;
  newValue: string | null;
  documentId: string | null;
}
/** Journal du dossier, par champ : « personId|person.firstName » → modifications, de la plus ancienne à la plus récente. */
export type JournalIndex = Map<string, JournalEntry[]>;

export async function loadJournal(clientIds: string[]): Promise<JournalIndex> {
  const rows = await prisma.dataChange.findMany({
    where: { clientId: { in: clientIds }, entity: { in: ["person", "entreprise", "client"] }, field: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { personId: true, entrepriseId: true, clientId: true, field: true, source: true, actorName: true, oldValue: true, newValue: true, documentId: true, createdAt: true },
  });
  const index: JournalIndex = new Map();
  for (const row of rows) {
    const key = `${row.personId ?? row.entrepriseId ?? row.clientId}|${row.field}`;
    const list = index.get(key) ?? [];
    list.push({ at: row.createdAt, source: row.source, actorName: row.actorName, oldValue: row.oldValue, newValue: row.newValue, documentId: row.documentId });
    index.set(key, list);
  }
  return index;
}

const normalizeJournal = (field: string, value: string | null) =>
  value && field === "client.pacsRegime" ? PACS_FROM_COLUMN[value] ?? value : value && /Date$/.test(field) ? value.slice(0, 10) : value;

/**
 * Valeur de la fiche pour un champ de la comparution, avec son origine (dernière modification du journal),
 * la valeur du client remplacée par la pièce, ce que la pièce indique si elle diffère, et l'historique.
 */
function fieldValue(options: {
  current: string | null;
  fallback?: string | null;
  ai: string | null;
  entries: JournalEntry[] | undefined;
  field: string;
  docLabels: Map<string, string>;
  exact?: boolean;
}): FieldValue {
  const entries = options.entries ?? [];
  const last = entries[entries.length - 1];
  const value = options.current ?? options.fallback ?? null;
  const source: ValueSource | null = !options.current
    ? options.fallback
      ? "DEFAULT"
      : null
    : last?.source === DataChangeSource.AI
      ? "AI"
      : last?.source === DataChangeSource.NOTAIRE || last?.source === DataChangeSource.TEAM
        ? "MANUAL"
        : "FORM";
  const differs = !!options.ai && !!value && (options.exact ? options.ai !== value : !sameText(options.ai, value));
  const who = (entry: JournalEntry) => {
    switch (entry.source) {
      case DataChangeSource.AI:
        return `Lu dans ${(entry.documentId && options.docLabels.get(entry.documentId)?.toLocaleLowerCase("fr-FR").replace(/ · .*$/, "")) || "la pièce"}`;
      case DataChangeSource.CLIENT_FORM:
        return "Écrit par le client";
      case DataChangeSource.CLIENT_COMPLEMENT:
        return "Écrit par le client, en réponse à une demande";
      case DataChangeSource.NOTAIRE:
        return `Modifié par ${entry.actorName ?? "le notaire"}`;
      case DataChangeSource.TEAM:
        return `Modifié par ${entry.actorName ?? "l'équipe"}`;
      default:
        return "Mis à jour automatiquement";
    }
  };
  const previous = last?.source === DataChangeSource.AI ? normalizeJournal(options.field, last.oldValue) : null;
  return {
    value,
    source,
    aiValue: differs ? options.ai : null,
    previous: previous && previous !== value ? previous : null,
    history: entries
      .slice(-6)
      .reverse()
      .map((entry) => ({ at: entry.at.toISOString(), who: who(entry), value: normalizeJournal(options.field, entry.newValue) })),
  };
}

/** « Lyon », « Casablanca (Maroc) », « Tunis, Tunisie » → ville et pays. */
export function splitBirthPlace(raw: string | null | undefined): { city: string | null; country: string | null } {
  const value = raw?.trim();
  if (!value) return { city: null, country: null };
  const paren = value.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren && !/^\d+$/.test(paren[2].trim())) return { city: paren[1].trim(), country: paren[2].trim() };
  if (paren) return { city: paren[1].trim(), country: "France" };
  const comma = value.split(/\s*[,–-]\s+/);
  if (comma.length >= 2) return { city: comma.slice(0, -1).join(", "), country: comma[comma.length - 1] };
  return { city: value, country: null };
}

/** Valeurs actuelles de la fiche d'une personne, au format de la comparution. */
export function personCurrent(person: LoadedParty["persons"][number]): Record<PersonFieldKey, string | null> {
  const split = person.birthCountry ? { city: person.birthPlace, country: person.birthCountry } : splitBirthPlace(person.birthPlace);
  return {
    civility: fromColumn(person.civility),
    firstNames: fromColumn(person.firstName),
    lastName: fromColumn(person.lastName),
    birthName: fromColumn(person.birthName),
    birthDate: fromColumn(person.birthDate),
    birthCity: fromColumn(split.city),
    birthCountry: fromColumn(split.country),
    nationality: fromColumn(person.nationality),
    profession: fromColumn(person.profession),
    address: fromColumn(person.fullAddress),
    familyStatus: fromColumn(person.familyStatus),
    fiscalResident: fromColumn(person.fiscalResident),
  };
}

/** Valeurs actuelles du foyer (le régime du mariage est celui de la personne principale). */
export function householdCurrent(party: LoadedParty): Record<HouseholdFieldKey, string | null> {
  const status = party.persons[0]?.familyStatus ?? null;
  return {
    unionPlace: fromColumn(party.unionPlace),
    unionDate: fromColumn(party.unionDate),
    regime: status === "PACS" ? (party.pacsRegime ? PACS_FROM_COLUMN[party.pacsRegime] : null) : fromColumn(party.persons[0]?.matrimonialRegime),
    contractDate: fromColumn(party.marriageContractDate),
    contractNotary: fromColumn(party.marriageContractNotary),
    regimeModified: fromColumn(party.regimeModified),
    partnerName: fromColumn(party.partnerName),
    divorceCourt: fromColumn(party.divorceCourt),
    divorceDate: fromColumn(party.divorceDate),
  };
}

export function companyCurrent(e: NonNullable<LoadedParty["entreprise"]>): Record<CompanyFieldKey, string | null> {
  const registration = e.registration?.replace(/\D/g, "") ?? "";
  return {
    legalName: fromColumn(e.legalName || e.name),
    legalForm: fromColumn(e.legalFormLabel),
    capital: fromColumn(e.capital),
    address: fromColumn(e.fullAddress),
    siren: fromColumn(e.siren || (registration.length >= 9 ? registration.slice(0, 9) : null)),
    rcsCity: fromColumn(e.rcsCity),
    representative: fromColumn(e.representativeName),
    representativeRole: fromColumn(e.representativeRole),
  };
}

/** Ce que la dernière lecture a trouvé pour une partie, au format de la comparution. */
export function extractionValues(party: LoadedParty, extraction: ComparutionExtraction | null) {
  const status = party.persons[0]?.familyStatus ?? null;
  const union = extraction?.union ?? null;
  const unionMatches = !!union && ((status === "MARIE" && union.kind === "MARIAGE") || (status === "PACS" && union.kind === "PACS"));
  const ownNames = party.persons.map((p) => p.lastName ?? "");
  const partner = unionMatches
    ? union!.partyNames.find((n) => !ownNames.some((own) => own && n.toLocaleLowerCase("fr-FR").includes(own.toLocaleLowerCase("fr-FR")))) ?? null
    : null;
  const regime = unionMatches && union!.regime && (status === "PACS") === union!.regime.startsWith("PACS_") ? union!.regime : null;
  const persons = new Map(
    party.persons.map((person, index) => {
      const ai = extraction?.persons.find((p) => p.personId === person.id) ?? extraction?.persons.find((p) => !p.personId && p.ref === `P${index + 1}`) ?? null;
      const values: Partial<Record<PersonFieldKey, string | null>> = ai
        ? {
            civility: clean(ai.civility),
            firstNames: ai.firstNames ? niceName(ai.firstNames) : null,
            lastName: clean(ai.lastName),
            birthName: clean(ai.birthName),
            birthDate: clean(ai.birthDate),
            birthCity: ai.birthCity ? niceName(ai.birthCity) : null,
            birthCountry: ai.birthCountry ? niceName(ai.birthCountry) : null,
            nationality: clean(ai.nationality),
          }
        : {};
      return [person.id, values] as const;
    }),
  );
  const household: Partial<Record<HouseholdFieldKey, string | null>> = unionMatches
    ? {
        unionPlace: clean(union!.place),
        unionDate: clean(union!.date),
        regime,
        contractDate: status === "MARIE" ? clean(union!.contractDate) : null,
        contractNotary: status === "MARIE" ? clean(union!.contractNotary) : null,
        partnerName: party.persons.length === 1 ? partner : null,
      }
    : {};
  const company: Partial<Record<CompanyFieldKey, string | null>> = extraction?.company
    ? Object.fromEntries(COMPANY_FIELDS.map((key) => [key, clean(extraction.company[key])]))
    : {};
  return { persons, household, company };
}

function foyerOf(party: LoadedParty, role: "OWNER" | "TENANT", journal: JournalIndex): ComparutionFoyer {
  const plan = readingPlan(party);
  const reading = readingStatus(party, plan);
  const lastDone = party.comparutionAnalyses.find((a) => a.status === "SUCCEEDED");
  const read = extractionValues(party, (lastDone?.extracted ?? null) as ComparutionExtraction | null);
  const docLabels = new Map(plan.pieces.map((p) => [p.id, p.label]));

  if (party.type === ClientType.PERSONNE_MORALE && party.entreprise) {
    const e = party.entreprise;
    const current = companyCurrent(e);
    const company = Object.fromEntries(
      COMPANY_FIELDS.map((key) => {
        const field = journalField("company", key);
        return [key, fieldValue({ current: current[key], ai: read.company[key] ?? null, entries: journal.get(`${e.id}|${field}`), field, docLabels, exact: key === "siren" })];
      }),
    ) as Record<CompanyFieldKey, FieldValue>;
    return {
      clientId: party.id,
      entrepriseId: e.id,
      role,
      kind: "COMPANY",
      name: e.legalName || e.name || "Société",
      persons: [],
      household: Object.fromEntries(HOUSEHOLD_FIELDS.map((k) => [k, { value: null, source: null }])) as Record<HouseholdFieldKey, FieldValue>,
      company,
      companyPending: e.isRegistered === false,
      pieces: plan.pieces,
      missingPieces: plan.missing,
      reading,
    };
  }

  const persons = party.persons.map((person, index) => {
    const current = personCurrent(person);
    const ai = read.persons.get(person.id) ?? {};
    const fields = Object.fromEntries(
      PERSON_FIELDS.map((key) => {
        const field = journalField("person", key);
        return [
          key,
          fieldValue({
            current: current[key],
            fallback: key === "fiscalResident" ? "true" : null,
            ai: ai[key] ?? null,
            entries: journal.get(`${person.id}|${field}`),
            field,
            docLabels,
            exact: key === "birthDate" || key === "civility",
          }),
        ];
      }),
    ) as Record<PersonFieldKey, FieldValue>;
    return { id: person.id, name: fullName(person) || `Personne ${index + 1}`, fields };
  });

  const status = party.persons[0]?.familyStatus ?? null;
  const current = householdCurrent(party);
  const primaryId = party.persons[0]?.id ?? null;
  const household = Object.fromEntries(
    HOUSEHOLD_FIELDS.map((key) => {
      const field = journalField("household", key, status === "PACS");
      const owner = key === "regime" && status !== "PACS" ? primaryId : party.id;
      return [
        key,
        fieldValue({
          current: current[key],
          fallback: key === "regimeModified" ? "false" : key === "regime" && status === "PACS" ? "PACS_SEPARATION" : null,
          ai: read.household[key] ?? null,
          entries: journal.get(`${owner}|${field}`),
          field,
          docLabels,
          exact: key === "unionDate" || key === "contractDate" || key === "regime",
        }),
      ];
    }),
  ) as Record<HouseholdFieldKey, FieldValue>;

  return {
    clientId: party.id,
    entrepriseId: null,
    role,
    kind: "PERSONS",
    name: persons.map((p) => p.name).join(" et ") || (role === "OWNER" ? "Propriétaire" : "Locataire"),
    persons,
    household,
    company: null,
    companyPending: false,
    pieces: plan.pieces,
    missingPieces: plan.missing,
    reading,
  };
}

/** Nom du Word : « Comparution - DUPONT - BENALI.docx ». */
function wordFileName(foyers: ComparutionFoyer[], address: string): string {
  const names = (role: "OWNER" | "TENANT") =>
    [
      ...new Set(
        foyers
          .filter((f) => f.role === role)
          .flatMap((f) => (f.kind === "COMPANY" ? [f.company?.legalName.value ?? f.name] : f.persons.map((p) => p.fields.lastName.value ?? "")))
          .filter(Boolean)
          .map((n) => upperName(n!)),
      ),
    ].join(" et ");
  const parts = [names("OWNER"), names("TENANT")].filter(Boolean);
  const base = parts.length > 0 ? `Comparution - ${parts.join(" - ")}` : `Comparution - ${address}`;
  return `${base.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 150)}.docx`;
}

export async function loadComparutionState(assignmentId: string, bailId: string): Promise<ComparutionState | null> {
  const bail = await loadBailForComparution(bailId);
  if (!bail) return null;
  const journal = await loadJournal(bail.parties.map((p) => p.id));
  const ordered = [
    ...bail.parties.filter((p) => p.profilType === ProfilType.PROPRIETAIRE).map((p) => foyerOf(p, "OWNER", journal)),
    ...bail.parties.filter((p) => p.profilType === ProfilType.LOCATAIRE).map((p) => foyerOf(p, "TENANT", journal)),
  ];
  const address = bail.property?.fullAddress || "Dossier";
  return {
    assignmentId,
    address,
    commercial: bail.bailFamily === "COMMERCIAL",
    fileName: wordFileName(ordered, address),
    foyers: ordered,
  };
}
