import { NextResponse } from "next/server";
import { chaveConfere, receberLinhas } from "@/lib/permutaFormulario";

export const dynamic = "force-dynamic";

/* =========================================================================
   POST /api/permutas/formulario/receber
   Chamado pelo script da planilha "Solicitação de Permuta" (Google). Sem
   login: vale a CHAVE secreta gerada na tela de integração. Só grava na
   fila de permutas do formulário — a escala só muda quando o escalante
   aprova na tela.
   Corpo: { chave, aba, linhas: [{ "<cabeçalho>": "<valor>", _linha: n }] }
   ========================================================================= */

const MAX_LINHAS = 500;

export async function POST(req: Request) {
  let corpo: any;
  try { corpo = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }
  if (!(await chaveConfere(corpo?.chave))) {
    return NextResponse.json({ error: "Chave inválida" }, { status: 401 });
  }
  const linhas = Array.isArray(corpo?.linhas) ? corpo.linhas.slice(0, MAX_LINHAS) : [];
  const aba = String(corpo?.aba || "").slice(0, 120);
  try {
    const r = await receberLinhas(aba, linhas.filter((l: unknown) => l && typeof l === "object"));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[permuta-formulario] receber", e);
    return NextResponse.json({ error: "Falha ao gravar" }, { status: 500 });
  }
}
