// Côté serveur uniquement : lecture des pièces d'une partie par l'IA (OpenAI, réponse JSON stricte), en
// tâche de fond après la réponse. Lancée seulement quand toutes les pièces nécessaires sont présentes.

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { PRICES, diagnosticModel, isDiagnosticAnalysisConfigured } from "@/lib/diagnostics/openai";
import { documentReadUrl } from "@/lib/notaire/dossier-files";
import { ClientType, DocumentKind } from "@prisma/client";
import {
  MAX_READING_BYTES,
  READING_STALE_MS,
  companyCurrent,
  extractionValues,
  householdCurrent,
  loadBailForComparution,
  readingPlan,
  type ComparutionExtraction,
  type ReadingPlan,
} from "./state";
import {
  COMPANY_DOC_FIRST,
  HOUSEHOLD_DOC_FIRST,
  PERSON_DOC_FIRST,
  PERSON_NOT_READ,
  applyReadingWrites,
  fromColumn,
  manuallySetFields,
  readingWrites,
  type FieldTarget,
} from "./fiche";
import { COMPANY_FIELDS, HOUSEHOLD_FIELDS, PERSON_FIELDS } from "./model";

/** Erreur lisible par le notaire (affichée telle quelle). */
class ReadingError extends Error {}

const nullable = (type: string, description: string, extra: Record<string, unknown> = {}) => ({ type: [type, "null"], description, ...extra });
const date = (description: string) => nullable("string", `${description}, au format AAAA-MM-JJ`);

export const COMPARUTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["persons", "union", "company", "notes"],
  properties: {
    persons: {
      type: "array",
      description: "Une entrée par personne listée (P1, P2…), lue dans SA pièce d'identité.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ref", "civility", "firstNames", "lastName", "birthName", "birthDate", "birthCity", "birthCountry", "nationality", "idExpiryDate"],
        properties: {
          ref: { type: "string", description: "Référence de la personne (P1, P2…)" },
          civility: { type: ["string", "null"], enum: ["M", "MME", null], description: "Sexe sur la pièce : M → \"M\", F → \"MME\"" },
          firstNames: nullable("string", "Tous les prénoms dans l'ordre de la pièce, séparés par une espace, en minuscules avec majuscule initiale (ex. « Jean Pierre Marie »)"),
          lastName: nullable("string", "Nom d'usage s'il figure sur la pièce, sinon le nom, en majuscules"),
          birthName: nullable("string", "Nom de naissance s'il diffère du nom d'usage (ex. « MARTIN » pour « épouse DUPONT »), sinon null"),
          birthDate: date("Date de naissance"),
          birthCity: nullable("string", "Ville de naissance avec majuscule initiale, sans numéro de département (ex. « Paris 11e », « Casablanca »)"),
          birthCountry: nullable("string", "Pays de naissance en français (« France » quand la pièce donne un département français)"),
          nationality: nullable("string", "Nationalité au féminin, en minuscules (« française », « marocaine »)"),
          idExpiryDate: date("Date de fin de validité de la pièce d'identité"),
        },
      },
    },
    union: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "place", "date", "regime", "contractDate", "contractNotary", "partyNames"],
      description: "Mariage ou PACS, lu dans le contrat de mariage, la convention de PACS ou le livret de famille. Tout à null sans ces pièces.",
      properties: {
        kind: { type: ["string", "null"], enum: ["MARIAGE", "PACS", null], description: "Nature de l'union" },
        place: nullable(
          "string",
          "Mariage : commune de la mairie où le mariage a été (ou doit être) célébré (ex. « Paris 11e »). PACS : lieu d'enregistrement rédigé en formule (« à la mairie de Lyon », « auprès de Maître Paul DURAND, notaire à Lyon », « au greffe du tribunal d'instance de Lyon »)",
        ),
        date: date("Mariage : date de célébration seulement si elle est écrite (livret, mention en marge), jamais la date du contrat. PACS : date d'enregistrement"),
        regime: {
          type: ["string", "null"],
          enum: ["COMMUNAUTE_REDUITE", "SEPARATION_DE_BIENS", "PARTICIPATION_AUX_AQUETS", "COMMUNAUTE_UNIVERSELLE", "PACS_SEPARATION", "PACS_INDIVISION", null],
          description: "Régime choisi. PACS : PACS_INDIVISION seulement si la convention choisit l'indivision, sinon PACS_SEPARATION",
        },
        contractDate: date("Date du contrat de mariage (signature chez le notaire)"),
        contractNotary: nullable("string", "Notaire qui a reçu le contrat de mariage, en formule « Maître Prénom NOM, notaire à Ville »"),
        partyNames: {
          type: "array",
          items: { type: "string" },
          description: "Les deux époux ou partenaires, en formule « Monsieur Prénom NOM » / « Madame Prénom NOM »",
        },
      },
    },
    company: {
      type: "object",
      additionalProperties: false,
      required: ["legalName", "legalForm", "capital", "address", "siren", "rcsCity", "representative", "representativeRole"],
      description: "Société, lue dans l'extrait Kbis. Tout à null sans Kbis.",
      properties: {
        legalName: nullable("string", "Dénomination sociale"),
        legalForm: nullable("string", "Forme juridique en toutes lettres (« société civile immobilière », « société par actions simplifiée »)"),
        capital: nullable("string", "Capital social avec sa devise (« 1 000,00 euros »)"),
        address: nullable("string", "Adresse du siège"),
        siren: nullable("string", "Numéro SIREN (9 chiffres)"),
        rcsCity: nullable("string", "Ville du greffe du registre du commerce et des sociétés"),
        representative: nullable("string", "Dirigeant (gérant, président) en formule « Monsieur Prénom NOM »"),
        representativeRole: nullable("string", "Qualité du dirigeant (« gérant », « président »)"),
      },
    },
    notes: {
      type: "array",
      items: { type: "string" },
      description: "Remarques courtes en français utiles au notaire : pièce expirée, mention illisible, nom différent d'une pièce à l'autre. Vide si rien à signaler.",
    },
  },
} as const;

