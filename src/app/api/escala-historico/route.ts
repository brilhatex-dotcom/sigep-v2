import { NextResponse } from "next/server";
import { chaveEscopada } from "@/lib/escalaEscopo";
import { lerHistorico } from "@/lib/mapaHistoricoDb";

export const dynamic = "force-dynamic";

/* GET -> { regs } — o que o Mapa Mensal mudou (mesma regra de acesso da escala). */
export async function GET(req: Request) {
  const ctx = await chaveEscopada(req, "escala_dias");
  if (!ctx) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  try {
    return NextResponse.json({ regs: await lerHistorico(ctx.escopo) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[GET /api/escala-historico]", err);
    return NextResponse.json({ error: "Banco de dados indisponivel" }, { status: 503 });
  }
}
