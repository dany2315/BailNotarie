"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Clock, EyeOff, FileCheck2, House, KeyRound, Landmark, Mail, Plus, Send, ShieldCheck, Users, Video, Wallet } from "lucide-react";
import { LpNav } from "@/components/lp/lp-nav";
import { ProPreview } from "@/components/lp/lp-pro";
import { Footer } from "@/components/footer";
import { AuroraBackdrop, NoiseOverlay, Reveal } from "@/components/lp/ui/lp-primitives";
import { BlueSlab } from "./balance-card";
import { AnimatedEuro } from "./pro-ui";
import { computeBailNotaryCost } from "@/components/leases/bail-cost-estimate";
import { cn } from "@/lib/utils";
import { keepSignupEmail } from "@/lib/affiliation/signup-email";

function EmailStart({ dark = false }: { dark?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const id = React.useId();
  return (
    <form
      noValidate
      onSubmit={(event) => { event.preventDefault(); keepSignupEmail(email.trim()); router.push("/pro/inscription"); }}
      className="w-full max-w-lg"
    >
      <label htmlFor={id} className="sr-only">Votre e-mail professionnel</label>
      <div className="flex flex-col gap-2 sm:relative sm:block">
        <Mail className="pointer-events-none absolute left-5 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-slate-500 sm:block" />
        <input id={id} type="email" inputMode="email" autoComplete="email" placeholder="Votre e-mail professionnel" value={email} onChange={(e) => setEmail(e.target.value)} className="h-14 w-full rounded-2xl border border-slate-200 bg-white px-5 text-[16px] text-slate-900 shadow-[0_24px_60px_-34px_rgba(30,58,138,0.6)] outline-none placeholder:text-slate-500 focus:border-[#4373f5] focus:ring-4 focus:ring-[#4373f5]/20 sm:h-16 sm:pl-13 sm:pr-48" />
        <button type="submit" className={cn("inline-flex h-14 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold transition-transform active:scale-[0.97] sm:absolute sm:right-2 sm:top-2 sm:h-12 sm:rounded-xl", dark ? "bg-[#070c1a] text-white" : "bg-gradient-to-b from-[#5b85f7] to-[#3563e9] text-white")}>
          Ouvrir mon espace
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <p className={cn("mt-3 text-[14px]", dark ? "text-white/90" : "text-slate-600")}>Gratuit. Il faut votre numéro SIRET, et deux minutes.</p>
    </form>
  );
}

/** Première année : 15 € jusqu'au 10e bail d'habitation, 20 € à partir du 11e, 25 € par bail commercial. */
export const yearly = (home: number, shop: number) => Math.min(home * 12, 10) * 15 + Math.max(home * 12 - 10, 0) * 20 + shop * 12 * 25;

/** Le calcul en clair, pour que le grand chiffre ne tombe pas du ciel. */
function detail(home: number, shop: number) {
  const year = home * 12;
  const parts = [
    year > 0 && `${Math.min(year, 10)} baux à 15\u00a0€`,
    year > 10 && `${year - 10} baux à 20\u00a0€`,
    shop > 0 && `${shop * 12} baux commerciaux à 25\u00a0€`,
  ].filter(Boolean);
  return parts.length ? parts.join(" + ") : "Bougez les curseurs pour voir vos gains";
}

function Slider({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (n: number) => void }) {
  const id = React.useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[15px] font-medium text-white/85">{label}</label>
        <span className="text-[22px] font-semibold tabular-nums text-white">{value}</span>
      </div>
      <input id={id} type="range" min={0} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={`${value} par mois`} className="lp-range mt-1" style={{ ["--lp-range-fill" as string]: `${(value / max) * 100}%` }} />
    </div>
  );
}

