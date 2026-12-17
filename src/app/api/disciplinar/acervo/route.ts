import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buscar, confirmarEnvio, excluir, listarPasta, prepararEnvio, resumo } from "@/lib/acervoDisciplinarDb";

export const dynamic = "force-dynamic";

/* ACERVO DISCIPLINAR — só admin.
   GET  ?pasta=<caminho>         → subpastas + arquivos da pasta (+ resumo na raiz)
   GET  ?q=<busca>               → arquivos achados
   POST { acao: "preparar", itens: [{ caminho, tamanho, tipo }] } → o que enviar (URL assinada) e o que pular
   POST { acao: "confirmar", ids: [...] }                          → marca como enviados
   DELETE ?id=<id>                                                  → exclui o arquivo */

async function admin(): Promise<string | null> {
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (!u || String(u.perfil ?? "").toLowerCase() !== "admin") return null;
  return String(u.name || u.login || "admin");
}

export async function GET(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  try {
    const q = (sp.get("q") || "").trim();
    if (q) return NextResponse.json({ achados: await buscar(q) });
    const pasta = sp.get("pasta") || "";
    const [conteudo, total] = await Promise.all([listarPasta(pasta), pasta ? Promise.resolve(null) : resumo()]);
    return NextResponse.json({ ...conteudo, total });
  } catch (e) {
    console.error("[acervo] GET", e);
    return NextResponse.json({ error: "Banco indisponível" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const quem = await admin();
  if (!quem) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }
  try {
    if (b?.acao === "preparar") {
      const itens = Array.isArray(b.itens) ? b.itens.slice(0, 100) : [];
      return NextResponse.json({ itens: await prepararEnvio(itens, quem) });
    }
    if (b?.acao === "confirmar") {
      const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 200) : [];
      return NextResponse.json({ confirmados: await confirmarEnvio(ids) });
    }
    return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
  } catch (e) {
    console.error("[acervo] POST", e);
    return NextResponse.json({ error: "Falha no servidor" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const quem = await admin();
  if (!quem) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") || "";
  try {
    return (await excluir(id, quem)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  } catch (e) {
    console.error("[acervo] DELETE", e);
    return NextResponse.json({ error: "Falha ao excluir" }, { status: 500 });
  }
}
