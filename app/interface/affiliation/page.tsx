import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { AffiliationPage } from "@/components/affiliation/affiliation-page";
import { loadAdminChecks, loadAdminPros, loadAdminWithdrawals } from "@/lib/affiliation/data";
import { parisDay } from "@/lib/affiliation/format";
import { requireStaff } from "@/lib/auth-helpers";

export const metadata = { title: "Affiliation" };

export default async function Page({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  if ((await searchParams).onglet === "prospection") redirect("/interface/affiliation/prospection");
  // L'argent et les comptes : administrateurs seulement. Le reste de l'équipe voit la liste.
  const manage = (await requireStaff()).role === Role.ADMINISTRATEUR;
  const [pros, withdrawals, checks] = await Promise.all([loadAdminPros(), manage ? loadAdminWithdrawals() : [], manage ? loadAdminChecks() : []]);
  return <AffiliationPage pros={pros} withdrawals={withdrawals} checks={checks} manage={manage} year={Number(parisDay().slice(0, 4))} />;
}
