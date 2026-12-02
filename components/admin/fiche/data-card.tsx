import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Données du dossier sur la fiche de l'équipe (propriétaire, locataire, bien, bail), présentées comme dans
 * l'espace notaire : un bloc par sujet, une ligne « libellé · valeur » par donnée. Les actions de l'équipe
 * (modifier, demander, registre…) restent en haut de chaque groupe. Composants de présentation, sans état.
 */

/** Une section de la fiche (« Propriétaire », « Le bien »…). */
export function DataSection({
  id,
  title,
  subtitle,
  actions,
  children,
}: {
  id?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-64 overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pb-1 pt-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-[17px] font-semibold leading-snug">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="flex flex-col pb-2">{children}</div>
    </section>
  );
}

/** Un groupe de données (« Identité », « Loyer et charges »…) : petit titre, actions à droite, puis les lignes. */
export function DataGroup({
  title,
  actions,
  tags,
  note,
  children,
}: {
  title: ReactNode;
  actions?: ReactNode;
  /** Contrôles et demandes en cours, en pastilles sous le titre. */
  tags?: ReactNode;
  /** Ce qui manque, en rouge. */
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col pt-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{title}</p>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      {(tags || note) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-5 pb-1">
          {note && <span className="text-[13px] font-semibold text-red-700">{note}</span>}
          {tags}
        </div>
      )}
      {children && <dl className="flex flex-col">{children}</dl>}
    </div>
  );
}

/** Une donnée : libellé à gauche, valeur à droite (dessous sur téléphone). */
export function DataRow({ label, value, missing = false }: { label: ReactNode; value?: ReactNode; missing?: boolean }) {
  const empty = value == null || value === "";
  return (
    <div className="grid grid-cols-1 gap-0.5 px-5 py-1.5 sm:grid-cols-[minmax(8rem,11rem)_minmax(0,1fr)] sm:items-baseline sm:gap-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className={cn("whitespace-pre-line break-words text-[14px] font-medium", (missing || empty) && "text-red-700", empty && !missing && "font-normal text-muted-foreground")}>
        {empty ? (missing ? "Manquant" : "Non renseigné") : value}
      </dd>
    </div>
  );
}
