// Côté serveur uniquement : état de la comparution d'un dossier du notaire (pièces, lectures de l'IA,
// saisies du notaire, formulaire du client) et contrôle d'accès.

import { ClientType, DocumentKind, ProfilType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { SENT_DOCUMENTS } from "@/lib/complements/sent";
import { getMaritalDocumentKind } from "@/lib/rules/dossier-rules";
import { isDiagnosticAnalysisConfigured } from "@/lib/diagnostics/openai";
import {
  COMPANY_FIELDS,
  HOUSEHOLD_FIELDS,
  PERSON_FIELDS,
  isoDate,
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
            include: { documents: { where: SENT_DOCUMENTS, select: docSelect }, comparution: true },
          },
          entreprise: { include: { documents: { where: SENT_DOCUMENTS, select: docSelect } } },
          documents: { where: { personId: null, entrepriseId: null, propertyId: null, bailId: null, ...SENT_DOCUMENTS }, select: docSelect },
          comparutionFacts: true,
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
/*                         Choix de la valeur retenue                         */
/* -------------------------------------------------------------------------- */

const clean = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "boolean" ? String(v) : null);

/**
 * Saisie du notaire, sinon la pièce ou le formulaire (selon ce qui fait foi pour ce champ), sinon la
 * valeur par défaut. Une lecture différente de la valeur retenue est signalée.
 */
function resolve(manual: unknown, ai: unknown, form: unknown, options: { docFirst: boolean; fallback?: string | null; exact?: boolean }): FieldValue {
  const m = clean(manual);
  const a = clean(ai);
  const f = clean(form);
  const ordered: Array<[ValueSource, string | null]> = options.docFirst ? [["AI", a], ["FORM", f]] : [["FORM", f], ["AI", a]];
  const [source, value] = ordered.find(([, v]) => v) ?? [options.fallback ? "DEFAULT" : null, options.fallback ?? null];
  const differs = (x: string | null) => !!a && !!x && (options.exact ? a !== x : !sameText(a, x));
  if (m) return { value: m, source: "MANUAL", fallback: value, aiValue: differs(m) ? a : null };
  return { value, source: source as ValueSource | null, aiValue: source !== "AI" && differs(value) ? a : null };
}

/** « Lyon », « Casablanca (Maroc) », « Tunis, Tunisie » → ville et pays. */
function splitBirthPlace(raw: string | null | undefined): { city: string | null; country: string | null } {
  const value = raw?.trim();
  if (!value) return { city: null, country: null };
  const paren = value.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren && !/^\d+$/.test(paren[2].trim())) return { city: paren[1].trim(), country: paren[2].trim() };
  if (paren) return { city: paren[1].trim(), country: "France" };
  const comma = value.split(/\s*[,–-]\s+/);
  if (comma.length >= 2) return { city: comma.slice(0, -1).join(", "), country: comma[comma.length - 1] };
  return { city: value, country: null };
}

const PERSON_DOC_FIRST: PersonFieldKey[] = ["civility", "firstNames", "birthName", "birthCity", "birthCountry"];
const HOUSEHOLD_DOC_FIRST: HouseholdFieldKey[] = ["unionPlace", "unionDate", "contractDate", "contractNotary", "partnerName"];
const COMPANY_DOC_FIRST: CompanyFieldKey[] = ["capital", "rcsCity"];

const manualValues = (facts: { values: unknown } | null | undefined): Record<string, unknown> =>
  facts && facts.values && typeof facts.values === "object" && !Array.isArray(facts.values) ? (facts.values as Record<string, unknown>) : {};

