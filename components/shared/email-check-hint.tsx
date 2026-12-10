"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { checkEmailAddress } from "@/lib/actions/email-check";
import { splitEmail, suggestEmail } from "@/lib/utils/email-suggest";
import { cn } from "@/lib/utils";

const domainCache = new Map<string, Promise<"ok" | "no-mail-server" | "unknown">>();

function domainStatus(email: string) {
  const domain = splitEmail(email)?.domain;
  if (!domain) return Promise.resolve("unknown" as const);
  let pending = domainCache.get(domain);
  if (!pending) {
    pending = checkEmailAddress(email)
      .then((result) => result?.domain ?? "unknown")
      .catch(() => "unknown" as const);
    domainCache.set(domain, pending);
  }
  return pending;
}

/**
 * Sous un champ e-mail : « Vouliez-vous dire …@gmail.com ? » (faute de frappe probable) ou « ce domaine ne reçoit
 * pas d'e-mails ». N'empêche rien : c'est une aide, la personne garde la main.
 */
export function EmailCheckHint({ value, onFix, className }: { value: string | null | undefined; onFix: (email: string) => void; className?: string }) {
  const email = (value ?? "").trim();
  const [noMail, setNoMail] = React.useState<string | null>(null);
  const [settled, setSettled] = React.useState(email);

  // On attend une courte pause dans la frappe : pas d'avertissement sur une adresse à moitié tapée.
  React.useEffect(() => {
    const timer = setTimeout(() => setSettled(email), 600);
    return () => clearTimeout(timer);
  }, [email]);

  const suggestion = settled && settled === email ? suggestEmail(settled) : null;

  React.useEffect(() => {
    let cancelled = false;
    setNoMail(null);
    if (!settled || !splitEmail(settled) || suggestEmail(settled)) return;
    domainStatus(settled).then((status) => {
      if (!cancelled && status === "no-mail-server") setNoMail(settled);
    });
    return () => {
      cancelled = true;
    };
  }, [settled]);

  if (suggestion) {
    return (
      <p className={cn("flex flex-wrap items-center gap-x-1.5 text-[13px] text-amber-800", className)} role="status">
        <AlertTriangle className="size-3.5 shrink-0" />
        Vouliez-vous dire <strong className="font-semibold">{suggestion}</strong> ?
        <button type="button" onClick={() => onFix(suggestion)} className="font-semibold text-primary underline-offset-2 hover:underline">
          Corriger
        </button>
      </p>
    );
  }
  if (noMail && noMail === email) {
    return (
      <p className={cn("flex items-center gap-1.5 text-[13px] text-red-700", className)} role="status">
        <AlertTriangle className="size-3.5 shrink-0" />
        Ce domaine ne reçoit pas d'e-mails : vérifiez l'adresse.
      </p>
    );
  }
  return null;
}
