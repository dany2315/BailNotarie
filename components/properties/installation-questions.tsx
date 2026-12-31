"use client";

/**
 * Bloc « Installations du logement » : questions Oui / Non qui disent quels diagnostics le propriétaire
 * doit fournir (règles dans lib/utils/installations.ts). Utilisé par le formulaire du propriétaire, la
 * création d'un bien dans l'espace client et la fiche admin.
 */
import { ChoicePair } from "@/components/shared/choice-pair";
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
  return (
    <ChoicePair
      id={INSTALLATION_FORM_FIELDS[question]}
      label={INSTALLATION_QUESTIONS[question]}
      options={YES_NO_OPTIONS}
      value={value}
      error={error}
      onChange={onChange}
    />
  );
}
