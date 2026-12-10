"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Ban, Check, CircleAlert, Hourglass, Loader2, MoreHorizontal, Play, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { START_REVIEW_EVENT, reviewButtonLabel } from "@/components/admin/fiche/guided-review";
import { updateBailStatusByNotaire } from "@/lib/actions/notaires";
import { cn } from "@/lib/utils";

type Status = "READY_FOR_NOTARY" | "CLIENT_CONTACTED" | "PROVISION_RECEIVED" | "SIGNED" | "DESISTE" | "CLASSE_SANS_SUITE";

const STEPS: Array<{ status: Status; label: string }> = [
  { status: "READY_FOR_NOTARY", label: "À contacter" },
  { status: "CLIENT_CONTACTED", label: "Clients contactés" },
  { status: "PROVISION_RECEIVED", label: "Provision reçue" },
  { status: "SIGNED", label: "Signé" },
];

/** Ce que le notaire fait ensuite, selon où en est le dossier. */
const NEXT: Partial<Record<Status, { label: string; to: Status; confirm?: { title: string; text: string } }>> = {
  READY_FOR_NOTARY: { label: "J'ai contacté les clients", to: "CLIENT_CONTACTED" },
  CLIENT_CONTACTED: { label: "La provision est reçue", to: "PROVISION_RECEIVED" },
  PROVISION_RECEIVED: {
    label: "Le bail est signé",
    to: "SIGNED",
    confirm: { title: "Le bail est signé ?", text: "Le dossier passe en « Signé » : le propriétaire et le locataire le voient dans leur espace." },
  },
};
const BACK: Partial<Record<Status, { label: string; to: Status }>> = {
  CLIENT_CONTACTED: { label: "Revenir à « À contacter »", to: "READY_FOR_NOTARY" },
  PROVISION_RECEIVED: { label: "Revenir à « Clients contactés »", to: "CLIENT_CONTACTED" },
  SIGNED: { label: "Annuler : pas encore signé", to: "PROVISION_RECEIVED" },
};
const STOPPED: Partial<Record<Status, string>> = { DESISTE: "Le client s'est désisté", CLASSE_SANS_SUITE: "Classé sans suite" };

/** Ce que le notaire a à faire à cette étape, en une phrase (sous « Prochaine étape »). */
const GUIDE: Partial<Record<Status, { title: string; text: string }>> = {
  READY_FOR_NOTARY: {
    title: "Contacter les clients",
    text: "Appelez le propriétaire et le locataire pour lancer le dossier, puis confirmez ici.",
  },
  CLIENT_CONTACTED: {
    title: "Recevoir la provision",
    text: "Les clients sont prévenus. Confirmez dès que la provision est arrivée.",
  },
  PROVISION_RECEIVED: {
    title: "Signer le bail",
    text: "La provision est reçue. Confirmez une fois le bail signé chez vous.",
  },
};

/**
 * Avancement du dossier chez le notaire. En haut, la frise des quatre étapes (vert : fait, ambre : à vous de
 * jouer, gris : à venir). En dessous, « Prochaine étape » : ce qu'il y a à faire, en une phrase, et un seul bouton
 * plein. Tant que des pièces attendent sa vérification, c'est elle qui passe d'abord ; l'étape suivante reste à
 * côté, en second plan. Les gestes rares (revenir en arrière, arrêter le dossier) sont rangés dans « ⋯ ».
 * « Le bail est signé » attend la fin de la vérification du notaire (le serveur le vérifie aussi).
 */
