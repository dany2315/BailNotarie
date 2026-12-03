"use client";

/**
 * Fiche admin, carte des diagnostics : réponses du propriétaire qui disent quels diagnostics sont exigés
 * (électricité, gaz, avant 1949, permis du local), avec qui a répondu et quand. L'équipe peut les corriger.
 */
import * as React from "react";
import { usePathname } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { InstallationQuestions } from "@/components/properties/installation-questions";
import { updatePropertyInstallationsAdmin } from "@/lib/actions/admin-property";
import { declarationSource, installationIssues, installationsFromForm, installationsSummary, installationsToForm } from "@/lib/utils/installations";
import type { DiagnosticStateView } from "@/lib/diagnostics/state";
import { cn } from "@/lib/utils";

export function InstallationsEditor({
  propertyId,
  installations,
  received = null,
  locked,
  row,
}: {
  propertyId: string;
  installations: DiagnosticStateView["installations"];
  /** Réponse du propriétaire reçue dans une demande, pas encore acceptée (champs du formulaire). */
  received?: Record<string, unknown> | null;
  locked: boolean;
  /** Numéro de ligne : affichée comme une ligne de la lecture des diagnostics (« Corriger » à droite). */
  row?: number;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const options = { commercial: installations.commercial, period: installations.constructionPeriod };
  const summary = installationsSummary(installations, options);
  // Réponse reçue : affichée telle quelle, à valider dans la demande (elle n'est écrite sur le bien qu'à l'acceptation).
  const receivedSummary = received ? installationsSummary(installationsFromForm(received, options), options) : null;
  const title = installations.commercial ? "Permis de construire" : "Installations du logement";

  React.useEffect(() => {
    if (!open) return;
    setValues(installationsToForm(installations));
    setErrors({});
  }, [open, installations]);

  const save = async () => {
    const missing = installationIssues(values, options);
    if (missing.length > 0) {
      setErrors(Object.fromEntries(missing.map((issue) => [issue.path, issue.message])));
      return;
    }
    setSaving(true);
    const result = await updatePropertyInstallationsAdmin({ propertyId, values, revalidate: pathname });
    setSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Réponses enregistrées");
    setOpen(false);
  };

  const editor = !locked && (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {row != null ? (
          <button type="button" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-semibold text-primary hover:bg-primary/5">
            <Pencil className="size-3.5" />
            {summary ? "Corriger" : "Saisir"}
          </button>
        ) : (
          <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 gap-1 px-1.5 text-[12.5px]">
            <Pencil className="size-3.5" />
            Modifier
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] space-y-3">
        <InstallationQuestions
          values={values}
          errors={errors}
          commercial={installations.commercial}
          period={installations.constructionPeriod}
          compact
          onChange={(path, value) => {
            setValues((current) => ({ ...current, [path]: value }));
            setErrors((current) => ({ ...current, [path]: "" }));
          }}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Annuler
          </Button>
          <Button type="button" size="sm" onClick={save} disabled={saving}>
            {saving && <Loader2 className="size-3.5 animate-spin" />}
            Enregistrer
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );

  // Ligne numérotée de la lecture des diagnostics (même présentation que les données d'une pièce d'identité).
  if (row != null) {
    return (
      <li className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-x-3 px-3.5 py-2.5" data-testid="installations-answers">
        <span className="mt-0.5 flex size-[22px] items-center justify-center rounded-full bg-primary text-[11.5px] font-bold text-primary-foreground">{row}</span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[12px] text-muted-foreground">{title}</span>
          {receivedSummary ? (
            <>
              <span className="break-words text-[15px] font-semibold leading-snug">{receivedSummary}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <span className="rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-900">Réponse reçue · à valider</span>
                à valider dans la demande au propriétaire
              </span>
            </>
          ) : (
            <>
              <span className={cn("break-words text-[15px] font-semibold leading-snug", !summary && "text-red-700")}>
                {summary ?? "Le propriétaire n'a pas encore répondu"}
              </span>
              {summary && <span className="text-[12.5px] text-muted-foreground">{declarationSource(installations.declaredBy, installations.declaredAt)}</span>}
            </>
          )}
        </span>
        {editor || <span />}
      </li>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-[13px]" data-testid="installations-answers">
      <span className="font-semibold">{title}</span>
      {summary ? (
        <span className="min-w-0">
          {summary}
          <span className="text-muted-foreground"> · {declarationSource(installations.declaredBy, installations.declaredAt)}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Le propriétaire n&apos;a pas encore répondu.</span>
      )}
      {editor}
    </div>
  );
}
