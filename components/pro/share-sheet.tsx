"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Copy, Loader2, Mail, MessageCircle, Printer, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PrimaryAction, QuietAction } from "@/components/client-v2/owner-ui";
import { inviteOwner, markNudged, trackWhatsapp } from "@/lib/actions/affiliation-pro";
import { useProData } from "@/lib/affiliation/pro-store";
import { reminderMessage, shareMessage, type Owner } from "@/lib/affiliation/types";
import { MailFrame } from "./mail-frame";
import { Qr } from "./qr";
import { CopyButton, ProSheet, copyText } from "./pro-ui";

type View = "choix" | "email" | "qr" | "whatsapp";
const TITLES: Record<View, string> = { choix: "Partager à un propriétaire", email: "Inviter par e-mail", qr: "Votre QR code", whatsapp: "Envoyer par WhatsApp" };

/** Fin du lien personnel, sans lettres qui se confondent. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % ALPHABET.length]).join("");
const withHttps = (text: string, link: string) => text.replace(link, `https://${link}`);

const Ctx = React.createContext<(view?: View, owner?: Owner) => void>(() => {});
export const useShare = () => React.useContext(Ctx);

export function ShareProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState<View>("choix");
  const [reminder, setReminder] = React.useState<Owner>();
  const [preview, setPreview] = React.useState(false);
  const { pro: PRO } = useProData();
  const router = useRouter();
  const [token, setToken] = React.useState("");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState("");
  const [sending, setSending] = React.useState(false);

  const show = React.useCallback((next: View = "choix", to?: Owner) => {
    setView(next);
    setReminder(to);
    setError("");
    setPreview(false);
    setToken(newToken());
    setOpen(true);
  }, []);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError("Indiquez le nom du propriétaire.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Cette adresse e-mail n'est pas complète.");
    if (email.trim().toLowerCase() === PRO.email) return setError("C'est votre propre adresse. Vos biens ne donnent pas droit à une commission.");
    setSending(true);
    const result = await inviteOwner({ name, email }).catch(() => ({ success: false as const, error: "L'invitation n'est pas partie. Réessayez dans un instant." }));
    setSending(false);
    if (!result.success) return setError(result.error);
    setOpen(false);
    setName("");
    setEmail("");
    toast.success("Invitation envoyée", { description: `${name.trim()} apparaît dans « Mes propriétaires ».` });
    router.refresh();
  };

  // Un nom donne un lien personnel : son ouverture et son inscription sont suivies.
  const personal = name.trim() ? `${PRO.link}/${token}` : `${PRO.link}?c=whatsapp`;
  const message = reminder ? reminderMessage(reminder) : shareMessage(personal);
  const toSend = withHttps(message, reminder ? reminder.link : personal);

  const track = () => {
    const to = name.trim();
    if (reminder) return void markNudged(reminder.id).then(() => router.refresh());
    if (!to) return;
    setName("");
    setToken(newToken());
    void trackWhatsapp({ name: to, token })
      .then((result) => {
        if (!result.success) return toast.error(result.error);
        toast.success(`${to} apparaît dans « Mes propriétaires ».`);
        router.refresh();
      })
      .catch(() => toast.error("Ce propriétaire n'a pas été ajouté à votre liste. Votre lien marche quand même."));
  };
  const whatsapp = () => {
    // Avant tout appel au serveur : sinon le téléphone bloque l'ouverture.
    window.open(`https://wa.me/?text=${encodeURIComponent(toSend)}`, "_blank", "noopener");
    track();
    setOpen(false);
  };
  const copyMessage = () => {
    void copyText(toSend, "Message copié");
    track();
    setOpen(false);
  };
  const option = "group flex w-full items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-[transform,background-color,border-color] hover:border-[#4373f5]/35 hover:bg-[#f7f9ff] active:scale-[0.98]";
  const field = "h-12 rounded-xl border-slate-200 text-[16px]";

  return (
    <Ctx.Provider value={show}>
      {children}
      <ProSheet open={open} onOpenChange={setOpen} title={reminder ? `Relancer ${reminder.name}` : TITLES[view]} description={reminder ? undefined : "À envoyer au propriétaire du bien, pas au locataire."}>
        <div key={view} className="lp-swap">
          {view === "choix" && (
            <div className="space-y-2.5">
              {[
                { key: "whatsapp" as View, icon: MessageCircle, tone: "bg-emerald-100 text-emerald-700", title: "WhatsApp", hint: "Le message est déjà écrit" },
                { key: "email" as View, icon: Mail, tone: "bg-[#4373f5]/10 text-[#3563e9]", title: "E-mail", hint: "Nous envoyons l'invitation pour vous" },
                { key: "qr" as View, icon: QrCode, tone: "bg-violet-100 text-violet-700", title: "QR code", hint: "À montrer en rendez-vous" },
              ].map((item) => (
                <button key={item.key} type="button" onClick={() => setView(item.key)} className={option}>
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-slate-900">{item.title}</span>
                    <span className="block text-[13.5px] text-slate-600">{item.hint}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              ))}
              <Link href="/pro/affichette" className={option}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><Printer className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-slate-900">Imprimer</span>
                  <span className="block text-[13.5px] text-slate-600">Une affichette à poser dans votre agence</span>
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
              <div className="flex items-center gap-2 pt-2">
                <span className="min-w-0 flex-1 truncate rounded-xl bg-slate-100 px-3.5 py-3 text-[13.5px] font-medium text-slate-800">{PRO.link}</span>
                <CopyButton text={PRO.url} />
              </div>
            </div>
          )}

          {view === "whatsapp" && (
            <div className="space-y-4">
              {!reminder && (
                <div className="space-y-1.5">
                  <Label htmlFor="wa-nom" className="text-[14px] font-semibold text-slate-800">Nom du propriétaire <span className="font-normal text-slate-600">(facultatif)</span></Label>
                  <Input id="wa-nom" value={name} onChange={(e) => setName(e.target.value)} className={field} autoComplete="off" />
                  <p className="text-[13px] text-slate-600">Avec son nom, vous saurez s&apos;il ouvre votre lien.</p>
                </div>
              )}
              <div className="rounded-2xl bg-[#e7f5e9] p-4">
                <p className="ml-auto max-w-[92%] rounded-2xl rounded-tr-md bg-white p-3.5 text-[14.5px] leading-relaxed text-slate-800 shadow-sm [overflow-wrap:anywhere]">{message}</p>
              </div>
              <PrimaryAction className="h-12 w-full text-[15px]" onClick={whatsapp}>
                <MessageCircle className="h-4 w-4" />
                Ouvrir WhatsApp
              </PrimaryAction>
              <QuietAction onClick={copyMessage} className="h-12 w-full text-[14px]"><Copy className="h-4 w-4 text-slate-500" />Copier le message</QuietAction>
            </div>
          )}

          {view === "email" && (
            <form noValidate onSubmit={invite} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="inv-nom" className="text-[14px] font-semibold text-slate-800">Nom du propriétaire</Label>
                <Input id="inv-nom" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} className={field} autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-mail" className="text-[14px] font-semibold text-slate-800">E-mail du propriétaire</Label>
                <Input id="inv-mail" type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} className={field} autoComplete="off" />
              </div>
              {error && <p role="alert" className="text-[13.5px] font-medium text-red-700">{error}</p>}
              <PrimaryAction type="submit" disabled={sending} className="h-12 w-full text-[15px]">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {sending ? "Envoi…" : "Envoyer l'invitation"}
              </PrimaryAction>
              <button type="button" aria-expanded={preview} onClick={() => setPreview(!preview)} className="flex min-h-11 w-full items-center justify-center text-[14px] font-semibold text-[#3563e9] hover:underline">{preview ? "Masquer l'e-mail" : "Voir l'e-mail qu'il va recevoir"}</button>
              {preview && <div className="overflow-hidden rounded-xl border border-slate-200"><MailFrame name={name.trim()} /></div>}
            </form>
          )}

          {view === "qr" && (
            <div className="flex flex-col items-center gap-4">
              <Qr value={`${PRO.url}?c=qr`} label="QR code vers votre lien" className="w-56 rounded-2xl border border-slate-200 bg-white p-4" />
              <p className="text-center text-[14px] text-slate-600">Le propriétaire le scanne avec son téléphone et ouvre son dossier.</p>
            </div>
          )}

          {view !== "choix" && !reminder && (
            <button type="button" onClick={() => setView("choix")} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Autres façons de partager
            </button>
          )}
        </div>
      </ProSheet>
    </Ctx.Provider>
  );
}