function Simulator() {
  const [home, setHome] = React.useState(5);
  const [shop, setShop] = React.useState(0);
  return (
    <section aria-labelledby="pro-sim" className="bg-white px-3 py-3 sm:px-5 sm:py-5">
      <div className="overflow-hidden rounded-[28px] bg-[#070c1a] text-white sm:rounded-[40px]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-10 sm:py-20 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div>
            <h2 id="pro-sim" className="lp-title text-4xl font-bold sm:text-5xl">Combien pouvez-vous gagner ?</h2>
            <div className="mt-9 space-y-6">
              <Slider label="Baux d'habitation par mois" value={home} max={30} onChange={setHome} />
              <Slider label="Baux commerciaux par mois" value={shop} max={10} onChange={setShop} />
            </div>
          </div>
          <div aria-live="polite">
            <p className="text-[16px] text-white/80">La première année</p>
            <p className="mt-1 text-[clamp(4rem,14vw,7.5rem)] font-semibold leading-none tracking-[-0.055em]"><AnimatedEuro value={yearly(home, shop)} /></p>
            <p className="mt-4 text-[15px] text-white/85">{detail(home, shop)}</p>
            <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-white/15 pt-5 text-[14px] text-white/80">
              {[["15 €", "par bail d'habitation"], ["20 €", "à partir du 11e bail signé"], ["25 €", "par bail commercial"]].map(([n, t]) => (
                <div key={n} className="flex flex-col-reverse justify-end gap-1"><dt className="leading-snug">{t}</dt><dd className="text-[20px] font-semibold text-white">{n}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

const HOW = [
  { icon: Send, title: "Partagez", text: "Envoyez votre lien au propriétaire par WhatsApp, par e-mail, avec un QR code ou une affichette." },
  { icon: Users, title: "Suivez", text: "Vous voyez où en est chaque propriétaire, et un e-mail vous prévient dès que son bail est signé." },
  { icon: Wallet, title: "Soyez payé", text: "Le bail est signé, votre gain s'ajoute. Vous le retirez dès 30 €." },
];
const WHY = [
  { icon: ShieldCheck, title: "En cas d'impayé, il peut agir plus vite", text: "Le bail notarié a une force exécutoire : le recouvrement s'engage sans procès préalable." },
  { icon: Clock, title: "Un dossier prêt en une semaine", text: "Nous vérifions les pièces et nous travaillons avec le notaire." },
  { icon: Video, title: "Tout se fait à distance", text: "Le propriétaire et le locataire signent en visioconférence." },
];
const FAQ = [
  ["À qui envoyer mon lien ?", "Au propriétaire : c'est lui qui ouvre le dossier."],
  ["Quand suis-je payé ?", "Dès que le bail est signé, votre gain est disponible. Vous demandez un retrait à partir de 30 €, avec une facture de votre société."],
  ["Un propriétaire signe plusieurs baux, que se passe-t-il ?", "Vous êtes rémunéré pour chaque bail signé, sans limite de durée."],
  ["Mon client est déjà chez BailNotarie, est-ce qu'il compte ?", "Non. Le lien fonctionne pour les propriétaires qui n'ont pas encore de compte. Si deux professionnels recommandent la même personne, le premier est retenu."],
  ["Puis-je utiliser mon lien pour mes propres biens ?", "Non. Pour votre propre bail, ouvrez un dossier de propriétaire avec une autre adresse e-mail, au prix habituel. Vos biens, ceux de vos sociétés et de votre foyer ne donnent pas droit à une commission."],
  ["Et si le bail n'est pas signé ?", "Vous n'avez rien à payer, et il n'y a pas de commission pour ce bail."],
  ["Faut-il avoir une société ?", "Oui, il faut un numéro SIRET : votre société nous envoie une facture à chaque retrait. L'inscription est gratuite et sans abonnement."],
];

const euros = (value: number) => value.toLocaleString("fr-FR", { minimumFractionDigits: 2 });
/** Même calcul que la section Tarif de l'accueil : 900 € de loyer, un propriétaire et un locataire. */
const NOTARY = Math.round(computeBailNotaryCost(900, 2) / 10) * 10;

const WHO = [
  { icon: Send, who: "Vous", text: "Vous envoyez votre lien au propriétaire. C'est tout." },
  { icon: House, who: "Le propriétaire", text: "Il ouvre son dossier en ligne, ajoute ses pièces et paie les frais de dossier." },
  { icon: KeyRound, who: "Le locataire", text: "Il reçoit son propre lien par e-mail et remplit sa partie." },
  { icon: FileCheck2, who: "BailNotarie", text: "Nous vérifions les pièces et nous transmettons le dossier au notaire." },
  { icon: Landmark, who: "Le notaire", text: "Il rédige le bail et le fait signer, en visioconférence." },
];

function WhoDoesWhat() {
  return (
    <section aria-labelledby="pro-who" className="bg-[#f7f9ff] py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
        <Reveal>
          <h2 id="pro-who" className="lp-title text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Qui fait quoi ?</h2>
          <p className="mt-5 text-lg leading-relaxed text-slate-600">Vous n&apos;avez ni pièces à réunir, ni dossier à suivre avec le notaire.</p>
        </Reveal>
        <ol className="relative space-y-7 before:absolute before:bottom-8 before:left-6 before:top-6 before:w-px before:bg-[#4373f5]/25">
          {WHO.map((item, i) => (
            <li key={item.who} className="relative flex gap-5">
              <span className={cn("relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", i === 0 ? "bg-[#3563e9] text-white" : "border border-[#4373f5]/20 bg-white text-[#3563e9]")}><item.icon className="h-5 w-5" /></span>
              <div><h3 className="text-xl font-semibold tracking-tight text-slate-900">{item.who}</h3><p className="mt-1 text-[16px] leading-relaxed text-slate-600">{item.text}</p></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ClientPrice() {
  return (
    <section aria-labelledby="pro-price" className="bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal><h2 id="pro-price" className="lp-title max-w-2xl text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Combien paie votre client ?</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">Le même prix qu&apos;en venant seul. C&apos;est BailNotarie qui vous rémunère.</p></Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {[
            { title: "Bail d'habitation", fee: 39.9, notary: "Tarif réglementé", example: `Environ ${NOTARY}\u00a0€ pour un loyer de 900\u00a0€` },
            { title: "Bail commercial", fee: 59.9, notary: "Honoraires libres", example: "Communiqués par le notaire avant la signature" },
          ].map((p) => (
            <div key={p.title} className="rounded-[28px] border border-slate-200 p-6 sm:p-8">
              <h3 className="text-xl font-semibold tracking-tight text-slate-900">{p.title}</h3>
              <dl className="mt-5 divide-y divide-slate-200">
                <div className="flex items-start justify-between gap-4 pb-4"><dt className="text-[16px] text-slate-700">Frais de dossier<span className="block text-[14px] text-slate-600">Une seule fois, à BailNotarie</span></dt><dd className="shrink-0 text-[22px] font-semibold tabular-nums text-slate-900">{euros(p.fee)}&nbsp;€</dd></div>
                <div className="pt-4"><dt className="flex items-baseline justify-between gap-4 text-[16px] text-slate-700">Frais du notaire<span className="text-right text-[15px] font-semibold text-slate-900">{p.notary}</span></dt><dd className="text-[14px] text-slate-600">{p.example}</dd></div>
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const SEEN = ["Son nom et son e-mail", "L'étape de son dossier", "Votre gain pour chaque bail signé"];
const HIDDEN = ["Ses pièces d'identité", "Le montant du loyer", "Les informations du locataire"];

function WhatYouSee() {
  return (
    <section aria-labelledby="pro-see" className="bg-[#f7f9ff] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal><h2 id="pro-see" className="lp-title max-w-2xl text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Vous suivez, sans voir son dossier</h2></Reveal>
        <div className="mt-10 grid gap-10 sm:grid-cols-2">
          {([["Ce que vous voyez", SEEN, true], ["Ce qui reste privé", HIDDEN, false]] as const).map(([title, list, yes]) => (
            <div key={title}><h3 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h3>
              <ul className="mt-4 space-y-3">{list.map((t) => <li key={t} className="flex items-center gap-3 text-[16px] text-slate-700"><span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", yes ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700")}>{yes ? <Check className="h-4 w-4" strokeWidth={3} /> : <EyeOff className="h-4 w-4" />}</span>{t}</li>)}</ul></div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ProLanding() {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <div className="lp-root min-h-screen bg-white antialiased">
      <LpNav overlay />
      <main>
        <section className="lp-scene relative overflow-hidden bg-gradient-to-b from-white via-[#f7f9ff] to-[#eef3ff] pb-20 pt-[calc(var(--lp-nav-h,76px)+3rem)] sm:pb-28 lg:pt-[calc(var(--lp-nav-h,76px)+5rem)]">
          <div aria-hidden className="lp-mesh absolute inset-0" />
          <div aria-hidden className="lp-grid absolute inset-0" />
          <AuroraBackdrop /><NoiseOverlay />
          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="lp-enter-up">
              <h1 className="lp-title lp-balance text-[2.75rem] font-bold text-slate-900 sm:text-[4rem]">Vos clients louent. <span className="lp-gradient-text">Vous êtes récompensé.</span></h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">BailNotarie prépare les baux signés devant notaire, tout en ligne. Envoyez votre lien à un propriétaire : quand son bail est signé, vous êtes payé.</p>
              <p className="mt-4 text-[15px] font-medium text-slate-700">Agences, gestionnaires, mandataires, courtiers, marchands de biens</p>
              <div className="mt-8"><EmailStart /></div>
              <p className="mt-1 text-[14px] text-slate-700">Déjà inscrit ? <Link href="/client/login" className="inline-flex min-h-11 items-center font-semibold text-[#3563e9] hover:underline">Se connecter</Link></p>
            </div>
            <div className="lp-enter-up" style={{ ["--lp-delay" as string]: "0.12s" }}><ProPreview /></div>
          </div>
        </section>
        <Simulator />
        <section aria-labelledby="pro-how" className="bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Reveal><h2 id="pro-how" className="lp-title max-w-2xl text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Vous partagez, nous faisons le reste</h2></Reveal>
            <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
              {HOW.map((item, i) => (
                <li key={item.title}><Reveal delay={i * 0.05}><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#4373f5]/10 text-[#3563e9]"><item.icon className="h-5 w-5" /></span><h3 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">{item.title}</h3><p className="mt-2 text-[16px] leading-relaxed text-slate-600">{item.text}</p></Reveal></li>
              ))}
            </ol>
          </div>
        </section>
        <WhoDoesWhat />
        <section aria-labelledby="pro-why" className="bg-white py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
            <Reveal><h2 id="pro-why" className="lp-title text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Pourquoi un bail notarié ?</h2><p className="mt-5 text-lg leading-relaxed text-slate-600">C'est un contrat de location signé devant notaire. Voici ce que vous pouvez dire à vos clients.</p></Reveal>
            <ul className="divide-y divide-slate-200">
              {WHY.map((item) => (
                <li key={item.title} className="flex gap-5 py-6 first:pt-0"><item.icon className="mt-1 h-6 w-6 shrink-0 text-[#3563e9]" /><div><h3 className="text-xl font-semibold tracking-tight text-slate-900">{item.title}</h3><p className="mt-1.5 text-[16px] leading-relaxed text-slate-600">{item.text}</p></div></li>
              ))}
            </ul>
          </div>
        </section>
        <WhatYouSee />
        <ClientPrice />
        <section aria-labelledby="pro-faq" className="bg-[#f7f9ff] py-20 sm:py-28">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <h2 id="pro-faq" className="lp-title text-center text-4xl font-bold text-slate-900 sm:text-[3.25rem]">Vos questions</h2>
            <div className="mt-10 space-y-3">
              {FAQ.map(([q, a], i) => (
                <div key={q} className={cn("overflow-hidden rounded-2xl border bg-white transition-colors duration-300", open === i ? "border-[#4373f5]/30 shadow-[0_20px_50px_-32px_rgba(30,58,138,0.6)]" : "border-slate-200")}>
                  <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left sm:px-6 sm:py-5">
                    <span className="text-[16px] font-semibold leading-snug text-slate-900">{q}</span>
                    <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all duration-300", open === i ? "rotate-45 bg-[#3563e9] text-white" : "bg-slate-100 text-slate-600")}><Plus className="h-3.5 w-3.5" /></span>
                  </button>
                  <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}><div className="overflow-hidden" inert={open !== i}><p className="px-5 pb-5 text-[15px] leading-relaxed text-slate-600 sm:px-6 sm:pb-6">{a}</p></div></div>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section aria-labelledby="pro-end" className="bg-white px-3 pb-5 sm:px-5">
          <BlueSlab className="rounded-[28px] sm:rounded-[40px]">
            <div className="mx-auto flex max-w-6xl flex-col gap-10 px-6 py-14 sm:px-10 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
              <h2 id="pro-end" className="max-w-xl text-[clamp(2.5rem,6vw,4.5rem)] font-semibold leading-[0.96] tracking-[-0.05em]">Votre prochain client a un bail à signer.</h2>
              <EmailStart dark />
            </div>
          </BlueSlab>
          <p className="py-5 text-center text-[14px] text-slate-600">Déjà inscrit ? <Link href="/client/login" className="inline-flex min-h-11 items-center font-semibold text-[#3563e9] hover:underline">Se connecter</Link></p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