const SYSTEM_PROMPT = `Tu prépares la comparution d'un acte notarié (bail) à partir des pièces d'une partie : pièces d'identité (carte nationale d'identité, passeport, titre de séjour), contrat de mariage, convention de PACS, livret de famille ou extrait Kbis.
Recopie ce qui est écrit sur les pièces, sans rien inventer ni déduire : null quand une information est absente, illisible ou incertaine.
Chaque personne listée a sa propre pièce d'identité (fichiers « P1 - … », « P2 - … ») : ne mélange pas les personnes.
Sur une carte d'identité française, le lieu de naissance s'écrit « VILLE (département) » pour la France et « VILLE (PAYS) » à l'étranger.
Un contrat de mariage est signé avant le mariage : sa date n'est pas celle du mariage.`;

/* -------------------------------------------------------------------------- */
/*                                Appel au modèle                             */
/* -------------------------------------------------------------------------- */

interface ReadFile {
  name: string;
  mimeType: string;
  data: Buffer;
}

function filePart(file: ReadFile) {
  const base64 = file.data.toString("base64");
  if (file.mimeType.startsWith("image/")) return { type: "image_url", image_url: { url: `data:${file.mimeType};base64,${base64}`, detail: "high" } };
  return { type: "file", file: { filename: file.name, file_data: `data:${file.mimeType || "application/pdf"};base64,${base64}` } };
}

