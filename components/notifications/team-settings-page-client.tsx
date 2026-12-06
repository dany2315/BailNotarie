"use client";

/**
 * Réglages des alertes de l'équipe : sur quels appareils elles arrivent, ce qui alerte, les heures calmes
 * et le récap du matin. Les notifications elles-mêmes sont dans la cloche (en haut à droite).
 */
import * as React from "react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import { BellRing, Check, ChevronRight, Laptop, Loader2, Moon, Pencil, Send, Smartphone, Sunrise, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ALERT_KINDS, FAMILY_LABELS, type AlertKind } from "@/lib/notifications/catalog";
import {
  removeTeamPushDevice,
  renameTeamPushDevice,
  saveTeamNotificationPreference,
  sendTeamTestAlert,
  type TeamDevice,
  type TeamNotificationSettings,
} from "@/lib/actions/team-notifications";
import { useThisDevice } from "@/components/notifications/use-this-device";

type Preference = TeamNotificationSettings["preference"];

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors before:absolute before:-inset-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50",
        checked ? "bg-primary" : "bg-slate-300",
      )}
    >
      <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-6" : "translate-x-1")} />
    </button>
  );
}

function Section({ icon: Icon, title, intro, children }: { icon: React.ComponentType<{ className?: string }>; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground" aria-hidden>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {intro && <p className="mt-0.5 text-sm text-muted-foreground">{intro}</p>}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")} h`;

export function TeamSettingsPageClient({ initial }: { initial: TeamNotificationSettings }) {
  const [pref, setPref] = React.useState<Preference>(initial.preference);
  const [devices, setDevices] = React.useState<TeamDevice[]>(initial.devices);
  const [testing, setTesting] = React.useState(false);
  const device = useThisDevice(initial.publicKey);

  const save = async (patch: Partial<Preference>) => {
    const before = pref;
    setPref((p) => ({ ...p, ...patch }));
    const result = await saveTeamNotificationPreference(patch);
    if (!result.success) {
      setPref(before);
      toast.error(result.error);
    } else {
      toast.success("Réglage enregistré", { duration: 1500 });
    }
  };

  const onEnable = async () => {
    const saved = await device.enable();
    if (saved) setDevices((prev) => [...prev.filter((d) => d.id !== saved.id), saved]);
  };

  const onDisable = async () => {
    const hash = device.hash;
    await device.disable();
    setDevices((prev) => prev.filter((d) => d.endpointHash !== hash));
  };

  const onTest = async () => {
    setTesting(true);
    const result = await sendTeamTestAlert();
    setTesting(false);
    if (result.success) toast.success(`Alerte envoyée sur ${result.sent} appareil${result.sent > 1 ? "s" : ""}. Elle arrive dans quelques secondes.`);
    else toast.error(result.error);
  };

  const onRemove = async (d: TeamDevice) => {
    if (!window.confirm(`Ne plus envoyer d'alertes sur « ${d.label} » ?`)) return;
    const result = await removeTeamPushDevice({ id: d.id });
    if (!result.success) return toast.error(result.error);
    setDevices((prev) => prev.filter((x) => x.id !== d.id));
    if (d.endpointHash === device.hash) await device.disable();
    toast.success("Appareil retiré.");
  };

  const onRename = async (d: TeamDevice, label: string) => {
    const result = await renameTeamPushDevice({ id: d.id, label });
    if (!result.success) {
      toast.error(result.error);
      return false;
    }
    setDevices((prev) => prev.map((x) => (x.id === d.id ? { ...x, label: label.trim() } : x)));
    return true;
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Réglages des alertes</h1>
        <p className="mt-1 text-muted-foreground">
          Les notifications sont dans la cloche, en haut à droite. Ici, vous choisissez ce qui vous alerte sur votre téléphone ou votre
          ordinateur, même quand BailNotarie est fermé.
        </p>
      </div>

      {!initial.pushReady && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Les alertes ne sont pas encore configurées sur ce serveur. La cloche fonctionne, mais rien n'arrivera sur les appareils tant que les
          clés d'envoi n'ont pas été ajoutées.
        </div>
      )}

      <Section icon={BellRing} title="Cet appareil" intro="Recevez une alerte ici quand quelque chose demande votre attention. Un clic sur l'alerte ouvre directement la bonne page.">
        <ThisDevicePanel
          status={device.status}
          working={device.working}
          testing={testing}
          onEnable={onEnable}
          onDisable={onDisable}
          onTest={onTest}
        />
      </Section>

      <Section
        icon={Smartphone}
        title="Vos appareils"
        intro={devices.length ? "Les alertes arrivent sur chacun de ces appareils." : "Aucun appareil ne reçoit encore vos alertes."}
      >
        {devices.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Activez les alertes sur cet appareil, puis faites de même sur votre téléphone en ouvrant BailNotarie depuis l'icône de l'écran d'accueil.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {devices.map((d) => (
              <DeviceRow key={d.id} device={d} isThis={!!device.hash && d.endpointHash === device.hash} onRemove={() => onRemove(d)} onRename={(label) => onRename(d, label)} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        icon={BellRing}
        title="Ce qui vous alerte"
        intro="Tout reste visible dans la cloche. Ces choix décident seulement de ce qui sonne sur vos appareils. Touchez une famille pour choisir notification par notification. Une note où un collègue vous mentionne avec @ sonne toujours."
      >
        <ul className="divide-y">
          {(["money", "clients", "notaire", "site"] as const).map((family) => (
            <FamilyAlerts
              key={family}
              family={family}
              on={pref[family]}
              choices={pref.alertKinds}
              onFamily={(v) => save({ [family]: v })}
              onKind={(key, v) => save({ alertKinds: { ...pref.alertKinds, [key]: v } })}
            />
          ))}
        </ul>
      </Section>

      <Section icon={Moon} title="Heures calmes" intro="Pas d'alerte pendant ces heures, sauf urgence (paiement refusé, notaire qui se désiste…). Tout vous attend dans la cloche.">
        <div className="flex items-center justify-between gap-4">
          <p className="font-medium">Activer les heures calmes</p>
          <Toggle checked={pref.quietHours} onChange={(v) => save({ quietHours: v })} label="Heures calmes" />
        </div>
        {pref.quietHours && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span>De</span>
            <select
              aria-label="Début des heures calmes"
              value={Math.floor(pref.quietStart / 60)}
              onChange={(e) => save({ quietStart: Number(e.target.value) * 60 })}
              className="h-11 rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            <span>à</span>
            <select
              aria-label="Fin des heures calmes"
              value={Math.floor(pref.quietEnd / 60)}
              onChange={(e) => save({ quietEnd: Number(e.target.value) * 60 })}
              className="h-11 rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            <span className="text-muted-foreground">(heure de Paris)</span>
          </div>
        )}
      </Section>

      <Section icon={Sunrise} title="Récap du matin" intro="Un seul e-mail, à 9 h du lundi au vendredi, avec la liste de ce qui reste à faire. Rien n'est envoyé les jours où tout est à jour.">
        <div className="flex items-center justify-between gap-4">
          <p className="font-medium">Recevoir le récap du matin</p>
          <Toggle checked={pref.morningDigest} onChange={(v) => save({ morningDigest: v })} label="Récap du matin" />
        </div>
      </Section>
    </div>
  );
}

