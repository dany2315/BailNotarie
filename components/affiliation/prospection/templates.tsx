"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { getProspection, newId, patchProspection, restoreProspection, useProspection, type Template } from "@/lib/prospection/store";
import { selectClass } from "./contact-form";
import { draftError, MessageEditor, TestButton } from "./message-editor";

const BASE = ["premier", "relance1", "relance2", "whatsapp", "parcours1", "parcours2", "parcours3", "appel1", "appel2", "recap", "relance_oui"];

export function Templates() {
  const s = useProspection();
  const [id, setId] = React.useState("premier");
  const template = s.templates.find((t) => t.id === id) ?? s.templates[0];
  const create = () => { const t: Template = { id: newId("t"), kind: "email", name: "Nouveau modèle", subject: "", body: "Bonjour {{prenom}},\n\n" }; patchProspection({ templates: [...s.templates, t] }); setId(t.id); };
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="space-y-1.5 lg:hidden"><Label htmlFor="tpl">Modèle</Label><select id="tpl" className={selectClass} value={template.id} onChange={(e) => setId(e.target.value)}>{s.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <ul className="hidden divide-y overflow-hidden rounded-xl border bg-card lg:block">{s.templates.map((t) => <li key={t.id}><button type="button" aria-pressed={t.id === template.id} onClick={() => setId(t.id)} className={cn("block min-h-11 w-full px-4 py-2.5 text-left text-sm font-medium", t.id === template.id ? "bg-primary/[0.06] font-semibold text-primary" : "hover:bg-muted")}>{t.name}</button></li>)}</ul>
          <Button variant="outline" className="h-11 md:h-10 w-full" onClick={create}>Créer un modèle</Button>
        </div>
        <Editor key={template.id} template={template} onDeleted={() => setId("premier")} />
      </div>
    </div>
  );
}

function Editor({ template, onDeleted }: { template: Template; onDeleted: () => void }) {
  const s = useProspection();
  const [draft, setDraft] = React.useState({ name: template.name, subject: template.subject, body: template.body });
  const changed = draft.name !== template.name || draft.subject !== template.subject || draft.body !== template.body;
  const people = React.useMemo(() => s.prospects.filter((p) => p.status !== "stop" && p.status !== "inscrit").slice(0, 50), [s.prospects]);
  const mine = !BASE.includes(template.id);
  return (
    <div className="min-w-0 space-y-4">
      {mine && <div className="max-w-sm space-y-1.5"><Label htmlFor="tpl-nom">Nom du modèle</Label><Input id="tpl-nom" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>}
      <MessageEditor kind={template.kind} draft={draft} onChange={(d) => setDraft({ ...draft, subject: d.subject, body: d.body })} people={people} />
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button className="h-11 md:h-10" disabled={!changed || !draft.name.trim() || !!draftError(draft, template.kind)} onClick={() => { patchProspection({ templates: getProspection().templates.map((t) => (t.id === template.id ? { ...t, ...draft, name: draft.name.trim() } : t)) }); toast.success("Modèle enregistré"); }}>Enregistrer le modèle</Button>
        {template.kind === "email" && <TestButton draft={draft} />}
        {changed && <Button variant="ghost" className="h-11 md:h-10" onClick={() => setDraft({ name: template.name, subject: template.subject, body: template.body })}>Annuler mes changements</Button>}
        {mine && <Button variant="ghost" className="h-11 md:h-10 text-red-700 hover:text-red-800" onClick={() => { const before = getProspection(); patchProspection({ templates: before.templates.filter((t) => t.id !== template.id) }); onDeleted(); toast.success("Modèle supprimé", { duration: 10_000, action: { label: "Annuler", onClick: () => restoreProspection(before) } }); }}>Supprimer</Button>}
      </div>
    </div>
  );
}
