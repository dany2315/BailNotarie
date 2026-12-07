import { DataChangeSource, Prisma, PrismaClient, Role } from '@prisma/client'
import { currentDataChangeContext, journalValue, TRACKED_FIELDS, type DataChangeContext, type TrackedModel } from './fiche/journal'

const globalForPrisma = globalThis as unknown as {
  prismaBase: PrismaClient | undefined
}

/** Client sans extension : lectures et écritures du journal lui-même. */
const base = globalForPrisma.prismaBase ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prismaBase = base

const TEAM_ROLES: string[] = [Role.ADMINISTRATEUR, Role.OPERATEUR, Role.REVIEWER]

/**
 * Auteur d'une modification faite sans contexte explicite : l'utilisateur connecté (équipe, notaire ou client),
 * sinon un traitement automatique (tâche de fond, script).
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

/**
 * Mise à jour d'une personne, d'une société ou d'un foyer : les champs de la fiche qui changent sont écrits dans
 * le journal (ancienne et nouvelle valeur, source, auteur). Le journal ne bloque jamais l'enregistrement.
 */
async function journaled(model: TrackedModel, args: any, query: (args: any) => Promise<any>) {
  const tracked = TRACKED_FIELDS[model] as readonly string[]
  const keys = Object.keys(args?.data ?? {}).filter((key) => tracked.includes(key))
  const context = currentDataChangeContext()
  if (keys.length === 0 || context?.skip) return query(args)

  const select: Record<string, boolean> = Object.fromEntries(keys.map((key) => [key, true]))
  let before: Record<string, unknown> | null = null
  try {
    before = await (base as any)[model].findUnique({
      where: args.where,
      select: { ...select, id: true, ...(model === 'client' ? {} : { clientId: true }) },
    })
  } catch {
    before = null
  }
  // La valeur enregistrée est lue dans le résultat (dans une transaction, une relecture ne la verrait pas encore).
  const result = await query(args.select ? { ...args, select: { ...args.select, ...select } } : args)
  if (!before) return result

  try {
    const changes = keys
      .map((field) => ({ field, oldValue: journalValue(before![field]), newValue: journalValue(result?.[field]) }))
      .filter((change) => change.oldValue !== change.newValue)
    if (changes.length > 0) {
      const who = context ?? (await contextFromSession())
      const clientId = model === 'client' ? (before.id as string) : (before.clientId as string)
      await base.clientDataChange.createMany({
        data: changes.map((change) => ({
          clientId,
          personId: model === 'person' ? (before!.id as string) : null,
          entrepriseId: model === 'entreprise' ? (before!.id as string) : null,
          field: `${model}.${change.field}`,
          oldValue: change.oldValue,
          newValue: change.newValue,
          source: who.source,
          documentId: who.documentId ?? null,
          actorId: who.actorId ?? null,
          actorName: who.actorName ?? null,
        })),
      })
    }
  } catch (error) {
    console.error('[journal] modification non journalisée', model, error)
  }
  return result
}

const journal = Prisma.defineExtension({
  name: 'client-data-journal',
  query: {
    person: {
      update: ({ args, query }) => journaled('person', args, query),
    },
    entreprise: {
      update: ({ args, query }) => journaled('entreprise', args, query),
    },
    client: {
      update: ({ args, query }) => journaled('client', args, query),
    },
  },
})

// L'extension ne change aucune signature (elle observe les mises à jour) : on garde le type du client d'origine,
// attendu partout (transactions, fonctions qui reçoivent le client).
export const prisma = base.$extends(journal) as unknown as PrismaClient
