"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { unsubscribeProspect } from "@/lib/actions/prospection";

/** Page ouverte par le lien en bas des e-mails. Un clic suffit, sans compte ni question. */
export function Unsubscribe({ id, who, done: already, example }: { id: string; who: string | null; done: boolean; example: boolean }) {
  // Fiche supprimée : l'adresse n'est déjà plus dans la liste.
  const [done, setDone] = React.useState(already || (!who && !example));
  const [state, setState] = React.useState<"" | "envoi" | "erreur">("");
  const leave = async () => {
    setState("envoi");
    const { success } = await unsubscribeProspect(id).catch(() => ({ success: false }));
    setState(success ? "" : "erreur");
    if (success) setDone(true);
  };
  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-background px-5 py-16">
      <div className="w-full max-w-md" aria-live="polite">
        <p className="text-lg font-bold text-[#1e3a8a]">BailNotarie</p>
        {done ? (<>
          <span className="mt-6 flex size-11 items-center justify-center rounded-full bg-green-600 text-white"><Check className="size-5" strokeWidth={3} /></span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">C&apos;est fait</h1>
          <p className="mt-2 text-base text-muted-foreground">Nous ne vous écrirons plus, ni par e-mail, ni par WhatsApp.</p>
        </>) : (<>
          <h1 className="mt-6 text-2xl font-bold tracking-tight">Ne plus recevoir nos messages</h1>
          <p className="mt-2 text-base text-muted-foreground">{who ? <>Nous n&apos;écrirons plus à <span className="break-words font-medium text-foreground">{who}</span>.</> : "Ceci est un e-mail de test : ce lien n'est rattaché à aucun contact."}</p>
          {who && <Button className="mt-6 h-12 w-full text-base" disabled={state === "envoi"} onClick={() => void leave()}>{state === "envoi" ? "Un instant…" : "Me désinscrire"}</Button>}
          {state === "erreur" && <p role="alert" className="mt-3 text-sm font-medium text-red-700">La désinscription n&apos;a pas abouti. Réessayez, ou répondez « stop » à notre e-mail.</p>}
        </>)}
      </div>
    </main>
  );
}
