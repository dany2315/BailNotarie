/**
 * Désignation du bien : la description du titre de propriété correspond-elle toujours au bien ?
 * Même question dans le formulaire du propriétaire, son espace et les demandes de l'équipe.
 */
export const DESIGNATION_QUESTION = "La désignation du bien dans votre titre de propriété est-elle toujours à jour ?";
export const DESIGNATION_HINT =
  "C'est la description du bien dans votre acte d'achat : pièces, étage, cave, parking… Répondez non si vous avez fait des travaux qui la changent (mur abattu, pièce ajoutée, lots réunis).";
export const DESIGNATION_CHANGES_LABEL = "Qu'est-ce qui a changé ?";
export const DESIGNATION_CHANGES_PLACEHOLDER = "Ex. : la cuisine a été ouverte sur le séjour, une chambre a été créée dans les combles.";
export const DESIGNATION_MAX = 2000;

export const DESIGNATION_OPTIONS = [
  { value: "YES", label: "Oui" },
  { value: "NO", label: "Non" },
] as const;

/** Réponse en clair pour l'équipe et le notaire. */
export const DESIGNATION_LABELS: Record<string, string> = { YES: "Toujours à jour", NO: "N'est plus à jour" };

/** Ce qui manque à la réponse : [champ, message]. */
export function designationIssue(upToDate: unknown, changes: unknown): { field: "upToDate" | "changes"; message: string } | null {
  if (upToDate !== "YES" && upToDate !== "NO") return { field: "upToDate", message: "Indiquez si la désignation est toujours à jour" };
  if (upToDate === "NO" && !String(changes ?? "").trim()) return { field: "changes", message: "Décrivez ce qui a changé" };
  return null;
}

/** Colonnes du bien : le détail n'est gardé que si la désignation a changé. */
export function designationColumns(upToDate: unknown, changes: unknown) {
  const answer = upToDate === "YES" || upToDate === "NO" ? upToDate : null;
  return {
    designationUpToDate: answer,
    designationChanges: answer === "NO" ? String(changes ?? "").trim().slice(0, DESIGNATION_MAX) || null : null,
  };
}
