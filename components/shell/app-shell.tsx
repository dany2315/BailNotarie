"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import {
  LayoutDashboard,
  Users,
  FileText,
  Link as LinkIcon,
  Settings,
  LogOut,
  ChevronRight,
  ChevronUp,
  CreditCard,
  BellRing,
  CheckCircle2,
  UserIcon,
  GraduationCap,
  Handshake,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { signOut, useSession } from "@/lib/auth-client";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Separator } from "../ui/separator";
import { TeamBell } from "@/components/notifications/team-bell";
import { TeamLive } from "@/components/notifications/team-live";
import { IncomingCall } from "@/components/notifications/incoming-call";
import { LoadingScreen } from "@/components/ui/loading-screen";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
// « Paramètres » retiré : la page /interface/settings n'existe pas.
// « Biens » retiré : un bien se consulte depuis son dossier ou la fiche de son propriétaire.
const navigation = [
  { name: "À traiter", href: "/interface", icon: LayoutDashboard, exact: true },
  { name: "Dossiers", href: "/interface/baux", icon: FileText },
  { name: "Clients", href: "/interface/clients", icon: Users },
  { name: "Notaires", href: "/interface/notaires", icon: GraduationCap },
  { name: "Affiliation", href: "/interface/affiliation", icon: Handshake },
  { name: "Formulaires envoyés", href: "/interface/intakes", icon: LinkIcon },
  { name: "Réglages des alertes", href: "/interface/notifications", icon: BellRing },
];

const AFFILIATION = "/interface/affiliation";
const PROSPECTION = `${AFFILIATION}/prospection`;
const PROSPECTION_PAGES = [
  { name: "À faire aujourd'hui", href: PROSPECTION },
  { name: "Réponses", href: `${PROSPECTION}/reponses` },
  { name: "Contacts", href: `${PROSPECTION}/contacts` },
  { name: "Campagnes", href: `${PROSPECTION}/campagnes` },
  { name: "Modèles", href: `${PROSPECTION}/modeles` },
  { name: "Réglages", href: `${PROSPECTION}/reglages` },
];
/** Lignes du menu : assez hautes pour le doigt sur téléphone. */
const ROW = "h-11 md:h-8";

