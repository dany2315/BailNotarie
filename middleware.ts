import { NextResponse, type NextRequest } from "next/server";

/**
 * Espace de l'équipe : transmet la page demandée au layout, pour qu'une personne déconnectée revienne
 * dessus après connexion (ex. clic sur une alerte qui ouvre un dossier).
 */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/interface", "/interface/:path*"],
};
