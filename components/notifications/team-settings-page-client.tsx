"use client";

/**
 * Réglages des alertes de l'équipe : les appareils qui sonnent (et leurs heures calmes, appareil par appareil), ce qui
 * sonne (famille par famille, puis ligne par ligne) et le récap du matin. Les notifications elles-mêmes sont dans la cloche (en haut à droite).
 *
 * Mise en page en listes groupées (une carte par thème, une ligne par réglage) : chaque réglage s'enregistre dès
 * qu'on le touche, l'en-tête dit discrètement « Enregistré ».
 */
import * as React from "react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  FolderOpen,
  Globe,
  Landmark,
  Laptop,
  Loader2,
  Lock,
  Moon,
  MoreHorizontal,
  Pencil,
  Send,
  Share,
  Smartphone,
  Sunrise,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ALERT_KINDS, DIGEST_CONTENTS, FAMILY_LABELS, type AlertKind } from "@/lib/notifications/catalog";
import {
  removeTeamPushDevice,
  renameTeamPushDevice,
  saveTeamDeviceQuietHours,
  saveTeamNotificationPreference,
  sendTeamTestAlert,
  type TeamDevice,
  type TeamNotificationSettings,
} from "@/lib/actions/team-notifications";
import { useThisDevice } from "@/components/notifications/use-this-device";

type Preference = TeamNotificationSettings["preference"];
type Family = AlertKind["family"];

