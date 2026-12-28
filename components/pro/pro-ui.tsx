"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { animate, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { STEP_LABELS, STEP_ORDER, type MoneyStatus, type Step, MONEY_LABELS } from "@/lib/affiliation/types";
import { Pill, type Tone } from "@/components/client-v2/owner-ui";

const NBSP = "\u00a0";
export const euro = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + NBSP + "€";

/** Montant qui glisse de l'ancienne valeur à la nouvelle, sans rebond. */
export function AnimatedEuro({ value, className }: { value: number; className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const shown = React.useRef(value);
  const reduce = useReducedMotion();
  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce) {
      shown.current = value;
      node.textContent = euro(value);
      return;
    }
    const controls = animate(shown.current, value, {
      type: "spring",
      bounce: 0,
      duration: 0.9,
      onUpdate: (latest) => {
        shown.current = latest;
        node.textContent = euro(Math.abs(latest - value) < 0.5 ? value : Math.round(latest));
      },
    });
    return () => controls.stop();
  }, [value, reduce]);
  return (
    <span className={cn("tabular-nums", className)}>
      <span className="sr-only">{euro(value)}</span>
      <span ref={ref} aria-hidden suppressHydrationWarning>
        {euro(value)}
      </span>
    </span>
  );
}

/** Fenêtre sur ordinateur, feuille du bas qu'on tire au doigt sur téléphone. */
export function ProSheet({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: React.ReactNode }) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="!bottom-0 !top-auto !mt-0 !h-auto !max-h-[92dvh] rounded-t-[26px] bg-gradient-to-b from-white to-[#eef3ff] [&_input]:bg-white">
          <DrawerHeader className="px-5 pb-2 text-left">
            <DrawerTitle className="text-[19px] font-semibold text-slate-900">{title}</DrawerTitle>
            <DrawerDescription className={cn("text-[14px] text-slate-600", !description && "sr-only")}>{description || title}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-2">{children}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto rounded-[26px] bg-gradient-to-b from-white to-[#eef3ff] p-6 [&_input]:bg-white sm:max-w-[30rem]">
        <DialogHeader className="text-left">
          <DialogTitle className="text-[19px] font-semibold text-slate-900">{title}</DialogTitle>
          <DialogDescription className={cn("text-[14px] text-slate-600", !description && "sr-only")}>{description || title}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

const STEP_TONES: Record<Step, Tone> = { invite: "slate", inscrit: "slate", dossier: "blue", signe: "emerald", sans_suite: "slate" };

export function StepPill({ step }: { step: Step }) {
  return <Pill tone={STEP_TONES[step]} className="text-[12px]">{STEP_LABELS[step]}</Pill>;
}

const MONEY_TONES: Record<MoneyStatus, Tone> = { a_venir: "slate", disponible: "blue", a_verifier: "amber", demande: "amber", verse: "emerald", annule: "slate" };
export function MoneyPill({ status }: { status: MoneyStatus }) {
  return <Pill tone={MONEY_TONES[status]} className="text-[12px]">{MONEY_LABELS[status]}</Pill>;
}

/** Le chemin d'un propriétaire : quatre étapes reliées, la dernière en vert. */
export function Journey({ step, labels = false }: { step: Step; labels?: boolean }) {
  if (step === "sans_suite") return null;
  const current = STEP_ORDER.indexOf(step);
  const done = step === "signe";
  return (
    <ol className="flex w-full items-start" aria-label={`Étape ${current + 1} sur ${STEP_ORDER.length} : ${STEP_LABELS[step]}`}>
      {STEP_ORDER.map((key, index) => {
        const reached = index <= current;
        return (
          <li key={key} className={cn("relative flex flex-col items-start", index < STEP_ORDER.length - 1 ? "flex-1" : "shrink-0")}>
            <span className="flex w-full items-center">
              <span
                className={cn(
                  "flex shrink-0 items-center justify-center rounded-full transition-colors duration-500",
                  labels ? "h-6 w-6" : "h-2.5 w-2.5",
                  reached ? (done ? "bg-emerald-500 text-white" : "bg-[#4373f5] text-white") : "bg-slate-200",
                )}
              >
                {labels && reached && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              {index < STEP_ORDER.length - 1 && (
                <span className="h-[3px] flex-1 overflow-hidden bg-slate-200">
                  <span className={cn("block h-full origin-left transition-transform duration-700 ease-out", done ? "bg-emerald-500" : "bg-[#4373f5]", index < current ? "scale-x-100" : "scale-x-0")} />
                </span>
              )}
            </span>
            {labels && (
              <span className={cn("mt-1.5 pr-2 text-[12px] leading-tight", index === STEP_ORDER.length - 1 && "pr-0", reached ? "font-semibold text-slate-800" : "text-slate-500")}>
                {STEP_LABELS[key]}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("La copie n'a pas marché. Sélectionnez le texte et copiez-le.");
  }
}

export function CopyButton({ text, label = "Copier", done = "Lien copié", className }: { text: string; label?: string; done?: string; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() => { void copyText(text, done); setCopied(true); }}
      className={cn("inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13.5px] font-semibold text-slate-800 transition-[transform,background-color] hover:bg-slate-50 active:scale-[0.97]", className)}
    >
      {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-500" />}
      {copied ? "Copié" : label}
    </button>
  );
}
