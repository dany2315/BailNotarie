import {
  Ban,
  Banknote,
  Bell,
  CircleAlert,
  Clock,
  FileText,
  FileWarning,
  Files,
  FolderCheck,
  FolderOpen,
  MessageSquare,
  MessagesSquare,
  PenLine,
  Phone,
  Reply,
  Scale,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { NotificationIcon, NotificationLevel } from "@/lib/notifications/catalog";
import { cn } from "@/lib/utils";

const ICONS: Record<NotificationIcon, React.ComponentType<{ className?: string }>> = {
  money: Banknote,
  "money-alert": CircleAlert,
  form: FileText,
  "form-alert": FileWarning,
  reply: Reply,
  folder: FolderOpen,
  "folder-check": FolderCheck,
  clock: Clock,
  notary: Scale,
  signed: PenLine,
  stop: Ban,
  phone: Phone,
  user: UserPlus,
  comment: MessageSquare,
  trash: Trash2,
  chat: MessagesSquare,
  documents: Files,
};

/** Couleur de la pastille selon le niveau : rouge urgent, orange à faire, vert bonne nouvelle, gris pour info. */
export const LEVEL_TONE: Record<NotificationLevel, string> = {
  URGENT: "bg-red-100 text-red-700",
  TODO: "bg-amber-100 text-amber-800",
  GOOD: "bg-emerald-100 text-emerald-700",
  INFO: "bg-slate-100 text-slate-600",
};

export function TeamNotificationIcon({ icon, level, className }: { icon: NotificationIcon; level: NotificationLevel; className?: string }) {
  const Icon = ICONS[icon] ?? Bell;
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", LEVEL_TONE[level], className)} aria-hidden>
      <Icon className="size-4" />
    </span>
  );
}
