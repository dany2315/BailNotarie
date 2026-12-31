"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChoicePair } from "@/components/shared/choice-pair";
import {
  DESIGNATION_CHANGES_LABEL,
  DESIGNATION_CHANGES_PLACEHOLDER,
  DESIGNATION_HINT,
  DESIGNATION_MAX,
  DESIGNATION_OPTIONS,
  DESIGNATION_QUESTION,
} from "@/lib/utils/designation";

/** « La désignation du titre de propriété est-elle à jour ? » et, si non, ce qui a changé. */
export function DesignationQuestion({
  upToDate,
  changes,
  onUpToDate,
  onChanges,
  errors = {},
}: {
  upToDate: unknown;
  changes: unknown;
  onUpToDate: (value: "YES" | "NO") => void;
  onChanges: (value: string) => void;
  errors?: { upToDate?: string; changes?: string };
}) {
  return (
    <div className="space-y-3">
      <ChoicePair
        id="designation-up-to-date"
        label={DESIGNATION_QUESTION}
        hint={DESIGNATION_HINT}
        options={DESIGNATION_OPTIONS}
        value={upToDate}
        error={errors.upToDate}
        onChange={onUpToDate}
      />
      {upToDate === "NO" && (
        <div className="space-y-2">
          <Label htmlFor="designation-changes">{DESIGNATION_CHANGES_LABEL} *</Label>
          <Textarea
            id="designation-changes"
            rows={3}
            maxLength={DESIGNATION_MAX}
            placeholder={DESIGNATION_CHANGES_PLACEHOLDER}
            value={typeof changes === "string" ? changes : ""}
            onChange={(event) => onChanges(event.target.value)}
          />
          {errors.changes && <p className="text-sm text-destructive">{errors.changes}</p>}
        </div>
      )}
    </div>
  );
}
