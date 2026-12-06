"use client";

/**
 * Le direct de l'équipe, monté une fois dans l'espace /interface :
 *  - écoute le canal Pusher « private-admins » ;
 *  - affiche un toast clair (avec le bouton qui ouvre la bonne page) quand une notification arrive pour moi ;
 *  - prévient la cloche (événement fenêtre) et rafraîchit la page « À traiter » si elle est ouverte ;
 *  - installe le service worker des alertes et suit ses demandes de navigation (clic sur une alerte).
 */
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import type { TeamRealtimeMessage } from "@/lib/notifications/notify";
import { registerTeamServiceWorker } from "@/lib/notifications/push-client";

export const TEAM_NOTIFICATION_EVENT = "bailnotarie:team-notification";
export type TeamLiveDetail = TeamRealtimeMessage;

const CHANNEL = "private-admins";

export function TeamLive({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = React.useRef(pathname);
  pathRef.current = pathname;

  // Service worker : nécessaire pour que le clic sur une alerte ouvre la bonne page.
  React.useEffect(() => {
    void registerTeamServiceWorker();
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "bailnotarie:navigate" && typeof data.url === "string" && data.url.startsWith("/")) {
        router.push(data.url);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  React.useEffect(() => {
    if (!process.env.NEXT_PUBLIC_PUSHER_KEY || !process.env.NEXT_PUBLIC_PUSHER_CLUSTER) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      const { getPusherClient } = await import("@/lib/pusher-client");
      if (cancelled) return;
      const pusher = getPusherClient();
      const channel = pusher.subscribe(CHANNEL);

      const onNotification = (message: TeamRealtimeMessage) => {
        if (message.kind === "created" && message.recipientIds && !message.recipientIds.includes(userId)) return;
        window.dispatchEvent(new CustomEvent(TEAM_NOTIFICATION_EVENT, { detail: message }));

        if (message.kind === "created" && message.view && document.visibilityState === "visible") {
          const { title, body, level, href, actionLabel } = message.view;
          const show = level === "URGENT" ? toast.error : level === "GOOD" ? toast.success : toast;
          show(title, {
            description: body || undefined,
            duration: level === "URGENT" ? 15_000 : 8_000,
            action: href
              ? {
                  label: actionLabel || "Ouvrir",
                  onClick: () => {
                    if (/^(tel|mailto):/.test(href)) window.location.href = href;
                    else router.push(href);
                  },
                }
              : undefined,
          });
        }

        // La page « À traiter » montre les mêmes choses : la remettre à jour (une fois, même si plusieurs arrivent).
        if (pathRef.current === "/interface") {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => router.refresh(), 800);
        }
      };

      channel.bind("notification", onNotification);
      cleanup = () => {
        channel.unbind("notification", onNotification);
        pusher.unsubscribe(CHANNEL);
      };
    })().catch((error) => console.error("[direct] connexion impossible", error));

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      cleanup?.();
    };
  }, [userId, router]);

  return null;
}
