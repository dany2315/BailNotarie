// Rédaction de la comparution à partir des valeurs retenues : modèles fournis par l'étude (célibataire,
// mariés, pacsés) et formules usuelles pour les autres cas (marié seul, divorcé, veuf, société).
// Fonction pure, partagée par l'aperçu de l'écran, le texte copié et le Word.

import {
  BLANK_LABELS,
  REGIME_PHRASES,
  longDate,
  needsContract,
  sameText,
  upperName,
  type ComparutionFoyer,
  type ComparutionPerson,
  type ComparutionState,
  type FieldRef,
  type HouseholdFieldKey,
  type PersonFieldKey,
} from "./model";

/** Texte de l'acte ; une valeur tirée de la fiche garde son champ (cliquable dans le parcours du notaire). */
export type Run = { text: string; ref?: FieldRef } | { blank: string; ref?: FieldRef };

export interface Line {
  runs: Run[];
  align?: "left" | "right";
  bold?: boolean;
  /** Paragraphe d'une partie (l'aperçu le met en avant quand cette partie est ouverte). */
  foyer?: string;
}

export interface ComparutionDocument {
  lines: Line[];
  /** Champs encore vides, sans doublon (un même blanc peut apparaître deux fois). */
  blanks: FieldRef[];
}

const t = (text: string): Run => ({ text });

/** Accord selon la civilité : « Né », « Née », ou « Né(e) » tant qu'elle n'est pas connue. */
function g(civility: string | null, masc: string, fem: string, unknown = `${masc}(e)`) {
  return civility === "M" ? masc : civility === "MME" ? fem : unknown;
}

/** Adresse à la manière des actes : « PARIS (75011), 12 rue Oberkampf ». */
export function actAddress(raw: string): string {
  const match = raw.trim().match(/^(.*?)[,\s]+(\d{5})[,\s]+([^,\d][^,]*?)(?:,\s*France)?$/i);
  if (!match) return raw.trim();
  const [, street, postalCode, city] = match;
  return `${upperName(city.trim())} (${postalCode}), ${street.trim().replace(/,$/, "")}`;
}

/** Lieu d'enregistrement du PACS : « à la mairie de Lyon » ou la formule déjà complète. */
function pacsPlace(raw: string): string {
  return /^(à|a|au|aux|auprès|aupres|par|en|devant)\b/i.test(raw.trim()) ? raw.trim() : `à la mairie de ${raw.trim()}`;
}

class Writer {
  lines: Line[] = [];
  constructor(private foyer: ComparutionFoyer | null) {}
  line(runs: Run[], options: Omit<Line, "runs"> = {}) {
    this.lines.push({ runs, foyer: this.foyer?.clientId, ...options });
  }
  gap() {
    this.lines.push({ runs: [] });
  }
}

/* -------------------------------------------------------------------------- */
/*                                  Personnes                                 */
/* -------------------------------------------------------------------------- */

