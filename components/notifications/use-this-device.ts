"use client";

/** État des alertes sur l'appareil en cours (ce navigateur), partagé par la page des réglages et le bandeau d'accueil. */
import * as React from "react";
import { toast } from "sonner";
import { removeTeamPushDevice, saveTeamPushSubscription, type TeamDevice } from "@/lib/actions/team-notifications";
import {
  currentSubscription,
  endpointHash,
  guessDeviceLabel,
  isIos,
  isStandalone,
  pushSupported,
  subscribeThisDevice,
  unsubscribeThisDevice,
} from "@/lib/notifications/push-client";

export type ThisDeviceStatus = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

export function useThisDevice(publicKey: string | null) {
  const [status, setStatus] = React.useState<ThisDeviceStatus>("loading");
  const [hash, setHash] = React.useState<string | null>(null);
  const [working, setWorking] = React.useState(false);

  const refresh = React.useCallback(async () => {
    if (isIos() && !isStandalone()) return setStatus("ios-install");
    if (!pushSupported()) return setStatus("unsupported");
    if (Notification.permission === "denied") return setStatus("denied");
    const sub = await currentSubscription().catch(() => null);
    setHash(sub ? endpointHash(sub.endpoint) : null);
    setStatus(sub && Notification.permission === "granted" ? "on" : "off");
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Active les alertes ici (doit suivre un clic). Renvoie l'appareil enregistré, ou null. */
  const enable = React.useCallback(async (): Promise<TeamDevice | null> => {
    setWorking(true);
    try {
      const result = await subscribeThisDevice(publicKey);
      if (!result.ok) {
        if (result.reason === "denied") setStatus("denied");
        if (result.reason === "ios-not-installed") setStatus("ios-install");
        toast.error(result.message);
        return null;
      }
      const saved = await saveTeamPushSubscription({
        endpoint: result.subscription.endpoint,
        keys: result.subscription.keys,
        deviceLabel: guessDeviceLabel(),
        userAgent: navigator.userAgent.slice(0, 400),
      });
      if (!saved.success) {
        toast.error(saved.error);
        return null;
      }
      setHash(saved.device.endpointHash);
      setStatus("on");
      toast.success("Alertes activées sur cet appareil.");
      return saved.device;
    } finally {
      setWorking(false);
    }
  }, [publicKey]);

  const disable = React.useCallback(async () => {
    setWorking(true);
    try {
      const endpoint = await unsubscribeThisDevice();
      if (endpoint) await removeTeamPushDevice({ endpoint });
      setHash(null);
      setStatus("off");
      toast.success("Cet appareil ne recevra plus d'alertes.");
    } finally {
      setWorking(false);
    }
  }, []);

  return { status, hash, working, enable, disable, refresh };
}
