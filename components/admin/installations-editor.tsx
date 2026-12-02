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
import { declarationSource, installationIssues, installationsSummary, installationsToForm } from "@/lib/utils/installations";
import type { DiagnosticStateView } from "@/lib/diagnostics/state";

export function InstallationsEditor({ propertyId, installations, locked }: { propertyId: string; installations: DiagnosticStateView["installations"]; locked: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const options = { commercial: installations.commercial, period: installations.constructionPeriod };
  const summary = installationsSummary(installations, options);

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

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-[13px]" data-testid="installations-answers">
      <span className="font-semibold">{installations.commercial ? "Permis de construire" : "Installations du logement"}</span>
      {summary ? (
        <span className="min-w-0">
          {summary}
          <span className="text-muted-foreground"> · {declarationSource(installations.declaredBy, installations.declaredAt)}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Le propriétaire n&apos;a pas encore répondu.</span>
      )}
      {!locked && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 gap-1 px-1.5 text-[12.5px]">
              <Pencil className="size-3.5" />
              Modifier
            </Button>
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
      )}
    </div>
  );
}
