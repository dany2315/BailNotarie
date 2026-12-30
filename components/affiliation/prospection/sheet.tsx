"use client";

import * as React from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/** Réponse dès l'appui, et cibles d'au moins 44 px au doigt. Posé sur toute la prospection. */
export const TOUCH = cn(
  "[&_button]:transition-[transform,background-color,color,border-color,box-shadow,opacity] [&_button]:duration-150 [&_button:active]:scale-[0.97]",
  "[&_a.inline-flex]:transition-[transform,background-color,color] [&_a.inline-flex]:duration-150 [&_a.inline-flex:active]:scale-[0.97]",
  "motion-reduce:[&_button:active]:scale-100 motion-reduce:[&_a.inline-flex:active]:scale-100",
  "[&_button]:touch-manipulation [&_a]:touch-manipulation [&_button_svg]:shrink-0 [&_a_svg]:shrink-0",
  // Les flèches de page de la liste comprises.
  "max-md:[&_button.size-8]:size-11",
  "max-md:[&_button.h-9]:h-11 max-md:[&_a.h-9]:h-11 max-md:[&_input:not([type=checkbox]):not([type=radio])]:h-11",
);

/** La bannière d'un appel est posée par-dessus : la toucher ne ferme pas le panneau. */
const keepOpen = (e: { target: EventTarget | null; detail: { originalEvent: Event }; preventDefault: () => void }) => { if ((e.detail.originalEvent.target as Element | null)?.closest?.("[data-call-banner]")) e.preventDefault(); };

/** Panneau : se tire vers le bas au doigt sur téléphone, fenêtre au centre sur ordinateur. */
export function Sheet({ open, onOpenChange, title, description, size = "sm", children }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: React.ReactNode; size?: "sm" | "md" | "lg"; children: React.ReactNode }) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent onPointerDownOutside={keepOpen} className={cn("!bottom-0 !top-auto !mt-0 !h-auto !max-h-[min(94dvh,calc(100dvh-var(--call-room,0px)))] !rounded-t-2xl border-0 [&>div:first-child]:!mt-2.5 [&>div:first-child]:!h-[5px] [&>div:first-child]:!w-9 [&>div:first-child]:!bg-slate-400/70 motion-reduce:!animate-none motion-reduce:!transition-none", TOUCH)}>
          <div className="flex items-start gap-3 px-4 pb-3 pt-2">
            <div className="min-w-0 flex-1 pt-1.5"><DrawerTitle className="break-words text-lg font-semibold leading-snug">{title}</DrawerTitle><DrawerDescription className={cn("mt-0.5 break-words text-sm text-muted-foreground", !description && "sr-only")}>{description || title}</DrawerDescription></div>
            <DrawerClose aria-label="Fermer" className="-mr-1 flex size-11 items-center justify-center rounded-full text-muted-foreground"><span className="flex size-8 items-center justify-center rounded-full bg-slate-200/80 dark:bg-muted"><X className="size-4" /></span></DrawerClose>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">{children}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onPointerDownOutside={keepOpen} onInteractOutside={keepOpen} className={cn("max-h-[92dvh] overflow-y-auto overflow-x-hidden motion-reduce:!animate-none", { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-5xl" }[size], TOUCH)}>
        <DialogHeader className="text-left"><DialogTitle className="break-words pr-6">{title}</DialogTitle><DialogDescription className={cn("break-words", !description && "sr-only")}>{description || title}</DialogDescription></DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Le bouton principal reste sous le pouce pendant que le contenu défile. */
export function SheetFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2 max-md:sticky max-md:bottom-[calc((env(safe-area-inset-bottom)+1rem)*-1)] max-md:z-10 max-md:-mx-4 max-md:border-t max-md:bg-background max-md:px-4 max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)] max-md:pt-3 md:sticky md:-bottom-6 md:z-10 md:-mx-6 md:-mb-6 md:flex-row md:justify-end md:border-t md:bg-background md:px-6 md:py-4", className)}>{children}</div>;
}

const kept = new Map<string, unknown>();
/** Garde ce qui est commencé : un panneau refermé par erreur se rouvre avec son texte. */
export function useKept<T>(key: string, initial: () => T) {
  const [value, setValue] = React.useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial()));
  const set = (next: T) => { kept.set(key, next); setValue(next); };
  return [value, set, () => void kept.delete(key)] as const;
}

/** Boutons d'une confirmation : l'action en haut sur téléphone, à droite sur ordinateur. */
export function Confirm({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end [&>button]:max-md:h-11">{children}</div>;
}
