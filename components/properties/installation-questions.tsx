"use client";

/**
 * Bloc « Installations du logement » : questions Oui / Non qui disent quels diagnostics le propriétaire
 * doit fournir (règles dans lib/utils/installations.ts). Utilisé par le formulaire du propriétaire, la
 * création d'un bien dans l'espace client et la fiche admin.
 */
import { CheckCircle2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  INSTALLATION_FORM_FIELDS,
  INSTALLATION_QUESTIONS,
  YES_NO_OPTIONS,
  visibleInstallationQuestions,
  type InstallationQuestion,
} from "@/lib/utils/installations";

export function InstallationQuestions({
  values,
  onChange,
  errors = {},
  commercial,
  period,
  title = true,
  compact = false,
}: {
  /** Réponses, par champ du formulaire (« yes », « no » ou vide). */
  values: Record<string, unknown>;
  onChange: (path: string, value: "yes" | "no") => void;
  errors?: Record<string, string | undefined>;
  commercial: boolean;
  /** Époque de construction choisie (la question « avant 1949 » n'apparaît que pour 1946–1970). */
  period?: unknown;
  title?: boolean;
  compact?: boolean;
}) {
  const questions = visibleInstallationQuestions(values, { commercial, period });
  return (
    <div className={cn("space-y-3", !compact && "rounded-xl border p-4")}>
      {title && (
        <p className="font-medium text-sm">{commercial ? "Construction du local" : "Installations du logement"}</p>
      )}
      {questions.map((question) => (
        <YesNoQuestion
          key={question}
          question={question}
          value={values[INSTALLATION_FORM_FIELDS[question]]}
          error={errors[INSTALLATION_FORM_FIELDS[question]]}
          onChange={(value) => onChange(INSTALLATION_FORM_FIELDS[question], value)}
        />
      ))}
    </div>
  );
}

function YesNoQuestion({
  question,
  value,
  error,
  onChange,
}: {
  question: InstallationQuestion;
  value: unknown;
  error?: string;
  onChange: (value: "yes" | "no") => void;
}) {
  const id = INSTALLATION_FORM_FIELDS[question];
  return (
    <div className="space-y-2" data-field={id}>
      <Label id={`${id}-label`}>{INSTALLATION_QUESTIONS[question]} *</Label>
      <div role="radiogroup" aria-labelledby={`${id}-label`} className="grid grid-cols-2 gap-2">
        {YES_NO_OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex h-11 items-center justify-between gap-2 rounded-xl border-2 px-3 text-left text-sm transition-all",
                selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/30 hover:bg-muted/40",
              )}
            >
              {option.label}
              {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          );
        })}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
