"use client";

import { LpNav } from "@/components/lp/lp-nav";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, Euro, Home, Store, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatDossierFee } from "@/lib/utils/dossier-fee";
import {
  NOTARY_FIXED_FEES,
  computeBailNotaryCost,
  formatBailCurrency,
  notaryRentPart,
} from "@/lib/utils/notary-cost";

const SIMULATOR_HIGHLIGHTS = [
  {
    title: "Moitié du loyer",
    description: "La moitié du loyer mensuel hors charges.",
  },
  {
    title: `${NOTARY_FIXED_FEES} € de frais`,
    description: "Frais de formalités et de vérification notariale, procurations comprises pour signer à distance.",
  },
  {
    title: "Même prix pour tous",
    description: "Quel que soit le nombre de personnes au bail, pour un bail sans garant.",
  },
];

const SIMULATOR_FAQS = [
  {
    question: "Quel est le prix d'un bail notarié ?",
    answer: `Pour un bail d'habitation sans garant : la moitié du loyer mensuel hors charges + ${NOTARY_FIXED_FEES} €, tout compris. Pour un loyer de 1 000 €, le bail coûte ${formatBailCurrency(computeBailNotaryCost(1000))}.`,
  },
  {
    question: "Le prix change-t-il selon le nombre de personnes ?",
    answer:
      "Non. Il est le même pour un ou plusieurs propriétaires et locataires : les procurations pour signer à distance sont comprises. Il vaut pour un bail sans garant.",
  },
  {
    question: "Et pour un bail commercial ?",
    answer:
      "Le tarif réglementé des notaires ne couvre que le bail d'habitation. Pour un bail commercial, les honoraires sont libres : le notaire les fixe selon le dossier et les communique avant la signature. Les frais de dossier BailNotarie sont de 59,90 € TTC.",
  },
  {
    question: "Peut-on partager les frais avec le locataire ?",
    answer:
      "Oui, par moitié. Vous le choisissez dans le formulaire du propriétaire, et le notaire en est informé. Les frais de dossier BailNotarie (39,90 € TTC) sont à part.",
  },
];

type Usage = "HABITATION" | "COMMERCIAL";

