import type * as React from "react";

/** Éléments où les flèches servent déjà (saisie, listes, menus) : on ne les détourne pas. */
const KEEP_ARROWS = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [role="slider"], [role="radiogroup"], [role="radio"], [role="tablist"], [role="tab"]';

/**
 * Flèches ← et → pour passer à l'étape précédente ou suivante d'un parcours affiché dans un panneau.
 * À poser en `onKeyDown` sur le panneau. Une fenêtre ouverte par-dessus (demande, saisie d'un champ) est
 * rendue ailleurs dans la page : ses touches ne font pas changer d'étape.
 */
export function stepKeys({ onPrev, onNext }: { onPrev?: () => void; onNext?: () => void }) {
  return (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target) || target.closest(KEEP_ARROWS)) return;
    const go = event.key === "ArrowLeft" ? onPrev : onNext;
    if (!go) return;
    event.preventDefault();
    go();
  };
}
