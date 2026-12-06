"use client";

/**
 * Inscription de l'appareil aux alertes de l'équipe (navigateur) : service worker, autorisation, abonnement Web Push.
 */

export const SW_URL = "/sw-interface.js";
export const SW_SCOPE = "/interface";

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Ouvert comme une appli (ajoutée à l'écran d'accueil) plutôt que dans le navigateur. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
}

/** Nom proposé pour l'appareil : « iPhone », « Chrome sur Windows »… */
export function guessDeviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iphone/i.test(ua)
    ? "iPhone"
    : /ipad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /android/i.test(ua)
        ? "Android"
        : /windows/i.test(ua)
          ? "Windows"
          : /mac os/i.test(ua)
            ? "Mac"
            : "Ordinateur";
  if (os === "iPhone" || os === "iPad" || os === "Android") return os;
  const browser = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Navigateur";
  return `${browser} sur ${os}`;
}

/** Même calcul que côté serveur : reconnaître « cet appareil » dans la liste. */
export function endpointHash(endpoint: string): string {
  let h = 0;
  for (let i = 0; i < endpoint.length; i++) h = (h * 31 + endpoint.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function registerTeamServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  try {
    return await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  } catch (error) {
    console.error("[alertes] service worker non installé", error);
    return null;
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export type SubscribeResult =
  | { ok: true; subscription: PushSubscriptionJSON }
  | { ok: false; reason: "unsupported" | "ios-not-installed" | "denied" | "no-key" | "error"; message: string };

/** Demande l'autorisation (doit suivre un clic) puis abonne l'appareil. */
export async function subscribeThisDevice(publicKey: string | null): Promise<SubscribeResult> {
  if (isIos() && !isStandalone()) {
    return { ok: false, reason: "ios-not-installed", message: "Sur iPhone, ajoutez d'abord BailNotarie à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis ouvrez-le depuis l'icône." };
  }
  if (!pushSupported()) return { ok: false, reason: "unsupported", message: "Ce navigateur ne peut pas recevoir d'alertes." };
  if (!publicKey) return { ok: false, reason: "no-key", message: "Les alertes ne sont pas encore configurées sur le serveur." };

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      reason: "denied",
      message: "Les alertes sont bloquées pour ce site. Autorisez les notifications dans les réglages du navigateur, puis réessayez.",
    };
  }
  try {
    const registration = (await registerTeamServiceWorker()) ?? (await navigator.serviceWorker.ready);
    await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource }));
    return { ok: true, subscription: subscription.toJSON() };
  } catch (error) {
    console.error("[alertes] abonnement impossible", error);
    return { ok: false, reason: "error", message: "L'inscription de cet appareil a échoué. Réessayez dans un instant." };
  }
}

export async function unsubscribeThisDevice(): Promise<string | null> {
  const subscription = await currentSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => {});
  return endpoint;
}
