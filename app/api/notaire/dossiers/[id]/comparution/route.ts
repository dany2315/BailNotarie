import { NextRequest, NextResponse } from "next/server";
import { comparutionAccess, loadComparutionState } from "@/lib/comparution/state";
import { buildComparution } from "@/lib/comparution/render";
import { comparutionDocx } from "@/lib/comparution/docx";
import { contentDisposition } from "@/lib/utils/document-filename";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** La comparution en Word, déjà nommée, pour le notaire assigné. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await comparutionAccess(id);
  if (!access) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const state = await loadComparutionState(access.assignmentId, access.bailId);
  if (!state) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });

  const bytes = comparutionDocx(buildComparution(state), state.fileName.replace(/\.docx$/, ""));
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": contentDisposition(state.fileName, "attachment"),
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
