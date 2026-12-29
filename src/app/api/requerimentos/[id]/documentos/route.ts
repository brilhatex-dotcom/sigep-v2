import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { podeVerP1 } from "@/lib/encargos";
import { registrar } from "@/lib/auditoria";
import { avisarP1, avisarRequerente } from "@/lib/tercoAvisos";
import { ehTerco, ehTipoDoc, LIMITE_DOC, NOME_DOC, TIPOS_DOC, type TipoDoc } from "@/lib/tercoFerias";
import {
  aceitar, confirmarDoc, devolver, lancarNoSei, lerEnvio, mandarParaP1, marcarVisto, prepararDoc,
} from "@/lib/tercoFeriasDb";

export const dynamic = "force-dynamic";

/* =========================================================================
   /api/requerimentos/[id]/documentos — documentos do 1/3 de férias
   GET  -> andamento e documentos (o dono e a P/1; mais ninguém, nem admin)
   POST { acao }
     preparar  { tipo, tam } -> { id, url }  o celular manda o PDF ao R2
     confirmar { anexo }     confere o que chegou (PDF? assinado?)
     enviar                  manda os três para a P/1
     aceitar | devolver { motivos: {tipo: texto} } | sei { numero }   (P/1)
   ========================================================================= */

async function quemPede(id: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { erro: NextResponse.json({ error: "Entre no SIGEP de novo." }, { status: 401 }) };
  const u = session.user as any;
  const r = await prisma.requerimento.findUnique({
    where: { id }, select: { id: true, efetivoId: true, nomeCompleto: true, modalidade: true, status: true },
  });
  if (!r || !ehTerco(r.modalidade)) return { erro: NextResponse.json({ error: "Requerimento não encontrado." }, { status: 404 }) };
  const meu = String(u.refEfetivo || "");
  const dono = !!meu && r.efetivoId === meu;
  const p1 = await podeVerP1(meu || null, (u.perfil || "").toLowerCase() === "admin");
  if (!dono && !p1) return { erro: NextResponse.json({ error: "Só o requerente e a P/1 veem estes documentos." }, { status: 403 }) };
  return { r, dono, p1, nome: String(u.name || u.login || "P/1") };
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const q = await quemPede(params.id);
  if (q.erro) return q.erro;
  const envio = await lerEnvio(q.r.id);
  if (q.dono && (envio.estado === "aceito" || envio.estado === "no_sei")) await marcarVisto(q.r.id).catch(() => {});
  return NextResponse.json({ envio, dono: q.dono, p1: q.p1 }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const q = await quemPede(params.id);
  if (q.erro) return q.erro;
  const { r, dono, p1, nome } = q;
  const b = await req.json().catch(() => ({}));
  const nao = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const anotar = (acao: string, detalhe: string) =>
    registrar({ acao, alvo: r.id, alvoNome: r.modalidade, detalhe }).catch(() => {});

  try {
    const envio = await lerEnvio(r.id);
    const devolvida = async () => NextResponse.json({ envio: await lerEnvio(r.id), dono, p1 });

    if (b.acao === "preparar" || b.acao === "confirmar") {
      // já está com a P/1: o policial não troca por baixo de quem confere
      const aberto = envio.estado === "montando" || envio.estado === "devolvido";
      if (!aberto && !(p1 && envio.estado === "enviado"))
        return nao(p1 ? "Devolva os documentos antes de trocar." : "Seus documentos já estão com a P/1. Se precisar trocar algum, fale com ela.", 409);
      if (b.acao === "preparar") {
        if (!ehTipoDoc(b.tipo)) return nao("Documento inválido.");
        const tam = Number(b.tam);
        if (!(tam > 0)) return nao("Este arquivo está vazio. Escolha outro.");
        if (tam > LIMITE_DOC) return nao(`O arquivo tem ${(tam / 1048576).toFixed(0)} MB. O limite é ${LIMITE_DOC / 1048576} MB.`, 413);
        return NextResponse.json(await prepararDoc(r.id, b.tipo));
      }
      const c = await confirmarDoc({ id: r.id, efetivoId: r.efetivoId, nome: r.nomeCompleto || "" }, String(b.anexo || ""), p1);
      if (c.erro) return nao(c.erro, 422);
      return devolvida();
    }

    if (b.acao === "enviar") {
      const falta = TIPOS_DOC.filter((t) => { const a = envio.anexos[t]; return !a || !!a.devolvido || !!a.apagadoEm; });
      if (falta.length) return nao(`Ainda falta: ${falta.map((t) => NOME_DOC[t]).join(", ")}.`);
      if (!(await mandarParaP1(r.id))) return nao("Seus documentos já estão com a P/1.", 409);
      if (r.status === "rascunho") await prisma.requerimento.update({ where: { id: r.id }, data: { status: "enviado" } });
      await anotar("enviar_documentos_terco", "Documentos do 1/3 de férias enviados à P/1");
      await avisarP1(r.id);
      return devolvida();
    }

    if (!p1) return nao("Só a P/1 confere os documentos.", 403);

    if (b.acao === "aceitar") {
      if (!(await aceitar(r.id, nome))) return nao("Estes documentos não estão mais esperando conferência. Atualize a tela.", 409);
      await anotar("aceitar_documentos_terco", "Documentos do 1/3 de férias conferidos");
      await avisarRequerente(r.efetivoId, r.id, "aceito");
      return devolvida();
    }
    if (b.acao === "devolver") {
      const motivos: Partial<Record<TipoDoc, string>> = {};
      for (const t of TIPOS_DOC) {
        const m = String(b.motivos?.[t] || "").trim().slice(0, 300);
        if (m) motivos[t] = m;
      }
      if (!Object.keys(motivos).length) return nao("Diga o que está errado em pelo menos um documento.");
      if (!(await devolver(r.id, nome, motivos))) return nao("Estes documentos não podem mais ser devolvidos. Atualize a tela.", 409);
      // o requerimento em si está errado: volta a poder ser corrigido
      if (motivos.assinado) await prisma.requerimento.update({ where: { id: r.id }, data: { status: "rascunho" } });
      await anotar("devolver_documentos_terco", `Devolvido: ${Object.entries(motivos).map(([t, m]) => `${NOME_DOC[t as TipoDoc]} — ${m}`).join("; ")}`);
      await avisarRequerente(r.efetivoId, r.id, "devolvido");
      return devolvida();
    }
    if (b.acao === "sei") {
      const numero = String(b.numero || "").trim().slice(0, 60);
      const primeira = envio.estado === "aceito";
      if (!(await lancarNoSei(r.id, numero))) return nao("Confira os documentos antes de marcar como lançado no SEI.", 409);
      await anotar("lancar_terco_sei", `1/3 de férias lançado no SEI${numero ? `: ${numero}` : ""}`);
      if (primeira) await avisarRequerente(r.efetivoId, r.id, "no_sei");
      return devolvida();
    }
    return nao("Ação inválida.");
  } catch (e) {
    console.error("[terco documentos]", e);
    return nao("Algo deu errado aqui. Tente de novo em alguns minutos.", 500);
  }
}
