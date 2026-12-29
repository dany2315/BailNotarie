"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type Result = { success: true; message?: string } | { success: false; error: string };

/** Lance une action de l'équipe : bouton occupé, message, puis écran à jour. */
export function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async (action: () => Promise<Result>, done: string | null, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (!result.success) toast.error(result.error);
      else {
        if (result.message ?? done) toast.success(result.message ?? done);
        then?.();
      }
      router.refresh();
    } catch {
      toast.error("L'action n'a pas abouti. Rechargez la page et réessayez.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
