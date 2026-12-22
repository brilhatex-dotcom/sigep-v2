import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { decidirLado, dispensarAviso, doDia, esquecerDataAntiga, hojeISO, identificar, ignorarForaDaFolha, juntarRepetidos, ladosFuturos, pushDaDecisao } from "@/lib/permutaFormulario";

export const dynamic = "force-dynamic";

/* GET  ?data=aaaa-mm-dd → permutas do formulário que tocam o dia + os lados pendentes/aprovados de hoje em diante
   PATCH { id, acao: "decidir", lado, estado } | { id, acao: "identificar", papel, efetivoId }
         | { id, acao: "ignorar-folha" | "esquecer-data-antiga", lado }
         | { id, acao: "ciente-afastado", lado } | { id, acao: "manter-retorno" }  (o escalante viu o aviso e manteve)
         | { id, acao: "juntar" }  (fica este; os pedidos iguais saem da fila)
   Só o admin (quem faz a escala da sede). */

async function admin(): Promise<{ nome: string } | null> {
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (!u || String(u.perfil ?? "").toLowerCase() !== "admin") return null;
  return { nome: String(u.name || u.login || "admin") };
}

export async function GET(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const data = new URL(req.url).searchParams.get("data") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return NextResponse.json({ error: "Data inválida" }, { status: 400 });
  try {
    const [permutas, lados] = [await doDia(data), await ladosFuturos(hojeISO())];
    return NextResponse.json({ permutas, lados });
  } catch (e) {
    console.error("[permuta-formulario] GET", e);
    return NextResponse.json({ error: "Banco indisponível" }, { status: 503 });
  }
}

export async function PATCH(req: Request) {
  const quem = await admin();
  if (!quem) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }
  const id = String(b?.id || "");
  try {
    if (b?.acao === "decidir") {
      const lado = b.lado === "retorno" ? "retorno" : b.lado === "permuta" ? "permuta" : null;
      const estado = ["aprovada", "recusada", "cancelada", "pendente"].includes(b.estado) ? b.estado : null;
      if (!lado || !estado) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
      const p = await decidirLado(id, lado, estado, quem.nome, b.cienteAfast === true);
      if (p) await pushDaDecisao(p, lado);
      return p ? NextResponse.json({ permuta: p }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    if (b?.acao === "juntar") {
      const p = await juntarRepetidos(id);
      return p ? NextResponse.json({ permuta: p }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    if (b?.acao === "ciente-afastado" || b?.acao === "manter-retorno") {
      const lado = b.lado === "retorno" || b.acao === "manter-retorno" ? "retorno" : "permuta";
      const p = await dispensarAviso(id, lado, b.acao === "ciente-afastado" ? "afastado" : "retorno");
      return p ? NextResponse.json({ permuta: p }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    if (b?.acao === "ignorar-folha" || b?.acao === "esquecer-data-antiga") {
      const lado = b.lado === "retorno" ? "retorno" : b.lado === "permuta" ? "permuta" : null;
      if (!lado) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
      const p = await (b.acao === "ignorar-folha" ? ignorarForaDaFolha : esquecerDataAntiga)(id, lado);
      return p ? NextResponse.json({ permuta: p }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    if (b?.acao === "identificar") {
      const papel = b.papel === "solicitante" ? "solicitante" : b.papel === "solicitado" ? "solicitado" : null;
      if (!papel || !b.efetivoId) return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
      const p = await identificar(id, papel, String(b.efetivoId));
      return p ? NextResponse.json({ permuta: p }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
  } catch (e) {
    console.error("[permuta-formulario] PATCH", e);
    return NextResponse.json({ error: "Falha ao gravar" }, { status: 500 });
  }
}
