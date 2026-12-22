import { NextResponse } from "next/server";
import { acessoAutos, podeEditar, type Acesso } from "@/lib/autosAcesso";
import {
  abrirPeca, confirmarArquivo, desligarArquivo, excluirPeca, lerPeca, linkDoArquivo, listarPecas, marcarPeca,
  prepararArquivo, salvarPeca, situacaoAcessos, textoDoModelo, type LinhaPeca,
} from "@/lib/autosDb";
import { pecaDe, type Peca } from "@/lib/pecas";
import { gerarPecaDocx } from "@/lib/termoDocx";
import { disposicaoArquivo } from "@/lib/nomeArquivo";
import { registrar } from "@/lib/auditoria";

export const dynamic = "force-dynamic";

/* AUTOS de um procedimento (lib/autosAcesso diz quem entra).
   GET                         → o procedimento, o papel de quem pede e as peças
   GET  ?peca=&via=            → uma peça, com o texto
   GET  ?peca=&via=&arquivo=1  → abre o arquivo assinado (link de 5 minutos)
   POST { acao, peca, via, … } → abrir | salvar | modelo | status | excluir | word |
                                 arquivo-preparar | arquivo-confirmar | arquivo-desligar */

const LIMITE_TEXTO = 200_000;
const SEM_CACHE = { headers: { "Cache-Control": "private, no-store" } };
const erro = (texto: string, status: number) => NextResponse.json({ error: texto }, { status });
const naoAchou = () => erro("Procedimento não encontrado ou sem acesso.", 404);

