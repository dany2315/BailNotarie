import type { Metadata } from "next";
import { Unsubscribe } from "@/components/affiliation/prospection/unsubscribe";
import { prisma } from "@/lib/prisma";
import { SAMPLE } from "@/lib/prospection/rules";

export const metadata: Metadata = { title: "Ne plus recevoir nos messages", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  const p = await prisma.prospect.findUnique({ where: { id }, select: { email: true, societe: true, optedOut: true } });
  return <Unsubscribe id={id} who={p ? p.email || p.societe : null} done={!!p?.optedOut} example={id === SAMPLE.id} />;
}
