"use client";

import { useStepBackGesture } from "@/hooks/use-step-back-gesture";
import { unwrapAction } from "@/lib/utils/action-error";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreatePropertyForm, CreatePropertyFormRef } from "./create-property-form";
import { BailPaymentStep } from "./bail-payment-step";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { RentGuide, useRentRules } from "@/components/rent/rent-rules-fields";
import type { RentRulesAssessment } from "@/lib/rent-rules";
import { EMPTY_RENT_RULES, type RentRulesFormValues } from "@/lib/utils/rent-draft";
import { createLease, createTenantFromEmail, saveBailDraft } from "@/lib/actions/leases";
import { startCommercialLeaseFromSpace } from "@/lib/actions/client-space";
import { computeBailEndDate, dateToIsoDay, formatDateFr } from "@/lib/utils/bail-duration";
import { BailType, BailStatus } from "@prisma/client";
import { toast } from "sonner";
import {
  ArrowLeft,
  ChevronRight,
  Home,
  Store,
  User,
  Building2,
  Plus,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { FeesSharedQuestion } from "@/components/leases/fees-shared-question";
import { FEES_SHARED_ERROR } from "@/lib/utils/notary-cost";
import { EFFECTIVE_DATE_MIN_YEAR, PAYMENT_DAY_INVALID, effectiveDateInPast, paymentDayInvalid } from "@/lib/bail/dates";
import { EffectiveDateNotice } from "@/components/shared/effective-date-notice";
import { EmailCheckHint } from "@/components/shared/email-check-hint";
// ─── Schema ──────────────────────────────────────────────────────────────────

const schema = z.object({
  propertyId: z.string().min(1, "Le bien est requis"),
  tenantId: z.string().optional().or(z.literal("")),
  bailType: z.nativeEnum(BailType),
  rentAmount: z.string().min(1, "Le loyer est requis"),
  monthlyCharges: z.string().min(1, "Les charges mensuelles sont requises"),
  securityDeposit: z.string().optional(),
  // Date de début et jour de paiement : demandés seulement quand un locataire est choisi (étape « Dates »,
  // après le locataire). Sans locataire, le bail se crée sans ces deux valeurs.
  effectiveDate: z.string().optional(),
  endDate: z.string().optional(),
  paymentDay: z.string().optional(),
  notaryFeesShared: z.enum(["yes", "no"]).optional(),
});

/** Avec un locataire, les deux valeurs sont exigées (le serveur refait ce contrôle). */
const tenantDateErrors = (values: { tenantId?: string; effectiveDate?: string; paymentDay?: string; savedPaymentDay?: number | null }) => {
  const errors: Partial<Record<"effectiveDate" | "paymentDay", string>> = {};
  if (!values.tenantId) return errors;
  if (!values.effectiveDate) errors.effectiveDate = "La date de début est requise";
  const day = parseInt(values.paymentDay || "", 10);
  if (!values.paymentDay) errors.paymentDay = "Le jour de paiement est requis";
  else if (paymentDayInvalid(values.paymentDay, values.savedPaymentDay)) errors.paymentDay = PAYMENT_DAY_INVALID;
  return errors;
};

type FormData = z.infer<typeof schema>;

const STEP_LABELS = ["Bien", "Locataire", "Bail", "Dates", "Paiement"];

const STEP_FIELDS: Record<number, (keyof FormData)[]> = {
  0: ["propertyId"],
  1: [], // tenantId est optionnel
  2: ["bailType", "rentAmount"],
  3: ["effectiveDate", "paymentDay"],
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface DraftBailData {
  id: string;
  bailType: string | null;
  rentAmount: number;
  monthlyCharges: number | null;
  securityDeposit: number | null;
  effectiveDate: string | null;
  endDate: string | null;
  paymentDay: number | null;
  notaryFeesShared?: boolean | null;
  propertyId: string;
  tenantId: string | null;
  /** Réponses du contrôle du loyer (relocation en zone tendue, complément de loyer). */
  rentRules?: RentRulesFormValues;
}

interface CreateBailPageClientProps {
  biens: Array<{
    id: string;
    label: string | null;
    fullAddress: string | null;
    /** Bail en cours sur ce bien : pourquoi un nouveau bail n'est pas encore possible. */
    blockedMessage?: string | null;
  }>;
  locataires: Array<{
    id: string;
    persons: Array<{
      firstName: string | null;
      lastName: string | null;
      email: string | null;
    }>;
    entreprise: { legalName: string; name: string } | null;
  }>;
  ownerId: string;
  initialPropertyId?: string;
  draftBail?: DraftBailData | null;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function CreateBailPageClient({
  biens,
  locataires,
  ownerId,
  initialPropertyId,
  draftBail,
}: CreateBailPageClientProps) {
  const router = useRouter();

  const getInitialStep = () => {
    if (!draftBail) return 0;
    if (!draftBail.tenantId) return 1;
    if (!draftBail.rentAmount || draftBail.rentAmount === 0) return 2;
    return 3;
  };

  const [step, setStep] = useState(getInitialStep);
  // Étape « Bail » : d'abord le loyer, puis les charges et le dépôt de garantie.
  const [bailPart, setBailPart] = useState<"rent" | "charges">("rent");
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  // Bail commercial : questionnaire dédié (formulaire propriétaire), sur un local existant ou nouveau.
  const [family, setFamily] = useState<"HABITATION" | "COMMERCIAL">("HABITATION");
  const [commercialPropertyId, setCommercialPropertyId] = useState<string>("new");
  const [isStartingCommercial, setIsStartingCommercial] = useState(false);
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(draftBail?.id ?? null);

  const [localBiens, setLocalBiens] = useState(biens);
  const [localLocataires, setLocalLocataires] = useState(locataires);

  const [isPropertyDrawerOpen, setIsPropertyDrawerOpen] = useState(false);
  const [isTenantDrawerOpen, setIsTenantDrawerOpen] = useState(false);
  const [newTenantEmail, setNewTenantEmail] = useState("");
  const [isCreatingTenant, setIsCreatingTenant] = useState(false);
  const [isPropertyFormLoading, setIsPropertyFormLoading] = useState(false);
  const [isPropertyFormUploading, setIsPropertyFormUploading] = useState(false);

  const [selectedProperty, setSelectedProperty] = useState<{
    id: string;
    surfaceM2: number | null;
    isMeuble: boolean;
    dpeClass: string | null;
  } | null>(null);
  // Contrôle du loyer : réponses, classe DPE saisie si le bien n'en a pas, dernier résultat.
  const [rentRules, setRentRules] = useState<RentRulesFormValues>(draftBail?.rentRules ?? EMPTY_RENT_RULES);
  const [dpeInput, setDpeInput] = useState("");
  const [showRentErrors, setShowRentErrors] = useState(false);
  const rentRulesResultRef = useRef<RentRulesAssessment | null>(null);
  // « Continuer » sur l'étape du loyer : passe d'abord d'une question à l'autre.
  const rentAdvanceRef = useRef<(() => boolean) | null>(null);

  const propertyFormRef = useRef<CreatePropertyFormRef>(null);

  // ─── Formulaire ────────────────────────────────────────────────────────────

  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
    trigger,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      propertyId:
        draftBail?.propertyId ||
        (initialPropertyId && !biens.find((b) => b.id === initialPropertyId)?.blockedMessage ? initialPropertyId : ""),
      tenantId: draftBail?.tenantId || "",
      bailType: (draftBail?.bailType as BailType) || BailType.BAIL_NU_3_ANS,
      rentAmount: draftBail?.rentAmount ? String(draftBail.rentAmount) : "",
      // Des charges saisies à 0 restent 0 ; null = étape jamais remplie.
      monthlyCharges: draftBail?.monthlyCharges != null ? String(draftBail.monthlyCharges) : "",
      securityDeposit: draftBail?.securityDeposit != null ? String(draftBail.securityDeposit) : "0",
      effectiveDate: draftBail?.effectiveDate || "",
      endDate: draftBail?.endDate || "",
      paymentDay: draftBail?.paymentDay ? String(draftBail.paymentDay) : "",
      notaryFeesShared: draftBail?.notaryFeesShared == null ? undefined : draftBail.notaryFeesShared ? "yes" : "no",
    },
  });

  const propertyId = watch("propertyId");
  const tenantId = watch("tenantId");
  const bailType = watch("bailType");
  const rentAmount = watch("rentAmount");
  const securityDeposit = watch("securityDeposit");
  const effectiveDate = watch("effectiveDate");

  // Calcul auto de la date de fin en fonction du type de bail et de la date de début
  const computedEndDate = useMemo(
    () => computeBailEndDate(effectiveDate || null, bailType || null),
    [effectiveDate, bailType]
  );
  useEffect(() => {
    if (computedEndDate) {
      setValue("endDate", dateToIsoDay(computedEndDate), { shouldDirty: true });
    } else if (watch("endDate")) {
      setValue("endDate", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computedEndDate]);

  const canMeuble = Boolean(selectedProperty?.isMeuble);
  const isMeubleBailType =
    bailType === BailType.BAIL_MEUBLE_1_ANS || bailType === BailType.BAIL_MEUBLE_9_MOIS;
  const rentAmountNum = parseFloat(rentAmount || "0") || 0;
  const securityDepositNum = parseFloat(securityDeposit || "0") || 0;
  const maxSecurityDeposit = isMeubleBailType ? rentAmountNum * 2 : rentAmountNum;
  const isSecurityDepositExceeded = securityDepositNum > maxSecurityDeposit && rentAmountNum > 0;

  // Surface du bien pour la validation loyer + détection meublé
  useEffect(() => {
    if (!propertyId) {
      setSelectedProperty(null);
      return;
    }
    fetch(`/api/properties/${propertyId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) {
          const isMeuble = Boolean(
            data.hasLiterie &&
              data.hasRideaux &&
              data.hasPlaquesCuisson &&
              data.hasFour &&
              data.hasRefrigerateur &&
              data.hasCongelateur &&
              data.hasVaisselle &&
              data.hasUstensilesCuisine &&
              data.hasTable &&
              data.hasSieges &&
              data.hasEtageresRangement &&
              data.hasLuminaires &&
              data.hasMaterielEntretien
          );
          setSelectedProperty({
            id: propertyId,
            surfaceM2: data.surfaceM2 ? Number(data.surfaceM2) : null,
            isMeuble,
            dpeClass: data.dpeClass ?? null,
          });
          // Si le bien n'est pas meublé et que le type sélectionné est meublé, repasser sur nu 3 ans
          const currentBailType = watch("bailType");
          const isMeubleBailType =
            currentBailType === BailType.BAIL_MEUBLE_1_ANS ||
            currentBailType === BailType.BAIL_MEUBLE_9_MOIS;
          if (!isMeuble && isMeubleBailType) {
            setValue("bailType", BailType.BAIL_NU_3_ANS);
          }
        }
      })
      .catch(() => setSelectedProperty({ id: propertyId, surfaceM2: null, isMeuble: false, dpeClass: null }));
  }, [propertyId]);

  // Classe DPE : celle du bien, sinon celle saisie dans le contrôle du loyer.
  const dpeClass = selectedProperty?.dpeClass || dpeInput || null;
  // Le loyer : parcours guidé dans les communes qui encadrent les loyers, sinon un simple champ.
  const rentCheck = useRentRules({
    enabled: step === 2 && bailPart === "rent" && !!propertyId,
    propertyId,
    rentAmount,
    bailType,
    bailFamily: "HABITATION",
    dpeClass,
    onDpeChange: selectedProperty?.dpeClass ? undefined : setDpeInput,
    values: rentRules,
    onChange: (patch) => setRentRules((prev) => ({ ...prev, ...patch })),
    onResult: (result) => {
      rentRulesResultRef.current = result;
    },
    showErrors: showRentErrors,
    advanceRef: rentAdvanceRef,
    onApplyRent: (value) => setValue("rentAmount", String(value), { shouldDirty: true, shouldValidate: true }),
    onRentChange: (value) => setValue("rentAmount", value, { shouldDirty: true, shouldValidate: !!errors.rentAmount }),
    rentError: errors.rentAmount?.message,
  });

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleBack = useCallback(() => {
    if (step === 2 && bailPart === "charges") {
      setBailPart("rent");
    } else if (step === 4 && !watch("tenantId")) {
      // Sans locataire, l'étape « Dates » n'existe pas : retour aux charges.
      setStep(2);
    } else if (step > 0) {
      setStep((s) => s - 1);
    } else {
      router.back();
    }
  }, [step, router, bailPart, watch]);

  // Geste « retour » du téléphone : recule d'une étape comme la flèche (M9, validé le 17/11/2026)
  useStepBackGesture(`${step}:${bailPart}`, step > 0 || bailPart === "charges", handleBack);

  const startCommercial = async () => {
    setIsStartingCommercial(true);
    try {
      const result = await startCommercialLeaseFromSpace({ propertyId: commercialPropertyId === "new" ? null : commercialPropertyId });
      if (!result.success) {
        toast.error(result.error);
        setIsStartingCommercial(false);
        return;
      }
      if (result.resumed) {
        toast.info("Un formulaire est déjà en cours : vous le reprenez là où vous l'avez laissé.");
      }
      router.push(result.url);
    } catch {
      toast.error("Le questionnaire n'a pas pu s'ouvrir. Réessayez.");
      setIsStartingCommercial(false);
    }
  };

  const handleNext = useCallback(async () => {
    // Étape « Le loyer » : tant qu'une question est ouverte, « Continuer » y répond.
    if (step === 2 && bailPart === "rent" && rentAdvanceRef.current?.()) return;
    const fields = STEP_FIELDS[step];
    if (fields) {
      const valid = await trigger(fields);
      if (!valid) return;
    }
    if (step === 2 && bailPart === "charges") {
      const valid = await trigger(["monthlyCharges"]);
      if (!valid) return;
    }
    if (step === 2 && bailPart === "charges" && isSecurityDepositExceeded) {
      toast.error(
        `Le dépôt de garantie ne peut pas dépasser ${isMeubleBailType ? "2" : "1"} mois de loyer.`
      );
      return;
    }
    if (step === 2 && bailPart === "charges" && !watch("notaryFeesShared")) {
      setError("notaryFeesShared", { type: "manual", message: FEES_SHARED_ERROR });
      return;
    }
    // Sans locataire, l'étape « Dates » n'est pas demandée : on passe au paiement, sans date ni jour de paiement.
    if (step === 2 && bailPart === "charges" && !watch("tenantId")) {
      setValue("effectiveDate", "");
      setValue("endDate", "");
      setValue("paymentDay", "");
      handleSubmit((data) => {
        setPendingFormData(data);
        setStep(4);
      })();
      return;
    }
    // Loyer : plafond de l'arrêté et relocation en zone tendue, contrôlés côté serveur avant le paiement.
    if (step === 2 && bailPart === "rent") {
      const check = rentRulesResultRef.current;
      if (!check) {
        toast.info("Vérification du loyer en cours, réessayez dans un instant.");
        return;
      }
      if (check.ownerBlocking) {
        setShowRentErrors(true);
        toast.error("Le loyer ne peut pas être retenu en l'état", {
          description:
            check.relocation.status === "missing"
              ? "Répondez aux questions sur le loyer."
              : check.supplement.needed && check.supplement.dpeUnknown
                ? "Indiquez la classe énergétique du logement."
                : check.supplement.needed && !check.supplement.forbidden && check.relocation.status !== "over"
                  ? "Décrivez les atouts du logement ou baissez le loyer."
                  : "Le loyer dépasse le maximum autorisé : baissez-le.",
        });
        return;
      }
      setBailPart("charges");
      return;
    }
    if (step === 3) {
      // Locataire choisi : date de début et jour de paiement exigés avant le paiement.
      const dateErrors = tenantDateErrors({ tenantId: watch("tenantId"), effectiveDate: watch("effectiveDate"), paymentDay: watch("paymentDay"), savedPaymentDay: draftBail?.paymentDay ?? null });
      for (const [field, message] of Object.entries(dateErrors)) setError(field as "effectiveDate" | "paymentDay", { type: "manual", message });
      if (Object.keys(dateErrors).length > 0) return;
      handleSubmit((data) => {
        setPendingFormData(data);
        setStep(4);
      })();
      return;
    }
    setStep((s) => s + 1);
  }, [step, bailPart, trigger, handleSubmit, isSecurityDepositExceeded, isMeubleBailType, watch, setValue, setError]);

  const handleSaveDraft = useCallback(async () => {
    const currentPropertyId = watch("propertyId");
    if (!currentPropertyId) {
      toast.error("Sélectionnez d'abord un bien");
      return;
    }
    try {
      setIsSavingDraft(true);
      const result = await saveBailDraft({
        propertyId: currentPropertyId,
        draftBailId: currentDraftId ?? undefined,
        tenantId: watch("tenantId") || undefined,
        bailType: watch("bailType") || undefined,
        rentAmount: watch("rentAmount") || undefined,
        monthlyCharges: watch("monthlyCharges") || undefined,
        securityDeposit: watch("securityDeposit") || undefined,
        effectiveDate: watch("effectiveDate") || undefined,
        endDate: watch("endDate") || undefined,
        paymentDay: watch("paymentDay") || undefined,
        notaryFeesShared: watch("notaryFeesShared") || undefined,
        rentRules,
        dpeClass: selectedProperty?.dpeClass ? undefined : dpeInput || undefined,
      });
      setCurrentDraftId(result.bailId);
      toast.success("Brouillon sauvegardé");
    } catch (error: any) {
      toast.error("Erreur", { description: error.message });
    } finally {
      setIsSavingDraft(false);
    }
  }, [currentDraftId, watch, rentRules, dpeInput, selectedProperty]);

  const handlePaymentSuccess = useCallback(
    async (paymentIntentId: string) => {
      if (!pendingFormData) return;
      try {
        setIsSubmitting(true);
        const bail = await unwrapAction(createLease(
          {
            ...pendingFormData,
            securityDeposit: pendingFormData.securityDeposit || "0",
            leaseType: "HABITATION",
            status: BailStatus.DRAFT,
            rentRules,
            dpeClass: selectedProperty?.dpeClass ? undefined : dpeInput || undefined,
          },
          paymentIntentId,
          currentDraftId ?? undefined
        ));
        toast.success("Bail créé avec succès");
        router.push("/client/proprietaire/demandes");
      } catch (error: any) {
        toast.error("Erreur lors de la création du bail", {
          description: error.message || "Veuillez réessayer",
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [pendingFormData, router, currentDraftId, rentRules, dpeInput, selectedProperty]
  );

  const getLocataireName = (loc: (typeof locataires)[0]) => {
    if (loc.entreprise)
      return loc.entreprise.legalName || loc.entreprise.name;
    if (loc.persons.length > 0) {
      const p = loc.persons[0];
      return (
        `${p.firstName || ""} ${p.lastName || ""}`.trim() || p.email || "Locataire"
      );
    }
    return "Locataire";
  };

  const handlePropertyCreated = (newProp: any) => {
    setLocalBiens((prev) => [
      ...prev,
      { id: newProp.id, label: newProp.label, fullAddress: newProp.fullAddress, blockedMessage: null },
    ]);
    setValue("propertyId", newProp.id);
    setIsPropertyDrawerOpen(false);
    toast.success("Bien créé avec succès");
  };

  const handleCreateTenant = async () => {
    if (!newTenantEmail.includes("@")) {
      toast.error("Email invalide");
      return;
    }
    try {
      setIsCreatingTenant(true);
      const tenant = await createTenantFromEmail({ email: newTenantEmail });
      setLocalLocataires((prev) => [...prev, tenant]);
      setValue("tenantId", tenant.id);
      toast.success("Locataire créé avec succès");
      setNewTenantEmail("");
      setIsTenantDrawerOpen(false);
    } catch (error: any) {
      toast.error("Erreur", { description: error.message });
    } finally {
      setIsCreatingTenant(false);
    }
  };

  // ─── Contenu par étape ─────────────────────────────────────────────────────

  const renderStep = () => {
    switch (step) {
      case 0:
        return (
          <div className="space-y-4">
            {/* Un brouillon est toujours un bail d'habitation : pas de choix à la reprise. */}
            {!draftBail && (
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type de bail">
                {([
                  { value: "HABITATION", label: "Logement", hint: "Bail d'habitation", icon: Home },
                  { value: "COMMERCIAL", label: "Local commercial", hint: "Bail commercial", icon: Store },
                ] as const).map((option) => {
                  const Icon = option.icon;
                  const selected = family === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setFamily(option.value)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border-2 p-3 text-left transition-all",
                        selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/30 hover:bg-muted/40"
                      )}
                    >
                      <Icon className={cn("h-4 w-4 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{option.label}</span>
                        <span className="block text-xs text-muted-foreground">{option.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {family === "COMMERCIAL" ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xl font-semibold">Quel local ?</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Le bail commercial se prépare avec un questionnaire dédié : activité, loyer hors taxes, charges,
                    travaux. Vos informations déjà connues sont reprises.
                  </p>
                </div>
                <div className="space-y-2.5">
                  {[{ id: "new", label: "Un nouveau local", fullAddress: "Vous le décrirez dans le questionnaire", blockedMessage: null as string | null | undefined }, ...localBiens].map((bien) => {
                    const selected = commercialPropertyId === bien.id;
                    return (
                      <button
                        key={bien.id}
                        type="button"
                        disabled={!!bien.blockedMessage}
                        aria-disabled={!!bien.blockedMessage}
                        onClick={() => !bien.blockedMessage && setCommercialPropertyId(bien.id)}
                        className={cn(
                          "w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                          bien.blockedMessage
                            ? "cursor-not-allowed border-border bg-muted/30 opacity-70"
                            : selected
                              ? "border-primary bg-primary/5"
                              : "border-border hover:border-primary/30 hover:bg-muted/40"
                        )}
                      >
                        <div className={cn("mt-0.5 p-2 rounded-lg shrink-0", selected ? "bg-primary/10" : "bg-muted")}>
                          {bien.id === "new" ? (
                            <Plus className={cn("h-4 w-4", selected ? "text-primary" : "text-muted-foreground")} />
                          ) : (
                            <Store className={cn("h-4 w-4", selected ? "text-primary" : "text-muted-foreground")} />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{bien.label || "Bien sans libellé"}</p>
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">{bien.fullAddress || "Adresse non renseignée"}</p>
                          {bien.blockedMessage && <p className="mt-1.5 text-xs font-medium text-amber-700">{bien.blockedMessage}</p>}
                        </div>
                        {selected && <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
          <div className="space-y-4">
            <div>
              <p className="text-xl font-semibold">Quel bien ?</p>
              <p className="text-sm text-muted-foreground mt-1">
                Sélectionnez le bien concerné par ce bail
              </p>
            </div>
            <div className="space-y-2.5">
              {localBiens.map((bien) => (
                <button
                  key={bien.id}
                  type="button"
                  disabled={!!bien.blockedMessage}
                  aria-disabled={!!bien.blockedMessage}
                  onClick={() => {
                    if (bien.blockedMessage) return;
                    setValue("propertyId", bien.id);
                    trigger("propertyId");
                  }}
                  className={cn(
                    "w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                    bien.blockedMessage
                      ? "cursor-not-allowed border-border bg-muted/30 opacity-70"
                      : propertyId === bien.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/30 hover:bg-muted/40"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 p-2 rounded-lg shrink-0",
                      propertyId === bien.id ? "bg-primary/10" : "bg-muted"
                    )}
                  >
                    <Home
                      className={cn(
                        "h-4 w-4",
                        propertyId === bien.id ? "text-primary" : "text-muted-foreground"
                      )}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">
                      {bien.label || "Bien sans libellé"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      {bien.fullAddress || "Adresse non renseignée"}
                    </p>
                    {bien.blockedMessage && (
                      <p className="mt-1.5 text-xs font-medium text-amber-700">{bien.blockedMessage}</p>
                    )}
                  </div>
                  {propertyId === bien.id && (
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  )}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsPropertyDrawerOpen(true)}
                className="w-full flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-border hover:border-primary/30 text-muted-foreground hover:text-foreground transition-all"
              >
                <div className="p-2 rounded-lg bg-muted shrink-0">
                  <Plus className="h-4 w-4" />
                </div>
                <span className="text-sm font-medium">Ajouter un nouveau bien</span>
              </button>
            </div>
            {errors.propertyId && (
              <p className="text-sm text-destructive">{errors.propertyId.message}</p>
            )}
          </div>
            )}
          </div>
        );

      case 1:
        return (
          <div className="space-y-4">
            <div>
              <p className="text-xl font-semibold">Quel locataire ?</p>
              <p className="text-sm text-muted-foreground mt-1">
                Sélectionnez le locataire pour ce bail, ou passez cette étape si vous ne l'avez pas encore trouvé.
              </p>
            </div>
            <div className="space-y-2.5">
              {localLocataires.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    setValue("tenantId", loc.id);
                    trigger("tenantId");
                  }}
                  className={cn(
                    "w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                    tenantId === loc.id
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/30 hover:bg-muted/40"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 p-2 rounded-lg shrink-0",
                      tenantId === loc.id ? "bg-primary/10" : "bg-muted"
                    )}
                  >
                    {loc.entreprise ? (
                      <Building2
                        className={cn(
                          "h-4 w-4",
                          tenantId === loc.id ? "text-primary" : "text-muted-foreground"
                        )}
                      />
                    ) : (
                      <User
                        className={cn(
                          "h-4 w-4",
                          tenantId === loc.id ? "text-primary" : "text-muted-foreground"
                        )}
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{getLocataireName(loc)}</p>
                    {loc.persons[0]?.email && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {loc.persons[0].email}
                      </p>
                    )}
                  </div>
                  {tenantId === loc.id && (
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  )}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsTenantDrawerOpen(true)}
                className="w-full flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-border hover:border-primary/30 text-muted-foreground hover:text-foreground transition-all"
              >
                <div className="p-2 rounded-lg bg-muted shrink-0">
                  <Plus className="h-4 w-4" />
                </div>
                <span className="text-sm font-medium">Ajouter un nouveau locataire</span>
              </button>
            </div>
            <button
                type="button"
                onClick={() => { setValue("tenantId", ""); setStep((s) => s + 1); }}
                className="w-full flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-border hover:border-muted-foreground/40 text-muted-foreground hover:text-foreground transition-all"
              >
                <div className="p-2 rounded-lg bg-muted shrink-0">
                  <ChevronRight className="h-4 w-4" />
                </div>
                <div className="text-left">
                  <span className="text-sm font-medium block">Passer cette étape</span>
                  <span className="text-xs opacity-70">Vous pourrez ajouter le locataire plus tard</span>
                </div>
              </button>
          </div>
        );

      case 2:
        return (
          bailPart === "charges" ? (
          <div className="space-y-5">
            <div>
              <p className="text-xl font-semibold">Charges et dépôt de garantie</p>
              <p className="text-sm text-muted-foreground mt-1">
                Les charges mensuelles et le dépôt de garantie demandé au locataire.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Charges mensuelles (€) *</Label>
              <Input
                type="number"
                placeholder="50"
                inputMode="decimal"
                className="w-full h-11"
                {...register("monthlyCharges")}
              />
              {errors.monthlyCharges && (
                <p className="text-sm text-destructive">{errors.monthlyCharges.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Dépôt de garantie (€)</Label>
              <Input
                type="number"
                placeholder="800"
                inputMode="decimal"
                className="w-full h-11"
                {...register("securityDeposit")}
              />
              {rentAmountNum > 0 && (
                <>
                  <p
                    className={`text-xs ${
                      isSecurityDepositExceeded
                        ? "text-destructive font-medium"
                        : "text-muted-foreground"
                    }`}
                  >
                    Maximum : {maxSecurityDeposit.toLocaleString("fr-FR")} €
                    {" "}({isMeubleBailType ? "2" : "1"} mois de loyer hors charges)
                  </p>
                  {isSecurityDepositExceeded && (
                    <p className="text-sm text-destructive">
                      Le dépôt ne peut pas dépasser {isMeubleBailType ? "2" : "1"} mois de loyer.
                    </p>
                  )}
                </>
              )}
            </div>

            <FeesSharedQuestion
              value={watch("notaryFeesShared")}
              rentAmount={rentAmountNum}
              error={errors.notaryFeesShared?.message}
              onChange={(value) => {
                setValue("notaryFeesShared", value, { shouldDirty: true });
                clearErrors("notaryFeesShared");
              }}
            />
          </div>
          ) : (
          <div className="space-y-5">
            <div>
              <p className="text-xl font-semibold">Le loyer</p>
              <p className="text-sm text-muted-foreground mt-1">
                Nous vous accompagnons pour fixer le bon loyer pour votre logement.
              </p>
            </div>


            <div className="space-y-2">
              <Label>Type de bail *</Label>
              <Select
                value={bailType}
                onValueChange={(v) => setValue("bailType", v as BailType)}
              >
                <SelectTrigger className="w-full h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={BailType.BAIL_NU_3_ANS}>Bail nu 3 ans</SelectItem>
                  <SelectItem value={BailType.BAIL_NU_6_ANS}>Bail nu 6 ans</SelectItem>
                  <SelectItem value={BailType.BAIL_MEUBLE_1_ANS} disabled={!canMeuble}>
                    Bail meublé 1 an
                  </SelectItem>
                  <SelectItem value={BailType.BAIL_MEUBLE_9_MOIS} disabled={!canMeuble}>
                    Bail meublé 9 mois
                  </SelectItem>
                </SelectContent>
              </Select>
              {!canMeuble && propertyId && (
                <p className="text-xs text-muted-foreground">
                  Location meublée indisponible — le bien ne possède pas tous les équipements obligatoires.
                </p>
              )}
            </div>

            {propertyId ? (
              <RentGuide rules={rentCheck} />
            ) : (
              <div className="space-y-2">
                <Label>Loyer mensuel hors charges (€) *</Label>
                <Input type="number" placeholder="800" inputMode="decimal" className="w-full h-11" {...register("rentAmount")} />
                {errors.rentAmount && <p className="text-sm text-destructive">{errors.rentAmount.message}</p>}
              </div>
            )}
          </div>
          )
        );

      case 3:
        return (
          <div className="space-y-5">
            <div>
              <p className="text-xl font-semibold">Dates du bail</p>
              <p className="text-sm text-muted-foreground mt-1">
                Avec un locataire, indiquez la date de début du bail et le jour de paiement du loyer.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="effectiveDate">Date de début *</Label>
              <Controller
                name="effectiveDate"
                control={control}
                render={({ field }) => (
                  <DateInput
                    id="effectiveDate"
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    fromYear={EFFECTIVE_DATE_MIN_YEAR}
                    className="h-11"
                    aria-invalid={!!errors.effectiveDate}
                  />
                )}
              />
              {errors.effectiveDate && (
                <p className="text-sm text-destructive">{errors.effectiveDate.message}</p>
              )}
              <EffectiveDateNotice value={effectiveDate} endDate={computedEndDate} />
              {computedEndDate && !effectiveDateInPast(computedEndDate) && (
                <p className="text-sm text-muted-foreground">
                  Le bail se terminera le{" "}
                  <span className="font-medium text-slate-900">{formatDateFr(computedEndDate)}</span>
                  .
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Jour de paiement du loyer *</Label>
              <Input
                type="number"
                min="1"
                max={draftBail?.paymentDay && draftBail.paymentDay > 28 ? 31 : 28}
                placeholder="5"
                inputMode="numeric"
                className="w-full h-11"
                {...register("paymentDay")}
              />
              {errors.paymentDay && (
                <p className="text-sm text-destructive">{errors.paymentDay.message}</p>
              )}
            </div>
          </div>
        );

      case 4: {
        return (
          <BailPaymentStep
            onPaymentSuccess={handlePaymentSuccess}
            isSubmitting={isSubmitting}
            rentAmount={parseFloat(rentAmount || "0") || 0}
          />
        );
      }
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <div className="relative h-full bg-background flex flex-col overflow-hidden">
        {/* Overlay de soumission */}
        {isSubmitting && (
          <div className="absolute inset-0 z-50 bg-background/95 flex items-center justify-center">
            <LoadingScreen
              variant="inline"
              message="Création du bail en cours..."
              description="Veuillez patienter"
              className="justify-center"
            />
          </div>
        )}

        {/* Header */}
        <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b">
          <button
            type="button"
            onClick={handleBack}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm leading-tight">Nouveau bail</p>
            <p className="text-xs text-muted-foreground">
              {step === 2 ? (bailPart === "rent" ? "Le loyer" : "Charges & dépôt") : STEP_LABELS[step]} · Étape {!tenantId && step === 4 ? 4 : step + 1}/{tenantId ? STEP_LABELS.length : STEP_LABELS.length - 1}
            </p>
          </div>
          {step > 0 && step < 4 && (
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSubmitting || isSavingDraft}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 px-2 py-1 rounded-md hover:bg-muted"
            >
              {isSavingDraft ? "Sauvegarde..." : "Sauvegarder"}
            </button>
          )}
        </div>

        {/* Barre de progression */}
        <div className="shrink-0 h-0.5 bg-muted">
          <div
            className="h-full bg-primary transition-all duration-300 ease-out"
            style={{ width: `${((!tenantId && step === 4 ? 4 : step + 1) / (tenantId ? STEP_LABELS.length : STEP_LABELS.length - 1)) * 100}%` }}
          />
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-6">
          {renderStep()}
        </div>

        {/* Footer — toujours visible au-dessus du clavier */}
        {step < 4 && (
          <div
            className="shrink-0 border-t bg-background px-4 py-3"
            style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
          >
            {step === 0 && family === "COMMERCIAL" ? (
              <Button onClick={startCommercial} disabled={isStartingCommercial} className="w-full h-12 text-base">
                {isStartingCommercial && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Ouvrir le questionnaire du bail commercial
                {!isStartingCommercial && <ChevronRight className="ml-2 h-4 w-4" />}
              </Button>
            ) : (
              <Button
                onClick={handleNext}
                disabled={isSubmitting}
                className="w-full h-12 text-base"
              >
                {step === 3 ? "Continuer vers le paiement" : "Continuer"}
                {step < 3 && <ChevronRight className="ml-2 h-4 w-4" />}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Dialog : ajouter un bien */}
      <Dialog open={isPropertyDrawerOpen} onOpenChange={(open) => { if (!isPropertyFormLoading && !isPropertyFormUploading) setIsPropertyDrawerOpen(open); }}>
        <DialogContent className="max-h-[90vh] flex flex-col gap-0 p-0 sm:max-w-lg overflow-hidden" showCloseButton={!isPropertyFormLoading && !isPropertyFormUploading}>
          {/* Loader overlay */}
          {(isPropertyFormLoading || isPropertyFormUploading) && (
            <div className="absolute inset-0 z-10 bg-background/90 flex flex-col items-center justify-center gap-3 rounded-lg">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium text-muted-foreground">
                {isPropertyFormUploading ? "Upload des fichiers en cours..." : "Création du bien en cours..."}
              </p>
            </div>
          )}
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              Créer un nouveau bien
            </DialogTitle>
            <DialogDescription>
              Remplissez les informations du bien immobilier
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4">
            <CreatePropertyForm
              ref={propertyFormRef}
              ownerId={ownerId}
              onPropertyCreated={handlePropertyCreated}
              hideActions={true}
              onLoadingChange={setIsPropertyFormLoading}
              onUploadingChange={setIsPropertyFormUploading}
            />
          </div>
          <DialogFooter className="px-6 py-4 border-t shrink-0 flex-col sm:flex-col gap-2">
            <Button
              onClick={() => propertyFormRef.current?.submit()}
              disabled={isPropertyFormLoading || isPropertyFormUploading}
              className="w-full"
            >
              {isPropertyFormUploading ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Upload en cours...</>
              ) : isPropertyFormLoading ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Création...</>
              ) : (
                <><CheckCircle2 className="mr-2 h-4 w-4" />Créer le bien</>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => setIsPropertyDrawerOpen(false)}
              disabled={isPropertyFormLoading || isPropertyFormUploading}
              className="w-full"
            >
              Annuler
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog : ajouter un locataire */}
      <Dialog open={isTenantDrawerOpen} onOpenChange={setIsTenantDrawerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Ajouter un locataire
            </DialogTitle>
            <DialogDescription>
              Entrez l'email pour créer un nouveau locataire
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Email *</Label>
            <Input
              type="email"
              placeholder="locataire@example.com"
              value={newTenantEmail}
              onChange={(e) => setNewTenantEmail(e.target.value)}
              disabled={isCreatingTenant}
              inputMode="email"
              autoComplete="email"
              className="h-11"
            />
            <EmailCheckHint value={newTenantEmail} onFix={(v: string) => setNewTenantEmail(v)} />
            <p className="text-xs text-muted-foreground">
              Un lien d'invitation sera envoyé une fois le bail créé.
            </p>
          </div>
          <DialogFooter className="flex-col sm:flex-col gap-2">
            <Button
              onClick={handleCreateTenant}
              disabled={isCreatingTenant || !newTenantEmail}
              className="w-full"
            >
              {isCreatingTenant ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Création...</>
              ) : (
                <><Plus className="mr-2 h-4 w-4" />Créer le locataire</>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setIsTenantDrawerOpen(false);
                setNewTenantEmail("");
              }}
              disabled={isCreatingTenant}
              className="w-full"
            >
              Annuler
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