async function callModel(plan: ReadingPlan, files: ReadFile[]) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new ReadingError("Lecture indisponible : la clé OpenAI n'est pas configurée.");
  const model = diagnosticModel();
  const intro = [
    plan.persons.length > 0 ? `Personnes : ${plan.persons.map((p) => `${p.ref} = ${p.name}`).join(" ; ")}.` : "Partie : une société.",
    `Fichiers : ${files.map((f) => f.name).join(", ")}.`,
  ].join("\n");
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: [{ type: "text", text: intro }, ...files.map(filePart)] },
    ],
    response_format: { type: "json_schema", json_schema: { name: "comparution", schema: COMPARUTION_JSON_SCHEMA, strict: true } },
    max_completion_tokens: 8000,
  };
  const effort = process.env.OPENAI_REASONING_EFFORT ?? "low";
  if (effort) body.reasoning_effort = effort;

  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(240_000),
    });
  } catch {
    throw new ReadingError("OpenAI ne répond pas : réessayez dans quelques minutes.");
  }
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    const message: string = payload?.error?.message || `erreur ${response.status}`;
    console.error("[comparution] OpenAI", response.status, message);
    if (response.status === 401) throw new ReadingError("Clé OpenAI refusée.");
    if (response.status === 429) throw new ReadingError("Quota OpenAI atteint : réessayez plus tard.");
    throw new ReadingError(`La lecture a été refusée (${message.slice(0, 160)}).`);
  }
  const choice = payload?.choices?.[0];
  if (choice?.message?.refusal) throw new ReadingError("Le modèle a refusé de lire ces pièces.");
  if (choice?.finish_reason === "length" || !choice?.message?.content) throw new ReadingError("Réponse incomplète : relancez la lecture.");
  let extraction: ComparutionExtraction;
  try {
    extraction = JSON.parse(choice.message.content);
  } catch {
    throw new ReadingError("Réponse illisible : relancez la lecture.");
  }
  const inputTokens: number | null = payload?.usage?.prompt_tokens ?? null;
  const outputTokens: number | null = payload?.usage?.completion_tokens ?? null;
  const price = PRICES[model] ?? PRICES[String(payload?.model ?? "")];
  const costUsd =
    price && inputTokens != null && outputTokens != null
      ? Math.round(((inputTokens * price.input + outputTokens * price.output) / 1_000_000) * 10000) / 10000
      : null;
  return { extraction, model: String(payload?.model || model), inputTokens, outputTokens, costUsd };
}

const mimeFor = (name: string, mimeType: string | null) => {
  if (mimeType) return mimeType;
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  return `image/${ext === "jpg" ? "jpeg" : ext}`;
};

/**
 * Écrit dans la fiche ce que la lecture a trouvé : les champs vides, et les champs où la pièce fait foi (prénoms,
 * naissance, mariage…) quand ils diffèrent, sauf ceux que le notaire ou l'équipe a fixés à la main.
 */
async function applyReading(bailId: string, clientId: string, extraction: ComparutionExtraction) {
  const bail = await loadBailForComparution(bailId);
  const party = bail?.parties.find((p) => p.id === clientId);
  if (!party) return;
  const plan = readingPlan(party);
  const read = extractionValues(party, extraction);
  const locked = await manuallySetFields(clientId);
  const pieceOf = (kinds: DocumentKind[], personId?: string) =>
    plan.pieces.find((piece) => kinds.includes(piece.kind as DocumentKind) && (!personId || party.persons.find((p) => p.id === personId)?.documents.some((d) => d.id === piece.id)))?.id ?? null;
  const candidates: Parameters<typeof readingWrites>[0] = [];

  if (party.type === ClientType.PERSONNE_MORALE && party.entreprise) {
    const current = companyCurrent(party.entreprise);
    const documentId = pieceOf([DocumentKind.KBIS]);
    for (const key of COMPANY_FIELDS) {
      candidates.push({
        target: { clientId, entrepriseId: party.entreprise.id, scope: "company", key },
        value: read.company[key] ?? null,
        current: current[key],
        docFirst: COMPANY_DOC_FIRST.includes(key),
        documentId,
      });
    }
  } else {
    for (const person of party.persons) {
      const values = read.persons.get(person.id) ?? {};
      const documentId = pieceOf([DocumentKind.ID_IDENTITY], person.id);
      const current: Record<string, string | null> = {
        civility: fromColumn(person.civility),
        firstNames: fromColumn(person.firstName),
        lastName: fromColumn(person.lastName),
        birthName: fromColumn(person.birthName),
        birthDate: fromColumn(person.birthDate),
        // Lieu tel qu'enregistré (« Lyon (France) ») : réécrit en ville seule quand la pièce donne le pays à part.
        birthCity: fromColumn(person.birthPlace),
        birthCountry: fromColumn(person.birthCountry),
        nationality: fromColumn(person.nationality),
      };
      for (const key of PERSON_FIELDS) {
        if (PERSON_NOT_READ.includes(key)) continue;
        candidates.push({
          target: { clientId, personId: person.id, scope: "person", key },
          value: values[key] ?? null,
          current: current[key] ?? null,
          docFirst: PERSON_DOC_FIRST.includes(key),
          documentId,
        });
      }
    }
    const status = party.persons[0]?.familyStatus ?? null;
    const current = householdCurrent(party);
    const documentId = pieceOf([DocumentKind.CONTRAT_DE_MARIAGE, DocumentKind.CONTRAT_DE_PACS, DocumentKind.LIVRET_DE_FAMILLE]);
    for (const key of HOUSEHOLD_FIELDS) {
      const target: FieldTarget =
        key === "regime"
          ? { clientId, personId: party.persons[0]?.id ?? null, scope: "household", key, pacs: status === "PACS" }
          : { clientId, scope: "household", key };
      candidates.push({ target, value: read.household[key] ?? null, current: current[key], docFirst: HOUSEHOLD_DOC_FIRST.includes(key), documentId });
    }
  }
  await applyReadingWrites(readingWrites(candidates, locked));
}

