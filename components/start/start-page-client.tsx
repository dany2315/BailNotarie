"use client";

import * as React from "react";
import { useEffect, useState, startTransition } from "react";
import { OwnerEmailInputForm } from "@/components/start/owner-email-input-form";
import { AlreadyClientState } from "@/components/start/already-client-state";
import { OtpVerificationForm } from "@/components/start/otp-verification-form";
import { useRouter } from "next/navigation";
import { LpNav } from "@/components/lp/lp-nav";
import { Footer } from "@/components/footer";
import { AuroraBackdrop, NoiseOverlay } from "@/components/lp/ui/lp-primitives";
import { StartHeading } from "@/components/start/start-aside";
import { trackLinkOpen } from "@/lib/actions/affiliation-pro";
import { takeStartHandoff, type StartHandoff } from "@/lib/start-handoff";

type Step = "email-input" | "otp-verification";

/** Professionnel dont le lien a été suivi (/r/<code>). */
type RecommendingPro = { company: string; code: string; token: string | null; via: string };
const initialsOf = (name: string) => name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

export function StartPageClient({ pro }: { pro?: RecommendingPro } = {}) {
  const recommendedBy = pro?.company;
  // Compté ici, dans le navigateur : les robots qui préparent l'aperçu d'un lien n'exécutent pas la page.
  const counted = React.useRef(false);
  useEffect(() => {
    if (!pro || counted.current) return;
    counted.current = true;
    void trackLinkOpen({ code: pro.code, token: pro.token, via: pro.via }).catch(() => {});
  }, [pro]);
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<Step>("email-input");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | undefined>(undefined);
  const [isExistingClient, setIsExistingClient] = useState(false);
  const [initialError, setInitialError] = useState<Extract<StartHandoff, { step: "error" }> | null>(null);
  /* L'adresse vient de l'accueil : le parcours qui reste ne compte que le code
     et le dossier, et le repère d'avancement doit compter comme le visiteur. */
  const [fromHome, setFromHome] = useState(false);
  // Bail choisi sur l'accueil (?bail=commercial ou ?bail=habitation)
  const [bailFamily, setBailFamily] = useState<"HABITATION" | "COMMERCIAL" | undefined>(undefined);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("bail");
    if (value === "commercial") setBailFamily("COMMERCIAL");
    else if (value === "habitation") setBailFamily("HABITATION");
  }, []);

  /* Relais de l'accueil : quand l'adresse y a déjà été saisie, le code est
     parti et il ne reste que la vérification. La lecture se fait avant la
     première peinture, sinon l'écran de l'e-mail apparaîtrait un instant
     avant d'être remplacé. */
  const useBeforePaint = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;
  useBeforePaint(() => {
    const handoff = takeStartHandoff();
    if (!handoff) return;

    if (handoff.step === "otp") {
      setEmail(handoff.email);
      setToken(handoff.token);
      setIsExistingClient(handoff.isExistingClient);
      setFromHome(true);
      setCurrentStep("otp-verification");
      return;
    }

    setEmail(handoff.email);
    setInitialError(handoff);
  }, []);

  // Callback quand l'OTP a été envoyé avec succès
  const handleOtpSent = (
    sentEmail: string,
    sentToken: string | undefined,
    existingClient: boolean
  ) => {
    setEmail(sentEmail);
    setToken(sentToken);
    setIsExistingClient(existingClient);
    setCurrentStep("otp-verification");
  };

  // Callback après vérification OTP réussie
  const handleOtpSuccess = async (existingClient: boolean) => {
    startTransition(() => {
      if (existingClient) {
        // Client existant → espace client propriétaire
        window.location.href = "/client/proprietaire";
      } else {
        // Nouvelle adresse : la fiche n'existe qu'à partir d'ici, une fois le code saisi.
        const params = new URLSearchParams();
        if (bailFamily) params.set("bail", bailFamily === "COMMERCIAL" ? "commercial" : "habitation");
        if (pro) {
          params.set("pro", pro.code);
          if (pro.token) params.set("cle", pro.token);
          params.set("c", pro.via);
        }
        const query = params.toString();
        router.push(`/commencer/ouvrir${query ? `?${query}` : ""}`);
      }
    });
  };

  // Retour à l'étape email
  const handleBack = () => {
    setCurrentStep("email-input");
    setEmail("");
    setToken(undefined);
    setIsExistingClient(false);
    setInitialError(null);
    // Revenir en arrière remet le parcours complet : l'adresse est à ressaisir.
    setFromHome(false);
  };

  const step = currentStep === "email-input" ? "email" : "otp";

  return (
    /* `lp-root` apporte les jetons du design de l'accueil — couleurs, ombres,
       respect du mouvement réduit — au reste de l'arbre. */
    <div className="lp-root flex min-h-screen flex-col bg-white">
      {/* Sans réserve : la scène commence en haut de l'écran, la barre flotte
          dessus et dégage sa hauteur par le `pt-` ci-dessous — comme sur les
          autres pages du site. */}
      <LpNav overlay />

      <main className="lp-scene relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-b from-white via-[#f7f9ff] to-[#eef3ff] px-5 pb-16 pt-[calc(var(--lp-nav-h,76px)+2rem)] sm:pb-20 sm:pt-[calc(var(--lp-nav-h,76px)+3rem)]">
        <div aria-hidden className="lp-mesh absolute inset-0" />
        <div aria-hidden className="lp-grid absolute inset-0" />
        <AuroraBackdrop />
        <NoiseOverlay />

        {/* Une seule colonne, centrée : on arrive ici décidé, le champ doit
            être la seule chose à regarder. */}
        <div className="relative z-10 w-full max-w-[30rem]">
          {recommendedBy && (
            <div className="lp-enter-up mb-6 flex items-center gap-3 rounded-2xl border border-[#4373f5]/15 bg-white/80 p-3 pr-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur">
              <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5b85f7] to-[#3563e9] text-[14px] font-semibold text-white">
                {initialsOf(recommendedBy)}
              </span>
              <p className="min-w-0 text-[14.5px] leading-snug text-slate-700 [overflow-wrap:anywhere]">
                <strong className="font-semibold text-slate-900">{recommendedBy}</strong> vous recommande BailNotarie pour votre bail
              </p>
            </div>
          )}
          <StartHeading step={step} bailFamily={bailFamily} />

          <div className="mt-7 sm:mt-8">
            {currentStep === "email-input" && initialError && (
              <AlreadyClientState
                message={initialError.message}
                redirectTo={initialError.redirectTo}
                redirectLabel={initialError.redirectLabel || "Contactez-nous"}
                onBack={handleBack}
              />
            )}
            {currentStep === "email-input" && !initialError && (
              <OwnerEmailInputForm onOtpSent={handleOtpSent} initialEmail={email} bailFamily={bailFamily} />
            )}
            {currentStep === "otp-verification" && (
              <OtpVerificationForm
                email={email}
                token={token}
                isExistingClient={isExistingClient}
                onSuccess={handleOtpSuccess}
                onBack={handleBack}
                stepIndex={fromHome ? 1 : 2}
                stepTotal={fromHome ? 2 : 3}
              />
            )}
          </div>
          {recommendedBy && step === "email" && (
            <p className="mt-6 text-center text-[13px] leading-relaxed text-slate-500">
              Vous payez le prix habituel. {recommendedBy} voit seulement votre nom, votre e-mail et l&apos;étape de votre dossier.
            </p>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default StartPageClient;
