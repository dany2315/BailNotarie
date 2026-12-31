"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RemoveTenantDialog } from "@/components/leases/remove-tenant-dialog";
import { declineTenantRemoval } from "@/lib/actions/tenant-removal";

/**
 * Le propriétaire demande à retirer son locataire : accepter (le retrait habituel, avec sa confirmation) ou refuser avec
 * un mot. La fenêtre de retrait reste montée après l'acceptation : elle propose de prévenir le propriétaire.
 */
export function TenantRemovalBanner({
  bailId,
  request,
  tenant,
  notaireName,
}: {
  bailId: string;
  request: { tenantName: string; reason: string | null; date: string } | null;
  tenant: { id: string; name: string } | null;
  notaireName?: string | null;
}) {
  const router = useRouter();
  const [removing, setRemoving] = React.useState(false);
  const [declining, setDeclining] = React.useState(false);
  const [answer, setAnswer] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const decline = async () => {
    setBusy(true);
    const result = await declineTenantRemoval({ bailId, answer }).catch(() => ({ success: false as const, error: "Enregistrement impossible" }));
    setBusy(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Réponse envoyée au propriétaire");
    setDeclining(false);
    setAnswer("");
    router.refresh();
  };

  return (
    <>
      {request && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <UserMinus aria-hidden className="size-5 shrink-0 text-amber-900" />
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-[14.5px] font-semibold text-amber-950">Le propriétaire demande à retirer {request.tenantName}</p>
            <p className="break-words text-[13px] text-amber-900">
              Demandé le {request.date}
              {request.reason ? ` : « ${request.reason} »` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-9 bg-background" onClick={() => setDeclining(true)}>
              Refuser
            </Button>
            <Button type="button" className="h-9" onClick={() => setRemoving(true)}>
              Retirer le locataire
            </Button>
          </div>
        </section>
      )}
      <RemoveTenantDialog open={removing} onOpenChange={setRemoving} bailId={bailId} currentTenant={tenant} notaireName={notaireName} />
      <Dialog open={declining} onOpenChange={(next) => !busy && setDeclining(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Garder le locataire</DialogTitle>
            <DialogDescription>Le propriétaire lit votre réponse dans son espace et la reçoit par e-mail.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="removal-answer">Votre réponse</Label>
            <Textarea id="removal-answer" rows={4} maxLength={1000} value={answer} onChange={(event) => setAnswer(event.target.value)} />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDeclining(false)}>
              Annuler
            </Button>
            <Button type="button" disabled={busy || answer.trim().length < 3} onClick={decline} className="gap-1.5">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Envoyer la réponse
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
