"use client";

import * as React from "react";
import { DocumentUploaded } from "@/components/intakes/document-uploaded";
import { FileUpload } from "@/components/ui/file-upload";
import { comedecStateOf } from "@/lib/actions/comedec";
import type { ComedecState } from "@/lib/utils/birth-commune";

/**
 * Acte de naissance, facultatif : proposé sauf si la commune de naissance le transmet directement au notaire.
 * Il ne bloque jamais l'envoi du formulaire. Sans texte d'explication (choix de l'équipe).
 */
export function BirthCertificateUpload({
  token,
  clientId,
  personIndex,
  birthPlace,
  disabled,
  onUploadStateChange,
}: {
  token: string;
  clientId?: string;
  personIndex: number;
  birthPlace?: string | null;
  disabled?: boolean;
  onUploadStateChange?: (isUploading: boolean) => void;
}) {
  const [state, setState] = React.useState<ComedecState | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const place = birthPlace?.trim() ?? "";
  React.useEffect(() => {
    let active = true;
    comedecStateOf(place)
      .catch(() => "UNKNOWN" as const)
      .then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, [place]);

  if (state === null || state === "CONNECTED") return null;
  return (
    <div className="min-w-0 w-full space-y-1 overflow-visible">
      <DocumentUploaded token={token} documentKind="BIRTH_CERTIFICATE" personIndex={personIndex}>
        <FileUpload
          label="Acte de naissance de moins de 3 mois (facultatif)"
          multiple
          value={file}
          onChange={setFile}
          disabled={disabled}
          uploadToken={token}
          documentKind="BIRTH_CERTIFICATE"
          documentClientId={clientId}
          personIndex={personIndex}
          onUploadStateChange={onUploadStateChange}
        />
      </DocumentUploaded>
    </div>
  );
}
