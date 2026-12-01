import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { listarPartes, listarAguardandoVisto, contagemPorMes, buscarPartes } from "@/lib/livroGraduadoDb";
import { temAcessoLivro, podeDarVisto, ehAdminSessao } from "@/lib/livroGraduadoServidor";
import { servicoAtualISO, termosBusca } from "@/lib/livroGraduado";

export const dynamic = "force-dynamic";

/* =========================================================================
   /api/livro-graduado
   GET ?mes=AAAA-MM -> as partes do mês (o livro), quantas há em cada mês (o
                      arquivo Ano → Mês → Dia), as que aguardam o visto do
                      SubCmt e o que o usuário pode fazer.
   GET ?q=texto     -> pesquisa no conteúdo das partes (todos os termos; sem
                      acento nem maiúscula), com o trecho onde achou.
   Só quem tem acesso ao Livro do Graduado (lib/livroGraduadoServidor).
   ========================================================================= */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  if (!u) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (!(await temAcessoLivro(u))) return NextResponse.json({ error: "Sem acesso ao Livro do Graduado." }, { status: 403 });

  const servicoAtual = servicoAtualISO();
  const sp = new URL(req.url).searchParams;
  const pedido = sp.get("mes") || "";
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? pedido : servicoAtual.slice(0, 7);
  const de = `${mes}-01`;
  const ate = `${mes}-31`;
  try {
    const admin = ehAdminSessao(u);
    const visto = await podeDarVisto(u);
    // o graduado vê o próprio livro; admin e SubCmt veem todas as partes
    const soDele = admin || visto ? undefined : String(u.refEfetivo || "-");

    if (sp.has("q")) {
      const termos = termosBusca(sp.get("q") || "");
      const { total, resultados } = await buscarPartes(termos, soDele);
      return NextResponse.json({ termos, total, resultados });
    }

    // um passo de cada vez (em paralelo, disputavam a conexão em produção)
    const partes = await listarPartes(de, ate, soDele);
    const porMes = await contagemPorMes(soDele);
    const aguardandoVisto = visto ? await listarAguardandoVisto() : [];
    return NextResponse.json({ mes, servicoAtual, partes, porMes, aguardandoVisto, podeVisto: visto, admin });
  } catch (err) {
    console.error("[GET /api/livro-graduado]", err);
    const detalhe = ehAdminSessao(u) ? String((err as any)?.message || err || "").replace(/\s+/g, " ").slice(0, 300) : undefined;
    return NextResponse.json({ error: "Falha ao ler o livro", detalhe }, { status: 500 });
  }
}
