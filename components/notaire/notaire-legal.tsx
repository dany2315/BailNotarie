"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { setVerificationPoints } from "@/lib/actions/verification";
import type { NotaireLegalCheck } from "@/lib/notaire/legal";

const dayFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

/** Contrôle fait (calculé, ou validé par le notaire). */
export const legalDone = (check: NotaireLegalCheck) => check.auto || check.verified;

/**
 * Contrôles légaux du bail, pour le notaire : le résultat du calcul en une phrase, qui l'a établi, et
 * « Conforme » pour ce que le logiciel ne tranche pas seul.
 */
export function NotaireLegalList({ bailId, checks }: { bailId: string; checks: NotaireLegalCheck[] }) {
  const router = useRouter();
  const [local, setLocal] = React.useState<Record<string, boolean>>({});
  const [pending, setPending] = React.useState<string | null>(null);

  const toggle = async (check: NotaireLegalCheck, verified: boolean) => {
    if (!check.pointKey) return;
    setPending(check.id);
    const result = await setVerificationPoints({ bailId, pointKeys: [check.pointKey], verified, label: check.title });
    setPending(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setLocal((current) => ({ ...current, [check.id]: verified }));
    router.refresh();
  };

  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
      {checks.map((check) => {
        const verified = local[check.id] ?? check.verified;
        const done = check.auto || verified;
        const icon =
          check.tone === "block" ? (
            <X className="size-3.5" strokeWidth={3} />
          ) : check.tone === "warn" && !done ? (
            <AlertTriangle className="size-3.5" />
          ) : done ? (
            <Check className="size-3.5" strokeWidth={3} />
          ) : null;
        return (
          <li key={check.id} className="flex items-start gap-3 px-4 py-3.5">
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
                check.tone === "block"
                  ? "bg-red-600 text-white"
                  : done
                    ? "bg-emerald-600 text-white"
                    : check.tone === "warn"
                      ? "bg-amber-100 text-amber-800"
                      : "border-2 border-slate-300",
              )}
            >
              {icon}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-[14.5px] font-semibold leading-snug">{check.title}</p>
              {check.lines.map((line) => (
                <p key={line} className={cn("text-[13.5px] leading-snug", check.tone === "block" ? "text-red-800" : "text-foreground/80")}>
                  {line}
                </p>
              ))}
              <p className="text-[12px] text-muted-foreground">
                {check.auto ? "Calculé automatiquement" : check.teamAt ? `Vérifié par l'équipe le ${dayFr(check.teamAt)}` : "À vérifier"}
              </p>
            </div>
            {check.pointKey && (
              <button
                type="button"
                aria-pressed={verified}
                disabled={pending === check.id}
                onClick={() => toggle(check, !verified)}
                title={verified ? "Annuler" : undefined}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-2 px-3 text-[13.5px] font-semibold transition-colors",
                  verified ? "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800" : "border-emerald-200 bg-white text-emerald-800 hover:border-emerald-600 hover:bg-emerald-50",
                )}
              >
                {pending === check.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />}
                Conforme
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
