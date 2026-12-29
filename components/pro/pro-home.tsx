"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BellRing, Check, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { markCelebrated } from "@/lib/actions/affiliation-pro";
import { useProData } from "@/lib/affiliation/pro-store";
import { BalanceCard } from "./balance-card";
import { ProHeading, ProPage, ShareTiles, TILE } from "./pro-page";
import { OwnerRow } from "./owner-row";
import { CopyButton, euro } from "./pro-ui";
import { useShare } from "./share-sheet";

function Celebration({ name, amount }: { name: string; amount: number }) {
  const [closed, setClosed] = React.useState(false);
  const reduce = useReducedMotion();
  if (closed) return null;
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", bounce: 0, duration: 0.5 }}
      className="mb-5 flex items-center gap-4 rounded-[20px] border border-emerald-200 bg-emerald-50 p-4 sm:p-5"
      role="status"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.45, ease: "easeOut" }} />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-semibold leading-snug text-emerald-950">Le bail de {name} est signé, +{euro(amount)}</p>
        <p className="mt-0.5 text-[14px] text-emerald-900">C&apos;est ajouté à votre solde.</p>
      </div>
      <button type="button" aria-label="Fermer" onClick={() => { setClosed(true); void markCelebrated(); }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-emerald-900 hover:bg-emerald-100">
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  );
}

function LinkBar() {
  const { link, url, opens } = useProData().pro;
  return (
    <div className={cn(TILE, "flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4 sm:p-5")}>
      <div className="min-w-0">
        <p className="break-words text-[16px] font-semibold text-slate-900">{link}</p>
        <p className="mt-0.5 text-[13.5px] leading-snug text-slate-600">{opens > 0 && `Ouvert ${opens} fois. `}Pour le propriétaire du bien, pas pour le locataire.</p>
      </div>
      <CopyButton text={url} label="Copier le lien" className="h-12 max-sm:w-full" />
    </div>
  );
}

function FirstSteps({ invited }: { invited: boolean }) {
  const steps = [
    { title: "Votre compte est ouvert", done: true },
    { title: "Envoyez votre lien à un propriétaire", done: invited },
    { title: "Son bail est signé, vous êtes payé", done: false },
  ];
  const next = steps.findIndex((step) => !step.done);
  return (
    <div className={cn(TILE, "p-5")}>
      <h2 className="text-[18px] font-bold tracking-[-0.02em] text-slate-900">Pour bien démarrer</h2>
      <ol className="mt-3 space-y-1">
        {steps.map((step, index) => (
          <li key={step.title} className={cn("flex items-center gap-3 rounded-xl px-2 py-2.5 text-[14.5px]", index === next && "bg-[#4373f5]/[0.06]")}>
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", step.done ? "bg-emerald-600 text-white" : index === next ? "bg-[#3563e9] text-white" : "bg-slate-100 text-slate-600")}>
              {step.done ? <Check className="h-4 w-4" strokeWidth={3} /> : index + 1}
            </span>
            <span className={cn(step.done ? "text-slate-600" : "font-semibold text-slate-900")}>{step.title}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ProHome() {
  const data = useProData();
  const share = useShare();
  const active = data.owners.filter((o) => o.step === "dossier").length;
  const nudge = data.owners.find((o) => o.nudge);
  const { month } = data;

  return (
    <ProPage title="Bonjour" accent={data.pro.firstName} subtitle={active > 0 ? `${active} propriétaire${active > 1 ? "s" : ""} avance${active > 1 ? "nt" : ""} vers la signature` : "Votre lien est prêt à partir"}>
      {data.celebration && <Celebration key={data.celebration.name} {...data.celebration} />}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-4">
        <BalanceCard stacked />
        <div className="flex flex-col gap-1.5">
          <div className="mt-3 lg:hidden"><ProHeading title="Partager votre lien" /></div>
          <ShareTiles counts={!data.fresh} className="flex-1" />
        </div>
      </div>
      <div className="mt-3 lg:mt-4"><LinkBar /></div>

      {data.fresh ? (
        <div className="mt-3 lg:mt-4"><FirstSteps invited={data.pro.opens > 0} /></div>
      ) : (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:mt-4 lg:gap-4">
          {nudge && (
            <div className={cn(TILE, "flex flex-col p-5")}>
              <BellRing className="h-7 w-7 text-amber-700" />
              <p className="mt-3 text-[17px] font-semibold leading-snug text-slate-900">Un petit message à {nudge.name} ?</p>
              <p className="mt-1 text-[14px] leading-snug text-slate-600">{nudge.nudge}</p>
              <button type="button" onClick={() => share("whatsapp", nudge)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-semibold text-[#2a4fd4] hover:underline">
                Relancer
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className={cn(TILE, "flex flex-col justify-between p-5")}>
            <p className="text-[15px] font-semibold text-slate-900">En {month.label}</p>
            <div>
              <p className="lp-gradient-text mt-2 inline-block text-[2.75rem] font-bold leading-none tracking-[-0.04em] tabular-nums">+{euro(month.total)}</p>
              <p className="mt-1.5 text-[14px] text-slate-600">{month.count} {month.count > 1 ? "baux signés" : "bail signé"}</p>
            </div>
          </div>
        </div>
      )}

      {data.owners.length > 0 && (
        <section className="mt-8 space-y-2.5">
          <ProHeading title="Mes propriétaires" action={<Link href="/pro/espace/proprietaires" className="inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-[#2a4fd4] hover:underline">Voir tout<ArrowRight className="h-4 w-4" /></Link>} />
          {data.owners.slice(0, 5).map((owner) => <OwnerRow key={owner.id} owner={owner} />)}
        </section>
      )}
    </ProPage>
  );
}
