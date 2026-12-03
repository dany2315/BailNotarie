import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Données du dossier sur la fiche de l'équipe (propriétaire, locataire, bien, bail), présentées comme dans
 * l'espace notaire : un bloc par sujet, une ligne « libellé · valeur » par donnée, un crayon par ligne
 * (data-edit-row.tsx). Composants de présentation, sans état.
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
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-5 pb-0.5 pt-3.5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 className="text-[16px] font-semibold leading-snug">{title}</h2>
          {subtitle && <p className="text-[12.5px] text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="flex flex-col pb-2">{children}</div>
    </section>
  );
}

/** Un groupe de données (« Identité », « Loyer et charges »…) : petit titre et pastilles, actions à droite, puis les lignes. */
export function DataGroup({
  title,
  actions,
  tags,
  children,
}: {
  title: ReactNode;
  actions?: ReactNode;
  /** Contrôles et demandes en cours, en pastilles à côté du titre. */
  tags?: ReactNode;
  /** Ancien résumé « Manquant : … » : les lignes le disent déjà, il n'est plus affiché. */
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col pt-2.5">
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{title}</p>
          {tags}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
      {/* Lignes sur trois colonnes seulement si le bloc est assez large (pas dans la colonne étroite à côté du panneau). */}
      {children && <dl className="@container flex flex-col">{children}</dl>}
    </div>
  );
}

/** Une donnée en lecture seule : libellé, valeur, et la place du crayon pour rester alignée. */
export function DataRow({ label, value, missing = false }: { label: ReactNode; value?: ReactNode; missing?: boolean }) {
  const empty = value == null || value === "";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-5 py-1 @md:grid-cols-[minmax(7.5rem,10rem)_minmax(0,1fr)_auto] @md:gap-x-4">
      <dt className="col-span-2 pt-1 text-[12.5px] text-muted-foreground @md:col-span-1 @md:pt-0">{label}</dt>
      <dd
        className={cn(
          "min-w-0 whitespace-pre-line break-words py-1.5 text-[14px] font-medium",
          empty && (missing ? "font-semibold text-red-700" : "font-normal text-muted-foreground"),
        )}
      >
        {empty ? (missing ? "Manquant" : "—") : value}
      </dd>
      <span className="size-8" aria-hidden />
    </div>
  );
}
