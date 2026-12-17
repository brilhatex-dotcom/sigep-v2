import { NextResponse } from "next/server";
import { usuarioDisciplinar } from "@/lib/disciplinarAcesso";
import { linkParaAbrir } from "@/lib/acervoDisciplinarDb";

export const dynamic = "force-dynamic";

/* GET ?id=<id>[&baixar=1] → registra quem abriu e redireciona para um link
   do arquivo que vale 5 minutos. Só quem tem acesso ao Disciplinar. */
export async function GET(req: Request) {
  const quem = await usuarioDisciplinar();
  if (!quem) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  try {
    const url = await linkParaAbrir(sp.get("id") || "", quem.nome, sp.get("baixar") === "1");
    if (!url) return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
    return NextResponse.redirect(url, 302);
  } catch (e) {
    console.error("[acervo] abrir", e);
    return NextResponse.json({ error: "Falha ao abrir" }, { status: 500 });
  }
}
