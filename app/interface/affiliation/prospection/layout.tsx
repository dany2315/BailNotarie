import { ProspectionShell } from "@/components/affiliation/prospection/shell";
import { requireStaff } from "@/lib/auth-helpers";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireStaff();
  return <ProspectionShell>{children}</ProspectionShell>;
}
