import { DataChangeAction, DataChangeSource, Prisma, PrismaClient, Role } from '@prisma/client'
import { currentDataChangeContext, type DataChangeContext } from './fiche/journal'
import { DIAGNOSTIC_DECISION_LABELS, DIAGNOSTIC_ITEM_LABELS, journalValue, trackedFields, type JournalEntity } from './fiche/journal-fields'
import { documentKindLabels } from './utils/document-labels'

const globalForPrisma = globalThis as unknown as {
  prismaBase: PrismaClient | undefined
}

/** Client sans extension : lectures et écritures du journal lui-même. */
const base = globalForPrisma.prismaBase ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prismaBase = base

const TEAM_ROLES: string[] = [Role.ADMINISTRATEUR, Role.OPERATEUR, Role.REVIEWER]

/**
 * Auteur d'une modification faite sans contexte explicite : l'utilisateur connecté (équipe, notaire ou client),
 * sinon un traitement automatique (tâche de fond, paiement, script).
 */
async function contextFromSession(): Promise<DataChangeContext> {
  try {
    const [{ auth }, { headers }] = await Promise.all([import('./auth'), import('next/headers')])
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return { source: DataChangeSource.SYSTEM }
    const user = await base.user.findUnique({ where: { id: session.user.id }, select: { id: true, name: true, email: true, role: true } })
    if (!user) return { source: DataChangeSource.SYSTEM }
    const source = TEAM_ROLES.includes(user.role)
      ? DataChangeSource.TEAM
      : user.role === Role.NOTAIRE
        ? DataChangeSource.NOTAIRE
        : DataChangeSource.CLIENT_FORM
    return { source, actorId: user.id, actorName: user.name || user.email }
  } catch {
    // Hors d'une requête (tâche de fond, script) : pas de session.
    return { source: DataChangeSource.SYSTEM }
  }
}

type Row = Record<string, any>

interface Scope {
  clientId?: string | null
  personId?: string | null
  entrepriseId?: string | null
  propertyId?: string | null
  bailId?: string | null
}

interface ModelSpec {
  entity: JournalEntity
  /** Colonnes lues en plus des champs suivis : rattachement au dossier et libellé. */
  extra: string[]
  scope(row: Row): Scope
  label(row: Row): string | null
  /** Pièce ou décision : sa création et sa suppression font une seule ligne (pas une par champ). */
  event?: boolean
}

