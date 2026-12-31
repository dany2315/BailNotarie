/**
 * Commune de naissance, lue dans un lieu écrit librement (« Lyon 3e (69) », « 95200 Sarcelles », « Alger (Algérie) »).
 * Sert à savoir si la commune est raccordée à COMEDEC : le notaire y obtient alors l'acte de naissance directement.
 * Fonctions pures, utilisables partout.
 */

const DEPARTMENTS: Record<string, string> = {
  "01": "AIN", "02": "AISNE", "03": "ALLIER", "04": "ALPES DE HAUTE PROVENCE", "05": "HAUTES ALPES", "06": "ALPES MARITIMES", "07": "ARDECHE",
  "08": "ARDENNES", "09": "ARIEGE", "10": "AUBE", "11": "AUDE", "12": "AVEYRON", "13": "BOUCHES DU RHONE", "14": "CALVADOS", "15": "CANTAL",
  "16": "CHARENTE", "17": "CHARENTE MARITIME", "18": "CHER", "19": "CORREZE", "2A": "CORSE DU SUD", "2B": "HAUTE CORSE", "21": "COTE D OR",
  "22": "COTES D ARMOR", "23": "CREUSE", "24": "DORDOGNE", "25": "DOUBS", "26": "DROME", "27": "EURE", "28": "EURE ET LOIR", "29": "FINISTERE",
  "30": "GARD", "31": "HAUTE GARONNE", "32": "GERS", "33": "GIRONDE", "34": "HERAULT", "35": "ILLE ET VILAINE", "36": "INDRE",
  "37": "INDRE ET LOIRE", "38": "ISERE", "39": "JURA", "40": "LANDES", "41": "LOIR ET CHER", "42": "LOIRE", "43": "HAUTE LOIRE",
  "44": "LOIRE ATLANTIQUE", "45": "LOIRET", "46": "LOT", "47": "LOT ET GARONNE", "48": "LOZERE", "49": "MAINE ET LOIRE", "50": "MANCHE",
  "51": "MARNE", "52": "HAUTE MARNE", "53": "MAYENNE", "54": "MEURTHE ET MOSELLE", "55": "MEUSE", "56": "MORBIHAN", "57": "MOSELLE",
  "58": "NIEVRE", "59": "NORD", "60": "OISE", "61": "ORNE", "62": "PAS DE CALAIS", "63": "PUY DE DOME", "64": "PYRENEES ATLANTIQUES",
  "65": "HAUTES PYRENEES", "66": "PYRENEES ORIENTALES", "67": "BAS RHIN", "68": "HAUT RHIN", "69": "RHONE", "70": "HAUTE SAONE",
  "71": "SAONE ET LOIRE", "72": "SARTHE", "73": "SAVOIE", "74": "HAUTE SAVOIE", "75": "PARIS", "76": "SEINE MARITIME", "77": "SEINE ET MARNE",
  "78": "YVELINES", "79": "DEUX SEVRES", "80": "SOMME", "81": "TARN", "82": "TARN ET GARONNE", "83": "VAR", "84": "VAUCLUSE", "85": "VENDEE",
  "86": "VIENNE", "87": "HAUTE VIENNE", "88": "VOSGES", "89": "YONNE", "90": "TERRITOIRE DE BELFORT", "91": "ESSONNE", "92": "HAUTS DE SEINE",
  "93": "SEINE SAINT DENIS", "94": "VAL DE MARNE", "95": "VAL D OISE", "971": "GUADELOUPE", "972": "MARTINIQUE", "973": "GUYANE",
  "974": "LA REUNION", "976": "MAYOTTE",
};
const DEPARTMENT_BY_NAME = new Map(Object.entries(DEPARTMENTS).map(([code, name]) => [name, code]));
DEPARTMENT_BY_NAME.set("REUNION", "974");

const COUNTRIES = new Set(
  ("AFGHANISTAN,AFRIQUE DU SUD,ALBANIE,ALGERIE,ALLEMAGNE,ANGLETERRE,ANGOLA,ARABIE SAOUDITE,ARGENTINE,ARMENIE,AUSTRALIE,AUTRICHE,AZERBAIDJAN,BANGLADESH," +
    "BELGIQUE,BENIN,BIELORUSSIE,BOLIVIE,BOSNIE,BRESIL,BULGARIE,BURKINA FASO,BURUNDI,CAMBODGE,CAMEROUN,CANADA,CAP VERT,CENTRAFRIQUE,CHILI,CHINE,CHYPRE," +
    "COLOMBIE,COMORES,CONGO,RDC,REPUBLIQUE DEMOCRATIQUE DU CONGO,COREE,COREE DU SUD,COTE D IVOIRE,CROATIE,CUBA,DANEMARK,DJIBOUTI,EGYPTE,EQUATEUR," +
    "ESPAGNE,ESTONIE,ETATS UNIS,USA,ETHIOPIE,FINLANDE,GABON,GAMBIE,GEORGIE,GHANA,GRANDE BRETAGNE,GRECE,GUINEE,GUINEE BISSAU,HAITI,HONGRIE,INDE," +
    "INDONESIE,IRAK,IRAN,IRLANDE,ISLANDE,ISRAEL,ITALIE,JAPON,JORDANIE,KAZAKHSTAN,KENYA,KOSOVO,LAOS,LETTONIE,LIBAN,LIBYE,LITUANIE,LUXEMBOURG," +
    "MACEDOINE,MADAGASCAR,MALAISIE,MALI,MALTE,MAROC,MAURICE,ILE MAURICE,MAURITANIE,MEXIQUE,MOLDAVIE,MONACO,MONTENEGRO,NEPAL,NIGER,NIGERIA,NORVEGE," +
    "NOUVELLE ZELANDE,PAKISTAN,PALESTINE,PARAGUAY,PAYS BAS,PEROU,PHILIPPINES,POLOGNE,PORTUGAL,REPUBLIQUE DOMINICAINE,REPUBLIQUE TCHEQUE,ROUMANIE," +
    "ROYAUME UNI,RUSSIE,RWANDA,SENEGAL,SERBIE,SINGAPOUR,SLOVAQUIE,SLOVENIE,SOMALIE,SOUDAN,SRI LANKA,SUEDE,SUISSE,SYRIE,TAIWAN,TCHAD,THAILANDE,TOGO," +
    "TUNISIE,TURQUIE,UKRAINE,URUGUAY,VENEZUELA,VIETNAM,VIET NAM,YEMEN").split(","),
);

