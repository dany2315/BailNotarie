"use client";

import { BirthCertificateUpload } from "@/components/intakes/birth-certificate-upload";
import { TenantFeesNotice } from "@/components/leases/tenant-fees-notice";
import { useStepBackGesture } from "@/hooks/use-step-back-gesture";
import { unwrapAction } from "@/lib/utils/action-error";
import React from "react";
import { useForm, Controller, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRef, useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { submitIntake, savePartialIntake, getIntakeLinkByToken, getIntakeDocuments } from "@/lib/actions/intakes";
import { DocumentUploaded } from "./document-uploaded";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { tenantFormSchema } from "@/lib/zod/client";
import { formatDate, formatCurrency, formatSurface } from "@/lib/utils/formatters";
import { FamilyStatus, MatrimonialRegime, ClientType, DocumentKind, BailType } from "@prisma/client";
import { FileUpload } from "@/components/ui/file-upload";
import { ArrowLeftIcon, Loader2, Building2, User2, MapPin, Calendar, Euro, Home, Info, Check, CheckCircle2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { NationalitySelect } from "@/components/ui/nationality-select";
import { getMaritalDocumentKind } from "@/lib/utils/required-fields";
import {
  isDocumentProvided,
  missingDocuments,
  tenantDocumentRequirements,
  tenantFieldIssues,
  type DocumentRequirement,
} from "@/lib/rules/dossier-rules";
import { MATRIMONIAL_REGIME_LABELS } from "@/lib/utils/person-labels";
import { RENT_PERIODICITY_LABELS } from "@/lib/utils/commercial-terms";
import { PhoneInput } from "@/components/ui/phone-input";
import { CompanyRegistryLookup } from "@/components/intakes/company-registry-lookup";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DateInput, formatDateToLocalString } from "@/components/ui/date-picker";
import useIsMobile from "@/hooks/useIsMobile";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertCircle, Trash2 } from "lucide-react";
import { FAMILY_STATUS_LABELS } from "@/lib/utils/person-labels";
import { getPropertyTypeLabel } from "@/lib/utils/property-labels";
import { getPropertyLegalStatusLabel } from "@/lib/utils/legaleStatus-label";
import { getBailFamilyLabel } from "@/lib/utils/bails-labels";
import { commercialPaymentText, commercialVatText } from "@/lib/utils/commercial-terms";
import { getBailTypeLabel } from "@/lib/utils/bails-labels";

type TenantFormData = z.infer<typeof tenantFormSchema>;

/** Messages des erreurs de validation, à plat (champs imbriqués et listes compris). */
function collectErrorMessages(errors: any, out: string[] = []): string[] {
  if (!errors || typeof errors !== "object") return out;
  if (typeof errors.message === "string" && errors.message) out.push(errors.message);
  for (const [key, value] of Object.entries(errors)) {
    if (key === "message" || key === "ref" || key === "type") continue;
    collectErrorMessages(value, out);
  }
  return [...new Set(out)];
}

type PersonForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  fullAddress: string;
  profession: string;
  nationality: string;
  familyStatus?: FamilyStatus;
  matrimonialRegime?: MatrimonialRegime;
  birthPlace: string;
  birthDate: Date | undefined;
  documents: RawDocumentMeta[];
};

type EntrepriseForm = {
  legalName: string;
  registration: string;
  name: string;
  email: string;
  phone: string;
  fullAddress: string;
  nationality: string;
  // Bail commercial : représentant légal et immatriculation (yes | no)
  representativeName?: string;
  representativeRole?: string;
  isRegistered?: "" | "yes" | "no";
  // Société confirmée par le client au registre (recherche SIREN/SIRET)
  registryConfirmed?: boolean;
  documents: RawDocumentMeta[];
};

type RawDocumentMeta = {
  kind: DocumentKind;
  fileKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  label?: string;
};

type FormWithPersons = TenantFormData & { 
  persons: PersonForm[];
  entreprise?: EntrepriseForm;
  clientDocuments?: RawDocumentMeta[];
};

const emptyPerson: PersonForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  fullAddress: "",
  profession: "",
  nationality: "",
  familyStatus: undefined,
  matrimonialRegime: undefined,
  birthPlace: "",
  birthDate: undefined,
  documents: [],
};

const toDateValue = (value?: string | Date | null) => {
  if (!value) return undefined;
  if (typeof value === "string") {
    return value.includes("T") ? value.split("T")[0] : value;
  }
  return value.toISOString().split("T")[0];
};

const buildDefaultValues = (intakeLink: any): FormWithPersons => {
  const client = intakeLink.client;

  const mapToPersonForm = (p: any): PersonForm => ({
    firstName: p.firstName || "",
    lastName: p.lastName || "",
    email: p.email || "",
    phone: p.phone || "",
    fullAddress: p.fullAddress || "",
    profession: p.profession || "",
    nationality: p.nationality || "",
    familyStatus: p.familyStatus || undefined,
    matrimonialRegime: p.matrimonialRegime || undefined,
    birthPlace: p.birthPlace || "",
    birthDate: p.birthDate
      ? p.birthDate instanceof Date
        ? p.birthDate
        : new Date(p.birthDate)
      : undefined,
    documents: (p.documents || []).map((doc: any) => ({
      kind: doc.kind,
      fileKey: doc.fileKey,
      fileName: doc.label || doc.fileKey,
      mimeType: doc.mimeType || "",
      size: doc.size || 0,
      label: doc.label,
    })),
  });

  const clientType: ClientType | "" =
    (client?.type as ClientType | "") || "";

  const primaryPerson = client?.persons?.[0];
  const entreprise = client?.entreprise;

  // Mail / téléphone "racine" : depuis la base de données
  const rootEmail =
    (entreprise?.email as string | undefined) ??
    (primaryPerson?.email as string | undefined) ??
    "";

  const rootPhone =
    (entreprise?.phone as string | undefined) ??
    (primaryPerson?.phone as string | undefined) ??
    "";

  const clientDocuments = (client?.documents || []).map((doc: any) => ({
    kind: doc.kind,
    fileKey: doc.fileKey,
    fileName: doc.label || doc.fileKey,
    mimeType: doc.mimeType || "",
    size: doc.size || 0,
    label: doc.label,
  }));

  // ---------- 1) CAS ENTREPRISE (PERSONNE_MORALE) ----------
  if (clientType === ClientType.PERSONNE_MORALE && entreprise) {
    const entrepriseForm: EntrepriseForm = {
      legalName: entreprise.legalName ?? "",
      registration: entreprise.registration ?? "",
      name: entreprise.name ?? entreprise.legalName ?? "",
      email: rootEmail,
      phone: rootPhone,
      fullAddress: entreprise.fullAddress ?? "",
      nationality: entreprise.nationality ?? "",
      representativeName: entreprise.representativeName ?? "",
      representativeRole: entreprise.representativeRole ?? "",
      isRegistered: entreprise.isRegistered === true ? "yes" : entreprise.isRegistered === false ? "no" : "",
      registryConfirmed: entreprise.registryConfirmedByClient === true,
      documents: (entreprise.documents || []).map((doc: any) => ({
        kind: doc.kind,
        fileKey: doc.fileKey,
        fileName: doc.label || doc.fileKey,
        mimeType: doc.mimeType || "",
        size: doc.size || 0,
        label: doc.label,
      })),
    };

    return {
      clientId: intakeLink.clientId,
      type: clientType,
      email: rootEmail,
      phone: rootPhone,
      persons: [],
      entreprise: entrepriseForm,
      clientDocuments,
    } as FormWithPersons;
  }

  // ---------- 2) CAS PERSONNE_PHYSIQUE ou type vide ----------
  const allPersons = client?.persons || [];
  const persons = allPersons.length > 0
    ? allPersons.map(mapToPersonForm)
    : [{ ...emptyPerson, email: rootEmail, phone: rootPhone }];

  // Forcer la personne principale à suivre le mail / téléphone racine
  if (persons.length > 0) {
    persons[0] = {
      ...persons[0],
      email: rootEmail,
      phone: rootPhone,
    };
  }

  return {
    clientId: intakeLink.clientId,
    type: (clientType || ClientType.PERSONNE_PHYSIQUE) as ClientType,
    email: rootEmail,
    phone: rootPhone,
    persons: persons as any,
    entreprise: undefined,
    clientDocuments,
  } as FormWithPersons;
};

const STEPS = [
  { id: "overview", title: "Récapitulatif" },
  { id: "clientType", title: "Type de client" },
  { id: "clientInfo", title: "Informations client" },
  { id: "documents", title: "Pièces jointes" },
];

type StepId = (typeof STEPS)[number]["id"];

