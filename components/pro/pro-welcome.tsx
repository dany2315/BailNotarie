"use client";

import * as React from "react";
import { ArrowRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { PrimaryAction } from "@/components/client-v2/owner-ui";
import { ProDataProvider, useProData } from "@/lib/affiliation/pro-store";
import type { ProData } from "@/lib/affiliation/types";
import { BlueSlab } from "./balance-card";
import { CopyButton } from "./pro-ui";
import { ShareTiles } from "./pro-page";
import { ShareProvider } from "./share-sheet";
import { Qr } from "./qr";

function Welcome() {
  const { pro: { firstName, company, link, url }, companyPending: pending } = useProData();
  const reduce = useReducedMotion();
  const enter = (delay: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { type: "spring" as const, bounce: 0, duration: 0.6, delay },
  });

  return (
    <div className="relative z-10 w-full max-w-[60rem]">
      <motion.div {...enter(0)} className="text-center">
        <h1 className="lp-title lp-balance text-[2.35rem] font-bold leading-[1.05] text-slate-900 sm:text-[3.4rem]">
          Bienvenue <span className="lp-gradient-text">{firstName}</span>
        </h1>
        <p className="mt-3 text-[16px] text-slate-700 sm:text-lg">Votre espace est ouvert. Envoyez votre lien à un premier propriétaire.</p>
      </motion.div>

      <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-10 lg:grid-cols-2 lg:gap-4">
        <motion.div {...enter(0.08)}>
          <BlueSlab>
            <div className="flex h-full flex-col justify-between gap-6 p-5 sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-white/85">Le lien de</p>
                  <p className="mt-0.5 break-words text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">{company}</p>
                </div>
                <Qr value={`${url}?c=qr`} className="size-[5.25rem] shrink-0 rounded-2xl bg-white p-2 sm:size-28" />
              </div>
              <div>
                <p className="break-words text-[16px] font-semibold sm:text-[18px]">{link}</p>
                <CopyButton text={url} label="Copier le lien" className="mt-3 h-12 w-full border-transparent" />
              </div>
            </div>
          </BlueSlab>
        </motion.div>

        <motion.div {...enter(0.16)} className="grid"><ShareTiles /></motion.div>
      </div>

      <motion.div {...enter(0.24)} className="mx-auto mt-6 max-w-[30rem]">
        {pending && <p className="mb-4 rounded-2xl bg-amber-50 p-4 text-[14px] leading-snug text-amber-950">Nous vérifions votre société. Vous pouvez déjà partager votre lien, les retraits s&apos;ouvrent ensuite.</p>}
        <PrimaryAction onClick={() => window.location.assign("/pro/espace")} className="h-14 w-full text-[16px]">Entrer dans mon espace<ArrowRight className="h-[18px] w-[18px]" /></PrimaryAction>
        <p className="mt-3 text-center text-[13.5px] text-slate-700">Votre lien reste toujours dans votre espace.</p>
      </motion.div>
    </div>
  );
}

export function ProWelcome({ data }: { data: ProData }) {
  return <ProDataProvider data={data}><ShareProvider><Welcome /></ShareProvider></ProDataProvider>;
}