/** Logement ou local commercial : le second n'a pas de barème réglementé. */
function UsageToggle({ usage, onChange }: { usage: Usage; onChange: (usage: Usage) => void }) {
  const options = [
    { value: "HABITATION" as const, label: "Logement", hint: "Bail d'habitation", icon: Home },
    { value: "COMMERCIAL" as const, label: "Local commercial", hint: "Bail commercial", icon: Store },
  ];
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type de bail">
      {options.map((option) => {
        const Icon = option.icon;
        const selected = usage === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border-2 p-3 text-left transition-colors",
              selected ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:border-blue-200 hover:bg-slate-50",
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0", selected ? "text-blue-600" : "text-slate-400")} />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900">{option.label}</span>
              <span className="block text-xs text-slate-500">{option.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Bail commercial : honoraires libres, donc pas de montant. */
function CommercialNotice() {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-slate-900 p-4 text-white sm:p-5">
        <p className="text-xs uppercase tracking-wide text-blue-100">Honoraires du notaire</p>
        <p className="mt-1 text-xl font-bold sm:text-2xl">Fixés par l&apos;étude notariale</p>
      </div>
      <p className="text-sm text-slate-700">
        Le tarif réglementé des notaires ne couvre que le bail d&apos;habitation. Pour un bail commercial, les honoraires
        sont libres : le notaire les fixe selon le dossier et vous les communique avant la signature.
      </p>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs text-slate-500">Frais de dossier BailNotarie (bail commercial)</p>
        <p className="mt-1 text-xl font-bold text-slate-900">{formatDossierFee("COMMERCIAL")} TTC</p>
        <p className="mt-1 text-xs text-slate-500">Payés à la fin du formulaire, remboursés si le dossier n&apos;aboutit pas.</p>
      </div>
    </div>
  );
}

const RENT_INVALID = "Indiquez un loyer supérieur à 0 €.";

export function PriceSimulatorPage() {
  const [rent, setRent] = useState(950);
  const [usage, setUsage] = useState<Usage>("HABITATION");
  const isCommercial = usage === "COMMERCIAL";
  // Un loyer nul ou négatif ne donne pas de prix : on l'indique au lieu d'afficher un montant faux.
  const rentInvalid = !(rent > 0);
  const money = (value: number) => (rentInvalid ? "—" : formatBailCurrency(value));
  const total = computeBailNotaryCost(rent);

  return (
    <main className="min-h-screen bg-gradient-to-b from-blue-50/70 via-white to-white">
      {/* Dans le conteneur qui porte le fond, pour qu'il remonte derrière la
          barre flottante au lieu de laisser voir celui du document. */}
      <LpNav />
      <section className="py-10 md:py-16">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <nav aria-label="Fil d'Ariane" className="mb-6 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Link href="/" className="transition-colors hover:text-blue-700">
              Accueil
            </Link>
            <span>/</span>
            <span className="text-slate-700">Simulateur de prix</span>
          </nav>

          <div className="mb-8 text-center md:mb-10">
            <Badge className="border-blue-200 bg-blue-100 text-blue-700">Prix tout compris</Badge>
            <h1 className="mt-4 text-3xl font-bold text-slate-900 sm:text-4xl md:text-5xl">
              Simulateur de prix du bail notarié d&apos;habitation
            </h1>
            <p className="mx-auto mt-4 max-w-3xl text-sm text-slate-600 sm:text-base md:text-lg">
              La <strong>moitié du loyer hors charges</strong> + <strong>{NOTARY_FIXED_FEES} €</strong>, tout compris.
              Le même prix quel que soit le nombre de personnes, pour un bail sans garant.
            </p>
          </div>

          <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
            <Card className="border-blue-100 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg text-slate-900 sm:text-xl">
                  <Calculator className="h-5 w-5 text-blue-600" /> Votre bail
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 sm:space-y-5">
                <UsageToggle usage={usage} onChange={setUsage} />
                {isCommercial ? (
                  <p className="text-sm text-slate-600">
                    Pas de calcul pour un local commercial : les honoraires du notaire ne suivent pas de barème.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="rent">Loyer mensuel hors charges (€)</Label>
                    <Input
                      id="rent"
                      type="number"
                      min={0}
                      inputMode="decimal"
                      value={rent || ""}
                      onChange={(e) => setRent(Number(e.target.value) || 0)}
                      aria-invalid={rentInvalid}
                      className="h-11 text-base"
                    />
                    {rentInvalid && <p className="text-sm text-destructive">{RENT_INVALID}</p>}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-blue-100 bg-white shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg text-slate-900 sm:text-xl">
                  <Euro className="h-5 w-5 text-blue-600" /> Prix du notaire
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {isCommercial ? (
                  <CommercialNotice />
                ) : (
                  <>
                    <div className="rounded-2xl bg-slate-900 p-4 text-white sm:p-5">
                      <p className="text-xs uppercase tracking-wide text-blue-100">Tout compris, sans garant</p>
                      <p className="mt-1 text-3xl font-bold tabular-nums sm:text-4xl">{money(total)}</p>
                    </div>
                    <dl className="divide-y divide-slate-200 text-sm">
                      <div className="flex justify-between gap-4 pb-3">
                        <dt className="text-slate-600">Moitié du loyer hors charges</dt>
                        <dd className="font-semibold tabular-nums text-slate-900">{money(notaryRentPart(rent))}</dd>
                      </div>
                      <div className="flex justify-between gap-4 pt-3">
                        <dt className="text-slate-600">Frais de formalités et de vérification notariale, procurations comprises</dt>
                        <dd className="whitespace-nowrap font-semibold tabular-nums text-slate-900">{money(NOTARY_FIXED_FEES)}</dd>
                      </div>
                    </dl>
                    <p className="flex items-start gap-2 text-sm text-slate-600">
                      <Users className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                      Partagé avec le locataire : {money(total / 2)} chacun.
                    </p>
                  </>
                )}

                <Button asChild className="h-11 w-full">
                  <Link href="/commencer">
                    Constituer mon dossier
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>

          <section className="mt-10 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <Card className="border-blue-100 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-xl text-slate-900">Comment est calculé le prix d&apos;un bail notarié ?</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5 text-sm text-slate-700 sm:text-base">
                <div className="grid gap-3 sm:grid-cols-3">
                  {SIMULATOR_HIGHLIGHTS.map((item) => (
                    <div key={item.title} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-2 text-sm text-slate-600">{item.description}</p>
                    </div>
                  ))}
                </div>

                <p>
                  Les frais de dossier BailNotarie ({formatDossierFee("HABITATION")} TTC) ne sont pas dans ce calcul : ils se
                  règlent à la fin du formulaire et sont remboursés si le dossier n&apos;aboutit pas.
                </p>
              </CardContent>
            </Card>

            <Card className="border-blue-100 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-xl text-slate-900">Aller plus loin</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-slate-700 sm:text-base">
                <p>
                  Si vous voulez aller au-delà de la simulation, vous pouvez consulter le détail
                  du coût d&apos;un bail notarié puis lancer directement la constitution du dossier.
                </p>

                <div className="space-y-3">
                  <Link
                    href="/blog/cout-dun-bail-de-location-notarie-tarifs-partage-des-frais-et-exemples-concrets"
                    className="block rounded-xl border border-slate-200 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50"
                  >
                    <p className="font-semibold text-slate-900">Voir le détail du prix d&apos;un bail notarié</p>
                    <p className="mt-1 text-sm text-slate-600">Tarifs, partage des frais et exemples concrets.</p>
                  </Link>

                  <Link
                    href="/blog/les-etapes-pour-etablir-un-bail-notarie-guide-complet"
                    className="block rounded-xl border border-slate-200 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50"
                  >
                    <p className="font-semibold text-slate-900">Comprendre les étapes du bail notarié</p>
                    <p className="mt-1 text-sm text-slate-600">Liste des pièces, vérification du dossier et signature.</p>
                  </Link>
                </div>

                <Button asChild className="h-11 w-full">
                  <Link href="/commencer">
                    Constituer mon dossier
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </section>

          <section className="mt-6">
            <div className="mb-6 text-center">
              <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                Questions fréquentes sur le coût du bail notarié
              </h2>
              <p className="mx-auto mt-3 max-w-3xl text-sm text-slate-600 sm:text-base">
                Réponses rapides aux questions les plus courantes sur le prix, le coût et le tarif du bail notarié.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {SIMULATOR_FAQS.map((faq) => (
                <Card key={faq.question} className="border-blue-100 shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base leading-6 text-slate-900">{faq.question}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-slate-600">{faq.answer}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
