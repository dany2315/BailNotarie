"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { sendOwnerStartReminder, type OwnerStartReminder } from "@/lib/actions/owner-start-reminders";
import { cn } from "@/lib/utils";

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

/**
 * Propriétaire venu par le site qui n'a pas envoyé son formulaire : où il s'est arrêté, ce qui a déjà été fait, et
 * « Relancer par e-mail » (texte prévu selon qu'il a commencé ou non, modifiable avant l'envoi).
 */
export function OwnerStartRemind({ data, canSend }: { data: OwnerStartReminder; canSend: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [body, setBody] = React.useState(data.body);
  const [note, setNote] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const started = data.reason === "OWNER_FORM";

  const send = async () => {
    setSending(true);
    const result = await sendOwnerStartReminder({
      clientId: data.clientId,
      body: body.trim() === data.body.trim() ? undefined : body,
      note: note.trim() || undefined,
    });
    setSending(false);
    if (!result.success) {
      toast.error("Relance non envoyée", { description: result.error });
      return;
    }
    toast.success("Relance envoyée", { description: result.email });
    setOpen(false);
    setNote("");
    router.refresh();
  };

  return (
    <section id="relance" className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-[18px]">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{started ? "Formulaire commencé, pas envoyé" : "Dossier pas encore commencé"}</h2>
        <p className="text-[13.5px] leading-snug text-muted-foreground">
          Accès créé le {day(data.startedAt)} · {data.sentCount > 0 && data.lastSentAt
            ? `relancé ${data.sentCount} fois, dernière le ${day(data.lastSentAt)}`
            : "jamais relancé"}
        </p>
      </div>

      {/* Où la personne s'est arrêtée, dans l'ordre du formulaire. */}
      <ol className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:gap-x-4">
        {data.steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-[13.5px]">
            <span
              aria-hidden
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full",
                step.done ? "bg-green-600 text-white" : "border border-dashed border-muted-foreground/50",
              )}
            >
              {step.done && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className={step.done ? "text-foreground" : "text-muted-foreground"}>{step.label}</span>
            <span className="sr-only">{step.done ? "fait" : "à faire"}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <Button type="button" className="h-11 gap-2 sm:w-auto" disabled={!data.email || !canSend} onClick={() => setOpen(true)}>
          <Mail className="size-4" />
          Relancer par e-mail
        </Button>
        {!data.email && <p className="text-[12.5px] text-muted-foreground">Pas d&apos;adresse e-mail sur la fiche.</p>}
        {data.email && !canSend && <p className="text-[12.5px] text-muted-foreground">Réservé aux administrateurs.</p>}
      </div>

      <Dialog open={open} onOpenChange={(value) => !sending && setOpen(value)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Relancer {data.name || "ce propriétaire"}</DialogTitle>
            <DialogDescription>
              {started
                ? "La personne a commencé son formulaire sans l'envoyer : l'e-mail l'invite à reprendre là où elle s'est arrêtée."
                : "La personne a saisi son code sans rien remplir : l'e-mail l'invite à commencer son dossier."}
            </DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13.5px]">
            <dt className="text-muted-foreground">À</dt>
            <dd className="break-all font-medium">{data.email}</dd>
            <dt className="text-muted-foreground">Objet</dt>
            <dd>{data.subject}</dd>
          </dl>

          <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
            Texte de l&apos;e-mail
            <Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={7} className="text-[14px] font-normal leading-relaxed" />
            <span className="text-[12px] font-normal text-muted-foreground">
              Suivi d&apos;un bouton « {started ? "Terminer mon dossier" : "Commencer mon dossier"} » vers son formulaire.
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
            Un mot de l&apos;équipe (facultatif)
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} className="text-[14px] font-normal" placeholder="Ex. : je reste disponible au téléphone si besoin." />
          </label>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="h-11" disabled={sending} onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="button" className="h-11 gap-2" disabled={sending || !body.trim()} onClick={send}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
              Envoyer la relance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
