import type { NotaireDossierView } from "@/lib/notaire/dossier-view";

/**
 * E-mail court au notaire déjà assigné : où en est le dossier, et juste de quoi le reconnaître (le bien, le
 * propriétaire, le locataire). Le détail est dans son espace. Même contenu pour l'aperçu et pour l'e-mail.
 */
export interface NotaireUpdateContent {
  subject: string;
  preview: string;
  address: string;
  complete: boolean;
  title: string;
  lead: string;
  /** De quel dossier on parle : le bien, le propriétaire, le locataire. */
  refs: Array<{ label: string; value: string }>;
  dossierUrl: string;
}

/**
 * `awaited` : ce que le dossier attend encore et que la vérification du notaire ne compte pas comme pièce
 * (diagnostics à demander au propriétaire : ERP, CREP…). Le dossier n'est « complet » que sans rien d'attendu.
 */
export function notaireUpdateContent(view: NotaireDossierView, baseUrl: string, awaited: string[] = []): NotaireUpdateContent {
  const missing = (view.review?.missing ?? 0) + awaited.length;
  const complete = missing === 0;
  const owner = view.parties.filter((p) => p.role === "OWNER").map((p) => p.name).join(", ");
  const tenant = view.parties.filter((p) => p.role === "TENANT").map((p) => p.name).join(", ");
  const refs = [
    { label: "Bien", value: view.address },
    { label: "Propriétaire", value: owner },
    { label: "Locataire", value: tenant },
  ].filter((ref) => ref.value);
  // Les pièces encore attendues, nommées quand on les connaît.
  const what = awaited.length === missing ? awaited.join(", ") : `${missing} pièce${missing > 1 ? "s" : ""}`;

  return {
    subject: `${complete ? "Dossier complet" : "Dossier mis à jour"} : ${view.address}`,
    preview: complete ? "Toutes les pièces et les informations sont réunies." : `Il manque encore : ${what}.`,
    address: view.address,
    complete,
    title: complete ? "Le dossier est complet" : "Le dossier a avancé",
    lead: complete
      ? "Maître, toutes les pièces et les informations du dossier sont réunies. Vous pouvez préparer le bail."
      : `Maître, le dossier a avancé. Il manque encore : ${what}. Nous vous prévenons dès réception.`,
    refs,
    dossierUrl: `${baseUrl}/notaire/dossiers?dossierId=${view.assignmentId}`,
  };
}
