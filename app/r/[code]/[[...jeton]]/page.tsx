import { cache } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StartPageClient } from "@/components/start/start-page-client";
import { findSharedLink, readVia } from "@/lib/affiliation/referrals";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string; jeton?: string[] }>; searchParams: Promise<{ c?: string | string[] }> };
const getLink = cache((code: string, token: string | null) => findSharedLink(code.toLowerCase(), token));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code, jeton } = await params;
  const link = await getLink(code, jeton?.[0] ?? null);
  return { title: link ? `${link.affiliate.company} vous recommande BailNotarie` : "Bail notarié en ligne", robots: { index: false, follow: false } };
}

export default async function RecommendedStartPage({ params, searchParams }: Props) {
  const { code, jeton } = await params;
  const link = await getLink(code, jeton?.[0] ?? null);
  // Lien coupé ou inconnu : le propriétaire peut quand même ouvrir son dossier.
  if (!link) redirect("/commencer");
  const { c } = await searchParams;
  return <StartPageClient pro={{ company: link.affiliate.company, code: link.affiliate.code, token: link.referral ? jeton![0] : null, via: readVia(Array.isArray(c) ? c[0] : c) }} />;
}
