"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Building2, Loader2, Mail } from "lucide-react";
import { LpNav } from "@/components/lp/lp-nav";
import { Footer } from "@/components/footer";
import { AuroraBackdrop, NoiseOverlay } from "@/components/lp/ui/lp-primitives";
import { StartCard, StartSubmit } from "@/components/start/start-card";
import { OtpCodeInput } from "@/components/ui/otp-code-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { PhoneInput } from "@/components/ui/phone-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isValidPhoneNumberSafe } from "@/lib/utils/phone-validation";
import { ProWelcome } from "./pro-welcome";
import { authClient } from "@/lib/auth-client";
import { checkProSignup, createProAccount, findProCompany, prepareProSignup } from "@/lib/actions/affiliation-pro";
import { JOBS, type ProData } from "@/lib/affiliation/types";
import { takeSignupEmail } from "@/lib/affiliation/signup-email";
import { cn } from "@/lib/utils";

const OTHER = "Autre";
type Step = "email" | "code" | "siret" | "vous" | "fin";
const TITLES: Record<Step, [string, string]> = { email: ["Ouvrez votre", "Espace Pro"], code: ["Un code vient de", "partir"], siret: ["Votre", "société"], vous: ["Encore un mot", "sur vous"], fin: ["", ""] };
const field = "h-14 rounded-2xl border-slate-200 bg-white text-[16px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] placeholder:text-slate-500 focus-visible:border-[#4373f5] focus-visible:ring-4 focus-visible:ring-[#4373f5]/15";

/** Champ téléphone avec le pays, au même dessin que les autres champs. */
const PHONE = "!h-12 !rounded-xl !border-slate-200 !bg-white !px-3.5 !py-0 flex items-center gap-2 focus-within:!border-[#4373f5] focus-within:ring-4 focus-within:ring-[#4373f5]/15 [&_.PhoneInputInput]:h-full [&_.PhoneInputInput]:min-w-0 [&_.PhoneInputInput]:flex-1 [&_.PhoneInputInput]:border-0 [&_.PhoneInputInput]:bg-transparent [&_.PhoneInputInput]:text-[16px] [&_.PhoneInputInput]:text-slate-900 [&_.PhoneInputInput]:outline-none [&_.PhoneInputCountry]:shrink-0 [&_.PhoneInputCountrySelect]:cursor-pointer";

type Found = { name: string; address: string; form: string };
const RETRY = "Quelque chose n'a pas marché. Réessayez dans un instant.";

/** Ce que l'équipe sait déjà de la personne qui suit son lien d'invitation. */
export type ProPrefill = { email: string; first: string; last: string; phone: string; job: string; siret: string };

