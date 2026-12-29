"use client";
import { Printer } from "lucide-react";
import { PrimaryAction } from "@/components/client-v2/owner-ui";
export function PrintButton() {
  return <PrimaryAction className="h-11" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimer</PrimaryAction>;
}
