import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { conferirSenha } from "@/lib/senha";
import { registrar } from "@/lib/auditoria";
import { criarAssinaturas, assinaturasDoDoc, apagarAssinatura, origemDaRequisicao } from "@/lib/assinaturaSigep";
import {
  obterParte, salvarRascunho, encerrarParte, darVisto, reabrirParte, viaturasDaParteAnterior, prefixosUsados,
} from "@/lib/livroGraduadoDb";
import {
  temAcessoLivro, podeDarVisto, ehAdminSessao, adjuntosDaEscala, nomeDoUsuario,
} from "@/lib/livroGraduadoServidor";
import {
  ehDataISO, diaSeguinte, parteVazia, normalizarDados, viaturaVazia, textoPassagemPadrao,
  pendenciasParaEncerrar, conteudoAssinado, servicoPorExtenso, type DadosParte, type ModoAssinatura,
} from "@/lib/livroGraduado";

export const dynamic = "force-dynamic";

const TIPO_ASSINATURA = "livro_graduado";

/* =========================================================================
   /api/livro-graduado/[data]   (data = dia em que o serviço começa)
   GET   -> a parte do dia (ou um rascunho novo já preenchido com a escala e o
            KM da parte anterior) + o que o usuário pode fazer.
   PUT   { dados } -> salva o rascunho.
   POST  { acao: "encerrar", modo: "sigep"|"govbr"|"punho", senha?, dados? }
         { acao: "visto" }    -> o SubCmt dá o visto
         { acao: "reabrir" }  -> admin volta a parte para preenchimento
   ========================================================================= */

async function contexto(params: { data: string }) {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  const data = decodeURIComponent(params.data || "");
  if (!u) return { erro: NextResponse.json({ error: "Nao autorizado" }, { status: 401 }) };
  if (!(await temAcessoLivro(u))) return { erro: NextResponse.json({ error: "Sem acesso ao Livro do Graduado." }, { status: 403 }) };
  if (!ehDataISO(data)) return { erro: NextResponse.json({ error: "Data inválida" }, { status: 400 }) };
  return { u, data, admin: ehAdminSessao(u), eu: String(u.refEfetivo || "") };
}

// o graduado só mexe na parte em que ele é o adjunto; o admin, em qualquer uma
function podeEditar(admin: boolean, eu: string, adjuntoId: string): boolean {
  return admin || (!!eu && eu === adjuntoId);
}

/* Escala do dia (adjunto e substituto). Falhar aqui não pode impedir de abrir
   a parte: sem a escala, o adjunto fica em branco para escolher. */
const SEM_ESCALA = { adjunto: { id: "", nome: "" }, substituto: { id: "", nome: "" } };
async function escalaDoDia(data: string) {
  try { return await adjuntosDaEscala(data, diaSeguinte(data)); }
  catch (e) { console.error("[livro-graduado] escala do dia", e); return SEM_ESCALA; }
}

// o motivo técnico da falha só para o admin (para diagnosticar sem log)
function falha(msg: string, err: unknown, admin: boolean) {
  const detalhe = admin ? String((err as any)?.message || err || "").replace(/\s+/g, " ").slice(0, 300) : undefined;
  return NextResponse.json({ error: msg, detalhe }, { status: 500 });
}

async function assinaturaDaParte(data: string) {
  try {
    const lista = await assinaturasDoDoc(TIPO_ASSINATURA, data);
    const a = lista.find((x) => x.papel === "graduado");
    return a ? { id: a.id, token: a.token, nome: a.nome, cargo: a.cargo, em: a.em } : null;
  } catch { return null; }
}

