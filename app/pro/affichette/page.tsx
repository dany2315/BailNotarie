import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { PrintButton } from "@/components/pro/print-button";
import { Qr } from "@/components/pro/qr";
import { proUrl } from "@/lib/affiliation/format";
import { getCurrentAffiliate } from "@/lib/affiliation/session";

export const metadata = { title: "Affichette", robots: { index: false } };

export const dynamic = "force-dynamic";

export default async function PosterPage() {
  const pro = await getCurrentAffiliate();
  if (!pro) redirect("/client/login");
  return (
    <div className="min-h-screen bg-slate-200 px-4 pb-24 pt-5 print:bg-white print:p-0">
      <style>{"@page { size: A4; margin: 0 } @media print { .poster { width: 210mm !important; height: 296mm; max-width: none !important; box-shadow: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact } }"}</style>
      <div className="mx-auto mb-5 flex max-w-[620px] items-center justify-between print:hidden">
        <Link href="/pro/espace" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-slate-800"><ArrowLeft className="h-4 w-4" />Espace Pro</Link>
        <PrintButton />
      </div>
      <article className="poster mx-auto flex aspect-[210/297] w-full max-w-[620px] flex-col justify-between bg-[#2f5ce0] p-[7%] text-white shadow-2xl">
        <Image src="/logoLarge.png" alt="BailNotarie" width={320} height={180} className="h-auto w-[34%] brightness-0 invert" />
        <h1 className="text-[clamp(2.2rem,10.5vw,4.6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">Propriétaire, protégez votre location.</h1>
        <div className="flex items-end justify-between gap-[6%]">
          <div className="text-[clamp(0.85rem,2.9vw,1.2rem)] leading-snug">
            <p className="font-semibold">Votre bail notarié en ligne, en une semaine.</p>
            <p className="mt-2 text-white/90">Scannez pour ouvrir votre dossier.</p>
            <p className="mt-[14%] text-white/90">Recommandé par<br /><strong className="font-semibold text-white">{pro.company}</strong></p>
          </div>
          <Qr value={`${proUrl(pro.code)}?c=affichette`} label="QR code vers votre lien" className="w-[38%] shrink-0 rounded-2xl bg-white p-[3%]" />
        </div>
      </article>
    </div>
  );
}