const personName = (row: Row) => [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email || null

/** Pièce retirée : détachée de sa fiche, son ancien rattachement est dans archivedFrom. */
function documentScope(row: Row): Scope {
  const from = (row.archivedFrom ?? {}) as Scope
  return {
    clientId: row.clientId ?? from.clientId ?? null,
    personId: row.personId ?? from.personId ?? null,
    entrepriseId: row.entrepriseId ?? from.entrepriseId ?? null,
    propertyId: row.propertyId ?? from.propertyId ?? null,
    bailId: row.bailId ?? from.bailId ?? null,
  }
}

/** Modèles journalisés, par nom de modèle Prisma. */
const SPECS: Record<string, ModelSpec> = {
  person: { entity: 'person', extra: ['clientId'], scope: (r) => ({ clientId: r.clientId, personId: r.id }), label: personName },
  entreprise: {
    entity: 'entreprise',
    extra: ['clientId'],
    scope: (r) => ({ clientId: r.clientId, entrepriseId: r.id }),
    label: (r) => r.legalName || r.name || r.email || null,
  },
  client: { entity: 'client', extra: [], scope: (r) => ({ clientId: r.id }), label: () => null },
  property: { entity: 'property', extra: [], scope: (r) => ({ propertyId: r.id }), label: (r) => r.label || r.fullAddress || null },
  bail: { entity: 'bail', extra: [], scope: (r) => ({ bailId: r.id }), label: () => null },
  bailCommercialTerms: { entity: 'commercialTerms', extra: ['bailId'], scope: (r) => ({ bailId: r.bailId }), label: () => null },
  document: {
    entity: 'document',
    extra: ['personId', 'entrepriseId', 'clientId', 'propertyId', 'bailId', 'archivedFrom'],
    scope: documentScope,
    label: (r) => r.label || documentKindLabels[r.kind] || r.kind || null,
    event: true,
  },
  diagnosticDecision: {
    entity: 'diagnosticDecision',
    extra: ['propertyId', 'item', 'kind', 'note'],
    scope: (r) => ({ propertyId: r.propertyId }),
    label: (r) =>
      [`${DIAGNOSTIC_ITEM_LABELS[r.item] ?? r.item} : ${DIAGNOSTIC_DECISION_LABELS[r.kind] ?? r.kind}`, r.note ? `« ${r.note} »` : null]
        .filter(Boolean)
        .join(' · '),
    event: true,
  },
}

const selectOf = (spec: ModelSpec) =>
  Object.fromEntries([...trackedFields(spec.entity), ...spec.extra, 'id'].map((key) => [key, true])) as Record<string, true>

/** Valeur écrite par `data` pour un champ : la valeur simple, ou `{ set }` ; un calcul (`increment`…) est ignoré. */
function written(value: unknown): { ok: boolean; value?: unknown } {
  if (value === undefined) return { ok: false }
  if (value === null || value instanceof Date || Array.isArray(value) || typeof value !== 'object') return { ok: true, value }
  if ('set' in (value as object)) return { ok: true, value: (value as { set: unknown }).set }
  if ('toFixed' in (value as object)) return { ok: true, value } // Decimal
  return { ok: false }
}

type JournalRow = Omit<Prisma.DataChangeCreateManyInput, 'source'>

function head(spec: ModelSpec, row: Row, action: DataChangeAction): JournalRow {
  const scope = spec.scope(row)
  return {
    action,
    entity: spec.entity,
    entityId: row.id ?? null,
    label: spec.label(row),
    clientId: scope.clientId ?? null,
    personId: scope.personId ?? null,
    entrepriseId: scope.entrepriseId ?? null,
    propertyId: scope.propertyId ?? null,
    bailId: scope.bailId ?? null,
  }
}

/** Création : une ligne par champ renseigné (d'où vient chaque valeur), ou une seule pour une pièce ou une décision. */
function createdRows(spec: ModelSpec, row: Row): JournalRow[] {
  const first = head(spec, row, DataChangeAction.CREATE)
  if (spec.event) return [{ ...first, field: null, newValue: journalValue(row.kind) }]
  const rows = trackedFields(spec.entity)
    .map((field) => ({ field, value: journalValue(row[field]) }))
    // Cases non cochées par défaut (mobilier, installations) : rien à dire à la création.
    .filter((change) => change.value !== null && change.value !== 'false')
    .map((change) => ({ ...first, field: `${spec.entity}.${change.field}`, oldValue: null, newValue: change.value }))
  return rows.length ? rows : [{ ...first, field: null }]
}

function updatedRows(spec: ModelSpec, before: Row | null, after: Row, keys: string[]): JournalRow[] {
  const first = head(spec, { ...after, ...(before ?? {}) }, DataChangeAction.UPDATE)
  return keys
    .map((field) => ({ field, oldValue: before ? journalValue(before[field]) : null, newValue: journalValue(after[field]) }))
    .filter((change) => change.oldValue !== change.newValue)
    .map((change) => ({ ...first, field: `${spec.entity}.${change.field}`, oldValue: change.oldValue, newValue: change.newValue }))
}

const deletedRow = (spec: ModelSpec, row: Row): JournalRow => ({ ...head(spec, row, DataChangeAction.DELETE), field: null })

/** Écrit les lignes du journal ; ne bloque jamais l'écriture qu'elles décrivent. */
async function record(rows: JournalRow[], context: DataChangeContext | undefined) {
  if (rows.length === 0) return
  try {
    const who = context ?? (await contextFromSession())
    await base.dataChange.createMany({
      data: rows.map((row) => ({
        ...row,
        source: who.source,
        documentId: who.documentId ?? null,
        actorId: who.actorId ?? null,
        actorName: who.actorName ?? null,
      })),
    })
  } catch (error) {
    console.error('[journal] modification non journalisée', rows[0]?.entity, error)
  }
}

const trackedKeys = (spec: ModelSpec, data: unknown) =>
  Object.keys((data ?? {}) as object).filter((key) => trackedFields(spec.entity).includes(key))

/** Le résultat contient les colonnes dont le journal a besoin, même quand l'appel en choisit d'autres. */
function withSelect(spec: ModelSpec, args: any) {
  return args?.select ? { ...args, select: { ...args.select, ...selectOf(spec) } } : args
}

async function readOne(model: string, spec: ModelSpec, where: unknown): Promise<Row | null> {
  try {
    return await (base as any)[model].findUnique({ where, select: selectOf(spec) })
  } catch {
    return null
  }
}

async function readMany(model: string, spec: ModelSpec, where: unknown): Promise<Row[]> {
  try {
    return await (base as any)[model].findMany({ where, select: selectOf(spec), take: 500 })
  } catch {
    return []
  }
}

/**
 * Toute écriture sur un modèle du dossier : les champs suivis qui changent sont écrits dans le journal (ancienne et
 * nouvelle valeur, source, auteur), ainsi que les créations et suppressions. Les lectures « avant » se font hors de
 * la transaction en cours (valeur enregistrée) ; les valeurs « après » sont lues dans le résultat de l'écriture.
 */
async function journaled(model: string, operation: string, args: any, query: (args: any) => Promise<any>) {
  const spec = SPECS[model]
  const context = currentDataChangeContext()
  if (!spec || context?.skip) return query(args)

  switch (operation) {
    case 'create': {
      // Fiche client créée avec sa personne ou sa société (formulaires, ajout d'un locataire) : on les journalise aussi.
      const nested = model === 'client' && !args?.select && (args?.data?.persons?.create || args?.data?.entreprise?.create)
      const call = nested
        ? { ...args, include: { ...(args.include ?? {}), persons: args.include?.persons ?? true, entreprise: args.include?.entreprise ?? true } }
        : withSelect(spec, args)
      const result = await query(call)
      const rows = createdRows(spec, result)
      if (nested) {
        for (const person of result.persons ?? []) rows.push(...createdRows(SPECS.person, person))
        if (result.entreprise) rows.push(...createdRows(SPECS.entreprise, result.entreprise))
      }
      await record(rows, context)
      return result
    }
    case 'createMany': {
      const result = await query(args)
      const items: Row[] = Array.isArray(args?.data) ? args.data : [args?.data]
      await record(items.flatMap((item) => createdRows(spec, { ...item, id: null })), context)
      return result
    }
    case 'update': {
      const keys = trackedKeys(spec, args?.data)
      if (keys.length === 0) return query(args)
      const before = await readOne(model, spec, args.where)
      const result = await query(withSelect(spec, args))
      await record(updatedRows(spec, before, result, keys), context)
      return result
    }
    case 'updateMany': {
      const keys = trackedKeys(spec, args?.data).filter((key) => written(args.data[key]).ok)
      if (keys.length === 0) return query(args)
      const before = await readMany(model, spec, args.where)
      const result = await query(args)
      const after = Object.fromEntries(keys.map((key) => [key, written(args.data[key]).value]))
      await record(before.flatMap((row) => updatedRows(spec, row, { ...row, ...after }, keys)), context)
      return result
    }
    case 'upsert': {
      const before = await readOne(model, spec, args.where)
      const result = await query(withSelect(spec, args))
      await record(before ? updatedRows(spec, before, result, trackedKeys(spec, args.update)) : createdRows(spec, result), context)
      return result
    }
    case 'delete': {
      const before = await readOne(model, spec, args.where)
      const result = await query(args)
      if (before) await record([deletedRow(spec, before)], context)
      return result
    }
    case 'deleteMany': {
      const before = await readMany(model, spec, args?.where)
      const result = await query(args)
      await record(before.map((row) => deletedRow(spec, row)), context)
      return result
    }
    default:
      return query(args)
  }
}

const journalOf = (model: string) => ({
  $allOperations: ({ operation, args, query }: { operation: string; args: any; query: (args: any) => Promise<any> }) =>
    journaled(model, operation, args, query),
})

const journal = Prisma.defineExtension({
  name: 'dossier-journal',
  query: {
    person: journalOf('person'),
    entreprise: journalOf('entreprise'),
    client: journalOf('client'),
    property: journalOf('property'),
    bail: journalOf('bail'),
    bailCommercialTerms: journalOf('bailCommercialTerms'),
    document: journalOf('document'),
    diagnosticDecision: journalOf('diagnosticDecision'),
  },
})

// L'extension ne change aucune signature (elle observe les écritures) : on garde le type du client d'origine,
// attendu partout (transactions, fonctions qui reçoivent le client).
export const prisma = base.$extends(journal) as unknown as PrismaClient