/** Paris, Lyon, Marseille : un seul état civil quel que soit l'arrondissement écrit. */
const DISTRICT_CITIES: Record<string, string> = { PARIS: "75", LYON: "69", MARSEILLE: "13" };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/gi, "oe")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\bSTE\b/g, "SAINTE")
    .replace(/\bST\b/g, "SAINT")
    .trim();

function departmentOfCode(code: string): string | null {
  if (/^\d{5}$/.test(code)) {
    if (code.startsWith("97")) return DEPARTMENTS[code.slice(0, 3)] ? code.slice(0, 3) : null;
    if (/^20[01]/.test(code)) return "2A";
    if (/^20[26]/.test(code)) return "2B";
    return DEPARTMENTS[code.slice(0, 2)] ? code.slice(0, 2) : null;
  }
  return DEPARTMENTS[code] ? code : null;
}

export type BirthCommune =
  | { abroad: true }
  | { abroad: false; /** « SARCELLES|95 » ; département vide s'il n'est pas écrit. */ key: string; name: string; department: string };

/** Commune écrite dans le lieu de naissance ; null si rien n'est lisible. */
export function parseBirthPlace(raw: string | null | undefined): BirthCommune | null {
  if (!raw?.trim()) return null;
  let department = "";
  // Ce qui est entre parenthèses, après une virgule, une barre ou un tiret isolé précise la commune.
  const parts = raw.split(/[(),;/]|\s[-–]\s/).map(plain).filter(Boolean);
  let name = "";
  for (const part of parts) {
    if (COUNTRIES.has(part) || part === "99") return { abroad: true };
    if (part === "FRANCE") continue;
    const code = departmentOfCode(part) ?? (name ? DEPARTMENT_BY_NAME.get(part) : undefined);
    if (code) department ||= code;
    else if (!name) name = part;
    else {
      // « Sarcelles, 95200 France »
      const inside = part.split(" ").map(departmentOfCode).find(Boolean);
      if (inside) department ||= inside;
    }
  }
  if (!name) return null;
  for (const country of COUNTRIES) if (name.endsWith(` ${country}`)) return { abroad: true };
  name = name.replace(/(?<!\bDE) FRANCE$/, "");

  const city = Object.keys(DISTRICT_CITIES).find((c) => new RegExp(`(^|\\d )${c}( \\d|$)`).test(name));
  if (city) return { abroad: false, key: `${city}|${DISTRICT_CITIES[city]}`, name: city, department: DISTRICT_CITIES[city] };

  // Code écrit à côté du nom : « 95200 Sarcelles », « Sarcelles 95 ».
  const words = name.split(" ").filter((word) => {
    const code = /^(\d{5}|\d{2,3}|2[AB])$/.test(word) ? departmentOfCode(word) : null;
    if (code) department ||= code;
    return !code;
  });
  name = words.join(" ");
  return name ? { abroad: false, key: `${name}|${department}`, name, department } : null;
}

/** CONNECTED : le notaire obtient l'acte lui-même. UNKNOWN : la commune n'a pas encore été vérifiée. */
export type ComedecState = "CONNECTED" | "NOT_CONNECTED" | "UNKNOWN" | "ABROAD";

/** Liste officielle des communes raccordées (à consulter à la main, elle n'est pas publiée en fichier). */
export const COMEDEC_OFFICIAL_URL = "https://passeport.ants.gouv.fr/services/villes-adherentes-a-la-dematerialisation";

export interface BirthCertificateInfo {
  personId: string;
  personName: string;
  birthPlace: string;
  state: ComedecState;
  /** « SARCELLES (95) » : commune reconnue. */
  commune: string | null;
  /** Acte de naissance déposé. */
  provided: boolean;
  /** « Vérifié le 31/12/2026 par … ». */
  checked: string | null;
}

/** Une ligne pour l'équipe et le notaire : raccordée ou non et, sinon, acte fourni ou pas. */
export function birthCertificateText(info: Pick<BirthCertificateInfo, "state" | "provided">): string {
  const provided = info.provided ? "acte fourni par le client" : "acte pas encore fourni";
  switch (info.state) {
    case "CONNECTED":
      return `Commune raccordée à COMEDEC : le notaire obtient l'acte directement${info.provided ? " (acte aussi fourni par le client)" : ""}`;
    case "NOT_CONNECTED":
      return `Commune non raccordée à COMEDEC : ${provided}`;
    case "ABROAD":
      return `Né(e) à l'étranger, hors COMEDEC : ${provided}`;
    case "UNKNOWN":
      return `Raccordement à COMEDEC à vérifier : ${provided}`;
  }
}