function helpers(foyer: ComparutionFoyer) {
  const pv = (p: ComparutionPerson, key: PersonFieldKey) => p.fields[key]?.value?.trim() || null;
  const hv = (key: HouseholdFieldKey) => foyer.household[key]?.value?.trim() || null;
  const pBlank = (p: ComparutionPerson, key: PersonFieldKey): Run => ({
    blank: BLANK_LABELS[key] ?? key,
    ref: { clientId: foyer.clientId, personId: p.id, scope: "person", key },
  });
  const hBlank = (key: HouseholdFieldKey, label?: string): Run => ({
    blank: label ?? BLANK_LABELS[key] ?? key,
    ref: { clientId: foyer.clientId, scope: "household", key },
  });
  /** Valeur de la personne, ou un blanc à remplir. */
  const p = (person: ComparutionPerson, key: PersonFieldKey, format: (v: string) => string = (v) => v): Run => {
    const value = pv(person, key);
    const formatted = value ? format(value) : null;
    return formatted ? { text: formatted, ref: { clientId: foyer.clientId, personId: person.id, scope: "person", key } } : pBlank(person, key);
  };
  const h = (key: HouseholdFieldKey, format: (v: string) => string = (v) => v, label?: string): Run => {
    const value = hv(key);
    const formatted = value ? format(value) : null;
    return formatted ? { text: formatted, ref: { clientId: foyer.clientId, scope: "household", key } } : hBlank(key, label);
  };
  const civ = (person: ComparutionPerson) => pv(person, "civility");

  /** « Monsieur Jean Pierre DUPONT », « Madame Claire DUPONT, née MARTIN ». */
  const name = (person: ComparutionPerson): Run[] => {
    const c = civ(person);
    const runs: Run[] = [
      c ? { text: c === "M" ? "Monsieur" : "Madame", ref: { clientId: foyer.clientId, personId: person.id, scope: "person", key: "civility" } } : pBlank(person, "civility"),
      t(" "),
      p(person, "firstNames"),
      t(" "),
      p(person, "lastName", upperName),
    ];
    const birthName = pv(person, "birthName");
    const lastName = pv(person, "lastName");
    if (birthName && !sameText(birthName, lastName))
      runs.push(t(`, ${g(c, "né", "née")} `), { text: upperName(birthName), ref: { clientId: foyer.clientId, personId: person.id, scope: "person", key: "birthName" } });
    return runs;
  };

  /** « Monsieur » / « Madame » dans un couple, ou le prénom si les deux ont la même civilité. */
  const shortRef = (person: ComparutionPerson, other: ComparutionPerson): Run[] => {
    const c = civ(person);
    if (c && c !== civ(other)) return [t(c === "M" ? "Monsieur" : "Madame")];
    const first = pv(person, "firstNames")?.split(/\s+/)[0];
    return c ? [t(`${c === "M" ? "Monsieur" : "Madame"} ${first ?? ""}`.trim())] : [p(person, "firstNames"), t(" "), p(person, "lastName", upperName)];
  };

  const birth = (person: ComparutionPerson): Run[] => [
    t(" à "),
    p(person, "birthCity"),
    t(" ("),
    p(person, "birthCountry"),
    t(") le "),
    p(person, "birthDate", (v) => longDate(v) ?? v),
  ];

  const nationality = (person: ComparutionPerson) => p(person, "nationality", (v) => v.toLocaleLowerCase("fr-FR"));
  const resident = (person: ComparutionPerson) => pv(person, "fiscalResident") !== "false";
  const fiscal = (person: ComparutionPerson): Run =>
    t(`${resident(person) ? g(civ(person), "Résident", "Résidente") : g(civ(person), "Non-résident", "Non-résidente")} au sens de la réglementation fiscale.`);

  return { pv, hv, p, h, hBlank, civ, name, shortRef, birth, nationality, resident, fiscal };
}

/** « sous le régime de la séparation de biens aux termes du contrat de mariage reçu par …, le … ». */
function marriageRegime(foyer: ComparutionFoyer): Run[] {
  const { hv, h, hBlank } = helpers(foyer);
  const regime = hv("regime");
  if (!regime || !REGIME_PHRASES[regime]) return [t("sous le régime de "), hBlank("regime", "régime matrimonial")];
  const runs: Run[] = [t(`sous le régime de ${REGIME_PHRASES[regime]}`)];
  if (regime === "COMMUNAUTE_REDUITE" && !hv("contractDate")) {
    runs.push(t(" à défaut de contrat de mariage préalable"));
  } else if (needsContract(regime) || hv("contractDate")) {
    // Notaire du contrat pas encore connu : le blanc reste dans la phrase, à compléter.
    runs.push(t(" aux termes du contrat de mariage reçu par "), h("contractNotary", (v) => v, "notaire du contrat"), t(", le "));
    runs.push(h("contractDate", (v) => longDate(v) ?? v));
  }
  return runs;
}

function regimeUnchanged(foyer: ComparutionFoyer, pacs: boolean): Run[] {
  const { hv, hBlank } = helpers(foyer);
  if (hv("regimeModified") === "true") {
    return pacs
      ? [t("Contrat modifié depuis lors : "), hBlank("regimeModified", "modification à préciser"), t(".")]
      : [t("Ce régime matrimonial a fait l'objet d'une modification : "), hBlank("regimeModified", "modification à préciser"), t(".")];
  }
  return [t(pacs ? "Contrat non modifié depuis lors." : "Ce régime matrimonial n'a pas fait l'objet de modification.")];
}