const FAMILIES: { id: Family; icon: React.ComponentType<{ className?: string }>; locked?: boolean }[] = [
  { id: "money", icon: Wallet },
  { id: "clients", icon: FolderOpen },
  // Notifications du notaire pas encore validées (revue du 06/12/2026, fiches 15 à 22) : réglage bloqué en attendant.
  { id: "notaire", icon: Landmark, locked: true },
  { id: "site", icon: Globe },
];

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${h} h`;

// ——— Briques ———

function Toggle({
  checked,
  onChange,
  label,
  disabled,
  small,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        // Zone de toucher agrandie (44 px) sans grossir l'interrupteur.
        "relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 before:absolute before:-inset-2.5 before:content-['']",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40",
        small ? "h-6 w-10" : "h-7 w-12",
        checked ? "bg-primary" : "bg-slate-200",
      )}
    >
      <span
        className={cn(
          "inline-block rounded-full bg-white shadow-sm ring-1 ring-black/5 transition-transform duration-200 motion-reduce:transition-none",
          small ? "size-5" : "size-6",
          checked ? (small ? "translate-x-[18px]" : "translate-x-[22px]") : "translate-x-0.5",
        )}
      />
    </button>
  );
}

/** Un thème : titre et phrase au-dessus, réglages dans une carte en lignes séparées par un trait fin. */
function Group({ id, title, description, children }: { id: string; title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="px-1">
        <h2 id={id} className="text-[15px] font-semibold tracking-tight">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {children}
      </div>
    </section>
  );
}

function IconTile({ icon: Icon, tone = "neutral" }: { icon: React.ComponentType<{ className?: string }>; tone?: "neutral" | "on" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors",
        tone === "on" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/** Ouvre / ferme en douceur (hauteur animée) ; fermé, le contenu n'est ni visible ni atteignable au clavier. */
function Collapse({ open, id, children }: { open: boolean; id: string; children: React.ReactNode }) {
  return (
    <div
      id={id}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

// ——— Page ———

export function TeamSettingsPageClient({ initial }: { initial: TeamNotificationSettings }) {
  const [pref, setPref] = React.useState<Preference>(initial.preference);
  const [devices, setDevices] = React.useState<TeamDevice[]>(initial.devices);
  const [testing, setTesting] = React.useState(false);
  const [saving, setSaving] = React.useState<"idle" | "saving" | "saved">("idle");
  const savedTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const device = useThisDevice(initial.publicKey);

  const saved = (ok: boolean, error?: string) => {
    if (!ok) {
      setSaving("idle");
      toast.error(error);
      return;
    }
    setSaving("saved");
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaving("idle"), 1800);
  };

  const save = async (patch: Partial<Preference>) => {
    const before = pref;
    setPref((p) => ({ ...p, ...patch }));
    setSaving("saving");
    const result = await saveTeamNotificationPreference(patch);
    if (!result.success) setPref(before);
    saved(result.success, result.success ? undefined : result.error);
  };

  type Quiet = Pick<TeamDevice, "quietHours" | "quietStart" | "quietEnd">;
  const onQuiet = async (d: TeamDevice, patch: Partial<Quiet>) => {
    setDevices((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...patch } : x)));
    setSaving("saving");
    const result = await saveTeamDeviceQuietHours({ id: d.id, ...patch });
    if (!result.success) setDevices((prev) => prev.map((x) => (x.id === d.id ? d : x)));
    saved(result.success, result.success ? undefined : result.error);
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

  // Cet appareil en premier, puis les autres.
  const sortedDevices = [...devices].sort((a, b) => Number(b.endpointHash === device.hash) - Number(a.endpointHash === device.hash));
  const thisDevice = device.hash ? devices.find((d) => d.endpointHash === device.hash) : undefined;

  return (
    <div className="mx-auto max-w-2xl space-y-9 pb-16">
      <header className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Alertes</h1>
          <p role="status" aria-live="polite" className="flex h-5 items-center gap-1.5 text-xs text-muted-foreground">
            {saving === "saving" && (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden /> Enregistrement…
              </>
            )}
            {saving === "saved" && (
              <>
                <Check className="size-3.5 text-emerald-600" aria-hidden /> Enregistré
              </>
            )}
          </p>
        </div>
        <p className="text-muted-foreground">Ce qui sonne sur vos appareils.</p>
      </header>

      {!initial.pushReady && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
          Les alertes ne sont pas encore configurées sur ce serveur : la cloche fonctionne, mais rien n'arrivera sur les appareils.
        </p>
      )}

      <Group id="appareils" title="Appareils">
        {/* Cet appareil : sa ligne de la liste s'il sonne, sinon de quoi l'activer. */}
        {!(device.status === "on" && thisDevice) && <ThisDevice status={device.status} working={device.working} onEnable={onEnable} />}
        {sortedDevices.map((d) => {
          const isThis = !!device.hash && d.endpointHash === device.hash;
          return (
            <DeviceRow
              key={d.id}
              device={d}
              isThis={isThis}
              testing={testing}
              onTest={onTest}
              onRemove={isThis ? onDisable : () => onRemove(d)}
              onRename={(label) => onRename(d, label)}
              onQuiet={(patch) => onQuiet(d, patch)}
            />
          );
        })}
      </Group>

      <Group
        id="ce-qui-sonne"
        title="Ce qui sonne"
        description="Touchez une famille pour le détail. Les mentions @ sonnent toujours."
      >
        {FAMILIES.map(({ id, icon, locked }) =>
          locked ? (
            <LockedFamily key={id} family={id} icon={icon} />
          ) : (
            <FamilyAlerts
              key={id}
              family={id}
              icon={icon}
              on={pref[id]}
              choices={pref.alertKinds}
              onFamily={(v) => save({ [id]: v })}
              onKind={(key, v) => save({ alertKinds: { ...pref.alertKinds, [key]: v } })}
            />
          ),
        )}
      </Group>

      <Group id="rythme" title="Rythme">
        <DigestRow on={pref.morningDigest} onChange={(v) => save({ morningDigest: v })} />
      </Group>
    </div>
  );
}

function HourSelect({ label, value, onChange, disabled }: { label: string; value: number; onChange: (h: number) => void; disabled?: boolean }) {
  return (
    <select
      aria-label={label}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-11 rounded-xl border border-border/80 bg-background px-3 text-base tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
    >
      {HOURS.map((h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  );
}

/** Récap du matin : un interrupteur, et dépliée, la liste (sans réglage) de ce qu'il contient. */
function DigestRow({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="recap-contenu"
          onClick={() => setOpen((v) => !v)}
          className="-my-1 -ml-1 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconTile icon={Sunrise} tone={on ? "on" : "neutral"} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Récap du matin</span>
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              E-mail et alerte à 9 h, en semaine
              <ChevronDown className={cn("size-3.5 shrink-0 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
            </span>
          </span>
        </button>
        <Toggle checked={on} onChange={onChange} label="Récap du matin" />
      </div>
      <Collapse open={open} id="recap-contenu">
        <div className={cn("mx-4 mb-3 rounded-xl bg-muted/40 px-3.5 py-2.5 sm:mx-5 sm:ml-[68px]", !on && "opacity-50")}>
          <p className="text-xs font-medium text-muted-foreground">Ce qui attend sans bouger :</p>
          <ul className="mt-1.5 space-y-1.5">
            {DIGEST_CONTENTS.map((item) => (
              <li key={item.label} className="flex items-baseline justify-between gap-3 text-sm">
                <span>{item.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{item.after}</span>
              </li>
            ))}
          </ul>
        </div>
      </Collapse>
    </div>
  );
}

// ——— Ce qui sonne ———

/** Une famille : interrupteur général, et en dessous (déplié), une ligne par notification. */
function FamilyAlerts({
  family,
  icon,
  on,
  choices,
  onFamily,
  onKind,
}: {
  family: Family;
  icon: React.ComponentType<{ className?: string }>;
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
  const summary = !on ? "Rien ne sonne" : ringing === kinds.length ? "Tout sonne" : `${ringing} sur ${kinds.length} sonnent`;

  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          className="-my-1 -ml-1 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconTile icon={icon} tone={on ? "on" : "neutral"} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{label}</span>
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              {summary}
              <ChevronDown className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
            </span>
          </span>
        </button>
        <Toggle checked={on} onChange={onFamily} label={`${label} : tout`} />
      </div>
      <Collapse open={open} id={listId}>
        <ul className="mx-4 mb-3 divide-y divide-border/60 rounded-xl bg-muted/40 sm:mx-5 sm:ml-[68px]">
          {kinds.map((k) => (
            <li key={k.key} className={cn("flex items-center gap-3 py-2.5 pr-3 pl-3.5 transition-opacity", !on && "opacity-50")}>
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug">{k.label}</p>
                {k.urgent ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">Urgent · sonne même pendant les heures calmes</p>
                ) : null}
              </div>
              <Toggle small checked={on && isOn(k)} disabled={!on} onChange={(v) => onKind(k.key, v)} label={k.label} />
            </li>
          ))}
        </ul>
      </Collapse>
    </div>
  );
}

/** Famille pas encore ouverte au réglage : visible, mais rien à toucher. */
function LockedFamily({ family, icon }: { family: Family; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5" aria-disabled="true">
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-muted-foreground">{FAMILY_LABELS[family].label}</p>
        <p className="text-sm text-muted-foreground">En cours de mise en place</p>
      </div>
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
        <Lock className="size-3" aria-hidden />
        Bientôt
      </span>
    </div>
  );
}

// ——— Appareils ———

function ThisDevice({ status, working, onEnable }: { status: ReturnType<typeof useThisDevice>["status"]; working: boolean; onEnable: () => void }) {
  const row = (sub: React.ReactNode, action?: React.ReactNode) => (
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <IconTile icon={Smartphone} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Cet appareil</p>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      {action}
    </div>
  );

  if (status === "loading") return row(<Loader2 className="size-3.5 animate-spin" aria-label="Vérification" />);
  if (status === "off") {
    return row(
      "Ne sonne pas",
      <Button size="sm" onClick={onEnable} disabled={working} className="h-10 gap-1.5 rounded-xl px-4 sm:h-9">
        {working && <Loader2 className="size-4 animate-spin" />}
        Activer
      </Button>,
    );
  }
  if (status === "denied") return row("Bloqué par le navigateur : autorisez les notifications du site");
  if (status === "unsupported") return row("Ce navigateur ne reçoit pas d'alertes");
  if (status === "ios-install") {
    return row(
      <>
        Ajoutez BailNotarie à l'écran d'accueil (<Share className="inline size-3.5 align-[-2px]" aria-label="Partager" /> puis « Sur l'écran
        d'accueil ») et ouvrez-le depuis l'icône
      </>,
    );
  }
  return null;
}

function DeviceRow({
  device,
  isThis,
  testing,
  onTest,
  onRemove,
  onRename,
  onQuiet,
}: {
  device: TeamDevice;
  isThis: boolean;
  testing: boolean;
  onTest: () => void;
  onRemove: () => void;
  onRename: (label: string) => Promise<boolean>;
  onQuiet: (patch: Partial<Pick<TeamDevice, "quietHours" | "quietStart" | "quietEnd">>) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [label, setLabel] = React.useState(device.label);
  const [quietOpen, setQuietOpen] = React.useState(false);
  const Icon = /iphone|ipad|android/i.test(device.label) ? Smartphone : Laptop;
  const last = device.lastSuccessAt ? formatDistanceToNow(new Date(device.lastSuccessAt), { addSuffix: true, locale: fr }) : null;
  const quietLabel = `${hourLabel(Math.floor(device.quietStart / 60))} – ${hourLabel(Math.floor(device.quietEnd / 60))}`;
  const panelId = `calme-${device.id}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await onRename(label)) setEditing(false);
  };

  return (
    <div className="px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <IconTile icon={Icon} tone={isThis ? "on" : "neutral"} />
        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={submit} className="flex items-center gap-1">
              <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} className="h-10 rounded-xl text-base sm:h-9 sm:text-sm" autoFocus aria-label="Nom de l'appareil" />
              <Button type="submit" size="icon" variant="ghost" className="size-10 shrink-0 sm:size-9" aria-label="Enregistrer le nom">
                <Check className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-10 shrink-0 sm:size-9"
                aria-label="Annuler"
                onClick={() => {
                  setLabel(device.label);
                  setEditing(false);
                }}
              >
                <X className="size-4" />
              </Button>
            </form>
          ) : (
            <>
              <p className="truncate font-medium">{device.label}</p>
              <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                {isThis && (
                  <>
                    <span className="size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
                    <span className="shrink-0">Cet appareil</span>
                  </>
                )}
                {device.quietHours ? (
                  <button
                    type="button"
                    onClick={() => setQuietOpen((o) => !o)}
                    aria-expanded={quietOpen}
                    aria-controls={panelId}
                    className="inline-flex min-w-0 items-center gap-1 rounded-md text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {isThis && <span aria-hidden>·</span>}
                    <Moon className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">Calme {quietLabel}</span>
                  </button>
                ) : (
                  !isThis && last && <span className="truncate">Dernière alerte {last}</span>
                )}
              </p>
            </>
          )}
        </div>
        {!editing && (
          <div className="flex shrink-0 items-center gap-1">
            {isThis && (
              <Button variant="outline" size="sm" onClick={onTest} disabled={testing} className="h-10 gap-1.5 rounded-xl px-3.5 sm:h-9">
                {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Tester
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="size-10 shrink-0 rounded-xl text-muted-foreground sm:size-9" aria-label={`Options de ${device.label}`}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem onSelect={() => setQuietOpen(true)} className="gap-2">
                  <Moon className="size-4" /> Heures calmes
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setEditing(true)} className="gap-2">
                  <Pencil className="size-4" /> Renommer
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onRemove} className="gap-2 text-red-700 focus:text-red-800">
                  <Trash2 className="size-4" /> {isThis ? "Ne plus sonner ici" : "Retirer"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {/* Heures calmes de cet appareil : sauf l'urgent, puis une alerte qui résume ce qui n'a pas sonné. */}
      <Collapse open={quietOpen} id={panelId}>
        <div className="mt-3 rounded-xl bg-muted/50 px-3.5 py-3 sm:ml-12">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Heures calmes</p>
              <p className="text-xs text-muted-foreground">Sauf l'urgent, puis un résumé à la fin</p>
            </div>
            <Toggle small checked={device.quietHours} onChange={(v) => onQuiet({ quietHours: v })} label={`Heures calmes sur ${device.label}`} />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-9 shrink-0 rounded-lg text-muted-foreground"
              aria-label="Fermer"
              onClick={() => setQuietOpen(false)}
            >
              <ChevronDown className="size-4 rotate-180" />
            </Button>
          </div>
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 pt-2.5 text-sm transition-opacity",
              !device.quietHours && "pointer-events-none opacity-40",
            )}
            aria-disabled={!device.quietHours}
          >
            <span className="text-muted-foreground">De</span>
            <HourSelect label="Début des heures calmes" value={Math.floor(device.quietStart / 60)} onChange={(h) => onQuiet({ quietStart: h * 60 })} disabled={!device.quietHours} />
            <span className="text-muted-foreground">à</span>
            <HourSelect label="Fin des heures calmes" value={Math.floor(device.quietEnd / 60)} onChange={(h) => onQuiet({ quietEnd: h * 60 })} disabled={!device.quietHours} />
            <span className="text-xs text-muted-foreground">heure de Paris</span>
          </div>
        </div>
      </Collapse>
    </div>
  );
}
