"use client";

import * as React from "react";
import { formatPhoneNumberIntl } from "react-phone-number-input";
import { BadgeCheck } from "lucide-react";
import { FieldGrid } from "@/components/client-v2/owner-ui";
import { cn } from "@/lib/utils";
import { ProPage, TILE } from "./pro-page";
import { toast } from "sonner";
import { setProMail } from "@/lib/actions/affiliation-pro";
import { useProData } from "@/lib/affiliation/pro-store";
import type { Pro } from "@/lib/affiliation/types";

function Field({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><p className="text-[13px] text-slate-600">{label}</p><p className="mt-0.5 break-words text-[15px] font-medium text-slate-900">{value}</p></div>;
}
function Toggle({ label, hint, mail }: { label: string; hint: string; mail: keyof Pro["mails"] }) {
  const [on, setOn] = React.useState(useProData().pro.mails[mail]);
  const save = async () => {
    const next = !on;
    setOn(next);
    const result = await setProMail(mail, next).catch(() => null);
    if (!result?.success) { setOn(!next); toast.error("Ce choix n'a pas été enregistré. Réessayez."); }
  };
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => void save()} className="flex w-full items-center justify-between gap-4 py-3.5 text-left">
      <span><span className="block text-[14.5px] font-semibold text-slate-900">{label}</span><span className="block text-[13.5px] text-slate-600">{hint}</span></span>
      <span className={cn("flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200", on ? "bg-[#3563e9]" : "bg-slate-300")}><span className={cn("h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ease-out", on && "translate-x-5")} /></span>
    </button>
  );
}
export function ProProfile() {
  const { pro: PRO, beneficiary, account, withdrawals, companyPending } = useProData();
  return (
    <ProPage title="Votre" accent="profil" wide={false}>
      <div className="space-y-3 sm:space-y-4">
        <div className={`${TILE} p-5 sm:p-6`}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[18px] font-bold tracking-[-0.02em] text-slate-900">Votre société</h2>{companyPending ? <span className="text-[13.5px] font-semibold text-amber-800">En cours de vérification</span> : <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-emerald-700"><BadgeCheck className="h-4 w-4" />Vérifiée</span>}</div>
          <FieldGrid><Field label="Nom" value={PRO.company} /><Field label="Métier" value={PRO.job} /><Field label="SIRET" value={PRO.siret} /><Field label="Adresse" value={PRO.address} /></FieldGrid>
        </div>
        <div className={`${TILE} p-5 sm:p-6`}>
          <h2 className="mb-5 text-[18px] font-bold tracking-[-0.02em] text-slate-900">Vous</h2>
          <FieldGrid><Field label="Prénom et nom" value={`${PRO.firstName} ${PRO.lastName}`} /><Field label="Téléphone" value={formatPhoneNumberIntl(PRO.phone) || PRO.phone} /><Field label="E-mail" value={PRO.email} /></FieldGrid>
        </div>
        <div className={`${TILE} p-5 sm:p-6`}>
          <h2 className="text-[18px] font-bold tracking-[-0.02em] text-slate-900">Compte bancaire</h2>
          <p className="mt-1.5 text-[14.5px] text-slate-700">{beneficiary ? `Compte se terminant par •••• ${account}` : withdrawals.some((w) => w.status === "demande") ? "En cours de vérification" : "Il vous sera demandé à votre premier retrait."}</p>
        </div>
        <div className={`${TILE} divide-y divide-slate-100 px-5 py-2 sm:px-6`}>
          <Toggle mail="activity" label="Inscriptions et baux signés" hint="Un e-mail à ces deux moments, pas à chaque étape" />
          <Toggle mail="stalled" label="Dossier qui n'avance plus" hint="Un seul e-mail, après 15 jours sans nouvelle" />
          <Toggle mail="monthly" label="Mon bilan du mois" hint="Le premier jour du mois, s'il s'est passé quelque chose" />
        </div>
        <p className="px-1 pt-2 text-center text-[13.5px] leading-relaxed text-slate-700">Vos propres biens, ceux de vos sociétés et de votre foyer ne donnent pas droit à une commission. <a href="/pro/conditions" target="_blank" rel="noopener" className="font-semibold text-[#3563e9] underline underline-offset-2">Conditions générales de l&apos;Espace Pro</a></p>
      </div>
    </ProPage>
  );
}
