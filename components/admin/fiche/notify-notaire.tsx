"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BellRing, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  EditableEmailText,
  EmailPreviewButton,
  EmailPreviewFrame,
  EmailPreviewSign,
  EmailPreviewText,
  EmailPreviewTitle,
} from "@/components/emails/email-preview-frame";
import { notifyNotaireDossier, previewNotaireUpdate } from "@/lib/actions/notaire-notify";
import type { NotaireUpdateContent } from "@/lib/notaire/dossier-update-content";
import { cn } from "@/lib/utils";

type Draft = { notaire: { name: string | null; email: string }; content: NotaireUpdateContent };

/**
 * Notaire déjà assigné : « Notifier le notaire » ouvre l'e-mail tel qu'il le recevra (où en est le dossier, et
 * juste de quoi le reconnaître : le bien, le propriétaire, le locataire), avec un mot facultatif, puis l'envoie.
 */
export function NotifyNotaireButton({ bailId, notaireName, className }: { bailId: string; notaireName?: string | null; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [sending, setSending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDraft(null);
    setError(null);
    previewNotaireUpdate(bailId).then((result) => {
      if (cancelled) return;
      if (result.success) setDraft(result.data);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bailId]);

  const send = async () => {
    setSending(true);
    const result = await notifyNotaireDossier({ bailId, note: note.trim() || undefined });
    setSending(false);
    if (!result.success) return toast.error(result.error);
    toast.success(`E-mail envoyé à ${draft?.notaire.name || result.data.email}`);
    setOpen(false);
    setNote("");
    router.refresh();
  };

  return (
    <>
      <Button type="button" className={cn("h-10 gap-1.5", className)} onClick={() => setOpen(true)}>
        <BellRing className="size-4" />
        Notifier le notaire
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[680px]">
          <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
            <DialogTitle>Notifier {notaireName ? `Maître ${notaireName}` : "le notaire"}</DialogTitle>
            <DialogDescription>Relisez l&apos;e-mail tel qu&apos;il le recevra. Vous pouvez ajouter un mot.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {error ? (
              <p className="text-[14px] text-red-700">{error}</p>
            ) : !draft ? (
              <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Préparation de l&apos;e-mail…
              </p>
            ) : (
              <EmailPreviewFrame
                to={draft.notaire.email}
                toName={draft.notaire.name ? `Maître ${draft.notaire.name}` : null}
                toRole="Notaire"
                subject={draft.content.subject}
                reference={["Dossier", draft.content.address]}
              >
                <EmailPreviewTitle>{draft.content.title}</EmailPreviewTitle>
                <EmailPreviewText>{draft.content.lead}</EmailPreviewText>
                <dl className="mb-[18px] overflow-hidden rounded-xl border border-slate-200 text-[14px]">
                  {draft.content.refs.map((ref, i) => (
                    <div key={ref.label} className={cn("grid grid-cols-[140px_minmax(0,1fr)]", i > 0 && "border-t border-slate-200")}>
                      <dt className="bg-slate-50 px-3.5 py-2.5 font-bold text-slate-500">{ref.label}</dt>
                      <dd className="break-words px-3.5 py-2.5 text-slate-900">{ref.value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mb-[18px]">
                  <EditableEmailText
                    boxed
                    caption="Un mot de l'équipe (facultatif)"
                    label="Un mot pour le notaire"
                    placeholder="Ajouter un mot pour le notaire…"
                    value={note}
                    onChange={setNote}
                    maxLength={1000}
                  />
                </div>
                <EmailPreviewButton>Ouvrir le dossier</EmailPreviewButton>
                <EmailPreviewSign closing="Bien cordialement," />
              </EmailPreviewFrame>
            )}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="outline" className="h-10" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="button" className="h-10 gap-1.5" disabled={!draft || sending} onClick={send}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Envoyer au notaire
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
