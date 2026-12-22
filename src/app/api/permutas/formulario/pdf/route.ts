import { NextResponse } from "next/server";
import { aplicarLeituraPdf, chaveConfere } from "@/lib/permutaFormulario";
import { textoDoPdf } from "@/lib/leituraPdf";
import { lerSolicitacaoDoTexto } from "@/lib/permutaPdf";
import { assinaturasDoPdf } from "@/lib/assinaturaPdf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* POST /api/permutas/formulario/pdf — o script da planilha manda o PDF da
   solicitação (base64) de uma permuta já recebida; o SIGEP lê o texto (ou o
   OCR, se escaneado) e confere com a planilha. O PDF não é guardado: só o que
   foi lido. Sem acesso ao arquivo, o script manda { erro: "sem_acesso" }. */

const MAX_BYTES = 3 * 1024 * 1024;

export async function POST(req: Request) {
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }
  if (!(await chaveConfere(b?.chave))) return NextResponse.json({ error: "Chave inválida" }, { status: 401 });
  const id = String(b?.id || "");
  if (!id) return NextResponse.json({ error: "Sem id" }, { status: 400 });

  try {
    if (b?.erro || !b?.base64) {
      const p = await aplicarLeituraPdf(id, null, "sem_acesso");
      return p ? NextResponse.json({ ok: true, estado: "sem_acesso" }) : NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    }
    const pdf = Buffer.from(String(b.base64), "base64");
    if (!pdf.length || pdf.length > MAX_BYTES || pdf.subarray(0, 5).toString() !== "%PDF-") {
      await aplicarLeituraPdf(id, null, "erro");
      return NextResponse.json({ ok: true, estado: "erro" });
    }
    const { texto, porImagem } = await textoDoPdf(pdf, Date.now() + 40_000);
    const leitura = lerSolicitacaoDoTexto(texto);
    const util = !!(leitura.solicitante || leitura.solicitado);
    const p = await aplicarLeituraPdf(id, util ? leitura : null, util ? "lido" : "sem_texto", porImagem,
      assinaturasDoPdf(pdf), /assinad[oa]\s+(digital|eletronica)mente|assinador\.iti|validar\.iti/i.test(texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
    if (!p) return NextResponse.json({ error: "Não encontrada" }, { status: 404 });
    return NextResponse.json({ ok: true, estado: p.pdfLeitura?.estado, divergencias: p.divergencias ?? [] });
  } catch (e) {
    console.error("[permuta-formulario] pdf", e);
    try { await aplicarLeituraPdf(id, null, "erro"); } catch { /* ignora */ }
    return NextResponse.json({ error: "Falha ao ler o PDF" }, { status: 500 });
  }
}
