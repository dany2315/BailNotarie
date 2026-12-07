import { CircleCheck, CircleHelp, MailCheck, MailWarning, MailX } from "lucide-react";
import type { EmailStatusView } from "@/lib/utils/email-status-view";
import { cn } from "@/lib/utils";

const TONES: Record<EmailStatusView["tone"], { className: string; Icon: typeof CircleCheck }> = {
  ok: { className: "bg-green-100 text-green-800", Icon: CircleCheck },
  info: { className: "bg-sky-100 text-sky-800", Icon: MailCheck },
  warn: { className: "bg-amber-100 text-amber-900", Icon: MailWarning },
  bad: { className: "bg-red-100 text-red-800", Icon: MailX },
  none: { className: "bg-slate-100 text-slate-600", Icon: CircleHelp },
};

/**
 * Pastille de l'adresse e-mail (vérifiée, bien reçue, rejetée…). En cas de problème, l'explication est écrite en
 * dessous (pas seulement dans l'infobulle, invisible sur téléphone).
 */
export function EmailStatusChip({ view, showHint, className }: { view: EmailStatusView; showHint?: boolean; className?: string }) {
  const { className: tone, Icon } = TONES[view.tone];
  const explain = showHint ?? (view.tone === "bad" || view.tone === "warn");
  return (
    <span className={cn("flex flex-col items-start gap-1", className)}>
      <span title={view.hint} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold", tone)}>
        <Icon className="size-3.5 shrink-0" />
        {view.label}
      </span>
      {explain && <span className="text-[12.5px] leading-snug text-muted-foreground">{view.hint}</span>}
    </span>
  );
}
