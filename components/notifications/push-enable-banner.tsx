"use client";

/**
 * Bandeau de la page « À traiter » : propose d'activer les alertes sur l'appareil en cours.
 * Plus insistant quand aucun appareil ne reçoit les alertes (rien ne préviendrait la personne).
 */
import * as React from "react";
import Link from "next/link";
import { BellRing, Loader2, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getTeamNotificationSettings } from "@/lib/actions/team-notifications";
import { useThisDevice } from "@/components/notifications/use-this-device";

const LATER_KEY = "bailnotarie:alertes-plus-tard";
const DAY = 24 * 60 * 60 * 1000;

export function PushEnableBanner() {
  const [info, setInfo] = React.useState<{ publicKey: string | null; devices: number; ready: boolean } | null>(null);
  const [hiddenUntil, setHiddenUntil] = React.useState<number>(0);
  const device = useThisDevice(info?.publicKey ?? null);

  React.useEffect(() => {
    setHiddenUntil(Number(localStorage.getItem(LATER_KEY) || 0));
    getTeamNotificationSettings()
      .then((s) => setInfo({ publicKey: s.publicKey, devices: s.devices.length, ready: s.pushReady }))
      .catch(() => {});
  }, []);

  if (!info || !info.ready || device.status === "loading" || device.status === "on" || device.status === "unsupported") return null;
  if (Date.now() < hiddenUntil) return null;

  const none = info.devices === 0;
  const later = () => {
    // Sans aucun appareil, on redemande dès le lendemain ; sinon dans un mois.
    const until = Date.now() + (none ? DAY : 30 * DAY);
    localStorage.setItem(LATER_KEY, String(until));
    setHiddenUntil(until);
  };

  return (
    <section
      aria-label="Alertes sur cet appareil"
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between",
        none ? "border-amber-300 bg-amber-50 text-amber-950" : "bg-sky-50/70",
      )}
    >
      <div className="flex items-start gap-3">
        <BellRing className={cn("mt-0.5 size-5 shrink-0", none ? "text-amber-700" : "text-sky-700")} aria-hidden />
        <div className="text-sm">
          <p className="font-semibold">
            {none ? "Vous ne recevez aucune alerte pour l'instant" : "Recevoir aussi les alertes sur cet appareil ?"}
          </p>
          {device.status === "ios-install" ? (
            <p className="mt-0.5">
              Sur iPhone : touchez <Share className="inline size-3.5 align-text-top" aria-label="Partager" /> puis « Sur l'écran d'accueil »,
              et ouvrez BailNotarie depuis la nouvelle icône pour activer les alertes.
            </p>
          ) : device.status === "denied" ? (
            <p className="mt-0.5">Les alertes sont bloquées dans ce navigateur. Autorisez les notifications pour ce site (cadenas à gauche de l'adresse).</p>
          ) : (
            <p className="mt-0.5">
              Un paiement reçu, un formulaire rempli, un notaire qui bloque : soyez prévenu tout de suite, même BailNotarie fermé. Un clic sur
              l'alerte ouvre la bonne page.
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {device.status === "off" && (
          <Button onClick={() => device.enable()} disabled={device.working} className="min-h-11 w-full sm:min-h-10 sm:w-auto">
            {device.working ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
            Activer les alertes
          </Button>
        )}
        <Button variant="ghost" className="min-h-11 flex-1 sm:min-h-10 sm:flex-none" asChild>
          <Link href="/interface/notifications">Réglages</Link>
        </Button>
        <Button variant="ghost" className="min-h-11 flex-1 text-muted-foreground sm:min-h-10 sm:flex-none" onClick={later}>
          Plus tard
        </Button>
      </div>
    </section>
  );
}