/* A peça do comandante só aparece para o encarregado e o escrivão depois de pronta. */
const visivel = (a: Acesso, p: Peca | undefined, l: LinhaPeca) => a.papel === "comando" || p?.quem !== "autoridade" || l.status === "feita";
const viaDe = (v: unknown) => { const n = Math.floor(Number(v)); return n >= 1 && n <= 500 ? n : 1; };

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const a = await acessoAutos(params.id);
    if (!a) return naoAchou();
    const sp = new URL(req.url).searchParams;
    const p = pecaDe(a.reg.tipo, sp.get("peca") || "");
    if (sp.get("peca")) {
      const via = viaDe(sp.get("via"));
      const l = p ? await lerPeca(a.reg.id, p.id, via) : null;
      if (!p || !l || !visivel(a, p, l)) return erro("Peça não encontrada.", 404);
      if (sp.get("arquivo")) {
        const url = await linkDoArquivo(a.reg, p, via, a.eu.nome, sp.get("baixar") === "1");
        return url ? NextResponse.redirect(url, 302) : erro("Arquivo não encontrado.", 404);
      }
      return NextResponse.json({ peca: l }, SEM_CACHE);
    }
    const [pecas, acessos] = await Promise.all([listarPecas(a.reg.id), a.papel === "comando" && a.reg.tipo !== "fatd" ? situacaoAcessos(a.reg) : null]);
    const { obs, criadoEm, criadoPor, ...proc } = a.reg; // anotações internas do P/1 não saem daqui
    return NextResponse.json({
      proc, papel: a.papel, soLeitura: a.soLeitura, acessos,
      pecas: pecas.filter((l) => visivel(a, pecaDe(a.reg.tipo, l.peca), l)),
    }, SEM_CACHE);
  } catch (e) {
    console.error("[autos] GET", e);
    return erro("Banco indisponível. Tente de novo.", 503);
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const a = await acessoAutos(params.id);
    if (!a) return naoAchou();
    const b: any = await req.json().catch(() => null);
    const p = pecaDe(a.reg.tipo, String(b?.peca || ""));
    if (!p) return erro("Peça desconhecida.", 400);
    const via = viaDe(b.via), quem = a.eu.nome, acao = String(b.acao || "");
    const atual = await lerPeca(a.reg.id, p.id, via);

    if (acao === "word") {
      if (!atual || !atual.temTexto || !visivel(a, p, atual)) return erro("Peça não encontrada.", 404);
      const nome = [p.titulo, atual.pessoa || (atual.via > 1 ? `via ${atual.via}` : ""), a.reg.numero].filter(Boolean).join(" - ");
      return new NextResponse(new Uint8Array(await gerarPecaDocx(atual.texto, p.cabecalho)), { headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": disposicaoArquivo(nome, "docx"), "Cache-Control": "private, no-store",
      } });
    }

    if (!podeEditar(a, p)) return erro(a.soLeitura ? "Este procedimento já foi encerrado: só dá para ler." : "Esta peça é do comandante.", 403);
    const auditar = (o: string) => registrar({ acao: `Autos: ${o}`, alvo: a.reg.id, alvoNome: `${a.reg.tipo.toUpperCase()} ${a.reg.numero}`, detalhe: `${p.titulo}${via > 1 ? ` (via ${via})` : ""}` } as any);

    switch (acao) {
      case "abrir": {
        const nova = b.nova === true;
        if (p.formulario) return erro("Este é o formulário oficial: abra por ele.", 400);
        if ((nova || via > 1) && !p.repete) return erro("Esta peça tem uma via só.", 400);
        const l = await abrirPeca(a.reg, p, via, String(b.pessoa || "").replace(/[\r\n|\s]+/g, " ").trim().slice(0, 200), quem, nova);
        return l ? NextResponse.json({ peca: l }, SEM_CACHE) : erro("Não foi possível abrir a peça.", 500);
      }
      case "salvar": {
        if (typeof b.texto !== "string" || !b.texto.trim() || b.texto.length > LIMITE_TEXTO || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(b.texto)) return erro("Texto inválido.", 400);
        if (!(await salvarPeca(a.reg, p, via, Number(b.versao), b.texto, quem)))
          return NextResponse.json({ error: "conflito", peca: await lerPeca(a.reg.id, p.id, via) }, { status: 409 });
        return NextResponse.json({ versao: Number(b.versao) + 1 });
      }
      case "modelo":
        return atual ? NextResponse.json({ texto: await textoDoModelo(a.reg, p, atual) }) : erro("Peça não encontrada.", 404);
      case "status": {
        const s = b.status;
        if (s !== "feita" && s !== "dispensada" && s !== "rascunho") return erro("Situação inválida.", 400);
        if (atual?.arquivoId && s !== "feita") return erro("Há um arquivo assinado nesta peça. Retire o arquivo primeiro.", 409);
        if (via > 1 && !atual) return erro("Peça não encontrada.", 404);
        await marcarPeca(a.reg, p, via, s, quem);
        await auditar(s === "feita" ? "peça pronta" : s === "dispensada" ? "não se aplica" : "peça reaberta");
        return NextResponse.json({ ok: true });
      }
      case "excluir":
        if (!(await excluirPeca(a.reg, p, via))) return erro("Só dá para apagar rascunho sem arquivo assinado.", 409);
        await auditar("rascunho apagado");
        return NextResponse.json({ ok: true });
      case "arquivo-preparar": {
        const r = await prepararArquivo(a.reg, p, via, { nome: String(b.nome || ""), tamanho: Number(b.tamanho) || 0, tipo: String(b.tipo || "") }, quem);
        return "erro" in r ? erro(r.erro as string, 400) : NextResponse.json(r);
      }
      case "arquivo-confirmar": {
        const nome = await confirmarArquivo(a.reg, p, via, quem);
        if (!nome) return erro("Nenhum envio em andamento.", 409);
        await auditar("arquivo assinado anexado");
        return NextResponse.json({ ok: true });
      }
      case "arquivo-desligar":
        await desligarArquivo(a.reg, p, via, quem);
        await auditar("arquivo assinado retirado da peça");
        return NextResponse.json({ ok: true });
      default:
        return erro("Ação desconhecida.", 400);
    }
  } catch (e) {
    console.error("[autos] POST", e);
    return erro("Falha no servidor. Tente de novo.", 500);
  }
}
