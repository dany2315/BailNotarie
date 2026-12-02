/**
 * Règles appliquées aux données lues dans les diagnostics. Fonctions pures : le modèle d'IA
 * recopie ce qui est écrit, c'est ce code qui dit quoi faire.
 *
 * Seuls les diagnostics obligatoires pour une mise en location sont contrôlés, et seulement leur
 * présence et leur validité (pas ce qu'ils constatent dans le logement), plus la lettre du DPE
 * recalculée à partir de ses valeurs :
 * - logement (loi du 6 juillet 1989, art. 3-3) : DPE (10 ans), ERP (moins de 6 mois), plomb / CREP
 *   si construit avant 1949 (sans limite sans plomb, 6 ans avec plomb),
 *   électricité et gaz si l'installation a plus de 15 ans (6 ans) ;
 * - local commercial : DPE (10 ans), ERP (moins de 6 mois), amiante / DTA si permis de construire
 *   antérieur au 1er juillet 1997.
 * Termites, mérules, assainissement et repérage amiante du logement ne concernent que la vente.
 *
 * Chaque point est rangé selon ce qu'il faut faire :
 * - « blocking » : la location est impossible en l'état (message pour le propriétaire fourni) ;
 * - « ask »      : l'information manque (question pour le propriétaire fournie) ;
 * - « team »     : l'équipe s'en charge (refaire l'ERP, reporter le DPE, vérifier un fichier) ;
 * - « ok »       : conforme ;
 * - « na »       : non exigé pour ce bien (raison donnée).
 * Les décisions de l'équipe (conforme, non concerné) sont appliquées ensuite, dans items.ts.
 */
import { assessDpe, dpeValidUntil } from "@/lib/utils/dpe";
import { declarationSource } from "@/lib/utils/installations";
import { ENERGY_LETTERS, type DiagnosticExtraction, type EnergyLetter } from "./schema";

export type CheckTone = "ok" | "warn" | "missing";
export type CheckGroup = "blocking" | "ask" | "team" | "ok" | "na";
export type TeamAction = "erp" | "file";

export interface DiagnosticCheck {
  id: string;
  label: string;
  tone: CheckTone;
  group: CheckGroup;
  /** Constat court. Sert aussi de clé aux décisions de l'équipe (« basis ») : ne pas le reformuler. */
  text: string;
  /** Le même constat en une phrase simple, pour l'équipe : ce qu'on a trouvé et ce que ça veut dire. */
  plain: string;
  /** « blocking » : la phrase à dire ou à écrire au propriétaire. */
  message?: string;
  /** « ask » : la question à poser au propriétaire. */
  question?: string;
  /** « team » : ce que l'équipe peut faire depuis la fiche. */
  action?: TeamAction;
  /** Diagnostic absent des fichiers (et non la date ou le contenu qui pose problème). */
  absent?: boolean;
  /** DPE absent de la base officielle de l'ADEME (numéro absent ou introuvable) : « à vérifier ». */
  rejected?: boolean;
  /** La réponse du propriétaire contredit les fichiers (ex. « pas de gaz » mais le DPE indique du gaz). */
  conflict?: boolean;
}

export type DiagnosticOverall = "conforme" | "a_verifier" | "non_conforme";

export interface DiagnosticAssessment {
  overall: DiagnosticOverall;
  checks: DiagnosticCheck[];
  /** Données utiles que le modèle n'a pas trouvées. */
  notFound: string[];
  /** DPE lu, à reporter automatiquement dans la fiche du bien (absent ou différent), sinon null. */
  dpeToApply: { dpeClass: EnergyLetter; gesClass: EnergyLetter | null; dpeDate: string } | null;
}

export interface AssessContext {
  commercial: boolean;
  property: {
    fullAddress?: string | null;
    postalCode?: string | null;
    housenumber?: string | null;
    surfaceM2?: number | null;
    dpeClass?: string | null;
    gesClass?: string | null;
    dpeDate?: Date | string | null;
    /** Époque saisie sur la fiche (codes de l'encadrement des loyers), si le diagnostic ne la donne pas. */
    constructionPeriod?: string | null;
    /** Réponses du propriétaire (lib/utils/installations.ts) : null tant qu'il n'a pas répondu. */
    electricityOver15Years?: boolean | null;
    hasGasInstallation?: boolean | null;
    gasOver15Years?: boolean | null;
    builtBefore1949?: boolean | null;
    permitBefore1997?: boolean | null;
    installationsDeclaredAt?: Date | string | null;
    installationsDeclaredBy?: string | null;
  } | null;
  now?: Date;
}