/** « sous le régime de la séparation des patrimoines, le …, enregistré à la mairie de … ». */
function pacsClause(foyer: ComparutionFoyer): Run[] {
  const { hv, h, hBlank } = helpers(foyer);
  const regime = hv("regime") ?? "PACS_SEPARATION";
  return [
    t(`sous le régime de ${REGIME_PHRASES[regime] ?? REGIME_PHRASES.PACS_SEPARATION}, le `),
    h("unionDate", (v) => longDate(v) ?? v, "date du PACS"),
    t(", enregistré "),
    hv("unionPlace") ? t(pacsPlace(hv("unionPlace")!)) : hBlank("unionPlace", "lieu d'enregistrement"),
  ];
}

/** Une personne seule (célibataire, marié sans son conjoint à l'acte, pacsé seul, divorcé, veuf). */
function writePerson(w: Writer, foyer: ComparutionFoyer, person: ComparutionPerson, status: string | null, prefix = "") {
  const x = helpers(foyer);
  const c = x.civ(person);
  const partner = (label: string) => x.h("partnerName", (v) => v, label);

  const first: Run[] = [...(prefix ? [t(prefix)] : []), ...x.name(person), t(", "), x.p(person, "profession")];
  if (status === "MARIE") first.push(t(`, ${g(c, "époux", "épouse", "époux / épouse")} de `), partner("conjoint"));
  first.push(t(", demeurant à "), x.p(person, "address", actAddress), t("."));
  w.line(first);
  w.line([t(g(c, "Né", "Née")), ...x.birth(person), t(".")]);

  const notPacsed = t(`${g(c, "Non lié", "Non liée")} par un pacte civil de solidarité.`);
  switch (status) {
    case "CELIBATAIRE":
      w.line([t("Célibataire.")]);
      w.line([notPacsed]);
      break;
    case "MARIE":
      w.line([
        t(`${g(c, "Marié", "Mariée")} à la mairie de `),
        x.h("unionPlace", (v) => v, "lieu du mariage"),
        t(" le "),
        x.h("unionDate", (v) => longDate(v) ?? v, "date du mariage"),
        t(" "),
        ...marriageRegime(foyer),
        t("."),
      ]);
      w.line(regimeUnchanged(foyer, false));
      break;
    case "PACS":
      w.line([t("Célibataire.")]);
      w.line([t(`${g(c, "Lié", "Liée")} par un pacte civil de solidarité avec `), partner("partenaire"), t(" "), ...pacsClause(foyer), t(".")]);
      w.line(regimeUnchanged(foyer, true));
      break;
    case "DIVORCE":
      w.line([
        t(`${g(c, "Divorcé", "Divorcée")} de `),
        partner("ex-conjoint"),
        t(" suivant jugement rendu par "),
        x.h("divorceCourt", (v) => v, "tribunal"),
        t(" le "),
        x.h("divorceDate", (v) => longDate(v) ?? v, "date du jugement"),
        t(`, et non ${g(c, "remarié", "remariée")}.`),
      ]);
      w.line([notPacsed]);
      break;
    case "VEUF":
      w.line([t(`${g(c, "Veuf", "Veuve", "Veuf / veuve")} de `), partner("conjoint décédé"), t(` et non ${g(c, "remarié", "remariée")}.`)]);
      w.line([notPacsed]);
      break;
    default:
      w.line([{ blank: BLANK_LABELS.familyStatus, ref: { clientId: foyer.clientId, personId: person.id, scope: "person", key: "familyStatus" } }, t(".")]);
  }
  w.line([t("De nationalité "), x.nationality(person), t(".")]);
  w.line([x.fiscal(person)]);
}

