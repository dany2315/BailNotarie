/*
 * Service worker de l'espace équipe (/interface) : affiche les alertes BailNotarie (Web Push) et, au clic,
 * ouvre directement la bonne page — dans l'onglet déjà ouvert s'il y en a un, sinon dans une nouvelle fenêtre
 * (ou l'appli ajoutée à l'écran d'accueil sur téléphone).
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function isTeamWindow(client) {
  try {
    const url = new URL(client.url);
    return url.origin === self.location.origin && url.pathname.startsWith("/interface");
  } catch {
    return false;
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "BailNotarie", body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Onglet de l'équipe visible : la page affiche déjà le toast, l'alerte reste discrète (sans son).
      const visible = windows.some((w) => isTeamWindow(w) && w.visibilityState === "visible");

      if (typeof data.badge === "number" && "setAppBadge" in navigator) {
        try {
          if (data.badge > 0) await navigator.setAppBadge(data.badge);
          else await navigator.clearAppBadge();
        } catch {}
      }

      await self.registration.showNotification(data.title || "BailNotarie", {
        body: data.body || "",
        tag: data.tag || undefined,
        icon: "/android-chrome-192x192.png?v=2",
        data: { url: data.url || "/interface" },
        silent: visible,
        requireInteraction: data.level === "URGENT",
        timestamp: Date.now(),
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/interface";

  event.waitUntil(
    (async () => {
      // Appeler, écrire : laisser le téléphone ou la messagerie s'en charger.
      if (/^(tel|mailto):/.test(target)) return self.clients.openWindow(target);

      const url = new URL(target, self.location.origin).href;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find(isTeamWindow) || windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        try {
          if ("navigate" in existing && isTeamWindow(existing)) return await existing.navigate(url);
        } catch {}
        // Onglet hors de portée du service worker : la page fait la navigation elle-même.
        existing.postMessage({ type: "bailnotarie:navigate", url: target });
        return;
      }
      return self.clients.openWindow(url);
    })(),
  );
});
