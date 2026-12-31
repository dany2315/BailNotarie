import { notFound } from "next/navigation";
import { Role } from "@prisma/client";
import { ProFiche } from "@/components/affiliation/pro-fiche";
import { ADMIN_STATUS, loadAdminWithdrawals, loadProData } from "@/lib/affiliation/data";
import { frDay, frMoment } from "@/lib/affiliation/format";
import { requireStaff } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const manage = (await requireStaff()).role === Role.ADMINISTRATEUR;
  const pro = await prisma.affiliate.findUnique({ where: { id: (await params).id } });
  if (!pro) notFound();
  const [data, withdrawals, logs] = await Promise.all([
    loadProData(pro, true),
    manage ? loadAdminWithdrawals(pro.id) : [],
    prisma.affiliateLog.findMany({ where: { affiliateId: pro.id }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return (
    <ProFiche
      data={data}
      status={ADMIN_STATUS[pro.status]}
      reason={pro.statusReason}
      since={frDay(pro.createdAt)}
      terms={`Conditions acceptées le ${frDay(pro.termsAcceptedAt)} (version du ${frDay(new Date(`${pro.termsVersion}T12:00:00Z`))})`}
      withdrawal={withdrawals[0] ?? null}
      logs={logs.map((l) => ({ id: l.id, action: l.action, detail: l.detail, actor: l.actorName, date: frMoment(l.createdAt) }))}
      manage={manage}
    />
  );
}
