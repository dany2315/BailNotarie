import * as React from "react";
import { Facebook, Instagram, Linkedin, Youtube } from "lucide-react";
import type { MailMeta } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";

const FIND = /((?:https?:\/\/|www\.)[^\s<>"]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?:\+\d{2,3}[ .-]?|\b0)[1-9](?:[ .-]?\d{2}){4}\b)|(\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:fr|com|net|org|eu|immo|io|be|ch)\b(?:\/[^\s<>"]*)?)/gi;
const short = (url: string) => { const s = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""); return s.length > 46 ? `${s.slice(0, 45)}…` : s; };

/** Un texte dont les liens, e-mails et numéros s'ouvrent. L'adresse affichée est toujours la vraie. */
export function RichText({ text, plain, className }: { text: string; plain?: boolean; className?: string }) {
  if (plain) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(FIND)) {
    // Le point ou la parenthèse qui ferme la phrase ne fait pas partie du lien.
    const value = m[3] ? m[0] : m[0].replace(/[.,;:!?)\]'»]+$/, "");
    const href = m[2] ? `mailto:${value}` : m[3] ? `tel:${value.replace(/[^\d+]/g, "")}` : /^https?:/i.test(value) ? value : `https://${value}`;
    const web = !m[2] && !m[3];
    out.push(text.slice(from, m.index), <a key={m.index} href={href} title={web ? value : undefined} {...(web ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})} className={cn("underline underline-offset-2 [text-decoration-thickness:1px] hover:[text-decoration-thickness:2px]", m[3] && "whitespace-nowrap", className)}>{web ? short(value) : value}</a>);
    from = m.index + value.length;
  }
  return <>{out}{text.slice(from)}</>;
}

const ICONS = { Instagram, Facebook, LinkedIn: Linkedin, YouTube: Youtube };

/** La signature d'un e-mail : en retrait sous le message, avec ses coordonnées et ses réseaux. */
export function Signature({ mail }: { mail: MailMeta }) {
  const lines = (mail.signature ?? "").split("\n").filter(Boolean);
  if (!lines.length && !mail.social?.length) return null;
  return (
    <div role="group" aria-label="Signature" className="mt-3 border-t border-slate-300/70 pt-2.5 text-[13px] leading-[1.55] text-slate-600 dark:border-border dark:text-muted-foreground">
      {lines.map((l, i) => <p key={i} className={cn("break-words [overflow-wrap:anywhere]", i === 0 && "font-semibold text-slate-800 dark:text-foreground")}><RichText text={l} plain={mail.unsure} /></p>)}
      {!mail.unsure && !!mail.social?.length && <div className="-ml-1.5 mt-1.5 flex gap-1.5">{mail.social.map((n) => { const Icon = ICONS[n.name]; return <a key={n.name} href={n.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={n.name} title={n.name} className="flex size-11 items-center justify-center rounded-full bg-white text-slate-700 transition-transform hover:text-primary active:scale-95 md:size-9 dark:bg-background dark:text-foreground"><Icon className="size-[18px]" /></a>; })}</div>}
    </div>
  );
}
