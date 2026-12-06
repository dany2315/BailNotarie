"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Mail, MailCheck, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RelanceEmailPreview } from "@/components/emails/relance-email-preview";
import { relanceEmailContent } from "@/lib/utils/relance-content";
import { sendOwnerStartReminder, type OwnerStartReminder } from "@/lib/actions/owner-start-reminders";
import { cn } from "@/lib/utils";

// Comme LocalDateTime : premier rendu en heure de Paris (serveur et navigateur identiques), puis l'heure de la
// personne qui regarde (un administrateur en Israël voit son heure, comme dans les notes internes).
const day = (iso: string, timeZone?: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone });
const dayTime = (iso: string, timeZone?: string) =>
  new Date(iso)
    .toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone })
    .replace(":", " h ");

/**
 * Propriétaire venu par le site qui n'a pas envoyé son formulaire : où il s'est arrêté, ce qui a déjà été fait, et
 * « Relancer par e-mail » (texte prévu selon qu'il a commencé ou non, modifiable avant l'envoi).
 */
export function OwnerStartRemind({ data, canSend, autoOpen = false }: { data: OwnerStartReminder; canSend: boolean; autoOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  // Arrivée depuis la notification « Le relancer » : la fenêtre (aperçu de l'e-mail) s'ouvre seule, une fois.
  React.useEffect(() => {
    if (!autoOpen || !canSend) return;
    setOpen(true);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);
  /** Texte modifié dans l'aperçu ; null : le texte prévu. */
  const [body, setBody] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [timeZone, setTimeZone] = React.useState<string | undefined>("Europe/Paris");
  React.useEffect(() => setTimeZone(undefined), []);
  const started = data.reason === "OWNER_FORM";
  // Le même contenu que l'e-mail envoyé (emails/mail-relance.tsx) : ce que l'équipe voit est ce que le client reçoit.
  const content = React.useMemo(
    () => relanceEmailContent({ reason: data.reason, name: data.name, address: data.address, actionUrl: "" }),
    [data.reason, data.name, data.address],
  );

  const send = async () => {
    setSending(true);
    const result = await sendOwnerStartReminder({
      clientId: data.clientId,
      body: body !== null && body.trim() !== data.body.trim() ? body : undefined,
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
    setBody(null);
    router.refresh();
  };

  return (
    <section id="relance" className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-[18px]">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{started ? "Formulaire commencé, pas envoyé" : "Dossier pas encore commencé"}</h2>
        <p className="text-[13.5px] leading-snug text-muted-foreground">Fiche créée le {day(data.startedAt, timeZone)}</p>
      </div>

      {/* Relances déjà faites : la première chose à savoir avant d'en envoyer une autre. */}
      {data.sentCount > 0 && data.lastSentAt ? (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-white px-3.5 py-3">
          <p className="flex items-start gap-2 text-[14px] font-medium leading-snug">
            <MailCheck className="mt-0.5 size-4 shrink-0 text-green-700" />
            <span>
              Relancé le {dayTime(data.history[0]?.at ?? data.lastSentAt, timeZone)}
              {data.history[0] ? ` par ${data.history[0].by}` : ""}
              <span className="font-normal text-muted-foreground">
                {data.sentCount > 1 ? ` · ${data.sentCount} relances en tout` : " · 1 relance"}
              </span>
            </span>
          </p>
          {data.history.length > 1 && (
            <ul className="flex flex-col gap-1 border-t pt-2 text-[13px] text-muted-foreground">
              {data.history.slice(1).map((h) => (
                <li key={h.at}>
                  Avant : le {dayTime(h.at, timeZone)} par {h.by}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="flex items-center gap-2 text-[13.5px] font-medium text-amber-900">
          <Mail className="size-4 shrink-0" />
          Pas encore relancé
        </p>
      )}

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
        <DialogContent className="flex max-h-[min(92dvh,860px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[600px]">
          <DialogHeader className="border-b px-5 pb-4 pt-5 text-left sm:px-6">
            <DialogTitle className="text-[17px]">Relancer {data.name || "ce propriétaire"}</DialogTitle>
            <DialogDescription>
              {started ? "Formulaire commencé, pas envoyé : l'e-mail invite à reprendre là où la personne s'est arrêtée." : "Rien de rempli : l'e-mail invite à commencer le dossier."}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            <div className="flex flex-col gap-3">
              <p className="text-[12.5px] text-muted-foreground">
                {data.sentCount > 0 && data.lastSentAt
                  ? `Déjà relancé ${data.sentCount} fois, dernière le ${dayTime(data.lastSentAt, timeZone)}.`
                  : "Première relance."}{" "}
                Cliquez dans le texte pour le modifier.
              </p>
              <RelanceEmailPreview
                content={content}
                reason={data.reason}
                address={data.address}
                to={data.email}
                toName={data.name || null}
                toRole="Propriétaire"
                body={body}
                onBodyChange={setBody}
                note={note}
                onNoteChange={setNote}
                noteLabel="Un mot de l'équipe (facultatif)"
                notePlaceholder="Ajouter un mot pour le client (facultatif)"
                noteMax={1000}
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t bg-muted/30 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Button variant="ghost" className="h-10" onClick={() => setOpen(false)} disabled={sending}>
              Fermer
            </Button>
            <Button className="h-10 gap-1.5" onClick={send} disabled={sending || (body !== null && !body.trim())}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Envoyer la relance
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
