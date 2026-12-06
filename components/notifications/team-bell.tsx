"use client";

/**
 * Cloche de l'équipe (en-tête de /interface) : trois onglets — « À faire », « Tout », « Bonnes nouvelles » —,
 * la pastille compte ce qui reste à faire. Chaque notification dit ce qui se passe en clair, ouvre la bonne page,
 * et peut être prise (« Je m'en occupe ») ou close (« Traité ») pour toute l'équipe.
 */
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Check, Loader2, Settings, UserCheck, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  claimTeamNotification,
  getTeamNotifications,
  markAllTeamNotificationsRead,
  markTeamNotificationRead,
  releaseTeamNotification,
  resolveTeamNotification,
  type TeamNotificationItem,
  type TeamTab,
} from "@/lib/actions/team-notifications";
import { TeamNotificationIcon } from "@/components/notifications/team-notification-icon";
import { TEAM_NOTIFICATION_EVENT, type TeamLiveDetail } from "@/components/notifications/team-live";
import { REFRESH_EVENT } from "@/components/shell/pull-to-refresh";

const TABS: { id: TeamTab; label: string }[] = [
  { id: "todo", label: "À faire" },
  { id: "all", label: "Tout" },
  { id: "good", label: "Bonnes nouvelles" },
];

const EMPTY: Record<TeamTab, string> = {
  todo: "Rien à faire pour l'instant. Tout est à jour.",
  all: "Aucune notification pour l'instant.",
  good: "Pas encore de bonne nouvelle aujourd'hui.",
};

const subscribeNothing = () => () => {};

/** Ouvre la cible d'une notification : page de l'application, ou appel / e-mail. */
export function openNotificationTarget(href: string, router: ReturnType<typeof useRouter>) {
  if (/^(tel|mailto):/.test(href)) window.location.href = href;
  else if (/^https?:/.test(href)) window.open(href, "_blank", "noopener");
  else router.push(href);
}