function foyerOf(party: LoadedParty, role: "OWNER" | "TENANT"): ComparutionFoyer {
  const plan = readingPlan(party);
  const reading = readingStatus(party, plan);
  const lastDone = party.comparutionAnalyses.find((a) => a.status === "SUCCEEDED");
  const extraction = (lastDone?.extracted ?? null) as ComparutionExtraction | null;
  const clientManual = manualValues(party.comparutionFacts);

  if (party.type === ClientType.PERSONNE_MORALE && party.entreprise) {
    const e = party.entreprise;
    const ai = extraction?.company ?? null;
    const registration = e.registration?.replace(/\D/g, "") ?? "";
    const form: Record<CompanyFieldKey, string | null> = {
      legalName: e.legalName || e.name,
      legalForm: e.legalFormLabel,
      capital: null,
      address: e.fullAddress,
      siren: e.siren || (registration.length >= 9 ? registration.slice(0, 9) : null),
      rcsCity: null,
      representative: e.representativeName,
      representativeRole: e.representativeRole,
    };
    const company = Object.fromEntries(
      COMPANY_FIELDS.map((key) => [
        key,
        resolve(clientManual[key], ai?.[key], form[key], { docFirst: COMPANY_DOC_FIRST.includes(key), exact: key === "siren" }),
      ]),
    ) as Record<CompanyFieldKey, FieldValue>;
    return {
      clientId: party.id,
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
    const ref = `P${index + 1}`;
    const ai = extraction?.persons.find((p) => p.personId === person.id) ?? extraction?.persons.find((p) => !p.personId && p.ref === ref) ?? null;
    const manual = manualValues(person.comparution);
    const birth = splitBirthPlace(person.birthPlace);
    const form: Record<PersonFieldKey, string | null> = {
      civility: null,
      firstNames: person.firstName,
      lastName: person.lastName,
      birthName: null,
      birthDate: isoDate(person.birthDate),
      birthCity: birth.city,
      birthCountry: birth.country,
      nationality: person.nationality,
      profession: person.profession,
      address: person.fullAddress,
      familyStatus: person.familyStatus,
      fiscalResident: null,
    };
    const fields = Object.fromEntries(
      PERSON_FIELDS.map((key) => [
        key,
        resolve(manual[key], ai?.[key as keyof typeof ai], form[key], {
          docFirst: PERSON_DOC_FIRST.includes(key),
          fallback: key === "fiscalResident" ? "true" : null,
          exact: key === "birthDate",
        }),
      ]),
    ) as Record<PersonFieldKey, FieldValue>;
    // Prénoms : le formulaire n'a souvent que le prénom usuel, la pièce les donne tous.
    if (fields.firstNames.source === "AI" && fields.firstNames.value && person.firstName && sameText(fields.firstNames.value, person.firstName)) {
      fields.firstNames.aiValue = null;
    }
    return { id: person.id, name: fullName(person) || `Personne ${index + 1}`, fields };
  });

  // Foyer : mariage ou PACS de la personne principale.
  const status = persons[0]?.fields.familyStatus.value ?? null;
  const union = extraction?.union ?? null;
  const unionMatches = !!union && ((status === "MARIE" && union.kind === "MARIAGE") || (status === "PACS" && union.kind === "PACS"));
  const ownNames = party.persons.map((p) => p.lastName ?? "");
  const partner = unionMatches
    ? union!.partyNames.find((n) => !ownNames.some((own) => own && n.toLocaleLowerCase("fr-FR").includes(own.toLocaleLowerCase("fr-FR")))) ?? null
    : null;
  const primary = party.persons[0];
  const formRegime = status === "MARIE" ? primary?.matrimonialRegime ?? null : null;
  const aiRegime = unionMatches && union!.regime && (status === "PACS") === union!.regime.startsWith("PACS_") ? union!.regime : null;
  const household = Object.fromEntries(
    HOUSEHOLD_FIELDS.map((key) => {
      const ai: Record<HouseholdFieldKey, unknown> = {
        unionPlace: unionMatches ? union!.place : null,
        unionDate: unionMatches ? union!.date : null,
        regime: aiRegime,
        contractDate: unionMatches && status === "MARIE" ? union!.contractDate : null,
        contractNotary: unionMatches && status === "MARIE" ? union!.contractNotary : null,
        regimeModified: null,
        partnerName: party.persons.length === 1 ? partner : null,
        divorceCourt: null,
        divorceDate: null,
      };
      return [
        key,
        resolve(clientManual[key], ai[key], key === "regime" ? formRegime : null, {
          docFirst: HOUSEHOLD_DOC_FIRST.includes(key),
          fallback: key === "regimeModified" ? "false" : key === "regime" && status === "PACS" ? "PACS_SEPARATION" : null,
          exact: key === "unionDate" || key === "contractDate" || key === "regime",
        }),
      ];
    }),
  ) as Record<HouseholdFieldKey, FieldValue>;

  return {
    clientId: party.id,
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
  const ordered = [
    ...bail.parties.filter((p) => p.profilType === ProfilType.PROPRIETAIRE).map((p) => foyerOf(p, "OWNER")),
    ...bail.parties.filter((p) => p.profilType === ProfilType.LOCATAIRE).map((p) => foyerOf(p, "TENANT")),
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
