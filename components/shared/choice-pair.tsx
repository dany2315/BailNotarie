"use client";

import { CheckCircle2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Question à deux réponses : deux boutons côte à côte (l'un sous l'autre si les textes sont longs). */
export function ChoicePair<T extends string>({
  id,
  label,
  hint,
  options,
  value,
  error,
  onChange,
  stacked = false,
}: {
  id: string;
  label: string;
  hint?: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: unknown;
  error?: string;
  onChange: (value: T) => void;
  /** Réponses longues : l'une sous l'autre sur téléphone. */
  stacked?: boolean;
}) {
  return (
    <div className="space-y-2" data-field={id}>
      <Label id={`${id}-label`} className="leading-snug">{label} *</Label>
      {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      <div role="radiogroup" aria-labelledby={`${id}-label`} className={cn("grid gap-2", stacked ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2")}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex min-h-11 items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm transition-all",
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
