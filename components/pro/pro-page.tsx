"use client";

import * as React from "react";
import Link from "next/link";
import { Mail, MessageCircle, Printer, QrCode } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { AuroraBackdrop, NoiseOverlay } from "@/components/lp/ui/lp-primitives";
import { cn } from "@/lib/utils";
import { useProData } from "@/lib/affiliation/pro-store";
import { useShare } from "./share-sheet";

/** La tuile blanche posée sur le fond lumineux : la seule surface de l'Espace Pro, avec le bloc bleu. */
export const TILE = "rounded-[20px] border border-white bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_28px_-18px_rgba(37,72,180,0.45)]";
const PRESS = "transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4373f5]/30";

/** Le fond lumineux de l'inscription. Il reste en place pendant que la page défile. */
export function ProScene() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-gradient-to-b from-white via-[#f7f9ff] to-[#eef3ff]">
      <div className="lp-mesh absolute inset-0" />
      <div className="lp-grid absolute inset-0" />
      <AuroraBackdrop />
      <NoiseOverlay />
    </div>
  );
}

export function Rise({ delay = 0, className, children }: { delay?: number; className?: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0, duration: 0.5, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Une page de l'Espace Pro : grand titre centré, dernier mot en dégradé. */
export function ProPage({ title, accent, subtitle, wide = true, children }: { title?: string; accent: string; subtitle?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="relative min-h-full pt-[calc(var(--lp-nav-h,76px)+0.5rem)] sm:pt-0">
      <div className={cn("mx-auto w-full px-4 pb-24 pt-6 sm:px-6 sm:pt-8", wide ? "max-w-[60rem]" : "max-w-3xl")}>
        <Rise className="mb-6 text-center sm:mb-9">
          <h1 className="lp-title lp-balance text-[2.2rem] font-bold !leading-[1.08] text-slate-900 sm:text-[3.1rem]">
            {title && <>{title} </>}<span className="lp-gradient-text">{accent}</span>
          </h1>
          {subtitle && <p className="lp-balance mx-auto mt-2.5 max-w-[34rem] text-[15.5px] leading-snug text-slate-700 sm:text-[17px]">{subtitle}</p>}
        </Rise>
        <Rise delay={0.07}>{children}</Rise>
      </div>
    </div>
  );
}

export function ProHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-1">
      <h2 className="text-[19px] font-bold tracking-[-0.02em] text-slate-900">{title}</h2>
      {action}
    </div>
  );
}

/** Les quatre façons de partager. `counts` ajoute le nombre d'ouvertures. */
export function ShareTiles({ counts = false, className }: { counts?: boolean; className?: string }) {
  const share = useShare();
  const { opensBy } = useProData().pro;
  const tile = cn(TILE, PRESS, "flex min-h-[7.25rem] w-full flex-col justify-between p-4 text-left");
  const text = (title: string, hint: string, key: keyof typeof opensBy) => (
    <span>
      <span className="block text-[15.5px] font-semibold text-slate-900">{title}</span>
      <span className="block text-[13px] leading-snug text-slate-600">{counts ? `Ouvert ${opensBy[key]} fois` : hint}</span>
    </span>
  );
  return (
    <div role="group" aria-label="Partager votre lien" className={cn("grid grid-cols-2 gap-3 lg:gap-4", className)}>
      <button type="button" onClick={() => share("whatsapp")} className={tile}><MessageCircle className="h-7 w-7 text-emerald-600" />{text("WhatsApp", "Message déjà écrit", "whatsapp")}</button>
      <button type="button" onClick={() => share("email")} className={tile}><Mail className="h-7 w-7 text-[#3563e9]" />{text("E-mail", "Envoyé pour vous", "email")}</button>
      <button type="button" onClick={() => share("qr")} className={tile}><QrCode className="h-7 w-7 text-violet-600" />{text("QR code", "En rendez-vous", "qr")}</button>
      <Link href="/pro/affichette" className={tile}><Printer className="h-7 w-7 text-amber-700" />{text("Imprimer", "Affichette à poser", "affichette")}</Link>
    </div>
  );
}