export async function GET(_req: Request, { params }: { params: { data: string } }) {
  const c = await contexto(params);
  if ("erro" in c) return c.erro;
  const { u, data, admin, eu } = c;
  try {
    // um passo de cada vez: em produção, consultas em paralelo disputavam a conexão
    const gravada = await obterParte(data);
    const escala = await escalaDoDia(data);
    let prefixos: string[] = [];
    try { prefixos = await prefixosUsados(); } catch (e) { console.error("[livro-graduado] prefixos", e); }
    const visto = await podeDarVisto(u);

    let dados: DadosParte;
    if (gravada) {
      dados = gravada.dados;
    } else {
      // rascunho novo: adjunto e substituto da escala; a viatura continua do KM final anterior
      dados = parteVazia();
      dados.adjuntoId = escala.adjunto.id;
      dados.adjuntoNome = escala.adjunto.nome;
      dados.substitutoId = escala.substituto.id;
      dados.substitutoNome = escala.substituto.nome;
      let anteriores: { prefixo: string; kmFinal: string }[] = [];
      try { anteriores = await viaturasDaParteAnterior(data); } catch (e) { console.error("[livro-graduado] KM anterior", e); }
      if (anteriores.length) dados.viaturas = anteriores.map((v) => viaturaVazia(v.prefixo, v.kmFinal));
      dados.passagem = textoPassagemPadrao(dados.substitutoNome);
    }

    const status = gravada?.status || "rascunho";
    const editar = status === "rascunho" && podeEditar(admin, eu, dados.adjuntoId || escala.adjunto.id);
    return NextResponse.json({
      data,
      servico: servicoPorExtenso(data),
      nova: !gravada,
      status,
      dados,
      meta: gravada ? {
        criadoEm: gravada.criadoEm, criadoPor: gravada.criadoPor, atualizadoEm: gravada.atualizadoEm, atualizadoPor: gravada.atualizadoPor,
        encerradoEm: gravada.encerradoEm, encerradoPor: gravada.encerradoPor, assinaturaModo: gravada.assinaturaModo,
        vistoEm: gravada.vistoEm, vistoPor: gravada.vistoPor,
      } : null,
      assinatura: gravada?.assinaturaModo === "sigep" ? await assinaturaDaParte(data) : null,
      escala,
      prefixos,
      pode: {
        editar,
        // a assinatura SIGEP é do próprio adjunto, com a senha dele
        assinarSigep: editar && !!eu && eu === (dados.adjuntoId || ""),
        visto: visto && status === "encerrada",
        reabrir: admin && status !== "rascunho",
        trocarAdjunto: admin,
      },
    });
  } catch (err) {
    console.error("[GET /api/livro-graduado/[data]]", err);
    return falha("Falha ao abrir a parte", err, admin);
  }
}

export async function PUT(req: Request, { params }: { params: { data: string } }) {
  const c = await contexto(params);
  if ("erro" in c) return c.erro;
  const { u, data, admin, eu } = c;
  try {
    const b = await req.json().catch(() => ({}));
    const dados = normalizarDados(b?.dados);
    const gravada = await obterParte(data);
    if (gravada && gravada.status !== "rascunho") {
      return NextResponse.json({ error: "Esta parte já foi encerrada — não dá mais para alterar." }, { status: 409 });
    }
    const dono = gravada?.dados.adjuntoId || (await escalaDoDia(data)).adjunto.id;
    if (!podeEditar(admin, eu, dono)) {
      return NextResponse.json({ error: "Só o adjunto de dia escalado preenche esta parte." }, { status: 403 });
    }
    if (!admin) { dados.adjuntoId = eu; } // o graduado não troca o adjunto
    await salvarRascunho(data, dados, String(u.login || ""));
    return NextResponse.json({ ok: true, salvoEm: new Date().toISOString() });
  } catch (err) {
    console.error("[PUT /api/livro-graduado/[data]]", err);
    return falha("Falha ao salvar a parte", err, admin);
  }
}