/** Lit les pièces et enregistre le résultat (ou l'échec). Ne lève jamais d'erreur. */
async function runReading(analysisId: string, plan: ReadingPlan, bailId: string, clientId: string) {
  const started = Date.now();
  try {
    const files: ReadFile[] = [];
    for (const { doc, name } of plan.files) {
      const response = await fetch(await documentReadUrl(doc));
      if (!response.ok) throw new ReadingError("Impossible de récupérer une pièce sur le stockage.");
      files.push({ name, mimeType: mimeFor(name, doc.mimeType), data: Buffer.from(await response.arrayBuffer()) });
    }
    const result = await callModel(plan, files);
    // Rattache chaque personne lue à sa fiche (le modèle ne connaît que P1, P2…).
    const extraction = result.extraction;
    extraction.persons = (extraction.persons ?? []).map((p) => ({ ...p, personId: plan.persons.find((x) => x.ref === p.ref)?.personId ?? null }));
    // La fiche d'abord : quand l'écran voit la lecture terminée, la fiche est déjà complétée.
    await applyReading(bailId, clientId, extraction).catch((error) => console.error("[comparution] fiche non complétée", analysisId, error));
    await prisma.comparutionAnalysis.update({
      where: { id: analysisId },
      data: {
        status: "SUCCEEDED",
        model: result.model,
        extracted: extraction as any,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costUsd: result.costUsd,
        durationMs: Date.now() - started,
        completedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("[comparution] lecture", analysisId, error);
    await prisma.comparutionAnalysis
      .update({
        where: { id: analysisId },
        data: {
          status: "FAILED",
          error: error instanceof ReadingError ? error.message : "La lecture a échoué : réessayez.",
          durationMs: Date.now() - started,
          completedAt: new Date(),
        },
      })
      .catch(() => undefined);
  }
}

/**
 * Lance la lecture des pièces d'une partie du dossier, si elle est possible et pas déjà faite pour ces
 * mêmes pièces (sauf `force`, pour relancer après un échec ou une lecture jugée fausse).
 */
export async function requestComparutionReading(
  bailId: string,
  clientId: string,
  options: { force?: boolean; actor: { id: string; name: string } },
): Promise<{ started: boolean } | { error: string }> {
  if (!isDiagnosticAnalysisConfigured()) return { error: "Lecture indisponible : la clé OpenAI n'est pas configurée sur ce serveur." };
  const bail = await loadBailForComparution(bailId);
  const party = bail?.parties.find((p) => p.id === clientId);
  if (!party) return { error: "Partie introuvable dans ce dossier." };
  const plan = readingPlan(party);
  if (plan.missing.length > 0) return { error: `Pièce manquante : ${plan.missing.join(", ")}.` };
  if (plan.files.length === 0) return { error: "Aucune pièce à lire." };
  if (plan.totalBytes > MAX_READING_BYTES) return { error: "Pièces trop lourdes pour la lecture (plus de 40 Mo)." };

  const ids = plan.files.map((f) => f.doc.id).sort();
  const same = party.comparutionAnalyses.find((a) => [...a.documentIds].sort().join(",") === ids.join(","));
  if (same?.status === "RUNNING" && Date.now() - same.createdAt.getTime() < READING_STALE_MS) return { started: false };
  if (same?.status === "SUCCEEDED" && !options.force) return { started: false };
  if (same?.status === "FAILED" && !options.force) return { started: false };

  const analysis = await prisma.comparutionAnalysis.create({
    data: {
      clientId,
      bailId,
      documentIds: ids,
      status: "RUNNING",
      model: diagnosticModel(),
      createdById: options.actor.id,
      createdByName: options.actor.name,
    },
    select: { id: true },
  });
  after(() => runReading(analysis.id, plan, bailId, clientId));
  return { started: true };
}
