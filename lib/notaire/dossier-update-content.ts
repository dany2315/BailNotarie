import type { NotaireDossierView } from "@/lib/notaire/dossier-view";

/**
 * E-mail « dossier complet » au notaire déjà assigné : le même contenu pour l'aperçu de l'équipe et pour
 * l'e-mail envoyé. Les données reprennent la fiche du notaire (bail, bien, propriétaire, locataire).
 */
export interface NotaireUpdateGroup {
  title: string;
  sections: Array<{ title: string; hint?: string; rows: Array<{ label: string; value: string }> }>;
}

export interface NotaireUpdateContent {
  subject: string;
  preview: string;
  address: string;
  complete: boolean;
  title: string;
  lead: string;
  /** « 12 pièces déposées », « 3 à valider de votre côté ». */
  status: string[];
  groups: NotaireUpdateGroup[];
  dossierUrl: string;
}

/**
 * `awaited` : ce que le dossier attend encore et que la vérification du notaire ne compte pas comme pièce
 * (diagnostics à demander au propriétaire : ERP, CREP…). Le dossier n'est « complet » que sans rien d'attendu.
 */
export function notaireUpdateContent(view: NotaireDossierView, baseUrl: string, awaited: string[] = []): NotaireUpdateContent {
  const missing = (view.review?.missing ?? 0) + awaited.length;
  const toVerify = view.review?.toVerify ?? 0;
  const complete = missing === 0;
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

  const groups: NotaireUpdateGroup[] = [];
  if (view.bail.length) groups.push({ title: "Le bail", sections: view.bail.map(({ title, rows }) => ({ title, rows })) });
  if (view.property.length) groups.push({ title: "Le bien", sections: view.property.map(({ title, rows }) => ({ title, rows })) });
  for (const party of view.parties) {
    groups.push({
      title: `${party.role === "OWNER" ? "Propriétaire" : "Locataire"} · ${party.name}`,
      sections: party.sections.map(({ title, hint, rows }) => ({ title, hint, rows })),
    });
  }

  const status = [
    plural(view.documentCount, "pièce") + (view.documentCount > 1 ? " déposées" : " déposée"),
    missing > 0 ? `${plural(missing, "pièce")} encore attendue${missing > 1 ? "s" : ""}${awaited.length ? ` (dont ${awaited.join(", ")})` : ""}` : null,
    toVerify > 0 ? `${toVerify} à valider de votre côté` : null,
  ].filter((line): line is string => !!line);

  return {
    subject: `${complete ? "Dossier complet" : "Dossier mis à jour"} : ${view.address}`,
    preview: complete ? "Toutes les pièces et les informations sont réunies." : `Il manque encore ${plural(missing, "pièce")}.`,
    address: view.address,
    complete,
    title: complete ? "Le dossier est complet" : "Le dossier a avancé",
    lead: complete
      ? "Maître, toutes les pièces et les informations du dossier sont réunies. Vous pouvez préparer le bail. Voici le dossier en entier :"
      : `Maître, le dossier a été mis à jour. Il manque encore ${plural(missing, "pièce")} : nous vous prévenons dès réception. Voici le dossier à ce jour :`,
    status,
    groups,
    dossierUrl: `${baseUrl}/notaire/dossiers?dossierId=${view.assignmentId}`,
  };
}