/** Partie du menu qui se déplie et se replie. Fermée, elle ne se lit ni ne se touche. */
function Fold({ id, open, children }: { id: string; open: boolean; children: React.ReactNode }) {
  return (
    <div id={id} inert={!open} className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0")}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
const Arrow = ({ open }: { open: boolean }) => <ChevronRight aria-hidden className={cn("ml-auto size-4 shrink-0 text-current! transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />;

/** Affiliation : toucher la ligne ouvre ou ferme la suite. */
function AffiliationMenu({ item, pathname, onPick }: { item: (typeof navigation)[number]; pathname: string; onPick?: () => void }) {
  const { state, isMobile } = useSidebar();
  const inside = pathname.startsWith(PROSPECTION);
  const here = isNavActive(item, pathname);
  const [open, setOpen] = React.useState(here);
  const [prospecting, setProspecting] = React.useState(inside);
  // En arrivant sur une de ces pages, sa place dans le menu se voit.
  React.useEffect(() => { if (here) setOpen(true); }, [here]);
  React.useEffect(() => { if (inside) setProspecting(true); }, [inside]);
  // Importer part de la page Contacts.
  const current = /\/importer$/.test(pathname) ? `${PROSPECTION}/contacts` : pathname;
  // Menu réduit aux icônes : pas de place pour la suite, l'icône mène à la page.
  if (state === "collapsed" && !isMobile) return <SidebarMenuButton asChild isActive={here} tooltip={item.name}><Link href={item.href}><item.icon /><span>{item.name}</span></Link></SidebarMenuButton>;
  const page = (name: string, href: string, active: boolean) => <SidebarMenuSubItem key={href}><SidebarMenuSubButton asChild isActive={active} className={ROW}><Link href={href} prefetch={href.startsWith(PROSPECTION) || undefined} onClick={onPick} aria-current={active ? "page" : undefined}><span>{name}</span></Link></SidebarMenuSubButton></SidebarMenuSubItem>;
  return (
    <>
      <SidebarMenuButton isActive={here && !open} className={cn(ROW, here && "font-medium")} aria-expanded={open} aria-controls="menu-affiliation" onClick={() => setOpen(!open)}><item.icon /><span>{item.name}</span><Arrow open={open} /></SidebarMenuButton>
      <Fold id="menu-affiliation" open={open}>
        <SidebarMenuSub className="mr-0 pr-0">
          {page("Partenaires", AFFILIATION, here && !inside)}
          <SidebarMenuSubItem>
            <SidebarMenuSubButton asChild isActive={inside && !prospecting} className={cn(ROW, "w-full", inside && "font-medium")}><button type="button" aria-expanded={prospecting} aria-controls="menu-prospection" onClick={() => setProspecting(!prospecting)}><span>Prospection</span><Arrow open={prospecting} /></button></SidebarMenuSubButton>
            <Fold id="menu-prospection" open={prospecting}>
              <SidebarMenuSub className="mr-0 pr-0">{PROSPECTION_PAGES.map((x) => page(x.name, x.href, x.href === PROSPECTION ? current === PROSPECTION : current.startsWith(x.href)))}</SidebarMenuSub>
            </Fold>
          </SidebarMenuSubItem>
        </SidebarMenuSub>
      </Fold>
    </>
  );
}

function isNavActive(item: (typeof navigation)[number], pathname: string | null) {
  if (!pathname) return false;
  if (item.exact) return pathname === item.href || pathname === item.href + "/";
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

function AppSidebar() {
  const pathname = usePathname();
  const { state, toggleSidebar, isMobile } = useSidebar();
  const { data: session, isPending } = useSession();

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Déconnexion réussie");
      window.location.href = "/login";
    } catch (error) {
      toast.error("Erreur lors de la déconnexion");
    }
  };

  return (
    <Sidebar collapsible="icon" variant="inset" >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/interface" >
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg overflow-hidden bg-sidebar-primary text-sidebar-primary-foreground ">
                  <Image src="/logoAvec.png" alt="BailNotarie" width={100} height={100} className=" w-full" />
                </div>
                {state === "expanded" && <div className="grid flex-1 text-left text-sm leading-tight  ">
                  <span className="truncate font-semibold">BailNotarie</span>
                </div>}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigation.map((item) => {
                const isActive = isNavActive(item, pathname);
                const pick = isMobile ? () => toggleSidebar() : undefined;
                return (
                  <SidebarMenuItem key={item.name}>
                    {item.href === AFFILIATION ? <AffiliationMenu item={item} pathname={pathname ?? ""} onPick={pick} /> : (
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.name} className={ROW}>
                        <Link href={item.href} onClick={pick} aria-current={isActive ? "page" : undefined}>
                          <item.icon />
                          <span>{item.name}</span>
                        </Link>
                      </SidebarMenuButton>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {/* Compte : un cadre net, au-dessus de la barre de l'iPhone. */}
      <SidebarFooter className="border-t border-sidebar-border max-md:px-3 max-md:pt-3 max-md:pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Mon compte" className="border border-sidebar-border bg-card shadow-xs group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground max-md:h-14">
                  <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground uppercase">{session?.user?.name?.trim().charAt(0) || <UserIcon className="size-4" />}</span>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold capitalize">
                      {session?.user?.name || "Utilisateur"}
                    </span>
                    <span className="truncate text-xs text-sidebar-foreground/80">
                      {session?.user?.email || ""}
                    </span>
                  </div>
                  <ChevronUp className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
                sideOffset={4}
              >
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                    <Avatar className="size-8">
                      <AvatarImage src={session?.user?.image || ""} width={32} height={32} className="object-cover" />
                      <AvatarFallback className="bg-indigo-200 text-white">
                        {session?.user?.name?.charAt(0) || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">
                        {session?.user?.name || "Utilisateur"}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {session?.user?.email || ""}
                      </span>
                    </div>
                  </div>
                </DropdownMenuLabel>

                <DropdownMenuItem onClick={handleSignOut}>
                  <LogOut className="mr-2 size-4" />
                <span>Déconnexion</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: session, isPending } = useSession();

  // Rediriger vers login si l'utilisateur n'est pas connecté
  React.useEffect(() => {
    if (!isPending && !session) {
      const here = window.location.pathname + window.location.search;
      router.push(here !== "/interface" ? `/login?next=${encodeURIComponent(here)}` : "/login");
    }
  }, [session, isPending, router]);

  if (isPending) {
    return <LoadingScreen message="Chargement..." />;
  }

  if (!session) {
    return null;
  }

  return (
    <SidebarProvider>
      <TeamLive userId={session.user.id} />
      <IncomingCall />
      <AppSidebar />
      {/* overflow-clip et non hidden : hidden empêche l'en-tête de rester en haut. */}
      <SidebarInset className="min-w-0 rounded-xl overflow-clip shadow-4xl">
        <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-2 sm:gap-x-4 border-b bg-background px-2 sm:px-6 lg:px-8">
          <SidebarTrigger className="flex-shrink-0 max-md:size-11 md:mr-4" />
          <Separator orientation="vertical" className=" sm:block" />
          <div className="flex flex-1 gap-x-2 sm:gap-x-4 self-stretch lg:gap-x-6 min-w-0 ml-2">
            <div className="flex items-center gap-x-2 sm:gap-x-4 lg:gap-x-6 flex-1 min-w-0 overflow-hidden">
              <Breadcrumbs />
            </div>
            <div className="flex items-center gap-x-2 sm:gap-x-4 ">
              <TeamBell />
            </div>
          </div>
        </header>
        {/* Téléphone : la fin de la page remonte au-dessus de la barre de l'iPhone et des boutons flottants. */}
        <main className="px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+6rem)] sm:px-6 md:pb-6 lg:px-8">
          {/* Téléphone : tirer la page vers le bas la recharge. */}
          <PullToRefresh>{children}</PullToRefresh>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

