"use client";

import * as React from "react";

/** L'invitation dans un cadre à sa hauteur. */
export function MailFrame({ name }: { name?: string }) {
  const [height, setHeight] = React.useState(620);
  const ref = React.useRef<HTMLIFrameElement>(null);
  const fit = () => {
    const body = ref.current?.contentDocument?.body;
    if (body) setHeight(body.scrollHeight);
  };
  // L'e-mail peut être chargé avant que React n'écoute.
  React.useEffect(fit, []);
  return <iframe ref={ref} title="Aperçu de l'e-mail" src={`/pro/apercu-invitation${name ? `?nom=${encodeURIComponent(name)}` : ""}`} onLoad={fit} style={{ height }} className="block w-full bg-slate-100" />;
}
