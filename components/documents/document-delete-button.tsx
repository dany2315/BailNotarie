"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteDocumentAdmin } from "@/lib/actions/admin-documents";
import { cn } from "@/lib/utils";

/**
 * « Supprimer » une pièce, après confirmation : la pièce et son fichier sont supprimés définitivement.
 * Pendant la suppression, le bouton affiche « Suppression… » et onDeletingChange prévient la liste,
 * qui bloque les autres actions sur ce fichier.
 */
export function DocumentDeleteButton({
  documentId,
  fileName,
  className,
  disabled = false,
  onDeletingChange,
  iconOnly = false,
}: {
  documentId: string;
  fileName?: string | null;
  className?: string;
  disabled?: boolean;
  onDeletingChange?: (documentId: string, deleting: boolean) => void;
  /** Petite icône (sous une miniature) au lieu du bouton « Supprimer » : même confirmation. */
  iconOnly?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  // L'état « en cours » est rangé avec le fichier qu'il concerne : quand le panneau passe au fichier
  // suivant après une suppression réussie (même bouton, autre fichier), il ne reste pas « Suppression… ».
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const deleting = deletingId === documentId;

  const confirm = async () => {
    // La fenêtre se ferme tout de suite : l'avancement se voit sur le fichier lui-même.
    setOpen(false);
    setDeletingId(documentId);
    onDeletingChange?.(documentId, true);
    const result = await deleteDocumentAdmin({ documentId, revalidate: pathname }).catch(() => ({
      success: false as const,
      error: "La suppression a échoué : réessayez.",
    }));
    if (!result.success) {
      setDeletingId(null);
      onDeletingChange?.(documentId, false);
      toast.error(result.error);
      return;
    }
    // Succès : la page rechargée retire le fichier ; l'état « en cours » reste jusque-là.
    toast.success("Document supprimé");
  };

  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          aria-label={fileName ? `Supprimer ${fileName}` : "Supprimer"}
          title="Supprimer"
          className={cn(
            "flex size-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-40",
            className,
          )}
          disabled={disabled || deleting}
          aria-busy={deleting}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        >
          {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("h-9 gap-1.5 text-red-700 hover:bg-red-50 hover:text-red-800", className)}
          disabled={disabled || deleting}
          aria-busy={deleting}
          onClick={() => setOpen(true)}
        >
          {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          {deleting ? "Suppression…" : "Supprimer"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Êtes-vous sûr de vouloir supprimer ce document ?</DialogTitle>
            <DialogDescription>
              {fileName ? <span className="font-medium text-foreground">{fileName}</span> : "Ce fichier"} sera supprimé définitivement. Cette
              action est irréversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Annuler
              </Button>
            </DialogClose>
            <Button type="button" variant="destructive" onClick={confirm} className="gap-1.5">
              <Trash2 className="size-4" />
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