export function TenantIntakeForm({ intakeLink: initialIntakeLink }: { intakeLink: any }) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isFileUploading, setIsFileUploading] = useState(false);
  const hasMountedCurrentStepRef = useRef(false);
  const [submissionProgress, setSubmissionProgress] = useState({
    step: 0,
    totalSteps: 4,
    currentStepName: "",
  });
  const isMobile = useIsMobile(); 
  
  // États pour stocker les données qui peuvent être rafraîchies après l'upload
  const [intakeLink, setIntakeLink] = useState(initialIntakeLink);

  useEffect(() => {
    if (!hasMountedCurrentStepRef.current) {
      hasMountedCurrentStepRef.current = true;
      return;
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentStep]);

  // Uploads en cours, toutes zones confondues. Un compteur et non un booléen :
  // plusieurs zones peuvent envoyer en même temps, et la fin du premier envoi
  // ne doit pas réactiver « Continuer » tant qu'un autre tourne encore.
  const activeUploadsRef = useRef(0);
  const handleUploadStateChange = (isUploading: boolean) => {
    activeUploadsRef.current = Math.max(0, activeUploadsRef.current + (isUploading ? 1 : -1));
    setIsFileUploading(activeUploadsRef.current > 0);
  };
  
  // Recalculer client quand intakeLink change
  const client = useMemo(() => intakeLink.client, [intakeLink]);
  
  const defaultValues = useMemo(
    () => buildDefaultValues(intakeLink),
    [intakeLink]
  );

  const [clientType, setClientType] = useState<ClientType | "">(
    defaultValues.type || ClientType.PERSONNE_PHYSIQUE
  );

  // Adresse de l'invitation (saisie par le propriétaire) : c'est l'adresse de connexion du locataire. Connue à
  // l'ouverture, elle est préremplie et grisée partout (personne principale, et e-mail de la société s'il
  // choisit « Entreprise »). Le verrou se décide ici, une fois : jamais sur la valeur en cours de frappe.
  const [lockedEmail] = useState<string>(() => ((defaultValues as any).email || "").trim());
  const [lockedPhone] = useState<string>(() => ((defaultValues as any).phone || "").trim());

  // On garde une photo des dernières valeurs sauvegardées
  const lastSavedValues = useRef<FormWithPersons>(defaultValues);

  const [openAccordionValue, setOpenAccordionValue] = useState<string>(`person-0`);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [personToDeleteIndex, setPersonToDeleteIndex] = useState<number | null>(null);
  // Sous-étape interne dans le step clientInfo : index de la personne en cours d'édition
  const [clientInfoPersonIdx, setClientInfoPersonIdx] = useState(0);

  // Refs pour les fichiers
  const kbisRef = useRef<HTMLInputElement>(null);
  const statutesRef = useRef<HTMLInputElement>(null);
  const contratDeMariageRef = useRef<HTMLInputElement>(null);
  const contratDePacsRef = useRef<HTMLInputElement>(null);

  // Refs dynamiques pour les documents de chaque personne
  const personDocumentRefs = useRef<Record<number, { idIdentity: React.RefObject<HTMLInputElement | null> }>>({});

  // États pour les fichiers sélectionnés
  const [kbisFile, setKbisFile] = useState<File | null>(null);
  const [statutesFile, setStatutesFile] = useState<File | null>(null);
  const [idIdentityFile, setIdIdentityFile] = useState<File | null>(null);
  const [contratDeMariageFile, setContratDeMariageFile] = useState<File | null>(null);
  const [contratDePacsFile, setContratDePacsFile] = useState<File | null>(null);

  // États dynamiques pour les documents de chaque personne
  const [personDocumentFiles, setPersonDocumentFiles] = useState<Record<number, { idIdentity: File | null }>>({});

  const form = useForm<FormWithPersons>({
    resolver: zodResolver(tenantFormSchema) as any,
    defaultValues,
  });

  const { control, trigger, getValues, setValue, watch } = form;
  const { fields: personFields, append: appendPerson, remove: removePerson } = useFieldArray({
    control,
    name: "persons",
  });

  const personsWatch = watch("persons");
  const entrepriseWatch = watch("entreprise");
  const typeWatch = watch("type");

  // Synchroniser persons avec les champs racine (PERSONNE_PHYSIQUE)
  useEffect(() => {
    if (typeWatch !== ClientType.PERSONNE_PHYSIQUE) return;
    
    if (!personsWatch || personsWatch.length === 0) return;
    const primary = personsWatch[0];

    const set = (field: keyof FormWithPersons, value: any) =>
      setValue(field, value as any, { shouldDirty: false, shouldValidate: false });
    
    set("email", primary.email || "");
    set("phone", primary.phone || "");
  }, [personsWatch, typeWatch, setValue]);

  // Synchroniser entreprise avec les champs racine (PERSONNE_MORALE)
  useEffect(() => {
    if (typeWatch !== ClientType.PERSONNE_MORALE) return;
    if (!entrepriseWatch) return;

    const set = (field: keyof FormWithPersons, value: any) =>
      setValue(field, value as any, { shouldDirty: false, shouldValidate: false });

    set("email", entrepriseWatch.email || "");
    set("phone", entrepriseWatch.phone || "");
  }, [entrepriseWatch, typeWatch, setValue]);

  // Fonction pour supprimer une personne
  const handleRemovePerson = async (index: number) => {
    // IMPORTANT: recaler activePersonIdx AVANT removePerson, sinon useFieldArray
    // déclenche un re-render intermédiaire où personFields a perdu un élément
    // mais activePersonIdx pointe encore sur l'index supprimé -> écran vide.
    // (La personne principale, index 0, ne peut pas être supprimée donc index >= 1)
    const newActiveIdx = Math.max(0, index - 1);
    setClientInfoPersonIdx(newActiveIdx);
    setOpenAccordionValue(`person-${newActiveIdx}`);

    removePerson(index);
    // Nettoyer les refs et fichiers pour la personne supprimée
    if (personDocumentRefs.current[index]) {
      delete personDocumentRefs.current[index];
    }
    setPersonDocumentFiles(prev => {
      const newState = { ...prev };
      delete newState[index];
      return newState;
    });
  };

  // Initialiser les refs pour les personnes existantes
  useEffect(() => {
    const persons = personsWatch || [];
    persons.forEach((_, index) => {
      if (!personDocumentRefs.current[index]) {
        personDocumentRefs.current[index] = {
          idIdentity: React.createRef<HTMLInputElement | null>() as any,
        };
      }
      if (!personDocumentFiles[index]) {
        setPersonDocumentFiles(prev => ({
          ...prev,
          [index]: { idIdentity: null }
        }));
      }
    });
    // Nettoyer les refs pour les personnes supprimées
    Object.keys(personDocumentRefs.current).forEach(key => {
      const index = parseInt(key);
      if (index >= persons.length) {
        delete personDocumentRefs.current[index];
        setPersonDocumentFiles(prev => {
          const newState = { ...prev };
          delete newState[index];
          return newState;
        });
      }
    });
  }, [personsWatch, personDocumentFiles]);

  // Fonction pour déterminer la première étape incomplète
  const getFirstIncompleteStep = (): number => {
    const values = getValues();
    const currentClientType = values.type;
    
    // Fonction helper pour vérifier si une valeur est vide
    const isEmpty = (val: any): boolean => {
      return val === undefined || val === null || val === "" || (typeof val === 'string' && val.trim() === "");
    };
    
    // Si le bien ou le bail existe, commencer par l'étape overview (index 0)
    if (intakeLink.property || intakeLink.bail) {
      // Après overview, vérifier les autres étapes
      // Mais toujours commencer par overview si bien/bail existe
    }
    
    // Fonction helper pour vérifier si l'étape clientInfo a des données
    const hasClientInfoData = (): boolean => {
      if (currentClientType === ClientType.PERSONNE_PHYSIQUE) {
        const primaryPerson = values.persons?.[0];
        return !!(primaryPerson && 
          !isEmpty(primaryPerson.firstName) && !isEmpty(primaryPerson.lastName) && 
          !isEmpty(primaryPerson.email) && !isEmpty(primaryPerson.phone) && !isEmpty(primaryPerson.fullAddress));
      } else if (currentClientType === ClientType.PERSONNE_MORALE) {
        return !!(values.entreprise && 
          !isEmpty(values.entreprise.legalName) && !isEmpty(values.entreprise.email) && 
          !isEmpty(values.entreprise.phone) && !isEmpty(values.entreprise.fullAddress));
      }
      return false;
    };
    
    // Trouver les indices des étapes
    const overviewIndex = STEPS.findIndex((s) => s.id === "overview");
    const clientTypeIndex = STEPS.findIndex((s) => s.id === "clientType");
    const clientInfoIndex = STEPS.findIndex((s) => s.id === "clientInfo");
    const documentsIndex = STEPS.findIndex((s) => s.id === "documents");
    
    // Si le bien ou le bail existe, commencer par overview
    if ((intakeLink.property || intakeLink.bail) && overviewIndex !== -1) {
      // Après overview, continuer avec les autres vérifications
    }
    
    // Vérifier l'étape clientType
    // Si le type est vide OU si aucune donnée n'a été saisie dans les étapes suivantes, commencer à clientType
    // Cela permet à l'utilisateur de voir et modifier le type même s'il est prérempli
    if (isEmpty(values.type) || !hasClientInfoData()) {
      // Si overview existe et bien/bail existe, commencer par overview, sinon clientType
      if ((intakeLink.property || intakeLink.bail) && overviewIndex !== -1) {
        return overviewIndex;
      }
      return clientTypeIndex !== -1 ? clientTypeIndex : 0;
    }

    // Données et pièces du locataire : règles dans lib/rules/dossier-rules.ts
    const bailFamily = intakeLink.bail?.bailFamily ?? null;
    if (tenantFieldIssues(values, { bailFamily }).some((issue) => issue.step === "clientInfo")) {
      return clientInfoIndex !== -1 ? clientInfoIndex : 1;
    }
    // Même ordre que les personnes du formulaire (construites depuis intakeLink.client.persons)
    const dbPersons = intakeLink.client?.persons || [];
    const documentRules = tenantDocumentRequirements({
      clientType: currentClientType,
      persons: values.persons,
      entreprise: intakeLink.client?.entreprise ?? (values as any).entreprise,
    });
    const provided = {
      persons: dbPersons.map((person: any) => person.documents || []),
      client: intakeLink.client?.documents || [],
      entreprise: intakeLink.client?.entreprise?.documents || [],
    };
    if (missingDocuments(documentRules, (rule) => isDocumentProvided(rule, provided)).length > 0) {
      return documentsIndex !== -1 ? documentsIndex : 2;
    }

    // Toutes les étapes sont complètes, retourner la dernière étape
    return STEPS.length - 1;
  };

  // Initialiser currentStep avec la première étape incomplète
  useEffect(() => {
    lastSavedValues.current = defaultValues as FormWithPersons;
    // Première étape incomplète. Le récapitulatif du bail n'est montré d'office qu'à un
    // locataire qui n'a encore rien saisi (getFirstIncompleteStep s'en charge) : une reprise
    // repart de là où il s'était arrêté (m19).
    setCurrentStep(getFirstIncompleteStep());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Réinitialiser matrimonialRegime si familyStatus change et n'est plus MARIE
  const primaryPersonFamilyStatus = personsWatch?.[0]?.familyStatus;
  useEffect(() => {
    if (primaryPersonFamilyStatus !== FamilyStatus.MARIE && personsWatch?.[0]) {
      setValue(`persons.0.matrimonialRegime`, undefined as any);
    }
  }, [primaryPersonFamilyStatus, personsWatch, setValue]);

  // Fonction pour normaliser une valeur pour la comparaison
  const normalizeValue = (val: any): string => {
    if (val === undefined || val === null || val === "") return "";
    if (val && typeof val === 'object' && 'toISOString' in val && typeof val.toISOString === 'function') {
      return val.toISOString().split('T')[0];
    }
    if (Array.isArray(val)) {
      // Pour les tableaux, normaliser chaque élément individuellement
      return JSON.stringify(val.map(item => {
        if (typeof item === 'object' && item !== null) {
          // Normaliser les objets dans le tableau
          const normalized: any = {};
          for (const key in item) {
            if (item.hasOwnProperty(key)) {
              const value = item[key];
              if (value && typeof value === 'object' && 'toISOString' in value && typeof value.toISOString === 'function') {
                normalized[key] = value.toISOString().split('T')[0];
              } else if (Array.isArray(value)) {
                normalized[key] = value.map((v: any) => 
                  typeof v === 'object' && v !== null && 'toISOString' in v 
                    ? v.toISOString().split('T')[0] 
                    : v
                );
              } else {
                normalized[key] = value;
              }
            }
          }
          return normalized;
        }
        return item;
      }));
    }
    if (typeof val === 'object' && val !== null) {
      // Normaliser les objets en normalisant les dates
      const normalized: any = {};
      for (const key in val) {
        if (val.hasOwnProperty(key)) {
          const value = val[key];
          if (value && typeof value === 'object' && 'toISOString' in value && typeof value.toISOString === 'function') {
            normalized[key] = value.toISOString().split('T')[0];
          } else if (Array.isArray(value)) {
            normalized[key] = value.map((v: any) => 
              typeof v === 'object' && v !== null && 'toISOString' in v 
                ? v.toISOString().split('T')[0] 
                : v
            );
          } else {
            normalized[key] = value;
          }
        }
      }
      return JSON.stringify(normalized);
    }
    return String(val).trim();
  };

  // Fonction pour comparer deux tableaux de personnes en profondeur
  const comparePersonsArrays = (current: any[], initial: any[]): boolean => {
    // Vérifier que les deux sont des tableaux
    if (!Array.isArray(current) || !Array.isArray(initial)) {
      return normalizeValue(current) !== normalizeValue(initial);
    }
    
    // Si les longueurs diffèrent, il y a eu un changement
    if (current.length !== initial.length) {
      return true;
    }
    
    // Comparer chaque personne individuellement
    for (let i = 0; i < current.length; i++) {
      const currentPerson = current[i];
      const initialPerson = initial[i];
      
      // Si l'une des deux personnes est null/undefined
      if (!currentPerson || !initialPerson) {
        if (normalizeValue(currentPerson) !== normalizeValue(initialPerson)) {
          return true;
        }
        continue;
      }
      
      // Liste complète de tous les champs à comparer
      const personFields = [
        'firstName', 
        'lastName', 
        'email', 
        'phone', 
        'fullAddress', 
        'profession', 
        'nationality', 
        'familyStatus', 
        'matrimonialRegime', 
        'birthPlace', 
        'birthDate',
        'isPrimary' // Ajouter isPrimary si présent
      ];
      
      // Comparer tous les champs de la personne
      for (const field of personFields) {
        const currentFieldValue = currentPerson[field];
        const initialFieldValue = initialPerson[field];
        
        // Normaliser et comparer
        const normalizedCurrent = normalizeValue(currentFieldValue);
        const normalizedInitial = normalizeValue(initialFieldValue);
        
        if (normalizedCurrent !== normalizedInitial) {
          return true; // Un champ a changé
        }
      }
      
      // Comparer les documents de manière plus robuste
      const currentDocs = currentPerson.documents || [];
      const initialDocs = initialPerson.documents || [];
      
      // Si les longueurs diffèrent, il y a un changement
      if (currentDocs.length !== initialDocs.length) {
        return true;
      }
      
      // Comparer chaque document individuellement
      if (currentDocs.length > 0 || initialDocs.length > 0) {
        // Créer des maps pour comparer plus facilement
        const currentDocsMap = new Map<string, RawDocumentMeta>(
          currentDocs.map((doc: RawDocumentMeta) => [`${doc.kind}_${doc.fileKey || ''}`, doc])
        );
        const initialDocsMap = new Map<string, RawDocumentMeta>(
          initialDocs.map((doc: RawDocumentMeta) => [`${doc.kind}_${doc.fileKey || ''}`, doc])
        );
        
        // Vérifier si tous les documents actuels existent dans les initiaux
        for (const [key, currentDoc] of currentDocsMap.entries()) {
          const initialDoc = initialDocsMap.get(key);
          if (!initialDoc) {
            return true; // Nouveau document
          }
          // Comparer les propriétés du document
          if (
            normalizeValue(currentDoc.fileKey) !== normalizeValue(initialDoc.fileKey) ||
            normalizeValue(currentDoc.fileName) !== normalizeValue(initialDoc.fileName) ||
            normalizeValue(currentDoc.kind) !== normalizeValue(initialDoc.kind)
          ) {
            return true; // Document modifié
          }
        }
        
        // Vérifier si un document initial a été supprimé
        for (const key of initialDocsMap.keys()) {
          if (!currentDocsMap.has(key)) {
            return true; // Document supprimé
          }
        }
      }
    }
    
    return false; // Aucun changement détecté
  };

  // Fonction pour vérifier si les données d'un step ont changé
  const hasStepDataChanged = (step: number): boolean => {
    const stepId = STEPS[step]?.id;
    
    // L'étape overview est en lecture seule, pas de changement possible
    if (stepId === "overview") {
      return false;
    }
    
    const fieldsToCheck = getFieldsForStep(step);
    const currentValues = form.getValues();
    const initial = lastSavedValues.current;

    // Pour le step documents (maintenant index 3), vérifier uniquement les fichiers
    if (stepId === "documents") {
      // Mapper les noms de fichiers aux types de documents
      const fileToDocumentKind: Record<string, string> = {
        kbis: "KBIS",
        statutes: "STATUTES",
        contratDeMariage: "CONTRAT_DE_MARIAGE",
        contratDePacs: "CONTRAT_DE_PACS",
      };

      const fileRefs = [
        { ref: kbisRef, name: "kbis" },
        { ref: statutesRef, name: "statutes" },
        { ref: contratDeMariageRef, name: "contratDeMariage" },
        { ref: contratDePacsRef, name: "contratDePacs" },
      ];

      // Récupérer tous les documents existants
      const clientDocs = intakeLink.client?.documents || [];
      const entrepriseDocs = intakeLink.client?.entreprise?.documents || [];

      // Vérifier s'il y a de nouveaux fichiers (fichiers qui n'existaient pas initialement)
      const hasNewFiles = fileRefs.some(({ ref, name }) => {
        if (ref.current?.files && ref.current.files[0]) {
          const documentKind = fileToDocumentKind[name];
          if (documentKind) {
            const documentExists = (name === "kbis" || name === "statutes")
              ? entrepriseDocs.some((doc: any) => doc.kind === documentKind)
              : clientDocs.some((doc: any) => doc.kind === documentKind);
            return !documentExists;
          }
        }
        return false;
      });

      // Vérifier aussi les documents par personne
      const persons = personsWatch || [];
      for (let i = 0; i < persons.length; i++) {
        const personRefs = personDocumentRefs.current[i];
        const personFiles = personDocumentFiles[i];
        const personDocs = intakeLink.client?.persons?.[i]?.documents || [];
        
        if (personRefs?.idIdentity.current?.files?.[0] || personFiles?.idIdentity) {
          const hasIdIdentity = personDocs.some((doc: any) => doc.kind === "ID_IDENTITY");
          if (!hasIdIdentity) {
            return true; // Nouveau fichier détecté
          }
        }
      }

      return hasNewFiles;
    }

    // Pour les autres steps, vérifier les champs de données
    for (const field of fieldsToCheck) {
      const currentValue = currentValues[field];
      const initialValue = initial[field];

      // Cas spécial pour le champ "persons" : comparaison approfondie
      if (field === "persons") {
        // Si les deux sont des tableaux, comparer en profondeur
        if (Array.isArray(currentValue) && Array.isArray(initialValue)) {
          if (comparePersonsArrays(currentValue, initialValue)) {
            return true; // Des changements ont été détectés dans les personnes
          }
        } 
        // Si l'un est un tableau et l'autre non, ou si les longueurs diffèrent, il y a un changement
        else if (Array.isArray(currentValue) || Array.isArray(initialValue)) {
          return true; // Changement de structure
        }
        // Si aucun n'est un tableau, comparer normalement
        else {
          const normalizedCurrent = normalizeValue(currentValue);
          const normalizedInitial = normalizeValue(initialValue);
          if (normalizedCurrent !== normalizedInitial) {
            return true;
          }
        }
        continue; // Passer au champ suivant
      }

      // Pour les autres champs, utiliser la normalisation standard
      const normalizedCurrent = normalizeValue(currentValue);
      const normalizedInitial = normalizeValue(initialValue);

      if (normalizedCurrent !== normalizedInitial) {
        return true; // Des données ont changé
      }
    }

    return false; // Aucun changement détecté
  };

  // Fonction pour rafraîchir les données après l'upload
  const refreshIntakeLinkData = async () => {
    try {
      const refreshed = await getIntakeLinkByToken(intakeLink.token);
      if (refreshed) {
        setIntakeLink(refreshed);
        return refreshed;
      }
      return null;
    } catch (error) {
      console.error("Erreur lors du rafraîchissement des données:", error);
      return null;
    }
  };

  // Fonction pour uploader les fichiers via l'API route
  const uploadFiles = async (shouldDispatchEvent: boolean = true): Promise<FormWithPersons | null> => {
    const fileRefs = [
      { ref: kbisRef, name: "kbis" },
      { ref: statutesRef, name: "statutes" },
      { ref: contratDeMariageRef, name: "contratDeMariage" },
      { ref: contratDePacsRef, name: "contratDePacs" },
    ];

    // Mapper les noms de fichiers aux types de documents
    const fileToDocumentKind: Record<string, string> = {
      kbis: "KBIS",
      statutes: "STATUTES",
      contratDeMariage: "CONTRAT_DE_MARIAGE",
      contratDePacs: "CONTRAT_DE_PACS",
    };

    // Mapping des noms de fichiers aux états correspondants
    const fileStateMap: Record<string, File | null> = {
      kbis: kbisFile,
      statutes: statutesFile,
      contratDeMariage: contratDeMariageFile,
      contratDePacs: contratDePacsFile,
    };

    // Récupérer les valeurs actuelles du formulaire pour vérifier les documents existants
    const currentValues = getValues() as FormWithPersons;
    
    // Récupérer tous les documents du client (locataire)
    // Documents client (contrat de mariage, convention de PACS)
    const clientDocs = intakeLink.client?.documents || [];
    // Documents de l'entreprise (KBIS, STATUTES)
    const entrepriseDocs = intakeLink.client?.entreprise?.documents || [];
    
    // Vérifier les documents existants dans les valeurs du formulaire
    const existingDocsInValues = [
      ...(currentValues.clientDocuments || []),
      ...(currentValues.persons?.flatMap((p: any) => p.documents || []) || []),
      ...(currentValues.entreprise?.documents || []),
    ];
    
    const allExistingDocs = [...existingDocsInValues];
    
    // Créer un FormData pour les fichiers uniquement
    const filesFormData = new FormData();
    filesFormData.append("token", intakeLink.token);
    
    // Ajouter les IDs si disponibles
    const data = form.getValues();
    if (data.clientId) filesFormData.append("clientId", data.clientId);
    
    // Liste des fichiers uploadés pour nettoyer les refs et états après
    const uploadedFiles: Array<{ ref: React.RefObject<HTMLInputElement | null>, stateSetter: (file: File | null) => void, name: string }> = [];
    
    // Ajouter uniquement les fichiers qui n'existent pas déjà dans la base de données
    fileRefs.forEach(({ ref, name }) => {
      const documentKind = fileToDocumentKind[name];
      if (!documentKind) return;

      // Vérifier si un document avec ce kind existe déjà ET a un fileKey (donc déjà uploadé)
      const alreadyUploaded = allExistingDocs.some((doc: any) => doc.kind === documentKind && doc.fileKey);
      if (alreadyUploaded) {
        // Le document existe déjà, ne pas l'uploader
        if (ref.current) {
          ref.current.value = "";
        }
        const stateSetter = {
          kbis: setKbisFile,
          statutes: setStatutesFile,
          contratDeMariage: setContratDeMariageFile,
          contratDePacs: setContratDePacsFile,
        }[name];
        if (stateSetter) {
          stateSetter(null);
        }
        return;
      }

      // Le document n'existe pas, vérifier s'il y a un fichier à uploader
      const fileFromState = fileStateMap[name];
      const fileFromRef = ref.current?.files?.[0];
      
      if (fileFromState || fileFromRef) {
        if (fileFromState) {
          filesFormData.append(name, fileFromState);
        } else if (fileFromRef) {
          filesFormData.append(name, fileFromRef);
        }
        
        const stateSetter = {
          kbis: setKbisFile,
          statutes: setStatutesFile,
          contratDeMariage: setContratDeMariageFile,
          contratDePacs: setContratDePacsFile,
        }[name];
        
        if (stateSetter) {
          uploadedFiles.push({ ref, stateSetter, name });
        }
      }
    });

    // Gérer les documents par personne (ID_IDENTITY)
    const persons = personsWatch || [];
    persons.forEach((_, personIndex) => {
      const personRefs = personDocumentRefs.current[personIndex];
      const personFiles = personDocumentFiles[personIndex] || { idIdentity: null };
      
      // Vérifier si les documents existent déjà dans les valeurs
      const personDocsInValues = currentValues.persons?.[personIndex]?.documents || [];
      const personDocs = [...personDocsInValues];

      // Traiter idIdentity
      if (!personDocs.some((d: any) => d.kind === "ID_IDENTITY")) {
        const idIdentityFile = personFiles.idIdentity || personRefs?.idIdentity?.current?.files?.[0];
        if (idIdentityFile) {
          filesFormData.append(`idIdentity_${personIndex}`, idIdentityFile);
        }
      }
    });

    // Si aucun fichier à uploader, ne rien faire
    const formDataKeys = Array.from(filesFormData.keys());
    const fileKeys = formDataKeys.filter((key) => key !== "token" && key !== "clientId");
    
    if (fileKeys.length === 0) {
      return null;
    }

    // Uploader les fichiers via le nouveau système (upload individuel)
    const uploadPromises: Promise<any>[] = [];

    // Fonction helper pour uploader un fichier
    const uploadSingleFile = async (file: File, name: string, personIndex?: number): Promise<any> => {
      const documentKind = fileToDocumentKind[name] || "ID_IDENTITY";
      
      // 1. Obtenir l'URL signée
      const tokenResponse = await fetch("/api/blob/generate-upload-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: intakeLink.token,
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
          documentKind: documentKind,
        }),
      });

      if (!tokenResponse.ok) {
        const error = await tokenResponse.json();
        throw new Error(error.error || "Erreur lors de la récupération de l'URL signée");
      }

      const { signedUrl, fileKey } = await tokenResponse.json();

      // 2. Uploader vers S3
      const xhr = new XMLHttpRequest();
      await new Promise<void>((resolve, reject) => {
        xhr.upload.addEventListener("progress", () => {});
        xhr.addEventListener("load", () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        });
        xhr.addEventListener("error", () => reject(new Error("Upload failed")));
        xhr.open("PUT", signedUrl);
        xhr.send(file);
      });

      // 3. Créer le document dans la DB
      const createDocResponse = await fetch("/api/documents/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: intakeLink.token,
          fileKey: fileKey, // Clé S3 (pas l'URL complète)
          kind: documentKind,
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
          label: file.name,
          ...(personIndex !== undefined && { personIndex }),
        }),
      });

      if (!createDocResponse.ok) {
        const error = await createDocResponse.json();
        throw new Error(error.error || "Erreur lors de la création du document");
      }

      const docResult = await createDocResponse.json();
      return {
        ...docResult.document,
        fileName: file.name,
        target: personIndex !== undefined ? 'person' : 
               (name === "kbis" || name === "statutes") ? 'entreprise' : 'client',
        personIndex,
      };
    };

    // Uploader tous les fichiers en parallèle
    for (const [name, file] of filesFormData.entries()) {
      if (name === "token" || name === "clientId") continue;
      
      const fileObj = file as File;
      if (!fileObj || !(fileObj instanceof File)) continue;

      // Extraire l'index de personne si présent (ex: idIdentity_0)
      const personMatch = name.match(/^idIdentity_(\d+)$/);
      const personIndex = personMatch ? parseInt(personMatch[1], 10) : undefined;
      const baseName = personMatch ? "idIdentity" : name;

      uploadPromises.push(
        uploadSingleFile(fileObj, baseName, personIndex).catch((error) => {
          console.error(`Erreur upload ${name}:`, error);
          return null;
        })
      );
    }

    const results = await Promise.all(uploadPromises);
    const uploadedDocuments = results.filter((doc): doc is any => doc !== null);
    
    console.log("[uploadFiles] Documents uploadés:", uploadedDocuments.length, uploadedDocuments);

    // Ajouter les métadonnées des documents uploadés au payload
    if (uploadedDocuments.length > 0) {
      const currentPayload = { ...currentValues };
      
      // Initialiser les tableaux de documents s'ils n'existent pas
      if (!currentPayload.clientDocuments) currentPayload.clientDocuments = [];
      
      // Traiter chaque document uploadé
      uploadedDocuments.forEach((doc: any) => {
        const documentMeta: RawDocumentMeta = {
          kind: doc.kind as DocumentKind,
          fileKey: doc.fileKey,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          size: doc.size,
          label: doc.label || doc.fileName,
        };

        // Ajouter le document au bon endroit selon sa cible
        if (doc.target === 'person' && doc.personIndex !== undefined) {
          // Document de personne
          if (!currentPayload.persons) currentPayload.persons = [];
          if (!currentPayload.persons[doc.personIndex]) { 
            currentPayload.persons[doc.personIndex] = { ...emptyPerson } as any;
          }
          if (!currentPayload.persons[doc.personIndex].documents) {
            currentPayload.persons[doc.personIndex].documents = [];
          }
          // Vérifier si le document n'existe pas déjà
          if (!currentPayload.persons[doc.personIndex].documents.some((d: any) => d.kind === doc.kind)) {
            currentPayload.persons[doc.personIndex].documents.push(documentMeta);
          }
        } else if (doc.target === 'entreprise') {
          // Document d'entreprise
          if (!currentPayload.entreprise) {
            currentPayload.entreprise = {
              legalName: "",
              registration: "",
              name: "",
              email: "",
              phone: "",
              fullAddress: "",
              nationality: "",
              documents: [],
            };
          }
          if (!currentPayload.entreprise.documents) {
            currentPayload.entreprise.documents = [];
          }
          // Vérifier si le document n'existe pas déjà
          if (!currentPayload.entreprise.documents.some((d: any) => d.kind === doc.kind)) {
            currentPayload.entreprise.documents.push(documentMeta);
          }
        } else if (doc.target === 'client') {
          // Document client (contrat de mariage, convention de PACS)
          if (!currentPayload.clientDocuments) {
            currentPayload.clientDocuments = [];
          }
          if (!currentPayload.clientDocuments.some((d: any) => d.kind === doc.kind)) {
            currentPayload.clientDocuments.push(documentMeta);
          }
        }
      });

      // Nettoyer les refs et les états après un upload réussi
      uploadedFiles.forEach(({ ref, stateSetter }) => {
        if (ref.current) {
          ref.current.value = "";
        }
        stateSetter(null);
      });

      // Nettoyer les documents par personne
      persons.forEach((_, personIndex) => {
        const personRefs = personDocumentRefs.current[personIndex];
        if (personRefs?.idIdentity.current) {
          personRefs.idIdentity.current.value = "";
        }
        setPersonDocumentFiles(prev => ({
          ...prev,
          [personIndex]: { idIdentity: null }
        }));
      });

      // Retourner le payload mis à jour avec les métadonnées des documents
      if (shouldDispatchEvent) {
        window.dispatchEvent(new CustomEvent(`document-uploaded-${intakeLink.token}`));
      }

      console.log("[uploadFiles] Payload retourné avec documents:", {
        persons: currentPayload.persons?.map((p: any) => ({ documents: p.documents?.length || 0 })),
        entreprise: currentPayload.entreprise?.documents?.length || 0,
        clientDocuments: currentPayload.clientDocuments?.length || 0,
      });
      return currentPayload;
    }

    // Si aucun document n'a été uploadé, retourner null
    if (shouldDispatchEvent) {
      window.dispatchEvent(new CustomEvent(`document-uploaded-${intakeLink.token}`));
    }

    return null;
  };

  const saveCurrentStep = async (redirectAfterSave: boolean, skipIfUnchanged: boolean = false) => {
    // Si skipIfUnchanged est true, vérifier si les données ont changé
    if (skipIfUnchanged && !hasStepDataChanged(currentStep)) {
      // Les données n'ont pas changé, pas besoin de sauvegarder
      return;
    }

    const stepId = STEPS[currentStep]?.id;
    const allValues = getValues() as FormWithPersons;
    
    // Construire un payload minimal pour l'étape actuelle uniquement
    const stepPayload = buildStepPayload(currentStep, allValues);
    
    // Pour les étapes qui nécessitent la transformation complète (clientInfo avec persons/entreprise)
    // on garde la structure complète pour garantir la cohérence
    let payload: any;
    if (stepId === "clientInfo") {
      // Pour clientInfo, on doit inclure les champs racine (email, phone) pour la synchronisation
      payload = {
        ...stepPayload,
        // IMPORTANT: Toujours inclure le type pour que le backend sache comment traiter les données
        type: allValues.type || stepPayload.type,
        // S'assurer que email et phone sont inclus si présents dans les valeurs complètes
        email: allValues.email || stepPayload.email,
        phone: allValues.phone || stepPayload.phone,
      };
    } else {
      // Pour les autres étapes, utiliser le payload minimal
      payload = stepPayload;
    }
    
    setIsSaving(true);
    try {
      // Rafraîchir les données uniquement si on est sur l'étape documents ou si on vient de passer à cette étape
      // Cela évite des appels API inutiles pour les autres étapes
      const stepId = STEPS[currentStep]?.id;
      if (stepId === "documents") {
        await refreshIntakeLinkData();
      }
      
      // Sauvegarder les données avec le stepId
      await unwrapAction(savePartialIntake({
        token: intakeLink.token,
        payload,
        stepId: stepId, // Envoyer l'ID de l'étape pour que le backend sache quelle étape traiter
      }));

      // Rafraîchir les données pour obtenir les valeurs réellement sauvegardées
      const refreshed = await refreshIntakeLinkData();
      
      // Mettre à jour lastSavedValues avec les valeurs réelles de la base de données
      if (refreshed) {
        const refreshedValues = buildDefaultValues(refreshed);
        lastSavedValues.current = refreshedValues as FormWithPersons;
      } else {
        // Fallback : utiliser les valeurs du payload si le rafraîchissement échoue
        lastSavedValues.current = payload as FormWithPersons;
      }

      toast.success("Données enregistrées avec succès");

      if (redirectAfterSave) {
        router.push(`/intakes/${intakeLink.token}/reminder`);
      }
    } catch (error: any) {
      const message =
        error?.message ||
        error?.toString() ||
        "Erreur lors de l'enregistrement";
      
      // Ne pas afficher l'erreur ici si elle concerne un email déjà utilisé
      // Elle sera affichée dans le catch de handleNext ou handleManualSave
      // On relance juste l'erreur pour qu'elle soit gérée par l'appelant
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  const handleNext = async () => {
    const stepId = STEPS[currentStep].id;
  
    // Si on est sur l'étape "overview", passer directement à la suivante sans sauvegarde
    if (stepId === "overview") {
      const nextStep = Math.min(currentStep + 1, STEPS.length - 1);
      setCurrentStep(nextStep);
      return;
    }
  
    // Si on est sur l'étape "summary", pas besoin de sauvegarder, c'est juste une étape de visionnage
    if (stepId === "summary") {
      const nextStep = Math.min(currentStep + 1, STEPS.length - 1);
      setCurrentStep(nextStep);
      return;
    }
  
    // 1. Validation
    if (stepId === "documents") {
      const filesCheck = await validateRequiredFiles();
      if (!filesCheck.isValid) {
        toast.error("Veuillez joindre tous les documents requis", {
          description: filesCheck.errors.join(", "),
        });
        return;
      }
    } else {
      const fields = getRequiredFields(stepId, clientType);
  
      // Cas particulier : clientInfo avec plusieurs personnes — sub-stepping interne
      if (stepId === "clientInfo" && clientType === ClientType.PERSONNE_PHYSIQUE) {
        const persons = form.watch("persons") || [];
        const currentPersonField = `persons.${clientInfoPersonIdx}` as const;

        // Valider uniquement la personne en cours d'édition
        const valid = await trigger([...fields, currentPersonField] as any);
        if (!valid) {
          setOpenAccordionValue(`person-${clientInfoPersonIdx}`);
          return;
        }

        // S'il reste des personnes à éditer, avancer la sous-étape sans changer de step principal
        if (clientInfoPersonIdx < persons.length - 1) {
          try {
            await saveCurrentStep(false, false);
          } catch (error: any) {
            const message = error?.message || error?.toString() || "Erreur lors de l'enregistrement";
            toast.error(message);
            return;
          }
          setClientInfoPersonIdx((idx) => idx + 1);
          setOpenAccordionValue(`person-${clientInfoPersonIdx + 1}`);
          return;
        }
        // Dernière personne validée → on continue vers le step suivant (logique standard plus bas)
      } else {
        // Validation classique pour les autres steps
        const valid = await trigger(fields as any);
        if (!valid) {
          // Une erreur sur un champ absent de l'écran ne doit jamais laisser « Continuer » sans réponse.
          const messages = collectErrorMessages(form.formState.errors);
          toast.error("Certaines informations sont à compléter", {
            description: messages.slice(0, 3).join(" · ") || undefined,
          });
          return;
        }
        // Réponses qui dépendent des autres (bail commercial : représentant légal et immatriculation
        // de la société) : règles dans lib/rules/dossier-rules.ts
        if (stepId === "clientInfo") {
          const stepIssues = tenantFieldIssues(form.getValues(), { bailFamily: intakeLink.bail?.bailFamily ?? null });
          for (const issue of stepIssues) form.setError(issue.path as any, { type: "manual", message: issue.message });
          if (stepIssues.length > 0) return;
        }
      }
    }
  
    // 2. Calcul du step suivant (sans encore modifier l'UI)
    const summaryIndex = STEPS.findIndex((s) => s.id === "summary");
    const nextStep =
      stepId === "clientInfo" && summaryIndex !== -1
        ? summaryIndex
        : Math.min(currentStep + 1, STEPS.length - 1);
  
    // 3. Sauvegarde (seulement si les données ont changé)
    try {
      await saveCurrentStep(false, true); // skipIfUnchanged = true
      
      if (stepId === "documents") {
        // Refresh pour que validateRequiredFiles/hasDocument voient bien les docs
        await refreshIntakeLinkData();
      }
  
      // On ne passe à l'étape suivante qu'après un save OK (ou si rien n'a changé)
      setCurrentStep(nextStep);
      // Si on entre dans clientInfo en marche avant, repartir sur la 1re personne
      if (STEPS[nextStep]?.id === "clientInfo") {
        setClientInfoPersonIdx(0);
        setOpenAccordionValue("person-0");
      }
    } catch (error: any) {
      console.error("Erreur lors de la sauvegarde:", error);
      const message =
        error?.message ||
        error?.toString() ||
        "Erreur lors de l'enregistrement";
      
      // Si l'erreur concerne un email déjà utilisé, afficher un message avec lien vers le service client
      if (message.includes("déjà utilisé") || message.includes("email")) {
        toast.error(message, {
          description: message.includes("/#contact") ? undefined : (
            <a href="/#contact" className="underline font-medium">
              Cliquez ici pour contacter le service client
            </a>
          ),
          duration: 10000,
        });
      } else {
        toast.error(message);
      }
      // On reste sur l'étape actuelle si erreur
    }
  };

  const handlePrevious = () => {
    const currentStepId = STEPS[currentStep]?.id;

    // Reculer personne par personne dans clientInfo
    if (
      currentStepId === "clientInfo" &&
      clientType === ClientType.PERSONNE_PHYSIQUE &&
      clientInfoPersonIdx > 0
    ) {
      setClientInfoPersonIdx((idx) => Math.max(0, idx - 1));
      setOpenAccordionValue(`person-${clientInfoPersonIdx - 1}`);
      return;
    }

    setCurrentStep((prev) => {
      const target = Math.max(prev - 1, 0);
      // Quand on entre dans clientInfo en reculant, montrer la dernière personne
      if (STEPS[target]?.id === "clientInfo" && clientType === ClientType.PERSONNE_PHYSIQUE) {
        const persons = form.getValues("persons") || [];
        const lastIdx = Math.max(0, persons.length - 1);
        setClientInfoPersonIdx(lastIdx);
        setOpenAccordionValue(`person-${lastIdx}`);
      }
      return target;
    });
  };

  // Geste « retour » du téléphone : recule d'une étape comme la flèche (M9, validé le 17/11/2026)
  useStepBackGesture(`${currentStep}:${clientInfoPersonIdx}`, currentStep > 0 || clientInfoPersonIdx > 0, handlePrevious);

  const handleManualSave = async () => {
    try {
      await saveCurrentStep(true, false); // redirectAfterSave = true, skipIfUnchanged = false (forcer la sauvegarde)
    } catch (error: any) {
      const message =
        error?.message ||
        error?.toString() ||
        "Erreur lors de l'enregistrement";
      
      // Si l'erreur concerne un email déjà utilisé, afficher un message avec lien vers le service client
      if (message.includes("déjà utilisé") || message.includes("email")) {
        toast.error(message, {
          description: message.includes("/#contact") ? undefined : (
            <a href="/#contact" className="underline font-medium">
              Cliquez ici pour contacter le service client
            </a>
          ),
          duration: 10000,
        });
      } else {
        toast.error(message);
      }
    }
  };

  const getRequiredFields = (
    stepId: StepId,
    clientType: ClientType | ""
  ): (keyof FormWithPersons)[] => {
    switch (stepId) {
      case "clientType":
        return ["type"];
      case "clientInfo":
        if (clientType === ClientType.PERSONNE_PHYSIQUE) {
          return [
            "persons",
          ];
        }
        return [
          "entreprise",
        ];
      case "documents":
        return [];
      default:
        return [];
    }
  };

  const getFieldsForStep = (step: number): (keyof FormWithPersons)[] => {
    const stepId = STEPS[step]?.id;
    // L'étape overview est en lecture seule, pas de champs
    if (stepId === "overview") {
      return [];
    }
    return getRequiredFields(stepId as StepId, clientType);
  };

  // Fonction pour construire un payload minimal basé uniquement sur les champs de l'étape actuelle
  const buildStepPayload = (step: number, allValues: FormWithPersons): Partial<FormWithPersons> => {
    const fieldsToInclude = getFieldsForStep(step);
    const stepPayload: Partial<FormWithPersons> = {
      clientId: allValues.clientId, // Toujours inclure clientId
    };

    // Pour chaque champ de l'étape, l'inclure dans le payload
    fieldsToInclude.forEach((field) => {
      const value = allValues[field];
      if (value !== undefined && value !== null) {
        // Pour les champs spéciaux comme "persons" ou "entreprise", inclure toute la structure
        if (field === "persons" && Array.isArray(value)) {
          stepPayload.persons = value as any;
          // Inclure aussi email et phone au niveau racine pour la synchronisation
          if (value.length > 0 && value[0]) {
            stepPayload.email = (value[0] as any).email || allValues.email;
            stepPayload.phone = (value[0] as any).phone || allValues.phone;
          }
        } else if (field === "entreprise" && typeof value === "object") {
          stepPayload.entreprise = value as any;
          // Inclure aussi email et phone au niveau racine pour la synchronisation
          if ((value as any).email) {
            stepPayload.email = (value as any).email;
          }
          if ((value as any).phone) {
            stepPayload.phone = (value as any).phone;
          }
        } else {
          (stepPayload as any)[field] = value;
        }
      }
    });

    // Pour l'étape clientType, inclure aussi le type
    if (STEPS[step]?.id === "clientType") {
      stepPayload.type = allValues.type;
    }

    return stepPayload;
  };


  const validateRequiredFiles = async (): Promise<{ isValid: boolean; errors: string[] }> => {
    const errors: string[] = [];
    const currentClientType = clientType;
    const values = getValues();
    const persons = values.persons || [];
    const uploadedDocuments = await getIntakeDocuments(intakeLink.token).catch((error) => {
      console.error("[TenantIntakeForm] Erreur lors de la récupération des documents pour validation:", error);
      return [];
    });

    // Règles des pièces : lib/rules/dossier-rules.ts (les mêmes que le serveur et la fiche du bail).
    const rules = tenantDocumentRequirements({ clientType: currentClientType, persons, entreprise: values.entreprise as any });
    const isProvided = (rule: DocumentRequirement): boolean => {
      switch (rule.target) {
        case "person": {
          const index = rule.personIndex ?? 0;
          const personDocs = intakeLink.client?.persons?.[index]?.documents || [];
          return (
            personDocs.some((doc: any) => doc.kind === rule.kind) ||
            uploadedDocuments.some((doc: any) => doc.personIndex === index && doc.kind === rule.kind) ||
            !!personDocumentRefs.current[index]?.idIdentity.current?.files?.[0] ||
            !!personDocumentFiles[index]?.idIdentity
          );
        }
        case "client": {
          const local = rule.kind === "CONTRAT_DE_MARIAGE"
            ? contratDeMariageRef.current?.files?.[0] || contratDeMariageFile
            : contratDePacsRef.current?.files?.[0] || contratDePacsFile;
          return (
            (intakeLink.client?.documents || []).some((doc: any) => doc.kind === rule.kind) ||
            uploadedDocuments.some((doc: any) => doc.source === "client" && doc.kind === rule.kind) ||
            !!local
          );
        }
        case "entreprise": {
          const local = rule.kind === "KBIS" ? kbisRef.current?.files?.[0] || kbisFile : statutesRef.current?.files?.[0] || statutesFile;
          return (
            (intakeLink.client?.entreprise?.documents || []).some((doc: any) => doc.kind === rule.kind) ||
            uploadedDocuments.some((doc: any) => doc.source === "entreprise" && doc.kind === rule.kind) ||
            !!local
          );
        }
        default:
          return true;
      }
    };
    for (const rule of missingDocuments(rules, isProvided)) errors.push(rule.label);

    return {
      isValid: errors.length === 0,
      errors,
    };
  };

  // Le locataire confirme le loyer, les charges et la date d'entrée saisis par le propriétaire
  const [termsConfirmed, setTermsConfirmed] = useState(false);

  const onSubmit = async (data: FormWithPersons) => {
    setIsSubmitting(true);
    try {
      // Étape 1: Rafraîchir les données pour avoir les documents à jour
      setSubmissionProgress({
        step: 1,
        totalSteps: 3,
        currentStepName: "Vérification des données",
      });
      
      await refreshIntakeLinkData();

      if (intakeLink.bail && !termsConfirmed) {
        toast.error("Confirmez le loyer, les charges et la date d'entrée avant d'envoyer le formulaire");
        setSubmissionProgress({ step: 0, totalSteps: 3, currentStepName: "" });
        setIsSubmitting(false);
        return;
      }

      // Étape 2: Validation des documents
      const fileValidation = await validateRequiredFiles();
      if (!fileValidation.isValid) {
        toast.error("Veuillez joindre tous les documents requis", {
          description: fileValidation.errors.join(", "),
        });
        setSubmissionProgress({ step: 0, totalSteps: 3, currentStepName: "" });
        setIsSubmitting(false);
        return;
      }
      
      // Étape 3: Soumission du formulaire
      setSubmissionProgress({
        step: 2,
        totalSteps: 3,
        currentStepName: "Soumission du formulaire",
      });
      
      // Soumettre les données (les documents sont déjà uploadés via file-upload.tsx)
      await submitIntake({
        token: intakeLink.token,
        payload: { ...data, tenantConfirmedTerms: !!intakeLink.bail && termsConfirmed },
      });
      
      // Étape 4: Redirection
      setSubmissionProgress({
        step: 3,
        totalSteps: 3,
        currentStepName: "Redirection...",
      });
      
      // Petit délai pour afficher la dernière étape
      await new Promise(resolve => setTimeout(resolve, 500));
      
      router.push(`/intakes/${intakeLink.token}/success`);
    } catch (error: any) {
      const errorMessage = error?.message || error?.toString() || "Erreur lors de la soumission";
      toast.error(errorMessage);
      console.error("Erreur lors de la soumission du formulaire:", error);
      setSubmissionProgress({ step: 0, totalSteps: 3, currentStepName: "" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const onError = (errors: any) => {
    const errorMessages: string[] = [];
    
    Object.keys(errors).forEach((key) => {
      const error = errors[key];
      if (error?.message) {
        errorMessages.push(`${key}: ${error.message}`);
      }
    });

    if (errorMessages.length > 0) {
      if (errorMessages.length === 1) {
        toast.error(errorMessages[0]);
      } else {
        toast.error(`${errorMessages.length} erreurs de validation`, {
          description: errorMessages.slice(0, 3).join(", ") + (errorMessages.length > 3 ? "..." : ""),
        });
      }
    } else {
      toast.error("Veuillez corriger les erreurs du formulaire");
    }
  };

  // Validation asynchrone pour vérifier si l'email du locataire existe déjà
  const validateTenantEmail = async (email: string | undefined): Promise<string | true> => {
    // Si l'email est déjà défini côté client, pas besoin de valider
    if (client?.email) {
      return true;
    }
    
    // Si pas d'email ou email vide, la validation requise est gérée par le schéma Zod
    if (!email || email.trim() === "") {
      return true;
    }

    try {
      const response = await fetch("/api/clients/check-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, token: intakeLink.token }),
      });

      const data = await response.json();

      if (data.exists) {
        return "Cet email est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client.";
      }

      return true;
    } catch (error) {
      console.error("Erreur lors de la vérification de l'email:", error);
      return true; // En cas d'erreur, on laisse passer pour ne pas bloquer l'utilisateur
    }
  };

  // Fonction pour valider tous les emails (entreprise et personnes) lors du nextStep ou save
  const validateAllEmails = async (): Promise<{ isValid: boolean; error?: string }> => {
    const values = form.getValues();
    
    // Si l'email est déjà défini côté client, pas besoin de valider
    if (client?.email) {
      return { isValid: true };
    }

    // Valider l'email de l'entreprise si PERSONNE_MORALE
    if (clientType === ClientType.PERSONNE_MORALE && values.entreprise?.email) {
      const result = await validateTenantEmail(values.entreprise.email);
      if (result !== true) {
        return { isValid: false, error: result };
      }
    }

    // Valider les emails des personnes si PERSONNE_PHYSIQUE
    if (clientType === ClientType.PERSONNE_PHYSIQUE && values.persons) {
      for (let i = 0; i < values.persons.length; i++) {
        const person = values.persons[i];
        if (person?.email) {
          const result = await validateTenantEmail(person.email);
          if (result !== true) {
            return { isValid: false, error: result };
          }
        }
      }
    }

    return { isValid: true };
  };


  const renderOverviewStep = () => {
    const property = intakeLink.property;
    const bail = intakeLink.bail;
    // Bail commercial : vocabulaire du local, loyer hors taxes, périodicité et activité (m16).
    const commercial = bail?.bailFamily === "COMMERCIAL";
    const terms = (bail as any)?.commercialTerms ?? null;
    const commercialPayment = commercial ? commercialPaymentText(terms, bail?.paymentDay) : null;
    const commercialVat = commercial ? commercialVatText(terms) : null;
    const duration = bail?.bailType
      ? ({
          BAIL_NU_3_ANS: "3 ans",
          BAIL_NU_6_ANS: "6 ans",
          BAIL_MEUBLE_1_ANS: "1 an",
          BAIL_MEUBLE_9_MOIS: "9 mois",
          COMMERCIAL_3_6_9: "9 ans (bail 3-6-9)",
          COMMERCIAL_DEROGATOIRE: terms?.derogatoryMonths ? `${terms.derogatoryMonths} mois (bail dérogatoire)` : "Bail dérogatoire",
        } as Record<string, string>)[bail.bailType] ?? ""
      : "";

    // Si pas de bien ou de bail, afficher un message informatif
    if (!property && !bail) {
      return (
        <Card className="border-2 border-dashed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="h-5 w-5 text-muted-foreground" />
              Récapitulatif
            </CardTitle>
            <CardDescription>
              Les informations du bien et du bail seront disponibles une fois que le propriétaire les aura renseignées.
            </CardDescription>
          </CardHeader>
        </Card>
      );
    }

    // Construire la liste des valeurs ouvertes par défaut
    const defaultOpenValues: string[] = [];
    if (property) defaultOpenValues.push("property");
    // Frais de notaire partagés : le bloc du bail est ouvert d'office, le locataire voit sa part.
    if (bail?.notaryFeesShared) defaultOpenValues.push("bail");

    return (
      <Accordion type="multiple" defaultValue={defaultOpenValues} className="space-y-6">
        {/* Informations du bien */}
        {property && (
          <AccordionItem value="property" className="border-2 shadow-lg rounded-lg overflow-hidden">
            <AccordionTrigger className="bg-gradient-to-r from-primary/5 to-primary/10 py-4 px-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Building2 className="h-6 w-6 text-primary" />
                </div>
                <div className="text-left">
                  <div className="text-base font-bold">Voici le bien que vous souhaitez louer</div>
                  <div className="text-base mt-1 text-muted-foreground">
                    {commercial ? "Les caractéristiques du local" : "Les caractéristiques du logement"}
                  </div>
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-4 pt-4 space-y-4">
              {property.fullAddress && (
                <div className="bg-muted/50 rounded-lg p-4 border">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                    <div className="flex-1">
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        Adresse
                      </label>
                      <p className="mt-1 text-base font-semibold text-foreground">
                        {property.fullAddress}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              
              <div className="grid gap-4 grid-cols-2">
                {property.surfaceM2 && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Surface
                    </label>
                    <p className="text-base font-semibold text-primary">
                      {formatSurface(Number(property.surfaceM2))}
                    </p>
                  </div>
                )}
                {property.type && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Type de bien
                    </label>
                    <p className="text-base font-semibold">
                      {getPropertyTypeLabel(property.type)}
                    </p>
                  </div>
                )}
              </div>
              <div className="grid gap-4 grid-cols-2">
                {property.legalStatus && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Statut légal
                    </label>
                    <p className="text-base font-semibold">
                      {getPropertyLegalStatusLabel(property.legalStatus)}
                    </p>
                  </div>
                )}

                {property.owner &&  (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Propriétaire
                    </label>
                    <p className="text-base font-semibold">
                      {property.owner.type === ClientType.PERSONNE_PHYSIQUE ? property.owner.persons.find((p: any) => p.isPrimary)?.firstName + " " + property.owner.persons.find((p: any) => p.isPrimary)?.lastName : property.owner.entreprise?.legalName ||property.owner.entreprise?.name}
                    </p>
                  </div>
                )}
              </div>
            </AccordionContent>
          </AccordionItem>
        )}

        {/* Informations du bail */}
        {bail && (
          <AccordionItem value="bail" className="border-2 shadow-lg  rounded-lg overflow-hidden">
            <AccordionTrigger className="bg-gradient-to-r from-primary/5 to-primary/10 py-4 px-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Home className="h-6 w-6 text-primary" />
                </div>
                <div className="text-left">
                  <div className="text-base font-bold">Les informations du bail</div>
                  <div className="text-base mt-1 text-muted-foreground">
                    Détails financiers et conditions du contrat
                  </div>
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-4 pt-4 space-y-6">
              {/* Informations financières mises en avant */}
              <div className="grid gap-4 grid-cols-2">
                {bail.rentAmount != null && bail.rentAmount > 0 && (
                  <div className="bg-primary/5 rounded-lg p-4 border-2 border-primary/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Euro className="h-4 w-4 text-primary" />
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {commercial ? "Loyer mensuel HT" : "Loyer mensuel"}
                      </label>
                    </div>
                    <p className="text-xl font-bold text-primary">
                      {formatCurrency(Number(bail.rentAmount))}
                      {commercial && <span className="text-base font-semibold"> HT</span>}
                    </p>
                  </div>
                )}
                {bail.monthlyCharges && Number(bail.monthlyCharges) > 0 && (
                  <div className="bg-muted/50 rounded-lg p-4 border">
                    <div className="flex items-center gap-2 mb-2">
                      <Euro className="h-4 w-4 text-muted-foreground" />
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        Charges mensuelles
                      </label>
                    </div>
                    <p className="text-xl font-semibold">
                      {formatCurrency(Number(bail.monthlyCharges))}
                    </p>
                  </div>
                )}
                {bail.securityDeposit && Number(bail.securityDeposit) > 0 && (
                  <div className="bg-amber-50 dark:bg-amber-950/20 rounded-lg p-4 border-2 border-amber-200 dark:border-amber-800">
                    <div className="flex items-center gap-2 mb-2">
                      <Euro className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                      <label className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">
                        Dépôt de garantie
                      </label>
                    </div>
                    <p className="text-xl font-bold text-amber-700 dark:text-amber-400">
                      {formatCurrency(Number(bail.securityDeposit))}
                    </p>
                  </div>
                )}
              </div>

              {/* Frais de notaire partagés : le locataire le sait avant d'envoyer son formulaire. */}
              {!commercial && bail.notaryFeesShared && <TenantFeesNotice rentAmount={Number(bail.rentAmount) || 0} />}

              {/* Informations du contrat */}
              <div className="grid gap-4 grid-cols-2 pt-4 border-t">
                {bail.bailType && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Type de bail
                    </label>
                    <p className="text-base font-semibold">
                      {bail.bailType === BailType.BAIL_MEUBLE_9_MOIS ? "Bail étudiant (9 mois)" : getBailTypeLabel(bail.bailType)}
                    </p>
                  </div>
                )}
                {/*{bail.bailFamily && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Famille de bail
                    </label>
                    <p className="text-base font-semibold">
                      {getBailFamilyLabel(bail.bailFamily)}
                    </p>
                  </div>
                )}*/}
                {commercial ? (
                  commercialPayment && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Paiement du loyer
                      </label>
                      <p className="text-base font-semibold">{commercialPayment}</p>
                    </div>
                  )
                ) : (
                  bail.paymentDay && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Jour de paiement
                      </label>
                      <p className="text-base font-semibold">
                        Le {bail.paymentDay} de chaque mois
                      </p>
                    </div>
                  )
                )}
                {commercialVat && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      TVA
                    </label>
                    <p className="text-base font-semibold">{commercialVat}</p>
                  </div>
                )}
                {commercial && terms?.activity && (
                  <div className="space-y-1 col-span-2">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Activité autorisée
                    </label>
                    <p className="text-base font-semibold">{terms.activity}</p>
                  </div>
                )}
              </div>

              {/* Dates du contrat */}
              {(bail.effectiveDate || bail.endDate) && (
                <div className="bg-muted/30 space-y-3 border-t pt-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Calendar className="h-5 w-5 text-primary" />
                    <label className="text-sm font-semibold text-foreground">
                      Durée du contrat
                    </label>
                  </div>
                  {duration && <div>{duration}</div>}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {bail.effectiveDate && (
                      <div>
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          Date de début
                        </label>
                        <p className="mt-1 text-base font-semibold">
                          {formatDate(bail.effectiveDate)}
                        </p>
                      </div>
                    )}
                    {bail.endDate && (
                      <div>
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          Date de fin
                        </label>
                        <p className="mt-1 text-base font-semibold">
                          {formatDate(bail.endDate)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </AccordionContent>
          </AccordionItem>
        )}
      </Accordion>
    );
  };

  const renderClientTypeStep = () => {
    return (
      <div className="space-y-5">
        <div>
          <p className="text-xl font-semibold">Qui êtes-vous ?</p>
          <p className="text-sm text-muted-foreground mt-1">Choisissez votre profil de locataire.</p>
        </div>
        <Controller
          name="type"
          control={form.control}
          render={({ field }) => (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  field.onChange(ClientType.PERSONNE_PHYSIQUE);
                  setClientType(ClientType.PERSONNE_PHYSIQUE);
                }}
                className={cn(
                  "w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                  clientType === ClientType.PERSONNE_PHYSIQUE
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/30 hover:bg-muted/40"
                )}
              >
                <div className={cn("mt-0.5 p-2 rounded-lg shrink-0", clientType === ClientType.PERSONNE_PHYSIQUE ? "bg-primary/10" : "bg-muted")}>
                  <User2 className={cn("h-4 w-4", clientType === ClientType.PERSONNE_PHYSIQUE ? "text-primary" : "text-muted-foreground")} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">Particulier</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Personne physique locataire du bien</p>
                </div>
                {clientType === ClientType.PERSONNE_PHYSIQUE && (
                  <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  field.onChange(ClientType.PERSONNE_MORALE);
                  setClientType(ClientType.PERSONNE_MORALE);
                  if (lockedEmail) form.setValue("entreprise.email" as any, lockedEmail, { shouldDirty: true });
                }}
                className={cn(
                  "w-full flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                  clientType === ClientType.PERSONNE_MORALE
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/30 hover:bg-muted/40"
                )}
              >
                <div className={cn("mt-0.5 p-2 rounded-lg shrink-0", clientType === ClientType.PERSONNE_MORALE ? "bg-primary/10" : "bg-muted")}>
                  <Building2 className={cn("h-4 w-4", clientType === ClientType.PERSONNE_MORALE ? "text-primary" : "text-muted-foreground")} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">Entreprise</p>
                  <p className="text-xs text-muted-foreground mt-0.5">SCI, SARL ou autre personne morale</p>
                </div>
                {clientType === ClientType.PERSONNE_MORALE && (
                  <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                )}
              </button>
            </div>
          )}
        />
        {form.formState.errors.type && (
          <p className="text-sm text-destructive">{form.formState.errors.type.message}</p>
        )}
      </div>
    );
  };

  const renderClientInfoStep = () => {
    const primaryPerson = personsWatch?.find((person) => person.isPrimary);
    const rootEmail = entrepriseWatch?.email || primaryPerson?.email || "";
    const rootPhone = entrepriseWatch?.phone || primaryPerson?.phone || "";
    const isEmailLocked = !!lockedEmail;
    const isPhoneLocked = !lockedEmail && !!lockedPhone;
    const watchedFamilyStatuses = personFields.map((_, index) => 
      form.watch(`persons.${index}.familyStatus` as any)
    );
    
    // Fonction pour vérifier si une personne a des erreurs
    const hasPersonErrors = (index: number): boolean => {
      const errors = form.formState.errors;
      const personErrors = errors.persons?.[index];
      if (!personErrors) return false;
      return Object.keys(personErrors).length > 0;
    };
    
    // Fonction pour obtenir le message d'erreur principal d'une personne
    const getPersonMainError = (index: number): string | null => {
      const errors = form.formState.errors;
      const personErrors = errors.persons?.[index];
      if (!personErrors) return null;
      
      const errorFields = ['firstName', 'lastName', 'email', 'phone', 'fullAddress', 'profession', 'nationality', 'familyStatus', 'birthPlace', 'birthDate'];
      for (const field of errorFields) {
        const fieldError = personErrors[field as keyof typeof personErrors];
        if (fieldError && typeof fieldError === 'object' && 'message' in fieldError) {
          return (fieldError as { message?: string }).message || null;
        }
      }
      return null;
    };

    if (clientType === ClientType.PERSONNE_MORALE) {
      return (
        <div className="space-y-5">
          <div>
            <p className="text-xl font-semibold">Informations de l&apos;entreprise</p>
            <p className="text-sm text-muted-foreground mt-1">
              Indiquez le numéro de votre société, nous retrouvons ses informations.
            </p>
          </div>
          <div className="space-y-4">
            <CompanyRegistryLookup
              form={form as any}
              token={intakeLink.token}
              showRepresentative={intakeLink.bail?.bailFamily === "COMMERCIAL"}
              allowUnregistered={intakeLink.bail?.bailFamily === "COMMERCIAL"}
              syncTradeName
            />
            <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="entreprise.phone">Téléphone *</Label>
                <Controller
                  name="entreprise.phone"
                  control={form.control}
                  render={({ field }) => (
                    <PhoneInput
                      value={field.value || undefined}
                      onChange={field.onChange}
                      defaultCountry="FR"
                      international
                      countryCallingCodeEditable={false}
                      placeholder="Numéro de téléphone"
                      disabled={isPhoneLocked}
                    />
                  )}
                />
                {form.formState.errors.entreprise?.phone && (
                  <p className="text-sm text-destructive">
                    {form.formState.errors.entreprise.phone.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="entreprise.email">Email *</Label>
                <Input
                  id="entreprise.email"
                  type="email"
                  {...form.register("entreprise.email", {
                    required: "L'email est requis",
                  })}
                  // Lecture seule (la valeur part avec le formulaire), mais d'aspect désactivé : grisé, sans focus.
                  readOnly={isEmailLocked}
                  aria-readonly={isEmailLocked || undefined}
                  tabIndex={isEmailLocked ? -1 : undefined}
                  className={`h-11 ${isEmailLocked ? "bg-slate-100 text-muted-foreground cursor-not-allowed focus-visible:border-input focus-visible:ring-0" : ""}`}
                />
                {isEmailLocked && (
                  <p className="text-sm text-muted-foreground">L&apos;email ne peut pas être modifié</p>
                )}
                {form.formState.errors.entreprise?.email && (
                  <div className="text-sm text-destructive">
                    <p>{form.formState.errors.entreprise.email.message}</p>
                    {form.formState.errors.entreprise.email.message?.includes("déjà utilisé") && (
                      <p className="mt-1">
                        <a href="/#contact" className="underline hover:text-destructive/80 font-medium">
                          Cliquez ici pour contacter le service client
                        </a>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    const totalPersons = personFields.length || 1;
    const isLastPerson = clientInfoPersonIdx >= totalPersons - 1;

    return (
      <div className="space-y-5">
        <div>
          <p className="text-xl font-semibold">
            Locataire {totalPersons > 1 ? clientInfoPersonIdx + 1 : ""}{" "}
            {totalPersons > 1 && (
              <span className="text-sm font-normal text-muted-foreground">
                sur {totalPersons}
              </span>
            )}
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {clientInfoPersonIdx === 0
              ? "Informations du locataire principal."
              : "Informations de ce co-locataire."}
          </p>
        </div>
        {totalPersons > 1 && (
          <div className="flex gap-1.5">
            {Array.from({ length: totalPersons }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setClientInfoPersonIdx(i);
                  setOpenAccordionValue(`person-${i}`);
                }}
                className={`flex-1 h-1.5 rounded-full transition-colors ${
                  i === clientInfoPersonIdx ? "bg-primary" : i < clientInfoPersonIdx ? "bg-primary/40" : "bg-muted"
                }`}
                aria-label={`Aller à la personne ${i + 1}`}
              />
            ))}
          </div>
        )}
        <div className="space-y-6">
          <Accordion
            type="single"
            className="w-full"
            collapsible
            value={`person-${clientInfoPersonIdx}`}
            onValueChange={(value) => setOpenAccordionValue(value || `person-${clientInfoPersonIdx}`)}
          >
            {personFields.map((field, index) => {
              if (index !== clientInfoPersonIdx) return null;
              const person = personsWatch?.[index];
              return (
                <AccordionItem
                  key={field.id}
                  value={`person-${index}`}
                  className="border rounded-xl px-4 mb-3 last:mb-0 data-[state=open]:bg-muted/30"
                >
                  <AccordionTrigger className="hover:no-underline py-3">
                    <div className="flex w-full items-center justify-between gap-3 pr-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-sm font-semibold">
                          {index + 1}
                        </div>
                        <div className="flex flex-col items-start min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium truncate">
                              {form.watch(`persons.${index}.firstName`) && form.watch(`persons.${index}.lastName`)
                                ? `${form.watch(`persons.${index}.firstName`)} ${form.watch(`persons.${index}.lastName`)}`
                                : `Personne ${index + 1}`}
                            </span>
                            {index === 0 && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                                Principal
                              </span>
                            )}
                            {hasPersonErrors(index) && (
                              <AlertCircle className="size-4 text-destructive shrink-0" />
                            )}
                          </div>
                          {hasPersonErrors(index) && getPersonMainError(index) && (
                            <p className="text-xs text-destructive text-left">
                              Erreurs détectées.
                            </p>
                          )}
                        </div>
                      </div>
                      {index > 0 && (
                        <div
                          role="button"
                          tabIndex={0}
                          className="inline-flex items-center justify-center rounded-md h-9 w-9 shrink-0 hover:bg-destructive/10 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPersonToDeleteIndex(index);
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </div>
                      )}
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4 pt-2 pb-4">
                    {/* Informations de base */}
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.firstName`}>Prénom *</Label>
                        <Input
                          className="h-11"
                          {...form.register(`persons.${index}.firstName` as any)}
                        />
                        {form.formState.errors.persons?.[index]?.firstName && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.firstName?.message}
                          </p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.lastName`}>Nom *</Label>
                        <Input
                          className="h-11"
                          {...form.register(`persons.${index}.lastName` as any)}
                        />
                        {form.formState.errors.persons?.[index]?.lastName && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.lastName?.message}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.email`}>Email *</Label>
                        <Input
                          type="email"
                          {...form.register(`persons.${index}.email` as any, {
                            required: "L'email est requis",
                          })}
                          // Adresse de l'invitation : lecture seule, d'aspect désactivé (grisé, sans focus).
                          readOnly={isEmailLocked && index === 0}
                          aria-readonly={(isEmailLocked && index === 0) || undefined}
                          tabIndex={isEmailLocked && index === 0 ? -1 : undefined}
                          className={`h-11 ${isEmailLocked && index === 0 ? "bg-slate-100 text-muted-foreground cursor-not-allowed focus-visible:border-input focus-visible:ring-0" : ""}`}
                        />
                        {isEmailLocked && index === 0 && (
                          <p className="text-sm text-muted-foreground">L'email ne peut pas être modifié</p>
                        )}
                        {form.formState.errors.persons?.[index]?.email && (
                          <div className="text-sm text-destructive">
                            <p>{form.formState.errors.persons[index]?.email?.message}</p>
                            {form.formState.errors.persons[index]?.email?.message?.includes("déjà utilisé") && (
                              <p className="mt-1">
                                <a href="/#contact" className="underline hover:text-destructive/80 font-medium">
                                  Cliquez ici pour contacter le service client
                                </a>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.phone`}>Téléphone *</Label>
                        <Controller
                          name={`persons.${index}.phone` as any}
                          control={form.control}
                          render={({ field }) => (
                            <PhoneInput
                              value={field.value || undefined}
                              onChange={field.onChange}
                              defaultCountry="FR"
                              international
                              countryCallingCodeEditable={false}
                              placeholder="Numéro de téléphone"
                              disabled={isPhoneLocked && index === 0}
                            />
                          )}
                        />
                        {isPhoneLocked && index === 0 && (
                          <p className="text-sm text-muted-foreground">Le téléphone ne peut pas être modifié</p>
                        )}
                        {form.formState.errors.persons?.[index]?.phone && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.phone?.message}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`persons.${index}.fullAddress`}>Adresse complète *</Label>
                      <Textarea
                        {...form.register(`persons.${index}.fullAddress` as any)}
                      />
                      {form.formState.errors.persons?.[index]?.fullAddress && (
                        <p className="text-sm text-destructive">
                          {form.formState.errors.persons[index]?.fullAddress?.message}
                        </p>
                      )}
                    </div>
                    {/* Informations complémentaires */}
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor={`persons.${index}.profession`}>Profession *</Label>
                      <Input
                        className="h-11"
                        {...form.register(`persons.${index}.profession` as any)}
                      />
                      {form.formState.errors.persons?.[index]?.profession && (
                        <p className="text-sm text-destructive">
                          {form.formState.errors.persons[index]?.profession?.message}
                        </p>
                      )}
                    </div>
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.nationality`}>Nationalité *</Label>
                        <Controller
                          name={`persons.${index}.nationality` as any}
                          control={form.control}
                          render={({ field }) => (
                            <NationalitySelect
                              value={field.value || undefined}
                              onValueChange={field.onChange}
                            />
                          )}
                        />
                        {form.formState.errors.persons?.[index]?.nationality && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.nationality?.message}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className={`grid gap-4 ${watchedFamilyStatuses[index] === FamilyStatus.MARIE ? "grid-cols-2" : "grid-cols-1"}`}>
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.familyStatus`}>Statut familial *</Label>
                        <Controller
                          name={`persons.${index}.familyStatus` as any}
                          control={form.control}
                          render={({ field }) => (
                            <Select
                              value={field.value ?? undefined}
                              onValueChange={(value) => {
                                field.onChange(value);
                                if (value !== FamilyStatus.MARIE) {
                                  form.setValue(`persons.${index}.matrimonialRegime` as any, undefined);
                                }
                              }}
                            >
                              <SelectTrigger className="w-full h-11">
                                <SelectValue placeholder="Sélectionner" />
                              </SelectTrigger>
                              <SelectContent>
                                {Object.values(FamilyStatus).map((status) => (
                                  <SelectItem key={status} value={status}>
                                    {FAMILY_STATUS_LABELS[status] ?? status}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                        {form.formState.errors.persons?.[index]?.familyStatus && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.familyStatus?.message}
                          </p>
                        )}
                      </div>
                      {watchedFamilyStatuses[index] === FamilyStatus.MARIE && (
                        <div className="space-y-2">
                          <Label htmlFor={`persons.${index}.matrimonialRegime`}>Régime matrimonial *</Label>
                          <Controller
                            name={`persons.${index}.matrimonialRegime` as any}
                            control={form.control}
                            render={({ field }) => (
                              <Select
                                value={field.value ?? undefined}
                                onValueChange={field.onChange}
                              >
                                <SelectTrigger className="w-full h-11">
                                  <SelectValue placeholder="Sélectionner" />
                                </SelectTrigger>
                                <SelectContent>
                                  {Object.values(MatrimonialRegime).map((regime) => (
                                    <SelectItem key={regime} value={regime}>
                                      {MATRIMONIAL_REGIME_LABELS[regime] ?? regime}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          />
                          <p className="text-xs text-muted-foreground">
                            Sans contrat signé chez un notaire, choisissez « Communauté réduite aux acquêts ». En cas de
                            doute, la page « Mariage » de votre livret de famille l&apos;indique.
                          </p>
                          {form.formState.errors.persons?.[index]?.matrimonialRegime && (
                            <p className="text-sm text-destructive">
                              {form.formState.errors.persons[index]?.matrimonialRegime?.message}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.birthPlace`}>Lieu de naissance *</Label>
                        <Input
                          className="h-11"
                          {...form.register(`persons.${index}.birthPlace` as any)}
                        />
                        {form.formState.errors.persons?.[index]?.birthPlace && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.birthPlace?.message}
                          </p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`persons.${index}.birthDate`}>Date de naissance *</Label>
                        <Controller
                          name={`persons.${index}.birthDate` as any}
                          control={form.control}
                          render={({ field }) => (
                            <DateInput
                              id={`persons.${index}.birthDate`}
                              name={field.name}
                              value={field.value ? toDateValue(field.value as any) : undefined}
                              onChange={(val) => field.onChange(val || undefined)}
                              onBlur={field.onBlur}
                              autoComplete="bday"
                              fromYear={new Date().getFullYear() - 120}
                              toYear={new Date().getFullYear()}
                              aria-invalid={!!form.formState.errors.persons?.[index]?.birthDate}
                            />
                          )}
                        />
                        {form.formState.errors.persons?.[index]?.birthDate && (
                          <p className="text-sm text-destructive">
                            {form.formState.errors.persons[index]?.birthDate?.message}
                          </p>
                        )}
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
          {isLastPerson && personFields.length < 2 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const newIndex = personFields.length;
                appendPerson({ ...emptyPerson } as any);
                setClientInfoPersonIdx(newIndex);
                setOpenAccordionValue(`person-${newIndex}`);
              }}
              className="w-full h-11 gap-2 border-dashed"
            >
              <Plus className="h-4 w-4" />
              Une autre personne est locataire
            </Button>
          )}

          <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Confirmer la suppression</DialogTitle>
                <DialogDescription>
                  {personToDeleteIndex !== null && (() => {
                    const person = form.watch(`persons.${personToDeleteIndex}` as any);
                    const personName = person?.firstName && person?.lastName 
                      ? `${person.firstName} ${person.lastName}`
                      : person?.email || "Cette personne";
                    return `Êtes-vous sûr de vouloir supprimer ${personName} ?`;
                  })()}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeleteDialogOpen(false);
                    setPersonToDeleteIndex(null);
                  }}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={async () => {
                    if (personToDeleteIndex === null) return;
                    await handleRemovePerson(personToDeleteIndex);
                    toast.success("Personne supprimée");
                    setDeleteDialogOpen(false);
                    setPersonToDeleteIndex(null);
                  }}
                >
                  Confirmer
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    );
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    // Empêcher la soumission automatique avec Entrée sauf si on est sur le dernier step et qu'on clique explicitement sur Soumettre
    if (e.key === 'Enter' && currentStep < STEPS.length - 1) {
      e.preventDefault();
    }
  };

  const renderDocuments = () => {
    const persons = personsWatch || [];
    // Contrat de mariage (hors communauté légale) ou convention de PACS, selon la première personne
    const maritalKind = getMaritalDocumentKind(
      form.watch(`persons.0.familyStatus` as any) as FamilyStatus | undefined,
      form.watch(`persons.0.matrimonialRegime` as any) as MatrimonialRegime | undefined
    );
    
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pièces jointes</CardTitle>
          <CardDescription>Ajoutez les documents obligatoires.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Documents Locataire *</h3>
            {clientType === ClientType.PERSONNE_MORALE ? (
              <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
                {form.watch("entreprise.isRegistered" as any) !== "no" && (
                <div className="min-w-0 w-full overflow-visible">
                  <DocumentUploaded token={intakeLink.token} documentKind="KBIS">
                    <FileUpload
                      label="KBIS *"
                      multiple
                      value={kbisFile}
                      onChange={(file) => {
                        setKbisFile(file);
                        if (kbisRef.current) {
                          const dt = new DataTransfer();
                          if (file) dt.items.add(file);
                          kbisRef.current.files = dt.files;
                        }
                      }}
                      disabled={isSubmitting}
                      uploadToken={intakeLink.token}
                      documentKind="KBIS"
                      documentClientId={client?.id}
                      onUploadStateChange={handleUploadStateChange}
                    />
                  </DocumentUploaded>
                </div>
                )}
                <div className="min-w-0 w-full overflow-visible">
                  <DocumentUploaded token={intakeLink.token} documentKind="STATUTES">
                    <FileUpload
                      label="Statuts *"
                      multiple
                      value={statutesFile}
                      onChange={(file) => {
                        setStatutesFile(file);
                        if (statutesRef.current) {
                          const dt = new DataTransfer();
                          if (file) dt.items.add(file);
                          statutesRef.current.files = dt.files;
                        }
                      }}
                      disabled={isSubmitting}
                      uploadToken={intakeLink.token}
                      documentKind="STATUTES"
                      documentClientId={client?.id}
                      onUploadStateChange={handleUploadStateChange}
                    />
                  </DocumentUploaded>
                </div>
              </div>
            ) : (
              <>
                {/* Documents pour chaque personne */}
                {persons.map((person, index) => {
                  const personName = person.firstName && person.lastName
                    ? `${person.firstName} ${person.lastName}`
                    : `Personne ${index + 1}`;
                  const personRefs = personDocumentRefs.current[index];
                  const personFiles = personDocumentFiles[index] || { idIdentity: null };
                  
                  return (
                    <div key={index} className="space-y-4 border rounded-lg p-4 min-w-0 w-full overflow-visible">
                      <h4 className="text-md font-medium">
                        Documents de {personName} {index === 0 && "(Principale)"} *
                      </h4>
                      <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
                        <div className="min-w-0 w-full overflow-visible">
                          <DocumentUploaded
                            token={intakeLink.token}
                            documentKind="ID_IDENTITY"
                            personIndex={index}
                          >
                            <FileUpload
                              label="Pièce d'identité *"
                              multiple
                              value={personFiles.idIdentity}
                              onChange={(file) => {
                                setPersonDocumentFiles(prev => ({
                                  ...prev,
                                  [index]: { ...prev[index], idIdentity: file }
                                }));
                                if (personRefs?.idIdentity.current) {
                                  const dt = new DataTransfer();
                                  if (file) dt.items.add(file);
                                  personRefs.idIdentity.current.files = dt.files;
                                }
                              }}
                              disabled={isSubmitting}
                              uploadToken={intakeLink.token}
                              documentKind="ID_IDENTITY"
                              documentClientId={client?.id}
                              personIndex={index}
                              onUploadStateChange={handleUploadStateChange}
                            />
                          </DocumentUploaded>
                        </div>
                        <BirthCertificateUpload
                          token={intakeLink.token}
                          clientId={client?.id}
                          disabled={isSubmitting}
                          personIndex={index}
                          birthPlace={person.birthPlace}
                          onUploadStateChange={handleUploadStateChange}
                        />
                      </div>
                    </div>
                  );
                })}
                
                {/* Documents communs au client (contrat de mariage, convention de PACS) */}
                {persons.length > 0 && (
                  <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
                    {maritalKind === "CONTRAT_DE_MARIAGE" && (
                      <div className="min-w-0 w-full overflow-visible">
                        <DocumentUploaded
                          token={intakeLink.token}
                          documentKind="CONTRAT_DE_MARIAGE"
                        >
                          <FileUpload
                            label="Contrat de mariage *"
                            multiple
                            value={contratDeMariageFile}
                            onChange={(file) => {
                              setContratDeMariageFile(file);
                              if (contratDeMariageRef.current) {
                                const dt = new DataTransfer();
                                if (file) dt.items.add(file);
                                contratDeMariageRef.current.files = dt.files;
                              }
                            }}
                            disabled={isSubmitting}
                            uploadToken={intakeLink.token}
                            documentKind="CONTRAT_DE_MARIAGE"
                            documentClientId={client?.id}
                            onUploadStateChange={handleUploadStateChange}
                          />
                        </DocumentUploaded>
                      </div>
                    )}
                    {maritalKind === "CONTRAT_DE_PACS" && (
                      <div className="min-w-0 w-full overflow-visible">
                        <DocumentUploaded
                          token={intakeLink.token}
                          documentKind="CONTRAT_DE_PACS"
                        >
                          <FileUpload
                            label="Convention de PACS *"
                            multiple
                            value={contratDePacsFile}
                            onChange={(file) => {
                              setContratDePacsFile(file);
                              if (contratDePacsRef.current) {
                                const dt = new DataTransfer();
                                if (file) dt.items.add(file);
                                contratDePacsRef.current.files = dt.files;
                              }
                            }}
                            disabled={isSubmitting}
                            uploadToken={intakeLink.token}
                            documentKind="CONTRAT_DE_PACS"
                            documentClientId={client?.id}
                            onUploadStateChange={handleUploadStateChange}
                          />
                        </DocumentUploaded>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            
            {intakeLink.bail && (
              <label className="flex items-start gap-3 rounded-xl border p-4 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  checked={termsConfirmed}
                  onChange={(event) => setTermsConfirmed(event.target.checked)}
                  disabled={isSubmitting}
                />
                {intakeLink.bail.bailFamily === "COMMERCIAL" ? (
                <span className="text-sm">
                  Je confirme le loyer de <strong>{formatCurrency(Number(intakeLink.bail.rentAmount ?? 0))}</strong> hors taxes par mois
                  {intakeLink.bail.commercialTerms?.rentPeriodicity ? (
                    <> (paiement {RENT_PERIODICITY_LABELS[intakeLink.bail.commercialTerms.rentPeriodicity]?.toLowerCase()})</>
                  ) : null}
                  {intakeLink.bail.effectiveDate ? (
                    <>
                      , la prise d&apos;effet du bail le <strong>{formatDate(intakeLink.bail.effectiveDate)}</strong>
                    </>
                  ) : null}
                  {intakeLink.bail.commercialTerms?.activity ? (
                    <>
                      {" "}et l&apos;activité « <strong>{intakeLink.bail.commercialTerms.activity}</strong> »
                    </>
                  ) : null}
                  , convenus avec le propriétaire.
                </span>
                ) : (
                <span className="text-sm">
                  Je confirme le loyer de{" "}
                  <strong>{formatCurrency(Number(intakeLink.bail.rentAmount ?? 0))}</strong> hors charges, les charges de{" "}
                  <strong>{formatCurrency(Number(intakeLink.bail.monthlyCharges ?? 0))}</strong> par mois
                  {intakeLink.bail.effectiveDate ? (
                    <>
                      {" "}et l&apos;entrée dans le logement le <strong>{formatDate(intakeLink.bail.effectiveDate)}</strong>
                    </>
                  ) : null}
                  , convenus avec le propriétaire.
                </span>
                )}
              </label>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  const renderStepContent = () => {
    const stepId = STEPS[currentStep]?.id;
    switch (stepId) {
      case "overview":
        return renderOverviewStep();
      case "clientType":
        return renderClientTypeStep();
      case "clientInfo":
        return renderClientInfoStep();
      case "documents":
        return renderDocuments();
      default:
        return null;
    }
  };

  return (
    <div className="relative h-full flex flex-col overflow-hidden bg-background">
      {/* Loader overlay */}
      {(isSaving || isSubmitting) && (
        <div className="fixed inset-0 bg-background/90 backdrop-blur-sm z-100 flex items-center justify-center animate-in fade-in duration-300">
          <div className="flex flex-col items-center gap-8 w-full max-w-md px-6">
            <div className="relative animate-pulse">
              <Image
                src="/logoLarge.png"
                alt="BailNotarie"
                width={200}
                height={60}
                className="h-16 sm:h-20 w-auto opacity-90"
                priority
              />
            </div>
            
            {isSubmitting ? (
              <>
                {/* Barre de progression */}
                <div className="w-full space-y-4">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-foreground">
                      {submissionProgress.currentStepName || "Traitement en cours..."}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {submissionProgress.step}/{submissionProgress.totalSteps}
                    </span>
                  </div>
                  
                  {/* Barre de progression principale */}
                  <Progress 
                    value={(submissionProgress.step / submissionProgress.totalSteps) * 100} 
                    className="h-3"
                  />
                  
                  {/* Étapes détaillées */}
                  <div className="space-y-2 mt-4">
                    {[
                      { id: 1, name: "Vérification des données" },
                      { id: 2, name: "Soumission du formulaire" },
                      { id: 3, name: "Redirection..." },
                    ].map((step) => {
                      const isCompleted = step.id < submissionProgress.step;
                      const isCurrent = step.id === submissionProgress.step;
                      
                      return (
                        <div
                          key={step.id}
                          className={`flex items-center gap-3 text-sm transition-all duration-300 ${
                            isCompleted
                              ? "text-foreground"
                              : isCurrent
                              ? "text-primary font-medium"
                              : "text-muted-foreground"
                          }`}
                        >
                          <div
                            className={`flex items-center justify-center w-6 h-6 rounded-full border-2 transition-all duration-300 ${
                              isCompleted
                                ? "bg-primary border-primary text-primary-foreground"
                                : isCurrent
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-muted bg-background text-muted-foreground"
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="h-3 w-3" />
                            ) : isCurrent ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <span className="text-xs">{step.id}</span>
                            )}
                          </div>
                          <span>{step.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <div className="flex flex-col items-center gap-1">
                  <p className="text-sm font-medium text-foreground">
                    Enregistrement en cours...
                  </p>
                  <p className="text-xs text-muted-foreground text-center max-w-xs px-4">
                    Vos données sont en cours d'enregistrement, veuillez patienter
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* Header — même structure que le formulaire propriétaire */}
      <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b bg-background">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={isSubmitting || isSaving}
          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
        >
          <ArrowLeftIcon className="h-5 w-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm leading-tight">Formulaire locataire</p>
          <p className="text-xs text-muted-foreground">
            {STEPS[currentStep].title} · Étape {currentStep + 1}/{STEPS.length}
          </p>
        </div>
        <button
          type="button"
          onClick={handleManualSave}
          disabled={isSubmitting || isSaving || isFileUploading}
          className="text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 px-2 py-1 rounded-md hover:bg-muted"
        >
          {isSaving ? "Enregistrement..." : "Enregistrer"}
        </button>
      </div>
      {/* Barre de progression fine */}
      <div className="shrink-0 h-0.5 bg-muted">
        <div
          className="h-full bg-primary transition-all duration-300 ease-out"
          style={{ width: `${((currentStep + 1) / STEPS.length) * 100}%` }}
        />
      </div>

      <form
        onSubmit={form.handleSubmit(onSubmit, onError)}
        onKeyDown={handleFormKeyDown}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-6">
          {renderStepContent()}
        </div>
        {/* Inputs file cachés pour les refs */}
        <input type="file" ref={kbisRef} name="kbis" className="hidden" />
        <input type="file" ref={statutesRef} name="statutes" className="hidden" />
        <input type="file" ref={contratDeMariageRef} name="contratDeMariage" className="hidden" />
        <input type="file" ref={contratDePacsRef} name="contratDePacs" className="hidden" />
        {/* Inputs file cachés pour les documents par personne */}
        {personsWatch?.map((_, index) => {
          const personRefs = personDocumentRefs.current[index];
          return (
            <React.Fragment key={index}>
              <input type="file" ref={personRefs?.idIdentity} name={`person_${index}_idIdentity`} className="hidden" />
            </React.Fragment>
          );
        })}

        {/* Footer — toujours visible, au-dessus du clavier */}
        <div
          className="shrink-0 border-t bg-background px-4 py-3"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
        >
          <Button
            type="button"
            onClick={currentStep < STEPS.length - 1 ? handleNext : () => form.handleSubmit(onSubmit, onError)()}
            disabled={isSubmitting || isSaving || isFileUploading}
            className="w-full h-12 text-base"
          >
            {isSubmitting ? "Envoi en cours..." : currentStep < STEPS.length - 1 ? "Continuer" : "Soumettre"}
          </Button>
        </div>
      </form>
    </div>
  );
}

