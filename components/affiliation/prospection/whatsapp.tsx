"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { displayName, fill, logWhatsapp, useProspection, whatsappUrl, type Prospect } from "@/lib/prospection/store";
import { draftError, MessageEditor, SaveTemplateButton, type Draft } from "./message-editor";
import { Sheet, SheetFooter, useKept } from "./sheet";

/** Seulement pour un numéro mobile. Le message s'ouvre dans WhatsApp, l'équipe l'envoie elle-même. */
export function WhatsAppSheet({ p, open, onClose }: { p: Prospect; open: boolean; onClose: () => void }) {
  return <Sheet size="lg" open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={`WhatsApp à ${displayName(p)}`} description={`${p.telephone}. Une seule personne à la fois.`}><WhatsAppBody p={p} close={onClose} /></Sheet>;
}
function WhatsAppBody({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const template = s.templates.find((t) => t.kind === "whatsapp");
  const [draft, setDraft, forget] = useKept<Draft>(`whatsapp/${p.id}`, () => ({ subject: "", body: template?.body ?? "" }));
  const people = React.useMemo(() => [p], [p]);
  return (
    <div className="min-w-0 space-y-4">
      <MessageEditor kind="whatsapp" draft={draft} onChange={setDraft} people={people} />
      <div className="flex flex-wrap gap-2"><SaveTemplateButton draft={draft} kind="whatsapp" templateId={template?.id} /></div>
      <SheetFooter><Button className="h-11 md:h-10" disabled={!!draftError(draft, "whatsapp")} onClick={() => { const text = fill(draft.body, p, s); window.open(whatsappUrl(p.telephone, text), "_blank", "noopener"); logWhatsapp(p.id, text); forget(); close(); toast.success("WhatsApp s'ouvre avec votre message", { description: "Il est noté dans la conversation. Il reste à l'envoyer." }); }}>Ouvrir WhatsApp</Button></SheetFooter>
    </div>
  );
}