const toDate = (value: string | Date | null | undefined) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDay = (date: Date) =>
  date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const day = formatDay;

const isoDay = (value: Date | string | null | undefined) => {
  const date = toDate(value as any);
  return date ? date.toISOString().slice(0, 10) : null;
};

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

/** Un document qui expire dans moins de 30 jours est signalé : la signature peut tomber après. */
const SOON_MS = 30 * 24 * 3600 * 1000;

// Seuils du DPE (arrêté du 31 mars 2021, métropole) : au-delà du dernier plafond, G.
const ENERGY_THRESHOLDS: Array<[number, EnergyLetter]> = [[70, "A"], [110, "B"], [180, "C"], [250, "D"], [330, "E"], [420, "F"]];
const EMISSIONS_THRESHOLDS: Array<[number, EnergyLetter]> = [[6, "A"], [11, "B"], [30, "C"], [50, "D"], [70, "E"], [100, "F"]];
const DPE_REFORM = new Date("2021-07-01T00:00:00Z");
// Depuis le 1er juillet 2024, seuils différents sous 40 m² : pas de recalcul plutôt qu'une fausse alerte.
const SMALL_SURFACE_RULE = new Date("2024-07-01T00:00:00Z");

const letterFor = (value: number, thresholds: Array<[number, EnergyLetter]>): EnergyLetter =>
  thresholds.find(([limit]) => value <= limit)?.[1] ?? "G";

/** Lettre énergie recalculée à partir des deux valeurs : la plus mauvaise des deux. */
export function expectedDpeLetter(extraction: DiagnosticExtraction): EnergyLetter | null {
  const { energyKwhM2, emissionsKgM2 } = extraction.dpe;
  const date = toDate(extraction.dpe.date);
  const surface = extraction.property.surfaceM2;
  if (energyKwhM2 == null || emissionsKgM2 == null || !date || date < DPE_REFORM) return null;
  if (date >= SMALL_SURFACE_RULE && (surface == null || surface < 40)) return null;
  const energy = letterFor(energyKwhM2, ENERGY_THRESHOLDS);
  const emissions = letterFor(emissionsKgM2, EMISSIONS_THRESHOLDS);
  return ENERGY_LETTERS.indexOf(energy) >= ENERGY_LETTERS.indexOf(emissions) ? energy : emissions;
}

/**
 * Construit avant une année donnée ? Oui / non / inconnu, d'après le diagnostic puis la fiche du bien.
 * Le modèle donne la dernière année d'une période (« avant 1948 » → 1947).
 */
function builtBefore(limit: number, year: number | null, period: string | null | undefined): boolean | null {
  if (year != null) return year < limit;
  const ranges: Record<string, [number, number]> = {
    BEFORE_1946: [0, 1945],
    FROM_1946_TO_1970: [1946, 1970],
    FROM_1971_TO_1990: [1971, 1990],
    AFTER_1990: [1991, 9999],
    FROM_1991_TO_2005: [1991, 2005],
    AFTER_2005: [2006, 9999],
  };
  const range = period ? ranges[period] : null;
  if (!range) return null;
  if (range[1] < limit) return true;
  if (range[0] >= limit) return false;
  return null;
}

/** Fin de validité d'un diagnostic à durée fixe. */
function validity(date: Date, months: number, now: Date): { state: "valid" | "soon" | "expired"; until: Date } {
  const until = addMonths(date, months);
  if (until < now) return { state: "expired", until };
  if (until.getTime() - now.getTime() < SOON_MS) return { state: "soon", until };
  return { state: "valid", until };
}