export function ProSignup({ member, resumeEmail, known }: { member: boolean; resumeEmail: string; known?: ProPrefill | null }) {
  const [step, setStep] = React.useState<Step>(resumeEmail ? "siret" : "email");
  const [email, setEmail] = React.useState(resumeEmail || known?.email || "");
  const [suggestion, setSuggestion] = React.useState("");
  const [code, setCode] = React.useState("");
  const [siret, setSiret] = React.useState(known?.siret ?? "");
  const [found, setFound] = React.useState<Found | null>(null);
  const [missing, setMissing] = React.useState(false);
  const [manual, setManual] = React.useState({ name: "", address: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [who, setWho] = React.useState({ first: known?.first ?? "", last: known?.last ?? "", phone: known?.phone ?? "", job: known?.job ?? "", other: "" });
  const [terms, setTerms] = React.useState(false);
  const [data, setData] = React.useState<ProData | null>(null);

  /** Une action à la fois ; une coupure de réseau se dit au lieu de laisser le bouton tourner. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setError("");
    setSuggestion("");
    setBusy(true);
    try { await work(); } catch (cause) { console.error(cause); setError(RETRY); } finally { setBusy(false); }
  };

  const sendCode = async (to: string, confirmed = false) => {
    const ready = await prepareProSignup({ email: to, confirmed });
    if (!ready.success) { setError(ready.error); setSuggestion(ready.suggestion ?? ""); return; }
    const { error: failure } = await authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" });
    if (failure) return setError("Le code n'a pas pu partir. Réessayez dans un instant.");
    setCode("");
    setStep("code");
  };
  const verify = async (otp: string) => {
    const { error: failure } = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp });
    if (failure) { setCode(""); return setError("Ce code n'est pas le bon, ou il a expiré."); }
    const next = await checkProSignup();
    if (next.next === "espace") return window.location.assign("/pro/espace");
    if (next.next === "siret") return setStep("siret");
    // Compte client : la personne est connectée à son dossier, on la laisse choisir une autre adresse.
    setStep("email");
    setError(next.error);
  };

  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (member) return window.location.replace("/pro/espace");
    const waiting = takeSignupEmail();
    if (!waiting) return;
    setEmail(waiting);
    setStep("email");
    if (/^\S+@\S+\.\S+$/.test(waiting)) void run(() => sendCode(waiting));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chaque étape commence en haut de l'écran.
  React.useEffect(() => { void window.scrollTo({ top: 0, behavior: "instant" }); }, [step]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (step === "email") return /^\S+@\S+\.\S+$/.test(email.trim()) ? void run(() => sendCode(email.trim())) : setError("Cette adresse e-mail n'est pas complète.");
    if (step === "code") return code.length === 6 ? void run(() => verify(code)) : setError("Le code a 6 chiffres.");
    if (step === "siret") {
      if (found) return setStep("vous");
      if (missing) return manual.name.trim() && manual.address.trim() ? (setError(""), setStep("vous")) : setError("Indiquez le nom et l'adresse de votre société.");
      if (!/^\d{14}$/.test(siret.replace(/\D/g, ""))) return setError("Un numéro SIRET a 14 chiffres.");
      return void run(async () => {
        const result = await findProCompany(siret);
        if (!result.success) return setError(result.error);
        if (result.found) setFound(result.found);
        else setMissing(true);
      });
    }
    if (!who.first.trim() || !who.last.trim()) return setError("Indiquez votre prénom et votre nom.");
    if (!who.phone || !isValidPhoneNumberSafe(who.phone)) return setError("Ce numéro de téléphone n'est pas complet.");
    if (!who.job) return setError("Choisissez votre métier.");
    if (who.job === OTHER && !who.other.trim()) return setError("Écrivez votre métier.");
    if (!terms) return setError("Acceptez les conditions générales pour ouvrir votre espace.");
    void run(async () => {
      const result = await createProAccount({
        siret,
        manual: missing ? manual : null,
        first: who.first,
        last: who.last,
        phone: who.phone,
        job: who.job === OTHER ? who.other : who.job,
        terms: true,
        prospect: new URLSearchParams(window.location.search).get("de"),
      });
      if (!result.success) return setError(result.error);
      setData(result.data);
      setStep("fin");
    });
  };
  const back: Partial<Record<Step, Step>> = { code: "email", siret: "email", vous: "siret" };
  const index = ["email", "code", "siret", "vous"].indexOf(step) + 1;

  return (
    <div className="lp-root flex min-h-screen flex-col bg-white">
      <LpNav overlay />
      <main className="lp-scene relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-b from-white via-[#f7f9ff] to-[#eef3ff] px-5 pb-20 pt-[calc(var(--lp-nav-h,76px)+2rem)] sm:pt-[calc(var(--lp-nav-h,76px)+3rem)]">
        <div aria-hidden className="lp-mesh absolute inset-0" /><div aria-hidden className="lp-grid absolute inset-0" /><AuroraBackdrop /><NoiseOverlay />
        {step === "fin" && data ? <ProWelcome data={data} /> : <div className="relative z-10 w-full max-w-[30rem]">
          <h1 key={step} className="lp-swap lp-title lp-balance text-center text-[2rem] font-bold leading-[1.1] text-slate-900 sm:text-[2.6rem]">{TITLES[step][0]} <span className="lp-gradient-text">{TITLES[step][1]}</span></h1>
          <div className="mt-7 sm:mt-8">
            <StartCard current={index} total={4}>
              <form noValidate onSubmit={submit} key={step} className="lp-swap space-y-5">
                {step === "email" && (
                  <div className="space-y-2">
                    <Label htmlFor="pro-mail" className="text-[14px] font-semibold text-slate-800">Votre e-mail professionnel</Label>
                    <div className="relative"><Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-500" /><Input id="pro-mail" type="email" inputMode="email" autoComplete="email" autoFocus placeholder="vous@agence.fr" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); setSuggestion(""); }} className={cn(field, "pl-12")} /></div>
                    <p className="text-[13.5px] text-slate-600">Un code vous sera envoyé. Aucun mot de passe à créer.</p>
                  </div>
                )}
                {step === "code" && (<>
                  <p className="text-center text-[14px] text-slate-600">Envoyé à <strong className="font-semibold text-slate-900">{email}</strong></p>
                  <div className="max-sm:[&_[data-slot=input-otp-slot]]:w-10"><OtpCodeInput value={code} onChange={(value) => { setCode(value); setError(""); if (value.length === 6) void run(() => verify(value)); }} disabled={busy} autoFocus /></div>
                  <div className="flex flex-wrap items-center justify-center gap-x-5 text-[14px] font-semibold text-[#3563e9]"><button type="button" disabled={busy} onClick={() => void run(async () => { await sendCode(email.trim()); toast.success("Nouveau code envoyé"); })} className="min-h-11 hover:underline">Renvoyer le code</button></div>
                </>)}
                {step === "siret" && (<>
                  <div className="space-y-2">
                    <Label htmlFor="siret" className="text-[14px] font-semibold text-slate-800">Numéro SIRET</Label>
                    <Input id="siret" inputMode="numeric" placeholder="14 chiffres" value={siret} onChange={(e) => { setSiret(e.target.value); setFound(null); setMissing(false); setError(""); }} className={cn(field, "tabular-nums")} />
                  </div>
                  {found && (
                    <div className="lp-swap flex gap-3.5 rounded-2xl border border-[#4373f5]/20 bg-[#4373f5]/[0.05] p-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#3563e9]"><Building2 className="h-5 w-5" /></span>
                      <div><p className="text-[16px] font-semibold text-slate-900">{found.name}</p><p className="mt-0.5 text-[14px] leading-snug text-slate-700">{found.address}{found.address && found.form && <br />}{found.form}</p></div>
                    </div>
                  )}
                  {missing && (
                    <div className="lp-swap space-y-4">
                      <p className="rounded-2xl bg-amber-50 p-4 text-[14px] leading-snug text-amber-950">Nous ne trouvons pas cette société. Vérifiez le numéro, ou remplissez ces deux lignes : nous la vérifierons.</p>
                      {([["name", "Nom de la société", "organization"], ["address", "Adresse", "street-address"]] as const).map(([key, label, auto]) => (
                        <div key={key} className="space-y-1.5"><Label htmlFor={`soc-${key}`} className="text-[14px] font-semibold text-slate-800">{label}</Label><Input id={`soc-${key}`} autoComplete={auto} value={manual[key]} onChange={(e) => { setManual({ ...manual, [key]: e.target.value }); setError(""); }} className={cn(field, "h-12 rounded-xl")} /></div>
                      ))}
                    </div>
                  )}
                </>)}
                {step === "vous" && (<>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {([["first", "Prénom", "given-name"], ["last", "Nom", "family-name"]] as const).map(([key, label, auto]) => (
                      <div key={key} className="space-y-1.5"><Label htmlFor={key} className="text-[14px] font-semibold text-slate-800">{label}</Label><Input id={key} autoComplete={auto} value={who[key]} onChange={(e) => setWho({ ...who, [key]: e.target.value })} className={cn(field, "h-12 rounded-xl")} /></div>
                    ))}
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="tel" className="text-[14px] font-semibold text-slate-800">Téléphone</Label><PhoneInput id="tel" value={who.phone || undefined} onChange={(v) => { setWho((w) => ({ ...w, phone: v ?? "" })); setError(""); }} defaultCountry="FR" international placeholder="06 12 34 56 78" className={PHONE} /></div>
                  <div className="space-y-1.5"><Label htmlFor="job" className="text-[14px] font-semibold text-slate-800">Votre métier</Label>
                    <Select value={who.job} onValueChange={(job) => { setWho((w) => ({ ...w, job })); setError(""); }}>
                      <SelectTrigger id="job" className="w-full rounded-xl border-slate-200 bg-white px-3.5 text-[16px] data-[placeholder]:text-slate-500 data-[size=default]:h-12"><SelectValue placeholder="Choisir" /></SelectTrigger>
                      <SelectContent>{[...JOBS, OTHER].map((job) => <SelectItem key={job} value={job} className="min-h-11 text-[15px]">{job}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {who.job === OTHER && <div className="lp-swap space-y-1.5"><Label htmlFor="other" className="text-[14px] font-semibold text-slate-800">Précisez votre métier</Label><Input id="other" autoFocus autoComplete="organization-title" value={who.other} onChange={(e) => { setWho({ ...who, other: e.target.value }); setError(""); }} className={cn(field, "h-12 rounded-xl")} /></div>}
                  <div className="flex items-start gap-3 text-[14px] leading-snug text-slate-700"><Checkbox id="terms" checked={terms} onCheckedChange={(v) => { setTerms(v === true); setError(""); }} className="mt-0.5 size-5" /><div><label htmlFor="terms" className="cursor-pointer">J&apos;ai lu et j&apos;accepte les </label><a href="/pro/conditions" target="_blank" rel="noopener" className="font-semibold text-[#3563e9] underline underline-offset-2">Conditions générales de l&apos;Espace Pro</a>.<p className="mt-1.5 text-[13px] text-slate-600">Mes propres biens, ceux de mes sociétés et de mon foyer ne donnent pas droit à une commission.</p></div></div>
                </>)}
                {error && <p role="alert" className="text-[14px] font-medium text-red-700">{error}</p>}
                {suggestion && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { setEmail(suggestion); void run(() => sendCode(suggestion, true)); }} className="min-h-11 rounded-xl bg-[#4373f5]/10 px-4 text-[14px] font-semibold text-[#2a4fd4]">Oui, corriger</button>
                    <button type="button" onClick={() => void run(() => sendCode(email.trim(), true))} className="min-h-11 rounded-xl px-4 text-[14px] font-semibold text-slate-700 hover:bg-slate-100">Garder mon adresse</button>
                  </div>
                )}
                <StartSubmit loading={busy} loadingLabel="Un instant…">
                  {step === "siret" ? (found ? "C'est ma société" : missing ? "Continuer" : "Chercher ma société") : step === "vous" ? "Créer mon compte" : "Continuer"}
                  <ArrowRight className="h-[18px] w-[18px]" />
                </StartSubmit>
                {back[step] && <button type="button" disabled={busy} onClick={() => { setError(""); setSuggestion(""); setStep(back[step]!); }} className="mx-auto flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Retour</button>}
              </form>
              {busy && <Loader2 className="sr-only" />}
              {step === "email" && (
                <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-2 text-center text-[13.5px] text-slate-700">
                  Déjà un compte ?{" "}
                  <Link href="/client/login" className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#3563e9] hover:underline">Se connecter<ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
            </StartCard>
            {step === "email" && <p className="mt-6 text-center text-[14px] leading-relaxed text-slate-700">Vous louez votre propre bien ? <Link href="/commencer" className="font-semibold text-[#2a4fd4] underline underline-offset-2">Ouvrez un dossier de propriétaire</Link></p>}
          </div>
        </div>}
      </main>
      {step !== "fin" && <Footer />}
    </div>
  );
}
