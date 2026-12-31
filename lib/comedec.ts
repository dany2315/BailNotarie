// Module serveur : communes raccordées à COMEDEC et actes de naissance d'un dossier.
import { DocumentKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseBirthPlace, type BirthCertificateInfo, type ComedecState } from "@/lib/utils/birth-commune";

export interface ComedecAnswer {
  state: ComedecState;
  commune: string | null;
  checkedAt: Date | null;
  checkedByName: string | null;
}

const UNKNOWN: ComedecAnswer = { state: "UNKNOWN", commune: null, checkedAt: null, checkedByName: null };

/** Réponse pour chaque lieu de naissance, dans le même ordre. */
export async function comedecAnswers(places: Array<string | null | undefined>): Promise<ComedecAnswer[]> {
  const parsed = places.map(parseBirthPlace);
  const keys = [...new Set(parsed.flatMap((p) => (p && !p.abroad ? [p.key] : [])))];
  const known = keys.length > 0 ? await prisma.comedecCommune.findMany({ where: { key: { in: keys } } }) : [];
  return parsed.map((place) => {
    if (!place) return UNKNOWN;
    if (place.abroad) return { ...UNKNOWN, state: "ABROAD" };
    // Clé exacte : sans département écrit, on ne devine pas (des communes ont le même nom).
    const row = known.find((k) => k.key === place.key);
    const commune = `${place.name}${place.department ? ` (${place.department})` : ""}`;
    return row
      ? { state: row.connected ? "CONNECTED" : "NOT_CONNECTED", commune, checkedAt: row.checkedAt, checkedByName: row.checkedByName }
      : { ...UNKNOWN, commune };
  });
}

interface PersonLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  birthPlace?: string | null;
  documents?: Array<{ kind: string }>;
}

/** Acte de naissance de chaque personne : commune raccordée ou non, acte fourni ou pas. Sans lieu de naissance : rien. */
export async function birthCertificates(persons: PersonLike[]): Promise<BirthCertificateInfo[]> {
  const listed = persons.filter((p) => p.birthPlace?.trim());
  const answers = await comedecAnswers(listed.map((p) => p.birthPlace));
  return listed.map((person, index) => {
    const answer = answers[index];
    return {
      personId: person.id,
      personName: `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim() || "Personne",
      birthPlace: person.birthPlace!.trim(),
      state: answer.state,
      commune: answer.commune,
      provided: !!person.documents?.some((doc) => doc.kind === DocumentKind.BIRTH_CERTIFICATE),
      checked: answer.checkedAt
        ? `Vérifié le ${answer.checkedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}${answer.checkedByName ? ` par ${answer.checkedByName}` : ""}`
        : null,
    };
  });
}
