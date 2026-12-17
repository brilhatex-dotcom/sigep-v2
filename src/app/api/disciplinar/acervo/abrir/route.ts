import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { linkParaAbrir } from "@/lib/acervoDisciplinarDb";

export const dynamic = "force-dynamic";

/* GET ?id=<id>[&baixar=1] → registra quem abriu e redireciona para um link
   do arquivo que vale 5 minutos. Só admin. */
export async function GET(req: Request) {
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (!u || String(u.perfil ?? "").toLowerCase() !== "admin") return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  try {
    const url = await linkParaAbrir(sp.get("id") || "", String(u.name || u.login || "admin"), sp.get("baixar") === "1");
    if (!url) return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
    return NextResponse.redirect(url, 302);
  } catch (e) {
    console.error("[acervo] abrir", e);
    return NextResponse.json({ error: "Falha ao abrir" }, { status: 500 });
  }
}
