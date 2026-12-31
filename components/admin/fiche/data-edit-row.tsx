"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateInput } from "@/components/ui/date-picker";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { PhoneInput } from "@/components/ui/phone-input";
import type { AddressData } from "@/lib/types/address";
import { FieldInput, type GroupField } from "@/components/admin/inline-field-editor";
import { BAIL_TERM_OPTIONS, type BailTermInput } from "@/components/admin/bail-terms-editor";
import { COMPLEX_OPTIONS, LEGAL_OPTIONS, SUBDIVISION_OPTIONS, TYPE_OPTIONS } from "@/components/admin/property-editors";
import { updatePartyFieldAdmin } from "@/lib/actions/admin-bail";
import { updateBailTermsAdmin } from "@/lib/actions/admin-bail-edit";
import { updatePropertyDetailsAdmin } from "@/lib/actions/admin-property";
import { EFFECTIVE_DATE_MIN_YEAR } from "@/lib/bail/dates";
import { EffectiveDateNotice } from "@/components/shared/effective-date-notice";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { DESIGNATION_LABELS, DESIGNATION_MAX } from "@/lib/utils/designation";

/*
 * Une donnée de la fiche dossier, modifiable sur place : libellé, valeur, et un crayon. Le crayon ouvre la
 * saisie dans la ligne même (Entrée ou ✓ pour enregistrer, Échap ou ✕ pour annuler). Chaque champ passe par
 * la même action serveur et les mêmes règles qu'avant (plafond du dépôt, bail commercial ou d'habitation…).
 */

type Save = () => Promise<{ success: true } | { success: false; error: string }>;

function Row({
  label,
  display,
  missing,
  locked,
  input,
  dirty,
  onOpen,
  onSave,
  onCancel,
  editing,
  saving,
}: {
  label: string;
  display: React.ReactNode;
  missing?: boolean;
  locked?: boolean;
  input: React.ReactNode;
  dirty: boolean;
  onOpen: () => void;
  onSave: () => void;
  onCancel: () => void;
  editing: boolean;
  saving: boolean;
}) {
  const empty = display == null || display === "";
  return (
    <div
      className={cn(
        "group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-5 py-1 @md:grid-cols-[minmax(7.5rem,10rem)_minmax(0,1fr)_auto] @md:gap-x-4",
        editing && "bg-primary/[0.03]",
      )}
      onKeyDown={(event) => {
        if (editing && event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <dt className="col-span-2 pt-1 text-[12.5px] text-muted-foreground @md:col-span-1 @md:pt-0">{label}</dt>
      <dd className="min-w-0 py-0.5">
        {editing ? (
          input
        ) : (
          <span className={cn("block whitespace-pre-line break-words text-[14px] font-medium", empty && (missing ? "font-semibold text-red-700" : "font-normal text-muted-foreground"))}>
            {empty ? (missing ? "Manquant" : "—") : display}
          </span>
        )}
      </dd>
      <span className="flex items-center justify-end">
        {locked ? null : editing ? (
          <span className="flex items-center gap-0.5">
            <Button type="button" size="icon" className="size-8" disabled={saving || !dirty} onClick={onSave} aria-label={`Enregistrer : ${label}`}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-4" strokeWidth={3} />}
            </Button>
            <Button type="button" size="icon" variant="ghost" className="size-8" disabled={saving} onClick={onCancel} aria-label="Annuler">
              <X className="size-4" />
            </Button>
          </span>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              empty && missing ? "text-red-700" : "opacity-60 group-hover:opacity-100 focus-visible:opacity-100",
            )}
            title={`Modifier : ${label}`}
          >
            <Pencil className="size-3.5" />
            <span className="sr-only">Modifier : {label}</span>
          </button>
        )}
      </span>
    </div>
  );
}

/** État commun d'une ligne : valeur en cours, ouverture, enregistrement. */
function useEditing(initial: string, label: string) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!editing) setDraft(initial);
  }, [initial, editing]);
  const run = async (save: Save) => {
    setSaving(true);
    const result = await save();
    setSaving(false);
    if (!result.success) {
      toast.error(`${label} : ${result.error}`);
      return;
    }
    toast.success(`${label} enregistré`);
    setEditing(false);
    // Certaines actions ne revalident pas la fiche dossier : on la recharge pour afficher la nouvelle valeur.
    router.refresh();
  };
  return {
    editing,
    draft,
    setDraft,
    saving,
    run,
    open: () => {
      setDraft(initial);
      setEditing(true);
    },
    cancel: () => {
      setDraft(initial);
      setEditing(false);
    },
  };
}

