/* =========================================================================
   Le message « en cours d'envoi » et le vrai message.

   À l'envoi, une bulle provisoire (identifiant « temp-… ») s'affiche tout de
   suite. Le vrai message revient ensuite par deux chemins, dans un ordre qui
   n'est jamais garanti : la réponse de l'envoi et l'événement Pusher. Le
   premier arrivé remplace la bulle provisoire, le second ne fait rien. Sans
   cela, la réponse arrivée avant Pusher laissait la bulle provisoire à côté
   du vrai message : le même message s'affichait deux fois.
   ========================================================================= */

type Timed = { id: string; createdAt: Date | string };

const byDate = (a: Timed, b: Timed) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

const withDate = <T extends Timed>(message: T): T => ({
  ...message,
  createdAt: typeof message.createdAt === "string" ? new Date(message.createdAt) : message.createdAt,
});

/**
 * Le vrai message prend la place de la bulle provisoire `tempId` (absente : rien à retirer). Déjà là, il
 * n'est pas ajouté une seconde fois.
 */
export function settleMessage<T extends Timed>(list: T[], real: T, tempId?: string | null): T[] {
  const rest = tempId ? list.filter((m) => m.id !== tempId) : list;
  if (rest.some((m) => m.id === real.id)) return rest;
  return [...rest, withDate(real)].sort(byDate);
}
