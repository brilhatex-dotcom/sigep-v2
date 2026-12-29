import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { podeVerP1 } from "@/lib/encargos";
import { registrar } from "@/lib/auditoria";
import { nomeDocumento } from "@/lib/nomeArquivo";
import { militarDoEfetivo } from "@/lib/nomeArquivoServidor";
import { ehTerco, ehTipoDoc, NOME_DOC } from "@/lib/tercoFerias";
import { linkDoDoc, linkDoUnico } from "@/lib/tercoFeriasDb";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET ?tipo=assinado|contracheque|ficha [&baixar=1]  abre um documento
   GET ?tipo=unico                                    os três num PDF só (P/1)
   Leva a um link que vale 5 minutos. Toda abertura fica na Auditoria. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const url = new URL(req.url);
  if (!session?.user) return NextResponse.redirect(new URL("/login", url));
  const recado = (t: string, status: number) => new NextResponse(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const u = session.user as any;
  const r = await prisma.requerimento.findUnique({ where: { id: params.id }, select: { id: true, efetivoId: true, modalidade: true } });
  if (!r || !ehTerco(r.modalidade)) return recado("Requerimento não encontrado.", 404);
  const meu = String(u.refEfetivo || "");
  const dono = !!meu && r.efetivoId === meu;
  const p1 = await podeVerP1(meu || null, (u.perfil || "").toLowerCase() === "admin");
  const tipo = url.searchParams.get("tipo") || "";
  if (!p1 && !(dono && tipo !== "unico")) return recado("Só o requerente e a P/1 abrem estes documentos.", 403);

  try {
    const militar = await militarDoEfetivo(r.efetivoId).catch(() => null);
    let destino = "";
    if (tipo === "unico") {
      const x = await linkDoUnico(r.id, nomeDocumento("Terço de férias completo", militar as any));
      if (!x.url) return recado(x.erro || "Não foi possível juntar os documentos.", 409);
      destino = x.url;
    } else if (ehTipoDoc(tipo)) {
      destino = (await linkDoDoc(r.id, tipo, nomeDocumento(NOME_DOC[tipo], militar as any), url.searchParams.get("baixar") === "1")) || "";
      if (!destino) return recado("Este documento não está mais guardado.", 404);
    } else return recado("Documento inválido.", 400);

    await registrar({
      acao: "abrir_documento_terco", alvo: r.id, alvoNome: r.modalidade,
      detalhe: `Abriu: ${tipo === "unico" ? "os três documentos em um PDF" : NOME_DOC[tipo as keyof typeof NOME_DOC]}`,
    }).catch(() => {});
    return NextResponse.redirect(destino, { status: 302, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[terco abrir]", e);
    return recado("Não foi possível abrir agora. Tente de novo em alguns minutos.", 500);
  }
}