function Choice({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="h-9 w-full">
        <SelectValue placeholder="Choisir" />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([key, optionLabel]) => (
          <SelectItem key={key} value={key}>
            {optionLabel}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Donnée d'une personne ou d'une société (identité, coordonnées, situation familiale…). */
export function PartyDataRow({
  entity,
  id,
  field,
  display,
  locked,
}: {
  entity: "person" | "entreprise";
  id: string;
  field: GroupField;
  display: string;
  locked?: boolean;
}) {
  const e = useEditing(field.value ?? "", field.label);
  const inputId = `data-${entity}-${id}-${field.field}`;
  const save = () => {
    const value = e.draft.trim();
    if (!value) return toast.error(`${field.label} : la valeur ne peut pas être vide`);
    e.run(() => updatePartyFieldAdmin({ entity, id, field: field.field, value }));
  };
  return (
    <Row
      label={field.label}
      display={display}
      missing={field.missing}
      locked={locked}
      editing={e.editing}
      saving={e.saving}
      dirty={e.draft.trim() !== (field.value ?? "") && e.draft.trim() !== ""}
      onOpen={e.open}
      onCancel={e.cancel}
      onSave={save}
      input={<FieldInput id={inputId} kind={field.kind} value={e.draft} onChange={e.setDraft} onEnter={save} />}
    />
  );
}

const COMMERCIAL_TYPES = ["COMMERCIAL_3_6_9", "COMMERCIAL_DEROGATOIRE"];
const MONEY = ["rentAmount", "monthlyCharges", "securityDeposit"];

/** Condition du bail (type, prise d'effet, loyer, charges, jour de paiement, dépôt de garantie). */
export function BailDataRow({
  bailId,
  label,
  display,
  missing,
  field,
  locked,
}: {
  bailId: string;
  label: string;
  display: string | null;
  missing?: boolean;
  field: BailTermInput;
  locked?: boolean;
}) {
  const pathname = usePathname();
  const e = useEditing(field.value ?? "", label);
  const inputId = `data-bail-${bailId}-${field.field}`;
  const year = new Date().getFullYear();
  const options = BAIL_TERM_OPTIONS[field.field];
  const save = () => {
    const value = e.draft.trim();
    if (!value && !field.optional) return toast.error(`${label} : la valeur ne peut pas être vide`);
    // Le type de bail décide de l'usage (habitation ou commercial) : les deux partent ensemble.
    const values: Record<string, string> =
      field.field === "bailType" ? { bailType: value, bailFamily: COMMERCIAL_TYPES.includes(value) ? "COMMERCIAL" : "HABITATION" } : { [field.field]: value };
    e.run(() => updateBailTermsAdmin({ bailId, values, revalidate: pathname }));
  };
  const input = options ? (
    <Choice id={inputId} value={e.draft} onChange={e.setDraft} options={options} />
  ) : field.field === "effectiveDate" || field.field === "endDate" ? (
    <div className="flex flex-col gap-1.5">
      <DateInput
        id={inputId}
        value={e.draft}
        onChange={e.setDraft}
        fromYear={field.field === "effectiveDate" ? EFFECTIVE_DATE_MIN_YEAR : year - 30}
        toYear={year + 30}
      />
      {field.field === "effectiveDate" && <EffectiveDateNotice value={e.draft} />}
    </div>
  ) : (
    <div className="relative">
      <Input
        id={inputId}
        autoFocus
        inputMode="numeric"
        autoComplete="off"
        className="h-9 pr-16"
        value={e.draft}
        onChange={(event) => e.setDraft(event.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
        }}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
        {MONEY.includes(field.field) ? "€" : "du mois"}
      </span>
    </div>
  );
  return (
    <Row
      label={label}
      display={display}
      missing={missing}
      locked={locked}
      editing={e.editing}
      saving={e.saving}
      dirty={e.draft.trim() !== (field.value ?? "")}
      onOpen={e.open}
      onCancel={e.cancel}
      onSave={save}
      input={
        <div className="flex flex-col gap-1">
          {input}
          {field.help && <span className="text-[12px] text-muted-foreground">{field.help}</span>}
        </div>
      }
    />
  );
}

export type PropertyDataField =
  | "label"
  | "address"
  | "type"
  | "surfaceM2"
  | "legalStatus"
  | "syndicName"
  | "syndicEmail"
  | "syndicPhone"
  | "subdivisionOver10Years"
  | "designationUpToDate"
  | "designationChanges"
  | "complexType"
  | "outbuildings";

const PROPERTY_OPTIONS: Partial<Record<PropertyDataField, Record<string, string>>> = {
  type: TYPE_OPTIONS,
  legalStatus: LEGAL_OPTIONS,
  subdivisionOver10Years: SUBDIVISION_OPTIONS,
  designationUpToDate: DESIGNATION_LABELS,
  complexType: COMPLEX_OPTIONS,
};
/** Champs qui peuvent être vidés. */
const PROPERTY_OPTIONAL: PropertyDataField[] = ["label", "syndicName", "syndicEmail", "syndicPhone", "outbuildings", "designationChanges"];

/** Donnée du bien (adresse, type, surface, régime…). */
export function PropertyDataRow({
  propertyId,
  field,
  label,
  value,
  display,
  missing,
  locked,
}: {
  propertyId: string;
  field: PropertyDataField;
  label: string;
  /** Valeur actuelle brute (code de la liste, surface en m²…). */
  value: string | null;
  display: string | null;
  missing?: boolean;
  locked?: boolean;
}) {
  const pathname = usePathname();
  const initial = field === "surfaceM2" ? (value ?? "").replace(".", ",") : (value ?? "");
  const e = useEditing(initial, label);
  const [address, setAddress] = React.useState<AddressData | null>(null);
  const [addressError, setAddressError] = React.useState<string | undefined>();
  const inputId = `data-property-${propertyId}-${field}`;
  const options = PROPERTY_OPTIONS[field];
  const optional = PROPERTY_OPTIONAL.includes(field);

  const save = () => {
    const text = e.draft.trim();
    let values: Record<string, unknown>;
    if (field === "address") {
      if (!address || address.fullAddress !== e.draft) {
        setAddressError("Choisissez l'adresse dans la liste proposée");
        return;
      }
      values = { address };
    } else if (field === "surfaceM2") {
      const surface = Number(text.replace(",", "."));
      if (!text || Number.isNaN(surface) || surface <= 0) return toast.error("La surface doit être supérieure à 0 m².");
      values = { surfaceM2: surface };
    } else {
      if (!text && !optional) return toast.error(`${label} : la valeur ne peut pas être vide`);
      values = { [field]: text || null };
    }
    e.run(() => updatePropertyDetailsAdmin({ propertyId, values, revalidate: pathname }));
  };

  const input =
    field === "address" ? (
      <AddressAutocomplete
        value={e.draft}
        onChange={(next) => {
          e.setDraft(next);
          setAddress(null);
          setAddressError(undefined);
        }}
        onAddressSelect={(data) => {
          e.setDraft(data.fullAddress);
          setAddress(data);
          setAddressError(undefined);
        }}
        placeholder="Rechercher une adresse..."
        error={addressError}
      />
    ) : options ? (
      <Choice id={inputId} value={e.draft} onChange={e.setDraft} options={options} />
    ) : field === "designationChanges" ? (
      <Textarea id={inputId} autoFocus rows={3} maxLength={DESIGNATION_MAX} value={e.draft} onChange={(event) => e.setDraft(event.target.value)} />
    ) : field === "syndicPhone" ? (
      // Même champ que le téléphone du propriétaire et du locataire : choix du pays, numéro complet au format international.
      <div
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
        }}
      >
        <PhoneInput id={inputId} value={e.draft || undefined} onChange={(next) => e.setDraft(next || "")} defaultCountry="FR" />
      </div>
    ) : (
      <div className="relative">
        <Input
          id={inputId}
          autoFocus
          inputMode={field === "surfaceM2" ? "decimal" : undefined}
          type={field === "syndicEmail" ? "email" : "text"}
          autoComplete="off"
          className={cn("h-9", field === "surfaceM2" && "pr-10")}
          value={e.draft}
          maxLength={field === "outbuildings" ? 500 : 200}
          onChange={(event) => e.setDraft(field === "surfaceM2" ? event.target.value.replace(/[^\d.,]/g, "") : event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              save();
            }
          }}
        />
        {field === "surfaceM2" && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">m²</span>}
      </div>
    );

  return (
    <Row
      label={label}
      display={display}
      missing={missing}
      locked={locked}
      editing={e.editing}
      saving={e.saving}
      dirty={e.draft.trim() !== initial && (optional || e.draft.trim() !== "")}
      onOpen={() => {
        setAddress(null);
        setAddressError(undefined);
        e.open();
      }}
      onCancel={e.cancel}
      onSave={save}
      input={input}
    />
  );
}