export async function POST(req: Request, { params }: { params: { data: string } }) {
  const c = await contexto(params);
  if ("erro" in c) return c.erro;
  const { u, data, admin, eu } = c;
  try {
    const b = await req.json().catch(() => ({}));
    const acao = String(b?.acao || "");
    const quem = await nomeDoUsuario(u);

    if (acao === "encerrar") {
      const modo = String(b?.modo || "") as ModoAssinatura;
      if (!["sigep", "govbr", "punho"].includes(modo)) return NextResponse.json({ error: "Escolha como a parte será assinada." }, { status: 400 });
      let gravada = await obterParte(data);
      if (gravada && gravada.status !== "rascunho") return NextResponse.json({ error: "Esta parte já foi encerrada." }, { status: 409 });
      const dono = gravada?.dados.adjuntoId || (await escalaDoDia(data)).adjunto.id;
      if (!podeEditar(admin, eu, dono)) return NextResponse.json({ error: "Só o adjunto de dia escalado encerra esta parte." }, { status: 403 });

      // o que está na tela vale: salva antes de encerrar
      if (b?.dados) {
        const dados = normalizarDados(b.dados);
        if (!admin) dados.adjuntoId = eu;
        await salvarRascunho(data, dados, String(u.login || ""));
        gravada = await obterParte(data);
      }
      if (!gravada) return NextResponse.json({ error: "Preencha a parte antes de encerrar." }, { status: 400 });
      const falta = pendenciasParaEncerrar(gravada.dados);
      if (falta.length) return NextResponse.json({ error: `Falta preencher: ${falta.join("; ")}.` }, { status: 400 });

      let assinaturaId = "";
      if (modo === "sigep") {
        if (!eu || eu !== gravada.dados.adjuntoId) {
          return NextResponse.json({ error: "A assinatura SIGEP é do próprio adjunto de dia, com a senha dele." }, { status: 403 });
        }
        const usuario = await prisma.usuario.findFirst({ where: { login: { equals: String(u.login), mode: "insensitive" } } });
        const senhaOk = !!usuario?.senhaHash && (await conferirSenha(String(b?.senha || ""), usuario.senhaHash, usuario.salt)).ok;
        if (!senhaOk) return NextResponse.json({ error: "Senha incorreta — confirme sua senha para assinar." }, { status: 401 });
        const [criada] = await criarAssinaturas(
          [{ tipo: TIPO_ASSINATURA, ref: data, conteudo: conteudoAssinado(data, gravada.dados), resumo: `Parte diária do adjunto de dia · serviço ${servicoPorExtenso(data)} · ${gravada.dados.adjuntoNome}` }],
          { papel: "graduado", nome: gravada.dados.adjuntoNome || quem, cargo: "Adjunto de Dia — 18º BPM", efetivoId: eu, ...origemDaRequisicao(req) },
        );
        assinaturaId = criada.id;
      }
      await encerrarParte(data, modo, assinaturaId, String(u.login || ""));
      try {
        await registrar({ acao: "livro_graduado_encerrar", alvo: data, alvoNome: gravada.dados.adjuntoNome, detalhe: `Parte diária encerrada (${modo}${assinaturaId ? ` ${assinaturaId}` : ""}) por ${quem}` });
      } catch {}
      return NextResponse.json({ ok: true, assinaturaId });
    }

    if (acao === "visto") {
      if (!(await podeDarVisto(u))) return NextResponse.json({ error: "Só o SubCmt dá o visto na parte diária." }, { status: 403 });
      const gravada = await obterParte(data);
      if (!gravada || gravada.status !== "encerrada") return NextResponse.json({ error: "A parte precisa estar encerrada para receber o visto." }, { status: 409 });
      await darVisto(data, quem, eu);
      try { await registrar({ acao: "livro_graduado_visto", alvo: data, alvoNome: gravada.dados.adjuntoNome, detalhe: `Visto na parte diária por ${quem}` }); } catch {}
      return NextResponse.json({ ok: true });
    }

    if (acao === "reabrir") {
      if (!admin) return NextResponse.json({ error: "Só o admin reabre uma parte encerrada." }, { status: 403 });
      const gravada = await obterParte(data);
      if (!gravada) return NextResponse.json({ error: "Parte não encontrada." }, { status: 404 });
      await reabrirParte(data, String(u.login || ""));
      try { await apagarAssinatura(TIPO_ASSINATURA, data); } catch {}
      try { await registrar({ acao: "livro_graduado_reabrir", alvo: data, alvoNome: gravada.dados.adjuntoNome, detalhe: `Parte diária reaberta por ${quem} (estava: ${gravada.status})` }); } catch {}
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/livro-graduado/[data]]", err);
    return falha("Falha ao processar a parte", err, admin);
  }
}
