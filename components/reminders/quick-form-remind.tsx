"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BellRing, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RemindDialog } from "@/components/reminders/remind-dialog";
import { sendBailReminders, type ReminderPanel } from "@/lib/actions/reminders";
import { REASON_LABELS, type ReminderReasonValue, type ReminderTargetValue } from "@/lib/utils/reminders";
import { cn } from "@/lib/utils";

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", timeZone: "Europe/Paris" });

/**
 * « Relancer » d'un formulaire ou d'un élément attendu du client : un clic montre ce qui a déjà été fait et ce qui
 * partira, puis envoie le rappel prévu, sans rien réécrire. L'e-mail complet (et l'appel, le report…) reste à un
 * lien de là, dans la fenêtre habituelle.
 */
export function QuickFormRemind({
  bailId,
  panel,
  title,
  rentCapLines,
  icon,
  className,
  label = "Relancer",
  autoOpen = false,
}: {
  bailId: string;
  panel: ReminderPanel;
  title?: string;
  rentCapLines?: string[] | null;
  icon?: React.ReactNode;
  className?: string;
  label?: string;
  /** Ouvre tout de suite la fenêtre complète (aperçu de l'e-mail) : arrivée depuis la notification « Le relancer ». */
  autoOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [full, setFull] = React.useState(false);

  React.useEffect(() => {
    if (!autoOpen) return;
    setFull(true);
    // Retirer « ?relancer=1 » : recharger la page ne rouvre pas la fenêtre.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);
  const [sending, setSending] = React.useState(false);

  // Mêmes envois que la fenêtre complète ouverte sur « tout » : ce qui est dû, sinon ce que le dossier attend.
  const sends = React.useMemo(() => {
    const list: Array<{ target: ReminderTargetValue; reason: ReminderReasonValue; name: string; email: string }> = [];
    const push = (target: ReminderTargetValue, reason: ReminderReasonValue, party: { name: string; email: string | null } | null) => {
      if (party?.email && !list.some((s) => s.target === target && s.reason === reason)) list.push({ target, reason, name: party.name, email: party.email });
    };
    panel.needs.filter((n) => n.due).forEach((n) => push(n.target, n.reason, n.party));
    if (panel.needs.some((n) => n.due && n.suggestViaOwner)) push("OWNER", "TENANT_VIA_OWNER", panel.owner);
    if (rentCapLines?.length) push("OWNER", "RENT_CAP", panel.owner);
    if (list.length === 0) panel.needs.forEach((n) => push(n.target, n.reason, n.party));
    return list;
  }, [panel, rentCapLines]);

  const send = async () => {
    if (sends.length === 0) return;
    setSending(true);
    const result = await sendBailReminders({ bailId, sends: sends.map(({ target, reason }) => ({ target, reason })) });
    setSending(false);
    if (!result.success) return toast.error(result.error);
    const { sent, failed } = result.data;
    if (sent.length) toast.success(`Rappel envoyé à ${sent.map((s) => s.email).join(", ")}`);
    failed.forEach((f) => toast.error(`${f.target} : ${f.error}`));
    if (failed.length === 0) setOpen(false);
    router.refresh();
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className={cn("gap-1.5", className)}>
            {icon ?? <BellRing className="size-4" />}
            <span className="truncate">{label}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" collisionPadding={16} className="flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-3">
          <p className="text-[14.5px] font-semibold">{title ?? "Relancer"}</p>
          {sends.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">Personne à relancer par e-mail : aucune adresse connue.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {sends.map((s) => {
                const need = panel.needs.find((n) => n.target === s.target && n.reason === s.reason);
                return (
                  <li key={`${s.target}:${s.reason}`} className="flex flex-col gap-0.5">
                    <span className="text-[13.5px] font-semibold">
                      {s.name} · {REASON_LABELS[s.reason].toLowerCase()}
                    </span>
                    <span className="text-[12.5px] text-muted-foreground">{s.email}</span>
                    {need && (
                      <span className="text-[12.5px] text-muted-foreground">
                        {need.contacts > 0 && need.lastContactAt
                          ? `Déjà contacté ${need.contacts} fois, la dernière le ${day(need.lastContactAt)}`
                          : "Jamais relancé"}
                        {need.due ? " · relance conseillée" : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Button type="button" className="h-10 gap-1.5" disabled={sending || sends.length === 0} onClick={send}>
            {sending ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
            Envoyer le rappel
          </Button>
          <button
            type="button"
            className="self-start text-[12.5px] font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => {
              setOpen(false);
              setFull(true);
            }}
          >
            Voir ou modifier l&apos;e-mail, noter un appel…
          </button>
        </PopoverContent>
      </Popover>
      <RemindDialog bailId={bailId} open={full} onOpenChange={setFull} focus="all" initialPanel={panel} title={title} rentCapLines={rentCapLines} />
    </>
  );
}