/** Une famille (Argent, Clients et dossiers…) : interrupteur général, et en dessous, une ligne par notification. */
function FamilyAlerts({
  family,
  on,
  choices,
  onFamily,
  onKind,
}: {
  family: AlertKind["family"];
  on: boolean;
  choices: Record<string, boolean>;
  onFamily: (v: boolean) => void;
  onKind: (key: string, v: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const kinds = ALERT_KINDS.filter((k) => k.family === family);
  const isOn = (k: AlertKind) => choices[k.key] ?? k.on;
  const ringing = on ? kinds.filter(isOn).length : 0;
  const listId = `alertes-${family}`;
  const { label } = FAMILY_LABELS[family];

  return (
    <li className="py-3 first:pt-0">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
          <span className="min-w-0">
            <span className="block font-medium">{label}</span>
            <span className="block text-sm text-muted-foreground">
              {!on ? "Rien ne sonne" : ringing === kinds.length ? "Tout sonne" : `${ringing} sur ${kinds.length} sonnent`}
            </span>
          </span>
        </button>
        <Toggle checked={on} onChange={onFamily} label={`${label} : tout`} />
      </div>
      {open && (
        <ul id={listId} className="mt-2 divide-y rounded-lg border bg-muted/30 sm:ml-6">
          {kinds.map((k) => (
            <li key={k.key} className={cn("flex items-center justify-between gap-3 px-3 py-2.5", !on && "opacity-60")}>
              <div className="min-w-0">
                <p className="text-sm">{k.label}</p>
                {k.urgent ? (
                  <p className="text-xs text-muted-foreground">Urgent : sonne même pendant les heures calmes</p>
                ) : k.morning ? (
                  <p className="text-xs text-muted-foreground">{isOn(k) ? "Sonne à 8 h 45, et dans le récap de 9 h" : "Dans le récap de 9 h seulement"}</p>
                ) : null}
              </div>
              <Toggle checked={on && isOn(k)} disabled={!on} onChange={(v) => onKind(k.key, v)} label={k.label} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ThisDevicePanel({
  status,
  working,
  testing,
  onEnable,
  onDisable,
  onTest,
}: {
  status: ReturnType<typeof useThisDevice>["status"];
  working: boolean;
  testing: boolean;
  onEnable: () => void;
  onDisable: () => void;
  onTest: () => void;
}) {
  if (status === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Vérification…
      </p>
    );
  }
  if (status === "ios-install") {
    return (
      <div className="space-y-2 rounded-lg bg-muted/60 p-4 text-sm">
        <p className="font-medium">Sur iPhone, une étape avant d'activer les alertes :</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Touchez le bouton Partager de Safari (le carré avec une flèche).</li>
          <li>Choisissez « Sur l'écran d'accueil », puis « Ajouter ».</li>
          <li>Ouvrez BailNotarie depuis la nouvelle icône et revenez sur cette page.</li>
        </ol>
      </div>
    );
  }
  if (status === "unsupported") {
    return <p className="text-sm text-muted-foreground">Ce navigateur ne peut pas recevoir d'alertes. Essayez Chrome, Edge, Firefox ou Safari à jour.</p>;
  }
  if (status === "denied") {
    return (
      <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        Les alertes sont bloquées pour ce site. Cliquez sur le cadenas à gauche de l'adresse, autorisez les notifications, puis rechargez la page.
      </p>
    );
  }
  if (status === "off") {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">Les alertes ne sont pas activées sur cet appareil.</p>
        <Button onClick={onEnable} disabled={working} className="min-h-11 w-full sm:min-h-10 sm:w-auto">
          {working ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
          Activer les alertes ici
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">
        <Check className="size-4" /> Les alertes sont activées sur cet appareil.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onTest} disabled={testing} className="min-h-11 flex-1 sm:min-h-10 sm:flex-none">
          {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Envoyer une alerte de test
        </Button>
        <Button variant="ghost" onClick={onDisable} disabled={working} className="min-h-11 text-muted-foreground sm:min-h-10">
          Désactiver ici
        </Button>
      </div>
    </div>
  );
}

function DeviceRow({
  device,
  isThis,
  onRemove,
  onRename,
}: {
  device: TeamDevice;
  isThis: boolean;
  onRemove: () => void;
  onRename: (label: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = React.useState(false);
  const [label, setLabel] = React.useState(device.label);
  const mobile = /iphone|ipad|android/i.test(device.label);
  const Icon = mobile ? Smartphone : Laptop;
  const added = formatDistanceToNow(new Date(device.createdAt), { addSuffix: true, locale: fr });
  const last = device.lastSuccessAt ? formatDistanceToNow(new Date(device.lastSuccessAt), { addSuffix: true, locale: fr }) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await onRename(label)) setEditing(false);
  };

  return (
    <li className="flex items-center gap-3 p-3">
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        {editing ? (
          <form onSubmit={submit} className="flex items-center gap-1">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} className="h-10 text-base sm:h-9 sm:text-sm" autoFocus aria-label="Nom de l'appareil" />
            <Button type="submit" size="icon" variant="ghost" className="size-10 sm:size-9" aria-label="Enregistrer le nom">
              <Check className="size-4" />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="size-10 sm:size-9" aria-label="Annuler" onClick={() => { setLabel(device.label); setEditing(false); }}>
              <X className="size-4" />
            </Button>
          </form>
        ) : (
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {device.label}
            {isThis && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Cet appareil</span>}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Ajouté {added}
          {last ? ` · dernière alerte reçue ${last}` : " · aucune alerte reçue pour l'instant"}
        </p>
      </div>
      {!editing && (
        <div className="flex shrink-0 gap-1">
          <Button size="icon" variant="ghost" className="size-10 sm:size-9" aria-label={`Renommer ${device.label}`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </Button>
          <Button size="icon" variant="ghost" className="size-10 text-red-700 hover:text-red-800 sm:size-9" aria-label={`Retirer ${device.label}`} onClick={onRemove}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
    </li>
  );
}
