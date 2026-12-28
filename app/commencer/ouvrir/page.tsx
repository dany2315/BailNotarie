"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { openOwnerFileAfterOtp } from "@/lib/actions/start";

/**
 * Ouverture du dossier après le code reçu par e-mail : la fiche propriétaire et son formulaire sont créés ici,
 * puis la personne arrive sur son formulaire (ou dans son espace si sa fiche existait déjà).
 * Sert aussi de reprise à une personne qui s'est connectée sans avoir encore de fiche.
 */
export default function OpenOwnerFilePage() {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const value = params.get("bail");
    const code = params.get("pro");
    const bailFamily = value === "commercial" ? "COMMERCIAL" : value === "habitation" ? "HABITATION" : null;
    openOwnerFileAfterOtp({ bailFamily, pro: code ? { code, token: params.get("cle"), via: params.get("c") } : null })
      .then((result) => {
        if (!result.success) {
          if (result.error.startsWith("Session expirée")) {
            router.replace("/commencer");
            return;
          }
          setError(result.error);
          return;
        }
        if (result.existing || !result.token) window.location.href = "/client/proprietaire";
        else router.replace(`/commencer/proprietaire/${result.token}`);
      })
      .catch(() => setError("Votre dossier n'a pas pu être ouvert. Réessayez dans un instant."));
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-white via-[#f7f9ff] to-[#eef3ff] px-5">
      {error ? (
        <div className="flex max-w-sm flex-col items-center gap-4 text-center">
          <p className="text-[15px] text-slate-700">{error}</p>
          <Link href="/#contact" className="text-[15px] font-medium text-[#2a4fd4] underline-offset-4 hover:underline">
            Nous contacter
          </Link>
        </div>
      ) : (
        <div className="flex items-center gap-3 text-[15px] text-slate-600">
          <Loader2 className="size-5 animate-spin text-[#3563e9]" />
          Ouverture de votre dossier…
        </div>
      )}
    </main>
  );
}