/** Époux comparaissant ensemble : modèle « Mariés » de l'étude. */
function writeMarried(w: Writer, foyer: ComparutionFoyer, a: ComparutionPerson, b: ComparutionPerson) {
  const x = helpers(foyer);
  const sameAddress = !x.pv(b, "address") || sameText(x.pv(a, "address"), x.pv(b, "address"));
  const first: Run[] = [...x.name(a), t(", "), x.p(a, "profession")];
  if (sameAddress) {
    first.push(t(", et "), ...x.name(b), t(", "), x.p(b, "profession"), t(", demeurant ensemble à "), x.p(a, "address", actAddress), t("."));
  } else {
    first.push(t(", demeurant à "), x.p(a, "address", actAddress), t(", et "), ...x.name(b), t(", "), x.p(b, "profession"), t(", demeurant à "), x.p(b, "address", actAddress), t("."));
  }
  w.line(first);
  for (const [me, other] of [
    [a, b],
    [b, a],
  ] as const) {
    w.line([...x.shortRef(me, other), t(` est ${g(x.civ(me), "né", "née")}`), ...x.birth(me), t(".")]);
  }
  w.line([
    t("Mariés à la mairie de "),
    x.h("unionPlace", (v) => v, "lieu du mariage"),
    t(" le "),
    x.h("unionDate", (v) => longDate(v) ?? v, "date du mariage"),
    t(" "),
    ...marriageRegime(foyer),
    t("."),
  ]);
  w.line(regimeUnchanged(foyer, false));
  for (const [me, other] of [
    [a, b],
    [b, a],
  ] as const) {
    w.line([...x.shortRef(me, other), t(" est de nationalité "), x.nationality(me), t(".")]);
  }
  if (x.resident(a) === x.resident(b)) {
    w.line([t(`${x.resident(a) ? "Résidents" : "Non-résidents"} au sens de la réglementation fiscale.`)]);
  } else {
    for (const [me, other] of [
      [a, b],
      [b, a],
    ] as const) {
      w.line([...x.shortRef(me, other), t(` est ${x.resident(me) ? g(x.civ(me), "résident", "résidente") : g(x.civ(me), "non-résident", "non-résidente")} au sens de la réglementation fiscale.`)]);
    }
  }
}

/** Partenaires comparaissant ensemble : modèle « Pacsés » de l'étude (sans « non lié par un PACS »). */
function writePacsed(w: Writer, foyer: ComparutionFoyer, a: ComparutionPerson, b: ComparutionPerson) {
  const x = helpers(foyer);
  for (const [index, person] of [a, b].entries()) {
    const c = x.civ(person);
    w.line([...(index === 1 ? [t("Et ")] : []), ...x.name(person), t(", "), x.p(person, "profession"), t(", demeurant à "), x.p(person, "address", actAddress), t(".")]);
    w.line([t(g(c, "Né", "Née")), ...x.birth(person), t(".")]);
    w.line([t("Célibataire.")]);
    w.line([t("De nationalité "), x.nationality(person), t(".")]);
    w.line([x.fiscal(person)]);
    w.gap();
  }
  w.line([t("Ayant conclu entre eux un pacte civil de solidarité "), ...pacsClause(foyer), t(".")]);
  w.line(regimeUnchanged(foyer, true));
}

function writeCompany(w: Writer, foyer: ComparutionFoyer) {
  const c = foyer.company!;
  const cv = (key: keyof typeof c) => c[key]?.value?.trim() || null;
  const f = (key: keyof typeof c, format: (v: string) => string = (v) => v): Run => {
    const value = cv(key);
    const ref: FieldRef = { clientId: foyer.clientId, scope: "company", key };
    return value ? { text: format(value), ref } : { blank: BLANK_LABELS[key] ?? key, ref };
  };
  const first: Run[] = [t("La société "), f("legalName", upperName), t(", "), f("legalForm")];
  if (foyer.companyPending) {
    first.push(t(" en cours d'immatriculation, dont le siège est à "), f("address", actAddress), t("."));
  } else {
    first.push(
      t(" au capital de "),
      f("capital"),
      t(", dont le siège est à "),
      f("address", actAddress),
      t(", identifiée au SIREN sous le numéro "),
      f("siren", (v) => v.replace(/\D/g, "").replace(/^(\d{3})(\d{3})(\d{3}).*$/, "$1 $2 $3")),
      t(" et immatriculée au registre du commerce et des sociétés de "),
      f("rcsCity", upperName),
      t("."),
    );
  }
  w.line(first);
  w.line([t("Représentée par "), f("representative"), t(", en sa qualité de "), f("representativeRole"), t(", ayant tous pouvoirs à l'effet des présentes.")]);
}