export function NotaireStatusActions({
  bailId,
  status,
  signBlockedReason,
  compact = false,
  toVerify = 0,
  reviewStarted = false,
}: {
  bailId: string;
  status: string;
  /** Raison pour laquelle « Le bail est signé » n'est pas encore possible (vérification à terminer). */
  signBlockedReason: string | null;
  /** Récapitulatif de la vérification : seulement le bouton de l'étape suivante. */
  compact?: boolean;
  /** Pièces déposées que le notaire n'a pas encore vérifiées : la vérification passe alors en action principale. */
  toVerify?: number;
  /** Vérification déjà commencée : « Continuer » plutôt que « Commencer ». */
  reviewStarted?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<Status | null>(null);
  const [confirming, setConfirming] = React.useState<{ to: Status; title: string; text: string } | null>(null);
  const [stopping, setStopping] = React.useState(false);
  const current = status as Status;
  const next = NEXT[current];
  const back = BACK[current];
  const stopped = STOPPED[current];
  const guide = GUIDE[current];
  const stepIndex = STEPS.findIndex((step) => step.status === current);
  const blocked = next?.to === "SIGNED" ? signBlockedReason : null;
  // Dossier confié avant d'être prêt (formulaire du locataire en attente…) : rien à faire pour le notaire.
  const notReady = !stopped && stepIndex < 0;
  const reviewFirst = !compact && toVerify > 0 && !!next;

  const move = async (to: Status, done: string) => {
    setBusy(to);
    try {
      const result = await updateBailStatusByNotaire({ bailId, status: to, from: current });
      if (result && "success" in result && result.success === false) {
        toast.error("Pas encore possible", { description: result.error });
        router.refresh();
        return;
      }
      toast.success(done);
      setConfirming(null);
      setStopping(false);
      router.refresh();
    } catch {
      toast.error("L'avancement n'a pas pu être enregistré");
    } finally {
      setBusy(null);
    }
  };

  const goNext = () =>
    next && (next.confirm ? setConfirming({ to: next.to, ...next.confirm }) : move(next.to, STEPS.find((s) => s.status === next.to)!.label));

  const nextButton = next && (
    <Button
      type="button"
      variant={reviewFirst ? "outline" : "default"}
      className={cn("h-10 gap-1.5", !compact && "flex-1 sm:flex-none")}
      disabled={!!busy || !!blocked}
      onClick={goNext}
    >
      {busy === next.to ? <Loader2 className="size-4 animate-spin" /> : next.to === "SIGNED" ? <Check className="size-4" strokeWidth={3} /> : <ArrowRight className="size-4" />}
      {next.label}
    </Button>
  );

  const dialogs = (
    <>
      <Dialog open={!!confirming} onOpenChange={(open) => !open && !busy && setConfirming(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{confirming?.title}</DialogTitle>
            <DialogDescription>{confirming?.text}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirming(null)} disabled={!!busy}>
              Annuler
            </Button>
            <Button type="button" disabled={!!busy} onClick={() => confirming && move(confirming.to, "Bail signé")}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Oui, le bail est signé
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={stopping} onOpenChange={(open) => !busy && setStopping(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Arrêter le dossier</DialogTitle>
            <DialogDescription>Pourquoi ? Vous pourrez le reprendre plus tard si besoin.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" className="h-auto justify-start py-3 text-left" disabled={!!busy} onClick={() => move("DESISTE", "Désistement enregistré")}>
              <span className="flex flex-col items-start">
                <span className="font-semibold">Le client se désiste</span>
                <span className="text-[12.5px] font-normal text-muted-foreground">Il renonce au bail notarié.</span>
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto justify-start py-3 text-left"
              disabled={!!busy}
              onClick={() => move("CLASSE_SANS_SUITE", "Dossier classé sans suite")}
            >
              <span className="flex flex-col items-start">
                <span className="font-semibold">Classer sans suite</span>
                <span className="text-[12.5px] font-normal text-muted-foreground">Le dossier ne peut pas aboutir (client injoignable…).</span>
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  if (notReady) {
    return compact ? null : (
      <NextPanel
        tone="wait"
        icon={<Hourglass className="size-4" />}
        eyebrow="Pas encore prêt"
        title="L'équipe BailNotarie complète le dossier"
        text="Le formulaire du locataire ou une pièce est encore attendu. Vous pourrez le faire avancer dès qu'il sera prêt ; en attendant, « Relancer » rappelle au client ce qu'il doit faire."
      />
    );
  }

  if (compact) {
    return (
      <>
        {nextButton ?? <p className="text-[13.5px] font-medium text-green-800">Dossier {STEPS[stepIndex]?.label.toLowerCase() ?? "terminé"}.</p>}
        {dialogs}
      </>
    );
  }

  // Gestes rares : corriger l'avancement, arrêter le dossier.
  const more = (back || current !== "SIGNED") && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 text-muted-foreground" aria-label="Autres actions sur l'avancement" disabled={!!busy}>
          <MoreHorizontal className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {back && (
          <DropdownMenuItem className="gap-2 py-2" onSelect={() => move(back.to, "Avancement corrigé")}>
            <Undo2 className="size-4" />
            {back.label}
          </DropdownMenuItem>
        )}
        {back && current !== "SIGNED" && <DropdownMenuSeparator />}
        {current !== "SIGNED" && (
          <DropdownMenuItem className="gap-2 py-2 text-red-700 focus:bg-red-50 focus:text-red-800" onSelect={() => setStopping(true)}>
            <Ban className="size-4" />
            Arrêter le dossier…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex flex-col gap-4">
      {!stopped && <Progress stepIndex={stepIndex} signed={current === "SIGNED"} />}

      {stopped ? (
        <NextPanel
          tone="stopped"
          icon={<Ban className="size-4" />}
          eyebrow="Dossier arrêté"
          title={stopped}
          text="Le dossier ne bouge plus. Reprenez-le si le client revient vers vous."
          actions={
            <Button type="button" variant="outline" className="h-10 flex-1 gap-1.5 sm:flex-none" disabled={!!busy} onClick={() => move("READY_FOR_NOTARY", "Dossier repris")}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
              Reprendre le dossier
            </Button>
          }
        />
      ) : current === "SIGNED" ? (
        <NextPanel
          tone="done"
          icon={<Check className="size-4" strokeWidth={3} />}
          eyebrow="Terminé"
          title="Le bail est signé"
          text="Le propriétaire et le locataire le voient dans leur espace."
          actions={more}
        />
      ) : reviewFirst ? (
        <NextPanel
          tone="todo"
          icon={<CircleAlert className="size-4" />}
          eyebrow="À faire d'abord"
          title={`${toVerify} pièce${toVerify > 1 ? "s" : ""} à vérifier`}
          text={
            blocked
              ? "Vérifiez les pièces déposées : la signature sera possible ensuite."
              : `Vérifiez les pièces déposées. Vous pouvez aussi passer à l'étape suivante : ${guide?.title.toLowerCase()}.`
          }
          actions={
            <>
              <Button type="button" className="h-10 basis-full gap-1.5 sm:basis-auto" onClick={() => window.dispatchEvent(new Event(START_REVIEW_EVENT))}>
                <Play className="size-4" />
                {reviewButtonLabel(reviewStarted)}
              </Button>
              {nextButton}
              {more}
            </>
          }
        />
      ) : (
        <NextPanel
          tone="todo"
          icon={<ArrowRight className="size-4" />}
          eyebrow="Prochaine étape"
          title={guide?.title ?? ""}
          text={blocked ?? guide?.text ?? ""}
          actions={
            <>
              {nextButton}
              {more}
            </>
          }
        />
      )}
      {dialogs}
    </div>
  );
}

/** Frise des quatre étapes : un segment par étape, son nom et où on en est. */
function Progress({ stepIndex, signed }: { stepIndex: number; signed: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {/* Téléphone : les quatre noms ne tiennent pas, l'étape en cours est dite en toutes lettres. */}
      <p aria-hidden className="text-[13px] font-semibold sm:hidden">
        {signed ? (
          <span className="text-emerald-800">Signé · toutes les étapes sont faites</span>
        ) : (
          <>
            <span className="text-muted-foreground">Étape {stepIndex + 1} sur {STEPS.length} · </span>
            <span className="text-amber-900">{STEPS[stepIndex]?.label}</span>
          </>
        )}
      </p>
    <ol aria-label="Avancement du dossier" className="grid grid-cols-4 gap-1.5 sm:gap-2">
      {STEPS.map((step, index) => {
        const done = index < stepIndex || (signed && index === stepIndex);
        const here = index === stepIndex && !signed;
        return (
          <li key={step.status} aria-current={here ? "step" : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span
              aria-hidden
              className={cn("h-1.5 rounded-full", done ? "bg-emerald-500" : here ? "bg-amber-500" : "bg-slate-200")}
            />
            <span className="sr-only flex min-w-0 items-center gap-1 text-[13px] font-semibold sm:not-sr-only sm:flex">
              {done && <Check aria-hidden className="size-3.5 shrink-0 text-emerald-600" strokeWidth={3} />}
              <span className={cn("truncate", done ? "text-foreground" : here ? "text-amber-900" : "text-muted-foreground")}>
                {step.label}
              </span>
            </span>
            <span className="hidden text-[12px] text-muted-foreground sm:block">
              {done ? "Fait" : here ? "En cours" : "À venir"}
              <span className="sr-only">{done ? " : étape faite" : here ? " : étape en cours" : " : étape à venir"}</span>
            </span>
          </li>
        );
      })}
    </ol>
    </div>
  );
}

const PANEL_TONE = {
  todo: { box: "border-amber-200 bg-amber-50/60", icon: "bg-amber-100 text-amber-800", eyebrow: "text-amber-800" },
  wait: { box: "border-slate-200 bg-slate-50", icon: "bg-slate-200 text-slate-700", eyebrow: "text-slate-600" },
  done: { box: "border-emerald-200 bg-emerald-50/60", icon: "bg-emerald-100 text-emerald-800", eyebrow: "text-emerald-800" },
  stopped: { box: "border-red-200 bg-red-50/60", icon: "bg-red-100 text-red-800", eyebrow: "text-red-800" },
} as const;

/** Encadré « Prochaine étape » : ce qu'il y a à faire, en une phrase, et les boutons à droite. */
function NextPanel({
  tone,
  icon,
  eyebrow,
  title,
  text,
  actions,
}: {
  tone: keyof typeof PANEL_TONE;
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  text: string;
  actions?: React.ReactNode;
}) {
  const colors = PANEL_TONE[tone];
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl border p-4 md:flex-row md:items-center md:justify-between md:gap-6", colors.box)}>
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", colors.icon)}>
          {icon}
        </span>
        <div className="min-w-0">
          <p className={cn("text-[12px] font-semibold uppercase tracking-[0.06em]", colors.eyebrow)}>{eyebrow}</p>
          <p className="mt-0.5 text-[15.5px] font-semibold leading-snug">{title}</p>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">{text}</p>
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
