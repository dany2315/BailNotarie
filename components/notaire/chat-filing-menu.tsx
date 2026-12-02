"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Plus, Undo2 } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fileChatDocument } from "@/lib/actions/bail-messages";
import type { FilingSlot } from "@/lib/notaire/review";

/**
 * « Ajouter » sur un fichier reçu dans la messagerie : le notaire le range sur une pièce du dossier.
 * Seules les pièces de la partie qui a envoyé le fichier sont proposées (et celles du logement quand
 * c'est le propriétaire). Une fois rangée, la pièce est à valider dans la vérification.
 */
export function ChatFilingMenu({
  bailId,
  documentId,
  slots,
  /** Partie qui a envoyé le fichier. */
  partyId,
  senderIsOwner,
  tone = "them",
  onValidate,
}: {
  bailId: string;
  documentId: string;
  slots: FilingSlot[];
  partyId: string;
  senderIsOwner: boolean;
  tone?: "me" | "them";
  /** Ouvre la pièce dans la vérification. */
  onValidate?: (slotKey: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  const allowed = slots.filter((slot) => (slot.partyId ? slot.partyId === partyId : senderIsOwner));
  const groups = allowed.reduce<Array<{ title: string; slots: FilingSlot[] }>>((list, slot) => {
    const group = list.find((g) => g.title === slot.group);
    if (group) group.slots.push(slot);
    else list.push({ title: slot.group, slots: [slot] });
    return list;
  }, []);

  // Pièce où le fichier est rangé : d'après le serveur, ou tout juste choisie en attendant le rafraîchissement.
  const fromServer = slots.find((slot) => slot.documentIds.includes(documentId))?.key ?? null;
  const [chosen, setChosen] = React.useState<string | null | undefined>(undefined);
  React.useEffect(() => setChosen(undefined), [fromServer]);
  const currentKey = chosen !== undefined ? chosen : fromServer;
  const current = slots.find((slot) => slot.key === currentKey) ?? null;

  const file = async (slot: FilingSlot | null) => {
    setBusy(true);
    try {
      const result = await fileChatDocument({ bailId, documentId, slotKey: slot?.key ?? null });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setChosen(slot?.key ?? null);
      if (slot) {
        toast.success(`Rangée : ${slot.label}`, {
          description: "Il reste à la valider.",
          // Le temps de cliquer « Valider ».
          duration: 10000,
          action: onValidate ? { label: "Valider", onClick: () => onValidate(slot.key) } : undefined,
        });
      } else {
        toast.success("Remise en pièce annexe du bail");
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const mine = tone === "me";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          title={current ? `Rangée : ${current.group} · ${current.label}` : "Ranger dans une pièce du dossier"}
          className={cn(
            "inline-flex h-8 min-w-0 max-w-[9.5rem] shrink-0 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold transition-colors disabled:opacity-60",
            mine ? "text-white/80 hover:bg-white/20 hover:text-white" : "text-[#3563e9] hover:bg-[#4373f5]/10",
            current && !mine && "text-emerald-700 hover:bg-emerald-50",
          )}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          ) : current ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Plus className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{current ? current.label : "Ajouter"}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto rounded-xl p-1">
        {groups.length === 0 ? (
          <p className="px-2 py-2.5 text-[12.5px] text-slate-500">Aucune pièce à compléter pour cette partie.</p>
        ) : (
          groups.map((group, index) => (
            <React.Fragment key={group.title}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="truncate px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                {group.title}
              </DropdownMenuLabel>
              {group.slots.map((slot) => {
                const here = slot.key === currentKey;
                return (
                  <DropdownMenuItem
                    key={slot.key}
                    disabled={here}
                    onSelect={() => void file(slot)}
                    className="cursor-pointer justify-between gap-2 rounded-lg text-[13px] font-medium"
                  >
                    <span className="truncate">{slot.label}</span>
                    {here ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : slot.required && slot.documentIds.length === 0 ? (
                      <span className="shrink-0 text-[11px] font-medium text-amber-600">manquante</span>
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </React.Fragment>
          ))
        )}
        {current && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => void file(null)}
              className="cursor-pointer gap-2 rounded-lg text-[12.5px] text-slate-500"
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" />
              Remettre en pièce annexe
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
