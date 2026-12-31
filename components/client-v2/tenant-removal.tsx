"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelTenantRemoval, requestTenantRemoval } from "@/lib/actions/tenant-removal";

export type TenantRemovalView = { status: "PENDING" | "DECLINED"; answer: string | null } | null;

/** Espace propriétaire : demander à l'équipe de retirer le locataire, suivre ou annuler la demande. */
export function TenantRemoval({ bailId, tenantName, request }: { bailId: string; tenantName: string; request: TenantRemovalView }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const run = async (action: () => Promise<{ success: true } | { success: false; error: string }>, done: string) => {
    setBusy(true);
    const result = await action().catch(() => ({ success: false as const, error: "Envoi impossible. Réessayez dans un instant." }));
    setBusy(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(done);
    setOpen(false);
    setReason("");
    router.refresh();
  };

  if (request?.status === "PENDING") {
    return (
      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="text-[13px] font-semibold text-amber-950">Demande de retrait envoyée</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-amber-900">
          Notre équipe la traite. Une fois {tenantName} retiré du dossier, vous pourrez ajouter un nouveau locataire ici.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => cancelTenantRemoval({ bailId }), "Demande annulée")}
          className="mt-2 inline-flex min-h-9 items-center text-[12.5px] font-semibold text-amber-950 underline underline-offset-2"
        >
          Annuler ma demande
        </button>
      </div>
    );
  }

  return (
    <>
      {request?.status === "DECLINED" && (
        <div className="mt-4 rounded-xl border bg-slate-50 px-4 py-3">
          <p className="text-[13px] font-semibold">Votre locataire n&apos;a pas été retiré</p>
          {request.answer && <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#5b6478]">{request.answer}</p>}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex min-h-9 items-center gap-1.5 text-[12.5px] font-semibold text-[#5b6478] transition-colors hover:text-red-700"
      >
        <UserMinus className="h-3.5 w-3.5" />
        Retirer ou changer de locataire
      </button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Retirer {tenantName} ?</DialogTitle>
            <DialogDescription>
              Notre équipe reçoit votre demande. Une fois acceptée, {tenantName} est retiré du dossier avec ses pièces. Vous pourrez ajouter
              un nouveau locataire et sa date d&apos;entrée quand vous voulez, jusqu&apos;à la signature du bail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="removal-reason">Pourquoi ? (facultatif)</Label>
            <Textarea
              id="removal-reason"
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex. : le locataire s'est désisté."
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="button" disabled={busy} onClick={() => run(() => requestTenantRemoval({ bailId, reason }), "Demande envoyée à notre équipe")} className="gap-1.5">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Envoyer la demande
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
