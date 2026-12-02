"use client";

import * as React from "react";
import { BellRing, ChevronDown, Clock, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RemindDialog } from "@/components/reminders/remind-dialog";
import type { ReminderPanel } from "@/lib/actions/reminders";
import { CHANNEL_LABELS, REASON_LABELS, TARGET_LABELS, reminderRank, type ReminderTargetValue } from "@/lib/utils/reminders";
import { cn } from "@/lib/utils";

/** Bouton « Relancer » : ouvre la fenêtre qui dit qui sera relancé et pourquoi. */
export function RemindButton({
  bailId,
  label = "Relancer",
  focus = "due",
  initialPanel,
  only,
  variant = "outline",
  size = "sm",
  className,
  title,
  rentCapLines,
  icon = false,
}: {
  bailId: string;
  label?: string;
  focus?: "due" | "all";
  initialPanel?: ReminderPanel;
  only?: ReminderTargetValue;
  variant?: "default" | "outline";
  size?: "sm" | "default";
  className?: string;
  title?: string;
  rentCapLines?: string[] | null;
  /** true : la cloche ; ou une icône propre au motif (locataire à indiquer…). */
  icon?: boolean | React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} className={cn("gap-1.5", className)} onClick={() => setOpen(true)}>
        {icon === true ? <BellRing className="size-4" /> : icon || null}
        <span className="truncate">{label}</span>
      </Button>
      <RemindDialog
        bailId={bailId}
        open={open}
        onOpenChange={setOpen}
        focus={focus}
        initialPanel={initialPanel}
        only={only}
        title={title}
        rentCapLines={rentCapLines}
      />
    </>
  );
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });

const CHANNEL_ICONS = { EMAIL: Mail, CALL: Phone, SNOOZE: Clock } as const;

/**
 * Relances de la fiche dossier, dans la carte « Suivi » : ce que le dossier attend, puis ce qui a été fait,
 * une ligne par relance. Un clic sur une ligne montre son détail. En lecture seule : on relance depuis les
 * boutons de la fiche.
 */
export function ReminderSummary({ panel }: { panel: ReminderPanel }) {
  const due = panel.needs.filter((n) => n.due);
  const missingCount = panel.missing.OWNER.length + panel.missing.TENANT.length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
          <BellRing className="size-3.5" />
          Relances
        </h3>
        {due.length > 0 && <span className="text-xs font-semibold text-amber-800">{due.length} à faire</span>}
      </div>

      {panel.needs.length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">
          {missingCount > 0
            ? `Pas de relance automatique en cours. ${missingCount} élément${missingCount > 1 ? "s" : ""} manquant${missingCount > 1 ? "s" : ""} dans le dossier.`
            : "Le dossier n'attend rien du client pour l'instant."}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {panel.needs.map((need) => (
            <li key={`${need.target}-${need.reason}`} className="text-[12.5px] leading-snug">
              <span className="font-medium">
                {TARGET_LABELS[need.target]} · {REASON_LABELS[need.reason].toLowerCase()}
              </span>
              <span className={cn("block", need.due ? "text-amber-800" : "text-muted-foreground")}>
                {need.snoozedUntil
                  ? `Rappels reportés jusqu'au ${fmtDate(need.snoozedUntil)}`
                  : need.due
                    ? `${reminderRank(need.contacts)} à faire${need.lastContactAt ? ` · dernier contact le ${fmtDate(need.lastContactAt)}` : ""}`
                    : `${need.contacts ? `Relancé ${need.contacts} fois · ` : ""}prochaine relance le ${fmtDate(need.dueAt)}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {panel.history.length > 0 && <ReminderHistoryCompact history={panel.history} names={{ OWNER: panel.owner?.name, TENANT: panel.tenant?.name }} />}
    </div>
  );
}

/** « 2 décembre à 11:35 », à l'heure de la personne qui regarde (affiché seulement après un clic). */
const whenLabel = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

/**
 * Le détail d'une relance, en clair : ce qui a été fait et pour qui, quand et par qui, puis ce qui était
 * demandé et le mot de l'équipe. Rien d'autre.
 */
function ReminderDetail({ item, names }: { item: ReminderPanel["history"][number]; names: Partial<Record<ReminderTargetValue, string>> }) {
  const who = names[item.target] ?? (item.target === "OWNER" ? "le propriétaire" : "le locataire");
  const title =
    item.channel === "EMAIL"
      ? `E-mail envoyé à ${who}`
      : item.channel === "CALL"
        ? `Appel avec ${who}`
        : `Rappels à ${who} mis en pause${item.snoozeUntil ? ` jusqu'au ${fmtDate(item.snoozeUntil)}` : ""}`;
  const noteLabel = item.channel === "EMAIL" ? "Mot ajouté à l'e-mail" : item.channel === "CALL" ? "Ce qui a été dit" : "Pourquoi";
  return (
    <div className="mb-1.5 mt-0.5 flex flex-col gap-2.5 rounded-lg border bg-muted/40 p-3 text-[12.5px]">
      <div className="flex flex-col gap-0.5">
        <p className="font-semibold leading-snug" title={item.recipientEmail ?? undefined}>
          {title}
        </p>
        <p className="text-muted-foreground">
          Le {whenLabel(item.createdAt)}
          {item.createdByName ? `, par ${item.createdByName}` : ""}
        </p>
      </div>
      {item.items.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-[11.5px] font-medium text-muted-foreground">{item.channel === "EMAIL" ? "Ce qui était demandé" : "Au sujet de"}</p>
          <ul className="flex flex-col gap-1">
            {item.items.map((line, i) => (
              <li key={i} className="flex gap-2 leading-snug">
                <span aria-hidden className="mt-[0.45rem] size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {item.note && (
        <div className="flex flex-col gap-1">
          <p className="text-[11.5px] font-medium text-muted-foreground">{noteLabel}</p>
          <p className="border-l-2 border-primary/30 pl-2.5 leading-snug">{item.note}</p>
        </div>
      )}
    </div>
  );
}

/** Ce qui a été fait, une ligne chacun : les 3 dernières, la flèche montre le reste. */
function ReminderHistoryCompact({
  history,
  names,
  visible = 3,
}: {
  history: ReminderPanel["history"];
  names: Partial<Record<ReminderTargetValue, string>>;
  visible?: number;
}) {
  const [all, setAll] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const rows = all ? history : history.slice(0, visible);
  const hidden = history.length - visible;
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[11.5px] font-medium text-muted-foreground">Déjà fait</p>
      <ul className="flex flex-col">
        {rows.map((item) => {
          const Icon = CHANNEL_ICONS[item.channel];
          const open = openId === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : item.id)}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] hover:bg-muted"
                title={`${CHANNEL_LABELS[item.channel]} · voir le détail`}
              >
                <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-label={CHANNEL_LABELS[item.channel]} />
                <span className="min-w-0 flex-1 truncate">
                  {TARGET_LABELS[item.target]} · {REASON_LABELS[item.reason].toLowerCase()}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{fmtDate(item.createdAt)}</span>
                <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
              </button>
              {open && <ReminderDetail item={item} names={names} />}
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="flex items-center gap-1 self-start rounded-md px-1.5 py-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", all && "rotate-180")} />
          {all ? "Réduire" : `${hidden} autre${hidden > 1 ? "s" : ""}`}
        </button>
      )}
    </div>
  );
}
