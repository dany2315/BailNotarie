"use client";

import * as React from "react";
import { ArrowLeft, Check, FileSignature, Landmark, Loader2, Lock, Paperclip, Wallet } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, Pill, PrimaryAction } from "@/components/client-v2/owner-ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useProData } from "@/lib/affiliation/pro-store";
import { MAX_FILES_BYTES, MIN_WITHDRAWAL, formatIban, isValidIban, type MoneyStatus } from "@/lib/affiliation/types";
import { ProPage, TILE } from "./pro-page";
import { BalanceCard } from "./balance-card";
import { CopyButton, ProSheet, euro } from "./pro-ui";

const INVOICE = "DS Sync (BailNotarie), SAS\n58 rue de Monceau, 75008 Paris\nSIREN 999 929 623";

function FileField({ label, hint, value, onPick }: { label: string; hint: string; value: File | null; onPick: (file: File) => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <div>
      <p className="text-[14px] font-semibold text-slate-800">{label}</p>
      <input ref={input} type="file" accept="application/pdf,.pdf" aria-label={label} tabIndex={-1} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) onPick(file); e.target.value = ""; }} />
      <button type="button" onClick={() => input.current?.click()} className={cn("mt-1.5 flex min-h-14 w-full items-center gap-3 rounded-xl border px-4 text-left text-[14px] transition-colors", value ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-950" : "border-dashed border-slate-300 bg-white text-slate-700 hover:border-[#4373f5]/50 hover:bg-[#f7f9ff]")}>
        {value ? <Check className="h-4 w-4 shrink-0 text-emerald-700" strokeWidth={3} /> : <Paperclip className="h-4 w-4 shrink-0 text-slate-500" />}
        <span className="min-w-0 [overflow-wrap:anywhere]">{value ? value.name : "Choisir un fichier PDF"}</span>
      </button>
      <p className="mt-1.5 text-[13px] text-slate-600">{hint}</p>
    </div>
  );
}

/** Où en est l'argent d'un bail, dit avec des mots différents de ceux d'un retrait. */
const GAIN_STATE: Record<MoneyStatus, string> = { a_venir: "À venir", disponible: "Dans votre solde", a_verifier: "En vérification", demande: "Retrait en cours", verse: "Retiré", annule: "Annulé" };

function MoneyHeading({ title, hint, total }: { title: string; hint: string; total?: string }) {
  return (
    <div className="flex items-end justify-between gap-3 px-1 pb-1">
      <div><h2 className="text-[21px] font-bold tracking-[-0.025em] text-slate-900">{title}</h2><p className="text-[14px] leading-snug text-slate-700">{hint}</p></div>
      {total && <p className="shrink-0 text-[21px] font-bold tabular-nums tracking-[-0.025em] text-emerald-700">{total}</p>}
    </div>
  );
}

export function ProMoney() {
  const data = useProData();
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const [invoice, setInvoice] = React.useState<File | null>(null);
  const [iban, setIban] = React.useState("");
  const [rib, setRib] = React.useState<File | null>(null);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState("");
  const router = useRouter();
  const needsBank = !data.beneficiary;
  const bankReady = !needsBank || (isValidIban(iban) && rib);

  const start = () => { setStep(0); setInvoice(null); setIban(""); setRib(null); setError(""); setOpen(true); };
  const send = async () => {
    if (!invoice || sending) return;
    if (invoice.size + (needsBank ? rib?.size ?? 0 : 0) > MAX_FILES_BYTES) return setError("Vos fichiers sont trop lourds : 4 Mo au maximum en tout.");
    setSending(true);
    setError("");
    const form = new FormData();
    form.set("amount", String(data.balance));
    form.set("invoice", invoice);
    if (needsBank) { form.set("iban", iban); if (rib) form.set("rib", rib); }
    const result = await fetch("/api/pro/retrait", { method: "POST", body: form }).then(async (r) => ({ ok: r.ok, error: (await r.json().catch(() => null))?.error as string | undefined })).catch(() => ({ ok: false, error: undefined }));
    setSending(false);
    if (!result.ok) return setError(result.error ?? "Votre demande n'a pas pu être envoyée. Réessayez dans un instant.");
    setOpen(false);
    router.refresh();
    toast.success("Demande envoyée", { description: "Vous recevrez un e-mail dès que le virement est parti." });
  };
  const rows = [...data.leases].filter((l) => l.money !== "a_venir");
  const gained = rows.filter((l) => l.money !== "annule" && l.money !== "a_verifier").reduce((sum, l) => sum + l.amount, 0);
  const total = needsBank ? 2 : 1;
  const due = data.leases.filter((l) => l.money === "disponible");
  const housing = due.filter((l) => l.kind === "habitation").length;
  const count = (n: number, one: string, many: string) => (n ? `${n} ${n > 1 ? many : one}` : "");
  const motive = `Commissions d'apport d'affaires, ${[count(housing, "bail d'habitation signé", "baux d'habitation signés"), count(due.length - housing, "bail commercial signé", "baux commerciaux signés")].filter(Boolean).join(" et ")}`;

  return (
    <ProPage title="Retraits et" accent="gains" subtitle="Dès 30 €, avec une facture de votre société.">
      <>
        <BalanceCard onWithdraw={start} />

        <section className="mt-8 space-y-2.5" aria-label="Vos retraits">
          <MoneyHeading title="Vos retraits" hint="L'argent envoyé sur votre compte bancaire" />
          {data.withdrawals.length > 0 ? data.withdrawals.map((w, index) => (
            <div key={w.id} role="status" className={cn(TILE, "p-4 sm:p-5")}>
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#3563e9] text-white"><Landmark className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900">Virement</p>
                  <p className="text-[13px] text-slate-600">{w.status === "verse" ? `Compte •••• ${w.account}, ${w.date}` : w.status === "refuse" ? `Refusé le ${w.date}` : `Demandé le ${w.date}`}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={cn("text-[17px] font-semibold tabular-nums text-slate-900", w.status === "refuse" && "text-slate-500 line-through")}>{euro(w.amount)}</span>
                  <Pill tone={w.status === "verse" ? "emerald" : w.status === "refuse" ? "slate" : "amber"} className="text-[12px]">{w.status === "verse" ? "Versé" : w.status === "refuse" ? "Refusé" : "En cours"}</Pill>
                </div>
              </div>
              {w.status !== "verse" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="min-w-0 flex-1 text-[14px] leading-snug text-slate-700">{w.status === "demande" ? "Nous vérifions votre facture, puis nous faisons le virement." : `${w.reason} L'argent est revenu dans votre solde.`}</p>
                  {w.status === "refuse" && index === 0 && !data.suspended && data.balance >= MIN_WITHDRAWAL && <PrimaryAction className="h-11 max-sm:w-full" onClick={start}>Refaire la demande</PrimaryAction>}
                </div>
              )}
            </div>
          )) : (
            <div className="rounded-[20px] border border-dashed border-[#4373f5]/35 bg-white/50 px-5 py-6 text-center text-[14.5px] text-slate-700">Aucun retrait pour l&apos;instant.</div>
          )}
        </section>

        <section className="mt-9 space-y-2.5" aria-label="Vos gains">
          <MoneyHeading title="Vos gains" hint="Ce que chaque bail signé vous rapporte" total={rows.length > 0 ? `+${euro(gained)}` : undefined} />
          {rows.length === 0 ? (
            <div className={TILE}><EmptyState icon={Wallet} title="Pas encore de gain" description="Chaque bail signé ajoute une ligne ici." /></div>
          ) : (
            <ul className={cn(TILE, "divide-y divide-slate-100 overflow-hidden")}>
              {rows.map((lease) => (
                <li key={lease.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><FileSignature className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-semibold leading-snug text-slate-900">{lease.owner}</span>
                    <span className="block text-[13px] text-slate-600">{lease.kind === "habitation" ? "Habitation" : "Commercial"}, {lease.date}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className={cn("text-[17px] font-semibold tabular-nums", lease.money === "annule" ? "text-slate-500 line-through" : "text-emerald-700")}>+{euro(lease.amount)}</span>
                    <span className="text-[12.5px] text-slate-600">{GAIN_STATE[lease.money]}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <ProSheet open={open} onOpenChange={setOpen} title={`Retirer ${euro(data.balance)}`} description={`Étape ${step + 1} sur ${total}`}>
          {step === 0 ? (
            <div className="space-y-5">
              <div>
                <p className="text-[14px] font-semibold text-slate-800">À écrire sur votre facture</p>
                <div className="mt-1.5 flex items-start justify-between gap-3 rounded-xl bg-slate-100 p-3.5">
                  <p className="whitespace-pre-line text-[14px] leading-relaxed text-slate-800">{INVOICE}{"\n\n"}<strong>Motif</strong>{"\n"}{motive}{"\n\n"}<strong>Montant : {euro(data.balance)}</strong></p>
                  <CopyButton text={`${INVOICE}\n\nMotif : ${motive}\nMontant : ${euro(data.balance)}`} done="Informations copiées" className="h-11 px-3" />
                </div>
              </div>
              <FileField label="Votre facture" hint="Ne mettez pas votre IBAN dessus." value={invoice} onPick={(file) => { setInvoice(file); setError(""); }} />
              {error && <p role="alert" className="text-[14px] font-medium text-red-700">{error}</p>}
              <PrimaryAction disabled={!invoice || sending} className="h-12 w-full text-[15px]" onClick={() => (needsBank ? setStep(1) : void send())}>{sending && <Loader2 className="h-4 w-4 animate-spin" />}{needsBank ? "Continuer" : `Demander ${euro(data.balance)}`}</PrimaryAction>
            </div>
          ) : (
            <div className="lp-swap space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="iban" className="text-[14px] font-semibold text-slate-800">IBAN de votre société</Label>
                <Input id="iban" value={iban} onChange={(e) => { setIban(e.target.value.toUpperCase()); setError(""); }} onBlur={() => { setIban(formatIban(iban)); if (iban && !isValidIban(iban)) setError("Cet IBAN n'est pas correct. Vérifiez-le."); }} autoComplete="off" placeholder="FR76" className="h-12 rounded-xl border-slate-200 font-mono text-[16px]" />
              </div>
              <FileField label="Votre RIB" hint={`Il doit être au nom de ${data.pro.company}.`} value={rib} onPick={(file) => { setRib(file); setError(""); }} />
              <p className="flex gap-2.5 rounded-xl bg-slate-100 p-3.5 text-[13.5px] leading-snug text-slate-700"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />Demandé une seule fois. Après votre premier virement, nous effaçons le RIB et gardons seulement les 4 derniers chiffres.</p>
              {error && <p role="alert" className="text-[14px] font-medium text-red-700">{error}</p>}
              <PrimaryAction disabled={!bankReady || sending} className="h-12 w-full text-[15px]" onClick={() => void send()}>{sending && <Loader2 className="h-4 w-4 animate-spin" />}Demander {euro(data.balance)}</PrimaryAction>
              <button type="button" onClick={() => setStep(0)} className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-slate-600"><ArrowLeft className="h-4 w-4" />Revenir à la facture</button>
            </div>
          )}
        </ProSheet>
      </>
    </ProPage>
  );
}
