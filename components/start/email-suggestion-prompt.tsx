"use client";

import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmailSuggestionState {
  /** Adresse corrigée proposée, s'il y en a une. */
  suggestion?: string | null;
  /** Le domaine ne reçoit pas d'e-mails : l'adresse telle quelle ne peut pas servir. */
  invalid?: boolean;
  message: string;
}

/**
 * Avant l'envoi du code (page « Commencer », champ de l'accueil) : adresse probablement mal tapée. La personne
 * corrige d'un geste, ou garde son adresse (sauf si son domaine ne reçoit pas d'e-mails).
 */
export function EmailSuggestionPrompt({
  state,
  onUse,
  onKeep,
  disabled,
  className,
}: {
  state: EmailSuggestionState;
  onUse: (email: string) => void;
  onKeep: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-2.5 rounded-2xl border px-4 py-3 text-left text-[14px]",
        state.invalid ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900",
        className,
      )}
    >
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span>
          {state.invalid ? state.message : "Votre adresse semble mal tapée."}
          {state.suggestion && (
            <>
              {" "}
              Vouliez-vous dire <strong className="font-semibold">{state.suggestion}</strong> ?
            </>
          )}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {state.suggestion && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onUse(state.suggestion!)}
            className="min-h-10 rounded-xl bg-[#3563e9] px-3.5 text-[14px] font-semibold text-white disabled:opacity-60"
          >
            Oui, utiliser {state.suggestion}
          </button>
        )}
        {!state.invalid && (
          <button
            type="button"
            disabled={disabled}
            onClick={onKeep}
            className="min-h-10 rounded-xl border border-amber-300 bg-white px-3.5 text-[14px] font-semibold text-amber-900 disabled:opacity-60"
          >
            Non, mon adresse est bonne
          </button>
        )}
      </div>
    </div>
  );
}
