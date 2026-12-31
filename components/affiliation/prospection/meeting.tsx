"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addDays, displayName, meetingDate, setMeeting, useProspection, workday, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { Sheet, SheetFooter } from "./sheet";

/** Safari donne aux cases de date une largeur minimale : sans son apparence d'origine, elles suivent la nôtre. */
export const DATE_FIELD = "block h-11 w-full min-w-0 max-w-full appearance-none text-left [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-left";

export type When = { day: string; heure: string };

/** Le jour, et l'heure si elle est fixée : les mêmes cases après un appel, dans la fiche et dans une réponse. */
export function MeetingFields({ value, onChange }: { value: When; onChange: (v: When) => void }) {
  const { day: today } = useProspection();
  const id = React.useId();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{([["Demain", 1], ["Dans 3 jours", 3], ["Dans une semaine", 7]] as const).map(([label, n]) => {
        const day = workday(addDays(today, n));
        return <button key={label} type="button" aria-pressed={value.day === day} onClick={() => onChange({ ...value, day })} className={cn("min-h-11 rounded-full border px-3.5 text-[13px] font-medium transition-colors md:min-h-9", value.day === day ? "border-primary/30 bg-primary/[0.07] font-semibold text-primary" : "hover:bg-muted")}>{label}</button>;
      })}</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 space-y-1.5"><Label htmlFor={`${id}-jour`}>Jour</Label><Input id={`${id}-jour`} type="date" required min={today} value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value })} className={DATE_FIELD} /></div>
        <div className="min-w-0 space-y-1.5"><Label htmlFor={`${id}-heure`}>Heure, si fixée</Label><Input id={`${id}-heure`} type="time" value={value.heure} onChange={(e) => onChange({ ...value, heure: e.target.value })} className={DATE_FIELD} /></div>
      </div>
      {value.day && <p className="text-sm font-medium first-letter:uppercase">{meetingDate(value.day, value.heure || null, today)}<span className="block text-[13px] font-normal text-muted-foreground">{value.heure ? "Une alerte vous prévient 10 minutes avant." : "Sans heure, il apparaît dans la liste ce jour-là."}</span></p>}
    </div>
  );
}

export function MeetingSheet({ p, open, onClose }: { p: Prospect; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={`Rappeler ${displayName(p)}`} description={p.status === "inscrit" ? "Il reviendra dans Aujourd'hui ce jour-là." : "Les e-mails automatiques s'arrêtent pour cette personne."}><MeetingForm key={`${p.id}/${p.relance}/${p.heure}`} p={p} close={onClose} /></Sheet>;
}
function MeetingForm({ p, close }: { p: Prospect; close: () => void }) {
  const { day: today } = useProspection();
  const planned = (p.status === "a_rappeler" || p.status === "inscrit") && p.relance && p.relance >= today;
  const [when, setWhen] = React.useState<When>({ day: planned ? p.relance! : workday(addDays(today, 1)), heure: planned ? p.heure ?? "" : "" });
  const [note, setNote] = React.useState("");
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setMeeting(p.id, when.day, when.heure || null, note);
      close();
      toast.success("Rappel enregistré", { description: meetingDate(when.day, when.heure || null, today).replace(/^./, (c) => c.toUpperCase()) });
    }}>
      <MeetingFields value={when} onChange={setWhen} />
      <div className="space-y-1.5"><Label htmlFor="rdv-note">Note, si besoin</Label><Textarea id="rdv-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Veut parler des baux commerciaux" /></div>
      <SheetFooter><Button type="submit" className="h-12 text-base">Enregistrer</Button></SheetFooter>
    </form>
  );
}