export function TeamBell() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<TeamTab>("todo");
  const [items, setItems] = React.useState<TeamNotificationItem[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [counts, setCounts] = React.useState({ todo: 0, unread: 0 });
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const tabRef = React.useRef(tab);
  tabRef.current = tab;

  // Page demandée depuis le panneau : il reste ouvert (« Ouverture… ») jusqu'à l'arrivée sur la nouvelle page.
  // Le fermer tout de suite laissait l'ancienne page quelques secondes : on croyait que la cloche s'était juste fermée.
  const pathname = usePathname();
  const [goingTo, setGoingTo] = React.useState<string | null>(null);
  const goingRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!goingRef.current) return;
    goingRef.current = null;
    setGoingTo(null);
    setOpen(false);
  }, [pathname]);
  React.useEffect(() => {
    if (!goingTo) return;
    const timer = setTimeout(() => {
      goingRef.current = null;
      setGoingTo(null);
      setOpen(false);
    }, 10_000);
    return () => clearTimeout(timer);
  }, [goingTo]);
  const go = (href: string) => {
    const internal = href.startsWith("/");
    if (!internal || href.split(/[?#]/)[0] === pathname) {
      // Appel, e-mail, autre site ou même page : rien à attendre.
      setOpen(false);
      openNotificationTarget(href, router);
      return;
    }
    goingRef.current = href;
    setGoingTo(href);
    router.push(href);
  };

  const load = React.useCallback(async (which: TeamTab, quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const result = await getTeamNotifications({ tab: which, take: 25 });
      if (tabRef.current !== which) return;
      setItems(result.items);
      setCursor(result.nextCursor);
      setCounts({ todo: result.todo, unread: result.unread });
    } catch (error) {
      console.error("[cloche] chargement impossible", error);
      if (!quiet) toast.error("Les notifications n'ont pas pu être chargées.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  // Premier chargement, puis un rafraîchissement de secours toutes les 2 minutes (le direct fait le reste).
  React.useEffect(() => {
    load(tabRef.current, true);
    const interval = setInterval(() => load(tabRef.current, true), 120_000);
    return () => clearInterval(interval);
  }, [load]);

  // Événements en direct (nouvelle notification, prise en charge, traitée).
  React.useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<TeamLiveDetail>).detail;
      if (detail.kind === "updated" && detail.resolved) {
        // Traitée par quelqu'un (ou par l'action qui l'a réglée) : elle quitte « À faire » tout de suite.
        setItems((prev) =>
          prev
            .map((item) => (item.eventKey === detail.eventKey ? { ...item, resolved: true } : item))
            .filter((item) => !(tabRef.current === "todo" && item.resolved)),
        );
      }
      load(tabRef.current, true);
    };
    // Page tirée vers le bas pour la recharger : la cloche se met à jour aussi.
    const onRefresh = () => load(tabRef.current, true);
    window.addEventListener(TEAM_NOTIFICATION_EVENT, onLive);
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => {
      window.removeEventListener(TEAM_NOTIFICATION_EVENT, onLive);
      window.removeEventListener(REFRESH_EVENT, onRefresh);
    };
  }, [load]);

  React.useEffect(() => {
    if (open) load(tab);
  }, [open, tab, load]);

  // Pastille de l'icône de l'appli (écran d'accueil) : ce qui reste à faire.
  React.useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (counts.todo > 0 ? nav.setAppBadge(counts.todo) : nav.clearAppBadge?.())?.catch(() => {});
  }, [counts.todo]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const result = await getTeamNotifications({ tab, cursor, take: 25 });
      setItems((prev) => [...prev, ...result.items.filter((i) => !prev.some((p) => p.id === i.id))]);
      setCursor(result.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const onOpenItem = async (item: TeamNotificationItem) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, isRead: true } : i)));
      setCounts((c) => ({ ...c, unread: Math.max(0, c.unread - 1) }));
      void markTeamNotificationRead(item.id);
    }
    if (item.href) go(item.href);
  };

  const onClaim = async (item: TeamNotificationItem) => {
    setBusy(item.eventKey);
    const result = item.claimedByMe ? await releaseTeamNotification(item.eventKey) : await claimTeamNotification(item.eventKey);
    setBusy(null);
    if (!result.success) {
      toast.error(result.error);
      load(tab, true);
      return;
    }
    const claimedByName = (result as { claimedByName?: string }).claimedByName ?? null;
    setItems((prev) =>
      prev.map((i) => (i.eventKey === item.eventKey ? { ...i, claimedByMe: !item.claimedByMe, claimedByName: item.claimedByMe ? null : claimedByName } : i)),
    );
  };

  const onResolve = async (item: TeamNotificationItem) => {
    setBusy(item.eventKey);
    const result = await resolveTeamNotification(item.eventKey);
    setBusy(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setItems((prev) =>
      tab === "todo" ? prev.filter((i) => i.eventKey !== item.eventKey) : prev.map((i) => (i.eventKey === item.eventKey ? { ...i, resolved: true, isRead: true } : i)),
    );
    setCounts((c) => ({ ...c, todo: Math.max(0, c.todo - 1) }));
    load(tab, true);
  };

  const onReadAll = async () => {
    await markAllTeamNotificationsRead();
    setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
    setCounts((c) => ({ ...c, unread: 0 }));
  };

  const badge = counts.todo;
  const label = badge > 0 ? `Notifications, ${badge} chose${badge > 1 ? "s" : ""} à faire` : "Notifications";

  // Rendu serveur et hydratation : la cloche seule (identifiants Radix stables, voir NotificationsDropdown).
  const mounted = React.useSyncExternalStore(subscribeNothing, () => true, () => false);
  const isMobile = useIsMobile();
  const trigger = (
    <Button variant="ghost" size="icon" className="relative" aria-label={label} type="button">
      <Bell className="h-5 w-5" />
      {badge > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-semibold text-white">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Button>
  );
  if (!mounted) return trigger;

  // Sur téléphone : panneau plein écran (grandes zones à toucher, liste qui défile seule) ; sur ordinateur : menu sous la cloche.
  const panel = (mobile: boolean) => (
    <>
      <div className={cn("flex items-center justify-between gap-2 border-b", mobile ? "px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3" : "px-4 py-3")}>
        <h2 className={cn("min-w-0 truncate font-semibold", mobile ? "text-lg" : "text-base")}>Notifications</h2>
        <div className="flex items-center gap-1">
          {counts.unread > 0 && (
            <Button variant="ghost" size="sm" className={cn("text-xs", mobile ? "h-10 px-2" : "h-8")} onClick={onReadAll} aria-label="Tout marquer comme lu">
              {mobile ? "Tout lu" : "Tout marquer comme lu"}
            </Button>
          )}
          {/* Raccourci vers les réglages (aussi dans le menu) : roue dentée, l'ancienne icône à curseurs se prenait pour un filtre. */}
          <Button variant="ghost" size="icon" className={mobile ? "size-10" : "size-8"} asChild>
            <Link
              href="/interface/notifications"
              aria-label="Réglages des alertes"
              title="Réglages des alertes"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                go("/interface/notifications");
              }}
            >
              <Settings className={mobile ? "size-5" : "size-4"} />
            </Link>
          </Button>
          {mobile && (
            <Button variant="ghost" size="icon" className="size-10" aria-label="Fermer" onClick={() => setOpen(false)}>
              <X className="size-5" />
            </Button>
          )}
        </div>
      </div>

      {goingTo && (
        <p role="status" className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Ouverture de la page…
        </p>
      )}

      <div role="tablist" aria-label="Filtrer les notifications" className="flex gap-1 border-b px-2 py-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors",
              mobile ? "min-h-11 flex-1 px-2" : "min-h-9",
              tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {mobile && t.id === "good" ? "Bonnes nouv." : t.label}
            {t.id === "todo" && counts.todo > 0 && (
              <span className={cn("rounded-full px-1.5 text-xs", tab === t.id ? "bg-white/20" : "bg-red-100 text-red-700")}>{counts.todo}</span>
            )}
          </button>
        ))}
      </div>

      <div
        className={cn(
          "overflow-y-auto overscroll-contain",
          mobile ? "min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]" : "max-h-[min(520px,70vh)]",
        )}
      >
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Chargement…
          </div>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{EMPTY[tab]}</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <TeamBellItem
                key={item.id}
                item={item}
                mobile={mobile}
                busy={busy === item.eventKey}
                onOpen={() => onOpenItem(item)}
                onClaim={() => onClaim(item)}
                onResolve={() => onResolve(item)}
              />
            ))}
          </ul>
        )}
        {cursor && (
          <div className="border-t p-2">
            <Button variant="ghost" size="sm" className={cn("w-full", mobile && "h-11")} onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? <Loader2 className="size-4 animate-spin" /> : "Voir plus"}
            </Button>
          </div>
        )}
      </div>
    </>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="right"
          className="w-full gap-0 p-0 sm:max-w-none [&>button.absolute]:hidden"
          aria-describedby={undefined}
          // Plein écran : rien n'est « à côté ». Sur iPhone, un toucher dans le panneau (un filtre) peut être pris pour un
          // toucher extérieur ou une perte de focus et refermer le panneau : il ne se ferme que par la croix ou un lien.
          onInteractOutside={(event) => event.preventDefault()}
        >
          <SheetTitle className="sr-only">Notifications</SheetTitle>
          {panel(true)}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(400px,calc(100vw-1rem))] p-0"
        // Un clic à côté referme toujours ; un simple changement de focus (tablette, filtre touché) ne referme plus.
        onFocusOutside={(event) => event.preventDefault()}
      >
        {panel(false)}
      </PopoverContent>
    </Popover>
  );
}