/** Couple qui comparaît ensemble (deux personnes de la même fiche, mariées ou pacsées). */
export function coupleKind(foyer: ComparutionFoyer): "MARIE" | "PACS" | null {
  if (foyer.kind !== "PERSONS" || foyer.persons.length !== 2) return null;
  const [a, b] = foyer.persons.map((p) => p.fields.familyStatus.value);
  if ((a === "MARIE" || a === "PACS") && (b === a || !b)) return a;
  if ((b === "MARIE" || b === "PACS") && !a) return b;
  return null;
}

/** Ordre du modèle de l'étude : Monsieur puis Madame. */
function coupleOrder(foyer: ComparutionFoyer): [ComparutionPerson, ComparutionPerson] {
  const [a, b] = foyer.persons;
  return a.fields.civility.value === "MME" && b.fields.civility.value === "M" ? [b, a] : [a, b];
}

function writeFoyer(foyer: ComparutionFoyer): Line[] {
  const w = new Writer(foyer);
  if (foyer.kind === "COMPANY" && foyer.company) {
    writeCompany(w, foyer);
    return w.lines;
  }
  const couple = coupleKind(foyer);
  if (couple === "MARIE") writeMarried(w, foyer, ...coupleOrder(foyer));
  else if (couple === "PACS") writePacsed(w, foyer, ...coupleOrder(foyer));
  else {
    foyer.persons.forEach((person, index) => {
      if (index > 0) w.gap();
      writePerson(w, foyer, person, person.fields.familyStatus.value, index > 0 ? "Et " : "");
    });
  }
  // Pas de ligne vide en fin de paragraphe.
  while (w.lines.length > 0 && w.lines[w.lines.length - 1].runs.length === 0) w.lines.pop();
  return w.lines;
}

/** « Ci-après dénommés ensemble « LE BAILLEUR ». » */
function designation(foyers: ComparutionFoyer[], word: string): Run {
  const people = foyers.reduce((n, f) => n + (f.kind === "COMPANY" ? 1 : Math.max(1, f.persons.length)), 0);
  if (people > 1) return t(`Ci-après dénommés ensemble « ${word} ».`);
  const only = foyers[0];
  const civility = only?.kind === "COMPANY" ? "MME" : only?.persons[0]?.fields.civility.value ?? null;
  return t(`Ci-après ${g(civility, "dénommé", "dénommée")} « ${word} ».`);
}

export function buildComparution(state: Pick<ComparutionState, "foyers" | "commercial">): ComparutionDocument {
  const lines: Line[] = [];
  const gap = () => lines.push({ runs: [] });
  const owners = state.foyers.filter((f) => f.role === "OWNER");
  const tenants = state.foyers.filter((f) => f.role === "TENANT");

  lines.push({ runs: [t("ONT COMPARU :")], bold: true });
  gap();
  const camp = (foyers: ComparutionFoyer[], word: string, missing: string) => {
    if (foyers.length === 0) {
      lines.push({ runs: [{ blank: missing }] });
    } else {
      foyers.forEach((foyer, index) => {
        if (index > 0) gap();
        lines.push(...writeFoyer(foyer));
      });
    }
    gap();
    lines.push({ runs: [designation(foyers, word)] });
  };
  camp(owners, "LE BAILLEUR", "bailleur à indiquer");
  lines.push({ runs: [t("D'UNE PART")], align: "right", bold: true });
  gap();
  lines.push({ runs: [t("ET :")], bold: true });
  gap();
  camp(tenants, state.commercial ? "LE PRENEUR" : "LE LOCATAIRE", "locataire à indiquer");
  lines.push({ runs: [t("D'AUTRE PART")], align: "right", bold: true });

  const seen = new Set<string>();
  const blanks: FieldRef[] = [];
  for (const line of lines) {
    for (const run of line.runs) {
      if (!("blank" in run) || !run.ref) continue;
      const key = `${run.ref.clientId}|${run.ref.personId ?? run.ref.scope}|${run.ref.key}`;
      if (seen.has(key)) continue;
      seen.add(key);
      blanks.push(run.ref);
    }
  }
  return { lines, blanks };
}

/** Texte brut (copier-coller dans le logiciel de l'étude) : les blancs restent visibles entre crochets. */
export function comparutionText(doc: ComparutionDocument): string {
  return doc.lines.map((line) => line.runs.map((run) => ("text" in run ? run.text : `[${run.blank}]`)).join("")).join("\n");
}
