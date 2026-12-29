import { redirect } from "next/navigation";
import { LpNav } from "@/components/lp/lp-nav";
import { ProShell } from "@/components/pro/pro-shell";
import { getCurrentUser } from "@/lib/auth-helpers";
import { loadProData } from "@/lib/affiliation/data";
import { ProDataProvider } from "@/lib/affiliation/pro-store";
import { getCurrentAffiliate } from "@/lib/affiliation/session";

export const metadata = { title: "Espace Pro", robots: { index: false } };
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function ProSpaceLayout({ children }: { children: React.ReactNode }) {
  const pro = await getCurrentAffiliate();
  if (!pro) redirect((await getCurrentUser()) ? "/pro/inscription" : "/client/login");
  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      <LpNav overlay />
      <div className="min-h-0 flex-1 overflow-hidden">
        <ProDataProvider data={await loadProData(pro)} live>
          <ProShell>{children}</ProShell>
        </ProDataProvider>
      </div>
    </div>
  );
}
