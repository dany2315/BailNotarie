"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/*
 * Première page d'un PDF, dessinée dans le navigateur (pdf.js). Chargé seulement côté navigateur
 * (voir piece-thumb.tsx) : jamais dans les fonctions du serveur. Le lecteur est servi par le site
 * (public/pdfjs), même version que la bibliothèque.
 */
const WORKER_SRC = "/pdfjs/pdf.worker-6.4.299.min.mjs";
/*
 * Décodeurs et polices de pdf.js, servis par le site (public/pdfjs/6.4.299, copiés de pdfjs-dist) :
 * sans eux, les PDF scannés (images JBIG2 ou JPEG 2000, fréquents chez les diagnostiqueurs et les
 * notaires) s'affichaient en pages blanches, et les polices non incluses dans le fichier manquaient.
 */
const ASSETS = "/pdfjs/6.4.299";
function documentOptions(url: string) {
  return {
    url,
    // Lecture par morceaux : seul le nécessaire est téléchargé.
    disableAutoFetch: true,
    wasmUrl: `${ASSETS}/wasm/`,
    standardFontDataUrl: `${ASSETS}/standard_fonts/`,
    iccUrl: `${ASSETS}/iccs/`,
  };
}
const cache = new Map<string, Promise<string>>();

async function render(url: string, width: number): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER_SRC;
  const task = pdfjs.getDocument(documentOptions(url));
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (width * 2) / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    await page.render({ canvas, canvasContext: context, viewport } as any).promise;
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    void task.destroy();
  }
}

/** Miniature de la première page, ou rien (le parent affiche alors une icône). */
export default function PdfFirstPage({
  cacheKey,
  getUrl,
  width,
  className,
  onFail,
}: {
  cacheKey: string;
  getUrl: () => Promise<string>;
  width: number;
  className?: string;
  onFail: () => void;
}) {
  const [src, setSrc] = React.useState<string | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    let pending = cache.get(cacheKey);
    if (!pending) {
      pending = getUrl().then((url) => render(url, width));
      cache.set(cacheKey, pending);
      pending.catch(() => cache.delete(cacheKey));
    }
    pending.then((data) => !cancelled && setSrc(data)).catch(() => !cancelled && onFail());
    return () => {
      cancelled = true;
    };
  }, [cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!src) return <span className="block size-full animate-pulse bg-slate-200/70" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={className} />;
}

/**
 * Lecture d'un PDF dans le panneau de la pièce : les pages sont dessinées à la largeur du panneau,
 * au fur et à mesure qu'elles deviennent visibles (un gros dossier de diagnostics reste fluide).
 */
export function PdfPages({ url, onFail }: { url: string; onFail: () => void }) {
  const [doc, setDoc] = React.useState<any>(null);
  React.useEffect(() => {
    let cancelled = false;
    let task: any = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = WORKER_SRC;
        task = pdfjs.getDocument(documentOptions(url));
        const loaded = await task.promise;
        if (!cancelled) setDoc(loaded);
      } catch {
        if (!cancelled) onFail();
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!doc) return <span className="block h-[70vh] w-full animate-pulse rounded-md bg-slate-200/70" />;
  return (
    <div className="flex w-full flex-col items-center gap-3">
      {Array.from({ length: doc.numPages }, (_, i) => (
        <PdfPage key={i} doc={doc} number={i + 1} />
      ))}
      <p className="text-[12px] text-muted-foreground">
        {doc.numPages} page{doc.numPages > 1 ? "s" : ""}
      </p>
    </div>
  );
}

/*
 * Deux pages dessinées à la fois au plus : la page qu'on regarde passe avant les suivantes, et un
 * gros dossier scanné ne fige pas le navigateur.
 */
let running = 0;
const waiting: Array<() => void> = [];
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Premier ancêtre qui défile : la zone de lecture du panneau (sinon la page). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/*
 * Une page : dessinée un peu avant d'arriver à l'écran, puis gardée en image (JPEG en mémoire).
 * Avant, chaque page restait une grande toile (5 à 10 Mo) : sur un dossier de 57 pages scannées,
 * le navigateur finissait par vider ces toiles, et des pages redevenaient blanches. Tant que la page
 * n'est pas prête, son emplacement l'annonce (« Page 12… ») au lieu d'un blanc.
 */
function PdfPage({ doc, number }: { doc: any; number: number }) {
  const holder = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(number <= 2);
  const [ratio, setRatio] = React.useState(1.414);
  const [image, setImage] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    const el = holder.current;
    if (!el || visible) return;
    // Observée dans la zone qui défile : la marge prépare les pages suivantes avant qu'on y arrive.
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), {
      root: scrollParent(el),
      rootMargin: "1500px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  React.useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: any = null;
    let objectUrl: string | null = null;
    void inTurn(async () => {
      if (cancelled) return;
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      if (cancelled) return;
      setRatio(base.height / base.width);
      const width = holder.current?.clientWidth || 700;
      const viewport = page.getViewport({ scale: (width * Math.min(window.devicePixelRatio || 1, 2)) / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      renderTask = page.render({ canvas, canvasContext: context, viewport } as any);
      await renderTask.promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error("image");
      objectUrl = URL.createObjectURL(blob);
      if (!cancelled) setImage(objectUrl);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [visible, doc, number]);
  return (
    <div ref={holder} className="relative w-full overflow-hidden rounded-md bg-white shadow-sm" style={{ aspectRatio: `1 / ${ratio}` }}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={`Page ${number}`} className="block size-full" />
      ) : (
        <span className={cn("absolute inset-0 flex items-center justify-center text-[13px] text-muted-foreground", !failed && "animate-pulse bg-slate-100")}>
          {failed ? `Page ${number} : affichage impossible, téléchargez le fichier.` : `Page ${number}…`}
        </span>
      )}
    </div>
  );
}