function TeamBellItem({
  item,
  mobile,
  busy,
  onOpen,
  onClaim,
  onResolve,
}: {
  item: TeamNotificationItem;
  mobile: boolean;
  busy: boolean;
  onOpen: () => void;
  onClaim: () => void;
  onResolve: () => void;
}) {
  const actionable = !item.resolved && (item.level === "TODO" || item.level === "URGENT");
  const when = formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: fr });

  return (
    <li className={cn("relative px-4 py-3", !item.isRead && "bg-sky-50/70", item.level === "URGENT" && actionable && "border-l-4 border-l-red-500")}>
      <div className="flex gap-3">
        <TeamNotificationIcon icon={item.icon} level={item.level} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block w-full text-left">
            <span className="flex items-start gap-2">
              <span className={cn("leading-snug", mobile ? "text-[15px]" : "text-sm", item.isRead ? "font-medium" : "font-semibold")}>{item.title}</span>
              {!item.isRead && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-sky-600" aria-label="Non lue" />}
            </span>
            {item.body && <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{item.body}</span>}
          </button>
          <p className="mt-1 text-xs text-muted-foreground">
            {item.level === "URGENT" && actionable && <span className="mr-1.5 font-semibold text-red-700">Urgent ·</span>}
            {when}
            {item.resolved && (item.level === "TODO" || item.level === "URGENT") && <span className="ml-1.5 text-emerald-700">· Traité</span>}
          </p>
          {actionable && item.claimedByName && (
            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-sky-800">
              <UserCheck className="size-3.5" />
              {item.claimedByMe ? "Vous vous en occupez" : `${item.claimedByName} s'en occupe`}
            </p>
          )}
          {(item.href || actionable) && (
            <div className={cn("mt-2 flex flex-wrap gap-1.5", mobile && "gap-2")}>
              {item.href && item.actionLabel && (
                <Button size="sm" className={mobile ? "h-10 w-full" : "h-8"} onClick={onOpen}>
                  {item.actionLabel}
                </Button>
              )}
              {actionable && (!item.claimedByName || item.claimedByMe) && (
                <Button size="sm" variant="outline" className={mobile ? "h-10 flex-1" : "h-8"} onClick={onClaim} disabled={busy}>
                  {item.claimedByMe ? "Je ne m'en occupe plus" : "Je m'en occupe"}
                </Button>
              )}
              {actionable && (
                <Button size="sm" variant={mobile ? "outline" : "ghost"} className={cn("text-muted-foreground", mobile ? "h-10 flex-1" : "h-8")} onClick={onResolve} disabled={busy}>
                  <Check className="size-3.5" /> Traité
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
