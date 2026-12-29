"use client";

import * as React from "react";
import { CalendarClock, FolderPlus, Link2, Mail, MessageSquareReply, Phone, PhoneOff, RotateCcw, Send, StickyNote, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addNote, displayName, partnerOf, useProspection, type Do, type Prospect } from "@/lib/prospection/store";
import { proUrl } from "@/lib/affiliation/format";
import { CallSheet, type Queue } from "./call-sheet";
import { MeetingSheet } from "./meeting";
import { LinkSheet, NudgeSheet, RecapSheet, ShareSheet } from "./recap";
import { Sheet, SheetFooter, useKept } from "./sheet";
import { TalkPanel } from "./talk";

/** Le même mot et le même dessin partout pour une même action. */
export const ACTIONS: Record<Do, [string, LucideIcon]> = {
  repondre: ["Répondre", MessageSquareReply], appeler: ["Appeler", Phone], ecrire: ["Écrire", Mail], relancer: ["Relancer", Send], note: ["Note", StickyNote], deplacer: ["Déplacer", CalendarClock], rappel: ["Prochain rappel", CalendarClock],
  relien: ["Renvoyer le lien", Link2], lien: ["Envoyer son lien", Link2], campagne: ["Campagne", FolderPlus], numero: ["Ajouter un numéro", PhoneOff], reprendre: ["Reprendre contact", RotateCcw],
};
/** `noter` : l'appel a déjà lieu, il reste à l'écrire. `interesse` : il vient de dire oui. */
export type Action = Do | "noter" | "interesse";

/** Tous les panneaux d'une personne : les mêmes depuis Aujourd'hui, sa fiche et la messagerie. */
export function ProspectActions({ p, action, onClose, queue }: { p: Prospect; action: Action | null; onClose: () => void; queue?: Queue }) {
  const pro = partnerOf(p, useProspection());
  return (<>
    <CallSheet p={p} open={action === "appeler" || action === "noter"} dial={action !== "noter"} onClose={onClose} queue={queue} />
    <TalkPanel p={p} open={action === "repondre" || action === "ecrire"} onClose={onClose} queue={queue} />
    <MeetingSheet p={p} open={action === "rappel" || action === "deplacer"} onClose={onClose} />
    <RecapSheet p={p} open={action === "interesse"} onClose={onClose} />
    <NudgeSheet p={p} open={action === "relancer"} onClose={onClose} queue={queue} />
    <LinkSheet p={p} open={action === "relien"} onClose={onClose} />
    <ShareSheet p={p} link={pro?.code ? proUrl(pro.code) : ""} open={action === "lien"} onClose={onClose} />
    <Sheet open={action === "note"} onOpenChange={(v) => { if (!v) onClose(); }} title="Note" description={displayName(p)}><NoteForm p={p} close={onClose} /></Sheet>
  </>);
}

function NoteForm({ p, close }: { p: Prospect; close: () => void }) {
  const [text, setText, forget] = useKept(`note/${p.id}`, () => "");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; addNote(p.id, text.trim()); forget(); close(); toast.success("Note ajoutée"); }}>
      <Label htmlFor="n-texte" className="sr-only">Note</Label>
      <Textarea id="n-texte" autoFocus rows={4} maxLength={15_000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ce qu'il faut savoir avant le prochain appel" />
      <SheetFooter><Button type="submit" className="h-12 text-base" disabled={!text.trim()}>Ajouter la note</Button></SheetFooter>
    </form>
  );
}