export function assessDiagnostics(extraction: DiagnosticExtraction, context: AssessContext): DiagnosticAssessment {
  const now = context.now ?? new Date();
  const checks: DiagnosticCheck[] = [];
  const notFound: string[] = [];
  const fiche = context.property;
  const year = extraction.property.constructionYear;
  const { dpe } = extraction;
  const place = context.commercial ? "local" : "logement";
  let dpeToApply: DiagnosticAssessment["dpeToApply"] = null;

  // `text` reste tel quel (clé des décisions déjà enregistrées) ; `plain` est la phrase affichée à l'équipe.
  const blocking = (id: string, label: string, text: string, plain: string, message: string, absent = false) =>
    checks.push({ id, label, tone: "missing", group: "blocking", text, plain, message, absent });
  const ask = (id: string, label: string, text: string, plain: string, question: string) =>
    checks.push({ id, label, tone: "warn", group: "ask", text, plain, question, absent: true });
  const team = (id: string, label: string, text: string, plain: string, action: TeamAction, absent = false) =>
    checks.push({ id, label, tone: "warn", group: "team", text, plain, action, absent });
  const ok = (id: string, label: string, text: string, plain: string, tone: CheckTone = "ok") =>
    checks.push({ id, label, tone, group: "ok", text, plain });
  const na = (id: string, label: string, text: string, plain: string) => checks.push({ id, label, tone: "ok", group: "na", text, plain });
  const soonPlain = (until: Date) => `Expire bientôt, le ${day(until)} : vérifiez qu'il sera encore valable le jour de la signature.`;
  // « déclaré par le propriétaire le 02/12/2026 » : d'où vient la réponse qui décide d'un diagnostic.
  const declared = declarationSource(fiche?.installationsDeclaredBy, fiche?.installationsDeclaredAt ?? null);

  // 1. DPE (logement et local) : présence et validité (10 ans, durée plus courte pour les DPE d'avant juillet 2021),
  // et classe interdite à la location pour un logement (G depuis 2025, F à partir de 2028).
  // Classe, GES et dates : ceux du fichier lu (repris dans la fiche du bien). La base officielle de l'ADEME sert
  // seulement à prévenir l'équipe et le notaire : classe différente, autre bien, numéro absent ou introuvable.
  const official = dpe.ademe?.status === "found" ? dpe.ademe : null;
  const dpeClass = dpe.energyClass;
  const gesClass = dpe.gesClass;
  const dpeDate = dpe.date;
  const DPE = "DPE (performance énergétique)";
  if (!dpe.found) {
    blocking(
      "dpe",
      DPE,
      "Absent",
      "Aucun DPE dans les fichiers. Il est obligatoire pour louer.",
      `Il nous manque le DPE du ${place} : merci de nous l'envoyer, ou de le faire réaliser par un diagnostiqueur certifié.`,
      true,
    );
  } else if (!dpeDate) {
    team("dpe", DPE, "Date non lue : à vérifier dans le fichier", "La date du DPE n'a pas pu être lue. Ouvrez le fichier pour la trouver : un DPE est valable 10 ans.", "file");
  } else {
    const validUntil = dpeValidUntil(dpeDate);
    const summary = dpeClass ? `Classe ${dpeClass}${gesClass ? `, GES ${gesClass}` : ""} · ` : "";
    const classPlain = dpeClass ? `Classe ${dpeClass}. ` : "";
    if (validUntil && validUntil < now) {
      blocking(
        "dpe",
        DPE,
        `${summary}expiré le ${day(validUntil)}`,
        `${classPlain}Plus valable depuis le ${day(validUntil)} : il faut un nouveau DPE, fait par un diagnostiqueur.`,
        `Votre DPE n'est plus valable depuis le ${day(validUntil)} : il faut en faire réaliser un nouveau par un diagnostiqueur certifié.`,
      );
    } else if (dpeClass && !context.commercial && assessDpe(dpeClass, dpeDate, now).blocking) {
      blocking(
        "dpe",
        DPE,
        assessDpe(dpeClass, dpeDate, now).message || `Classe ${dpeClass} : logement interdit à la location`,
        `Classé ${dpeClass} : le logement ne peut plus être loué en l'état. Si des travaux ont été faits depuis ce DPE, il en faut un plus récent.`,
        `Votre logement est classé ${dpeClass} au DPE : en l'état, il ne peut plus être loué. Si des travaux ont été faits depuis ce DPE, envoyez-nous le DPE le plus récent.`,
      );
    } else if (validUntil) {
      const soon = validUntil.getTime() - now.getTime() < SOON_MS;
      ok(
        "dpe",
        DPE,
        `${summary}${soon ? "expire" : "valable jusqu'"}${soon ? " le" : "au"} ${day(validUntil)}`,
        soon ? `${classPlain}${soonPlain(validUntil)}` : `${classPlain}Valable jusqu'au ${day(validUntil)}.`,
        soon ? "warn" : "ok",
      );
    } else {
      team("dpe", DPE, "Date de validité inconnue : à vérifier dans le fichier", "La durée de validité n'a pas pu être calculée. Ouvrez le fichier pour vérifier sa date.", "file");
    }

    // Vérifications faites dans la ligne DPE elle-même (pas de ligne à part) : un DPE valable passe « à vérifier ».
    const dpeLine = checks.find((check) => check.id === "dpe");
    const toCheck = (reason: string, plain: string) => {
      if (!dpeLine || dpeLine.group !== "ok") return;
      dpeLine.group = "team";
      dpeLine.tone = "warn";
      dpeLine.action = "file";
      dpeLine.text = `${dpeLine.text} · ${reason}`;
      dpeLine.plain = plain;
    };
    const ademe = dpe.ademe;
    // Pas dans la base officielle : « à vérifier » (peut-être pas un vrai DPE). Un DPE déjà expiré reste « expiré ».
    if ((ademe?.status === "no_number" || ademe?.status === "not_found") && dpeLine && dpeLine.group !== "blocking") {
      dpeLine.group = "team";
      dpeLine.tone = "warn";
      dpeLine.action = "file";
      dpeLine.rejected = true;
      dpeLine.text =
        ademe.status === "no_number"
          ? "Numéro ADEME absent du document : vérifiez que c'est un vrai DPE"
          : `DPE n° ${ademe.number} introuvable dans la base officielle de l'ADEME : vérifiez que c'est un vrai DPE`;
      dpeLine.plain =
        ademe.status === "no_number"
          ? "Le document n'a pas de numéro officiel. Ouvrez-le pour vérifier que c'est bien un DPE fait par un diagnostiqueur."
          : `Le numéro ${ademe.number} n'existe pas dans la base officielle des DPE. Ouvrez le fichier pour vérifier que c'est bien un vrai DPE.`;
      dpeLine.question = `Pouvez-vous nous envoyer le DPE officiel du ${place}, avec son numéro ADEME ?`;
    } else if (official && official.postalCode && fiche?.postalCode && official.postalCode !== fiche.postalCode) {
      const where = official.address || official.postalCode;
      toCheck(
        `selon la base de l'ADEME, ce DPE concerne un autre bien (${where})`,
        `D'après la base officielle des DPE, ce DPE concerne une autre adresse (${where}). Vérifiez l'adresse écrite dans le fichier.`,
      );
    } else if (
      official &&
      ((official.energyClass && dpe.energyClass && official.energyClass !== dpe.energyClass) ||
        (official.gesClass && dpe.gesClass && official.gesClass !== dpe.gesClass))
    ) {
      const updated = official.updatedAt ? ` (mis à jour le ${official.updatedAt.split("-").reverse().join("/")})` : "";
      toCheck(
        `la base officielle de l'ADEME indique énergie ${official.energyClass ?? "?"}, climat (GES) ${official.gesClass ?? "?"}${
          official.updatedAt ? ` (DPE mis à jour le ${official.updatedAt.split("-").reverse().join("/")})` : ""
        } · n° ${official.number}`,
        `La base officielle des DPE n'indique pas la même classe : ${official.energyClass ?? "?"} pour l'énergie, ${official.gesClass ?? "?"} pour le climat${updated}. Comparez avec le fichier : le DPE a peut-être été refait.`,
      );
    } else if (!official) {
      // Lettre de l'étiquette recalculée à partir de la consommation et des émissions (sans valeurs officielles).
      const expected = expectedDpeLetter(extraction);
      if (dpe.energyClass && expected && expected !== dpe.energyClass)
        toCheck(
          `les valeurs du DPE donnent la classe ${expected} : vérifiez l'étiquette`,
          `Les chiffres du DPE correspondent à la classe ${expected}, pas ${dpe.energyClass}. Vérifiez l'étiquette dans le fichier.`,
        );
    }

    // Un DPE non reconnu par l'ADEME n'est pas reporté dans la fiche du bien.
    if (dpeClass && !dpeLine?.rejected) {
      const ficheDate = isoDay(fiche?.dpeDate ?? null);
      if (!fiche?.dpeClass || !ficheDate || fiche.dpeClass !== dpeClass || ficheDate !== dpeDate || (fiche.gesClass ?? null) !== (gesClass ?? null)) {
        dpeToApply = { dpeClass, gesClass, dpeDate };
      }
    }
  }

  // 2. État des risques et pollutions (logement et local) : moins de 6 mois à la signature. L'équipe peut le refaire.
  const erpDate = toDate(extraction.erp.date);
  const ERP = "État des risques (ERP)";
  // L'ERP est demandé au propriétaire : il le fait lui-même sur le site officiel de l'État.
  const erpMessage = (why: string) =>
    `${why} Vous pouvez le faire gratuitement en quelques minutes sur le site officiel de l'État, errial.georisques.gouv.fr (il se remplit à partir de l'adresse) : téléchargez-le, signez-le, puis envoyez-le-nous.`;
  const erpLine = (text: string, plain: string, message: string, absent = false) => {
    team("erp", ERP, text, plain, "erp", absent);
    checks[checks.length - 1].message = message;
  };
  if (!extraction.erp.found) {
    erpLine(
      "Absent",
      "Aucun état des risques dans les fichiers. Il est obligatoire et doit avoir moins de 6 mois à la signature.",
      erpMessage("Il nous manque l'état des risques (ERP) du bien : il est obligatoire et doit avoir moins de 6 mois le jour de la signature."),
      true,
    );
  } else if (!erpDate) {
    erpLine(
      "Date non lue : il doit avoir moins de 6 mois à la signature",
      "La date n'a pas pu être lue. Il doit avoir moins de 6 mois à la signature : vérifiez-la dans le fichier.",
      erpMessage("Nous n'arrivons pas à lire la date de votre état des risques (ERP) : il doit avoir moins de 6 mois le jour de la signature."),
    );
  } else {
    const v = validity(erpDate, 6, now);
    if (v.state === "valid") ok("erp", ERP, `Valable jusqu'au ${day(v.until)}`, `Valable jusqu'au ${day(v.until)}.`);
    else
      erpLine(
        v.state === "expired" ? `Expiré le ${day(v.until)}` : `Expire le ${day(v.until)}`,
        v.state === "expired"
          ? `Trop ancien depuis le ${day(v.until)} : il doit avoir moins de 6 mois à la signature. Il faut en refaire un.`
          : `Ne sera plus valable après le ${day(v.until)} (6 mois maximum) : si la signature a lieu après, il faudra le refaire.`,
        erpMessage(
          v.state === "expired"
            ? `Votre état des risques (ERP) n'est plus valable depuis le ${day(v.until)} : il doit avoir moins de 6 mois le jour de la signature.`
            : `Votre état des risques (ERP) ne sera plus valable après le ${day(v.until)} : il doit avoir moins de 6 mois le jour de la signature.`,
        ),
      );
  }

  if (context.commercial) {
    // 3. Local : amiante (dossier technique amiante) si permis de construire avant le 1er juillet 1997.
    // L'année lue dans les fichiers d'abord, sinon la réponse du propriétaire (permis d'avant juillet 1997 ?).
    const fromFiles1997 = builtBefore(1997, year, fiche?.constructionPeriod);
    const before1997 = fromFiles1997 ?? fiche?.permitBefore1997 ?? null;
    const byOwner1997 = fromFiles1997 === null && before1997 !== null ? ` (${declared})` : "";
    const asbestos = extraction.asbestos;
    const DTA = "Dossier amiante (DTA)";
    if (asbestos.found) {
      ok("amiante", DTA, "Présent", "Fourni.");
    } else if (before1997 === true) {
      blocking(
        "amiante",
        DTA,
        "Absent : obligatoire, local d'avant juillet 1997",
        `Absent, alors que le local a été construit avant juillet 1997${byOwner1997} : ce dossier est obligatoire.`,
        "Le local a été construit avant juillet 1997 : le dossier technique amiante (DTA) est obligatoire. Merci de nous l'envoyer.",
        true,
      );
    } else if (before1997 === null) {
      ask(
        "amiante",
        DTA,
        "Absent : obligatoire si le permis de construire date d'avant juillet 1997",
        "Absent. Il n'est obligatoire que si le permis de construire date d'avant juillet 1997 : la question est posée au propriétaire.",
        "Le permis de construire du local date-t-il d'avant juillet 1997 ?",
      );
    } else {
      na("amiante", DTA, "Permis de construire de juillet 1997 ou après : non exigé", `Pas exigé : le permis de construire date de juillet 1997 ou après${byOwner1997}.`);
    }
  } else {
    // 3. Logement : plomb (CREP) si construit avant 1949 ; illimité sans plomb, 6 ans avec ; peintures dégradées = travaux.
    // L'année lue dans les fichiers ou l'époque de la fiche d'abord, sinon la réponse du propriétaire (1946–1970).
    const fromFiles1949 = builtBefore(1949, year, fiche?.constructionPeriod);
    const before1949 = fromFiles1949 ?? fiche?.builtBefore1949 ?? null;
    const byOwner1949 = fromFiles1949 === null && before1949 !== null ? ` (${declared})` : "";
    const lead = extraction.lead;
    const leadDate = toDate(lead.date);
    const CREP = "Constat plomb (CREP)";
    if (before1949 === false && !lead.found) {
      na("plomb", CREP, "Construit en 1949 ou après : non exigé", `Pas exigé : le logement a été construit en 1949 ou après${byOwner1949}.`);
    } else if (!lead.found) {
      if (before1949 === true) {
        blocking(
          "plomb",
          CREP,
          "Absent : obligatoire, logement d'avant 1949",
          `Absent, alors que le logement a été construit avant 1949${byOwner1949} : ce constat est obligatoire.`,
          "Le logement a été construit avant 1949 : un constat de risque d'exposition au plomb (CREP) est obligatoire. Merci de nous l'envoyer, ou de le faire réaliser.",
          true,
        );
      } else {
        ask(
          "plomb",
          CREP,
          "Absent : obligatoire si le logement date d'avant 1949",
          "Absent. Il n'est obligatoire que si le logement a été construit avant 1949 : la question est posée au propriétaire.",
          "Le logement a-t-il été construit avant 1949 ?",
        );
      }
    } else if (lead.presence === "NON") {
      ok("plomb", CREP, "Sans plomb : valable sans limite", "Pas de plomb trouvé : le constat reste valable sans limite de durée.");
    } else if (lead.presence === "OUI" && leadDate) {
      const v = validity(leadDate, 72, now);
      if (v.state === "expired") {
        blocking(
          "plomb",
          CREP,
          `Avec plomb · expiré le ${day(v.until)}`,
          `Du plomb a été trouvé et le constat a plus de 6 ans (plus valable depuis le ${day(v.until)}) : il faut le refaire.`,
          "Le constat plomb signale du plomb et a plus de 6 ans : il faut le faire refaire par un diagnostiqueur certifié.",
        );
      } else {
        ok(
          "plomb",
          CREP,
          `Avec plomb · ${v.state === "soon" ? "expire le" : "valable jusqu'au"} ${day(v.until)}`,
          v.state === "soon" ? `Du plomb a été trouvé. ${soonPlain(v.until)}` : `Du plomb a été trouvé ; le constat est valable jusqu'au ${day(v.until)}.`,
          v.state === "soon" ? "warn" : "ok",
        );
      }
    } else {
      team("plomb", CREP, "Résultat ou date non lu : à vérifier dans le fichier", "Le résultat ou la date du constat n'a pas pu être lu. Ouvrez le fichier pour les vérifier.", "file");
    }

    // 4. Électricité et gaz : si l'installation a plus de 15 ans ; valables 6 ans.
    // Seule la validité compte : les anomalies constatées ne sont pas contrôlées.
    // La réponse du propriétaire décide ; à défaut, ce que disent les fichiers (âge de l'installation, gaz au DPE).
    const electricityAnswer = fiche?.electricityOver15Years ?? null;
    const gasAnswer = fiche?.hasGasInstallation ?? null;
    const gasOldAnswer = gasAnswer === false ? false : gasAnswer === true ? fiche?.gasOver15Years ?? null : null;
    const gasUses = extraction.gas.uses?.trim() || null;
    const installation = [
      {
        id: "electricite",
        label: "Diagnostic électricité",
        item: extraction.electricity,
        old: electricityAnswer ?? extraction.electricity.installationOver15Years ?? null,
        notRequired: "Installation de moins de 15 ans : non exigé",
        notRequiredPlain:
          electricityAnswer === false
            ? `Pas exigé : l'installation électrique a moins de 15 ans (${declared}).`
            : "Pas exigé : l'installation électrique a moins de 15 ans.",
        askPlain: "Absent. Il n'est obligatoire que si l'installation électrique a plus de 15 ans : la question est posée au propriétaire.",
        question: "L'installation électrique a-t-elle plus de 15 ans ?",
        requiredPlain:
          electricityAnswer === true
            ? `Absent, alors que l'installation a plus de 15 ans (${declared}) : ce diagnostic est obligatoire.`
            : "Absent, alors que l'installation a plus de 15 ans : ce diagnostic est obligatoire.",
        required: "L'installation électrique a plus de 15 ans : un diagnostic électricité est obligatoire. Merci de nous l'envoyer, ou de le faire réaliser.",
        redo: "Le diagnostic électricité a plus de 6 ans : il faut le faire refaire par un diagnostiqueur certifié.",
        // Moins de 15 ans selon le propriétaire, plus de 15 ans selon les fichiers.
        conflict:
          electricityAnswer === false && extraction.electricity.installationOver15Years === true
            ? {
                text: "Moins de 15 ans selon le propriétaire, plus de 15 ans selon les fichiers",
                plain:
                  "Le propriétaire a répondu que l'installation électrique a moins de 15 ans, mais les fichiers indiquent une installation plus ancienne. Regardez les fichiers : si elle a plus de 15 ans, le diagnostic électricité est obligatoire.",
                message:
                  "D'après vos documents, l'installation électrique semble avoir plus de 15 ans : si c'est le cas, merci de nous envoyer le diagnostic électricité.",
              }
            : null,
      },
      {
        id: "gaz",
        label: "Diagnostic gaz",
        item: extraction.gas,
        // Pas de gaz (réponse du propriétaire, sinon d'après le DPE) : non requis.
        old: gasAnswer !== null ? gasOldAnswer : extraction.gas.installationPresent === false ? false : null,
        notRequired:
          gasAnswer === false
            ? "Pas d'installation de gaz : non exigé"
            : gasAnswer === null && extraction.gas.installationPresent === false
              ? "Chauffage et eau chaude sans gaz d'après le DPE : non exigé"
              : "Installation de moins de 15 ans : non exigé",
        notRequiredPlain:
          gasAnswer === false
            ? `Pas exigé : le logement n'a pas d'installation de gaz (${declared}).`
            : gasAnswer === null && extraction.gas.installationPresent === false
              ? "Pas exigé : d'après le DPE, ni le chauffage ni l'eau chaude ne marchent au gaz."
              : gasAnswer === true
                ? `Pas exigé : l'installation de gaz a moins de 15 ans (${declared}).`
                : "Pas exigé : l'installation de gaz a moins de 15 ans.",
        askPlain: "Absent. Il n'est obligatoire que s'il y a une installation de gaz de plus de 15 ans : la question est posée au propriétaire.",
        question: "Le logement a-t-il une installation de gaz de plus de 15 ans ?",
        requiredPlain:
          gasAnswer === true
            ? `Absent, alors que l'installation de gaz a plus de 15 ans (${declared}) : ce diagnostic est obligatoire.`
            : "Absent, alors que l'installation a plus de 15 ans : ce diagnostic est obligatoire.",
        required: "Le logement a une installation de gaz de plus de 15 ans : un diagnostic gaz est obligatoire. Merci de nous l'envoyer, ou de le faire réaliser.",
        redo: "Le diagnostic gaz a plus de 6 ans : il faut le faire refaire par un diagnostiqueur certifié.",
        // « Pas de gaz » selon le propriétaire, mais le DPE indique du gaz : la cause, en clair.
        conflict:
          gasAnswer === false && extraction.gas.installationPresent === true
            ? {
                text: "Pas de gaz selon le propriétaire, mais le DPE indique du gaz",
                plain: `Le propriétaire a répondu qu'il n'y a pas de gaz, mais le DPE indique ${gasUses ? `: ${gasUses}` : "du gaz (chauffage ou eau chaude)"}. Regardez le DPE : s'il y a bien une installation de gaz de plus de 15 ans, le diagnostic gaz est obligatoire.`,
                message: `Votre DPE indique du gaz${gasUses ? ` (${gasUses})` : ""}. Si le logement a une installation de gaz de plus de 15 ans, merci de nous envoyer le diagnostic gaz.`,
              }
            : null,
      },
    ];
    for (const entry of installation) {
      const itemDate = toDate(entry.item.date);
      if (entry.item.found && itemDate) {
        const v = validity(itemDate, 72, now);
        if (v.state === "expired")
          blocking(entry.id, entry.label, `Expiré le ${day(v.until)}`, `Plus valable depuis le ${day(v.until)} (il dure 6 ans) : il en faut un nouveau.`, entry.redo);
        else
          ok(
            entry.id,
            entry.label,
            `${v.state === "soon" ? "Expire le" : "Valable jusqu'au"} ${day(v.until)}`,
            v.state === "soon" ? soonPlain(v.until) : `Valable jusqu'au ${day(v.until)}.`,
            v.state === "soon" ? "warn" : "ok",
          );
      } else if (entry.item.found) {
        team(
          entry.id,
          entry.label,
          "Date non lue : valable 6 ans, à vérifier dans le fichier",
          "La date du diagnostic n'a pas pu être lue. Il est valable 6 ans : vérifiez-la dans le fichier.",
          "file",
        );
      } else if (entry.conflict) {
        // L'équipe tranche : elle croit le propriétaire (non concerné) ou lui demande le diagnostic.
        team(entry.id, entry.label, entry.conflict.text, entry.conflict.plain, "file", true);
        const line = checks[checks.length - 1];
        line.conflict = true;
        line.message = entry.conflict.message;
        line.question = entry.conflict.message;
      } else if (entry.old === true) {
        blocking(entry.id, entry.label, "Absent : installation de plus de 15 ans", entry.requiredPlain, entry.required, true);
      } else if (entry.old === null) {
        ask(entry.id, entry.label, "Absent : obligatoire si l'installation a plus de 15 ans", entry.askPlain, entry.question);
      } else {
        na(entry.id, entry.label, entry.notRequired, entry.notRequiredPlain);
      }
    }
  }

  // Données utiles non trouvées (affichées pour que l'équipe sache quoi chercher à la main).
  const wanted: Array<[unknown, string]> = [
    // Année de construction : elle dit si le plomb (avant 1949) ou l'amiante (avant juillet 1997) sont exigés.
    [year ?? (fiche?.constructionPeriod || null), "année de construction"],
  ];
  for (const [value, label] of wanted) if (value == null || value === "") notFound.push(label);

  return { overall: overallOf(checks), checks, notFound, dpeToApply };
}

export function overallOf(checks: Array<Pick<DiagnosticCheck, "group" | "tone">>): DiagnosticOverall {
  if (checks.some((check) => check.group === "blocking")) return "non_conforme";
  if (checks.some((check) => check.group !== "na" && (check.group !== "ok" || check.tone !== "ok"))) return "a_verifier";
  return "conforme";
}
