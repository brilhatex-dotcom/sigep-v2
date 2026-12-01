import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { listarPartes, listarAguardandoVisto } from "@/lib/livroGraduadoDb";
import { temAcessoLivro, podeDarVisto, ehAdminSessao } from "@/lib/livroGraduadoServidor";
import { servicoAtualISO } from "@/lib/livroGraduado";

export const dynamic = "force-dynamic";

/* =========================================================================
   /api/livro-graduado
   GET ?mes=AAAA-MM -> as partes do mês (o livro), as que aguardam o visto do
                      SubCmt e o que o usuário pode fazer.
   Só quem tem acesso ao Livro do Graduado (lib/livroGraduadoServidor).
   ========================================================================= */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  if (!u) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (!(await temAcessoLivro(u))) return NextResponse.json({ error: "Sem acesso ao Livro do Graduado." }, { status: 403 });

  const servicoAtual = servicoAtualISO();
  const pedido = new URL(req.url).searchParams.get("mes") || "";
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? pedido : servicoAtual.slice(0, 7);
  const de = `${mes}-01`;
  const ate = `${mes}-31`;
  try {
    const admin = ehAdminSessao(u);
    const visto = await podeDarVisto(u);
    // o graduado vê o próprio livro; admin e SubCmt veem todas as partes
    const partes = await listarPartes(de, ate, admin || visto ? undefined : String(u.refEfetivo || "-"));
    const aguardandoVisto = visto ? await listarAguardandoVisto() : [];
    return NextResponse.json({ mes, servicoAtual, partes, aguardandoVisto, podeVisto: visto, admin });
  } catch (err) {
    console.error("[GET /api/livro-graduado]", err);
    return NextResponse.json({ error: "Falha ao ler o livro" }, { status: 500 });
  }
}
