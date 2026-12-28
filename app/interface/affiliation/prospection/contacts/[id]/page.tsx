import { ProspectFiche } from "@/components/affiliation/prospection/prospect-fiche";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <ProspectFiche id={(await params).id} />; }
