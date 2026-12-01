import { prisma } from "@/lib/prisma";
import { normalizarDados, contarAlteracoes, type DadosParte, type StatusParte, type ModoAssinatura } from "@/lib/livroGraduado";

/* =========================================================================
   LIVRO DO GRADUADO — banco

   Uma linha por dia de serviço (a chave é o dia em que o serviço começa).
   Tabela própria criada em tempo de execução (o deploy não roda "prisma db
   push"), como o disciplinar e as assinaturas SIGEP.
   ========================================================================= */

export type ParteGravada = {
  data: string;
  status: StatusParte;
  dados: DadosParte;
  criadoEm: string; criadoPor: string;
  atualizadoEm: string; atualizadoPor: string;
  encerradoEm: string; encerradoPor: string;
  assinaturaModo: ModoAssinatura | "";
  assinaturaId: string;
  vistoEm: string; vistoPor: string; vistoPorId: string;
};

export type ParteResumo = {
  data: string; status: StatusParte; adjuntoNome: string; adjuntoId: string;
  alteracoes: number; ocorrencias: number; assinaturaModo: ModoAssinatura | "";
  encerradoEm: string; vistoEm: string; vistoPor: string;
};

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) pronto = (async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS livro_graduado (
        data text PRIMARY KEY,
        status text NOT NULL DEFAULT 'rascunho',
        adjunto_id text NOT NULL DEFAULT '',
        adjunto_nome text NOT NULL DEFAULT '',
        dados text NOT NULL DEFAULT '{}',
        criado_em text NOT NULL DEFAULT '',
        criado_por text NOT NULL DEFAULT '',
        atualizado_em text NOT NULL DEFAULT '',
        atualizado_por text NOT NULL DEFAULT '',
        encerrado_em text NOT NULL DEFAULT '',
        encerrado_por text NOT NULL DEFAULT '',
        assinatura_modo text NOT NULL DEFAULT '',
        assinatura_id text NOT NULL DEFAULT '',
        visto_em text NOT NULL DEFAULT '',
        visto_por text NOT NULL DEFAULT '',
        visto_por_id text NOT NULL DEFAULT ''
      )`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS livro_graduado_adjunto_idx ON livro_graduado (adjunto_id)`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

function lerDados(txt: string): DadosParte {
  try { return normalizarDados(JSON.parse(txt || "{}")); } catch { return normalizarDados({}); }
}

function mapear(r: any): ParteGravada {
  const status = (["rascunho", "encerrada", "vistada"].includes(r.status) ? r.status : "rascunho") as StatusParte;
  const modo = (["sigep", "govbr", "punho"].includes(r.assinatura_modo) ? r.assinatura_modo : "") as ModoAssinatura | "";
  return {
    data: r.data, status, dados: lerDados(r.dados),
    criadoEm: r.criado_em || "", criadoPor: r.criado_por || "",
    atualizadoEm: r.atualizado_em || "", atualizadoPor: r.atualizado_por || "",
    encerradoEm: r.encerrado_em || "", encerradoPor: r.encerrado_por || "",
    assinaturaModo: modo, assinaturaId: r.assinatura_id || "",
    vistoEm: r.visto_em || "", vistoPor: r.visto_por || "", vistoPorId: r.visto_por_id || "",
  };
}

export async function obterParte(data: string): Promise<ParteGravada | null> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT * FROM livro_graduado WHERE data = $1`, data);
  return rows[0] ? mapear(rows[0]) : null;
}

/* Partes de um intervalo de dias (inclusive), mais recentes primeiro.
   `adjuntoId`: só as partes daquele graduado. */
export async function listarPartes(de: string, ate: string, adjuntoId?: string): Promise<ParteResumo[]> {
  await garantir();
  const rows: any[] = adjuntoId
    ? await prisma.$queryRawUnsafe(`SELECT * FROM livro_graduado WHERE data BETWEEN $1 AND $2 AND adjunto_id = $3 ORDER BY data DESC`, de, ate, adjuntoId)
    : await prisma.$queryRawUnsafe(`SELECT * FROM livro_graduado WHERE data BETWEEN $1 AND $2 ORDER BY data DESC`, de, ate);
  return rows.map(mapear).map(resumo);
}

// encerradas que ainda não têm o visto do SubCmt (todas as datas)
export async function listarAguardandoVisto(): Promise<ParteResumo[]> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT * FROM livro_graduado WHERE status = 'encerrada' ORDER BY data ASC`);
  return rows.map(mapear).map(resumo);
}

function resumo(p: ParteGravada): ParteResumo {
  return {
    data: p.data, status: p.status, adjuntoNome: p.dados.adjuntoNome, adjuntoId: p.dados.adjuntoId,
    alteracoes: contarAlteracoes(p.dados),
    ocorrencias: p.dados.ocorrenciasPm.length + p.dados.ocorrenciasDiversas.length,
    assinaturaModo: p.assinaturaModo, encerradoEm: p.encerradoEm, vistoEm: p.vistoEm, vistoPor: p.vistoPor,
  };
}

// grava o rascunho (cria a linha no primeiro salvamento)
export async function salvarRascunho(data: string, dados: DadosParte, por: string): Promise<void> {
  await garantir();
  const agora = new Date().toISOString();
  await prisma.$executeRawUnsafe(
    `INSERT INTO livro_graduado (data, status, adjunto_id, adjunto_nome, dados, criado_em, criado_por, atualizado_em, atualizado_por)
     VALUES ($1, 'rascunho', $2, $3, $4, $5, $6, $5, $6)
     ON CONFLICT (data) DO UPDATE SET adjunto_id = $2, adjunto_nome = $3, dados = $4, atualizado_em = $5, atualizado_por = $6
     WHERE livro_graduado.status = 'rascunho'`,
    data, dados.adjuntoId, dados.adjuntoNome, JSON.stringify(dados), agora, por);
}

export async function encerrarParte(data: string, modo: ModoAssinatura, assinaturaId: string, por: string): Promise<void> {
  await garantir();
  await prisma.$executeRawUnsafe(
    `UPDATE livro_graduado SET status = 'encerrada', encerrado_em = $2, encerrado_por = $3, assinatura_modo = $4, assinatura_id = $5
     WHERE data = $1 AND status = 'rascunho'`,
    data, new Date().toISOString(), por, modo, assinaturaId);
}

export async function darVisto(data: string, porNome: string, porId: string): Promise<void> {
  await garantir();
  await prisma.$executeRawUnsafe(
    `UPDATE livro_graduado SET status = 'vistada', visto_em = $2, visto_por = $3, visto_por_id = $4 WHERE data = $1 AND status = 'encerrada'`,
    data, new Date().toISOString(), porNome, porId);
}

// volta a parte para preenchimento (some o visto e a assinatura)
export async function reabrirParte(data: string, por: string): Promise<void> {
  await garantir();
  await prisma.$executeRawUnsafe(
    `UPDATE livro_graduado SET status = 'rascunho', encerrado_em = '', encerrado_por = '', assinatura_modo = '', assinatura_id = '',
       visto_em = '', visto_por = '', visto_por_id = '', atualizado_em = $2, atualizado_por = $3
     WHERE data = $1`,
    data, new Date().toISOString(), por);
}

/* A parte mais recente ANTES do dia, que tenha viatura com KM final: é de lá
   que sai o KM inicial (o final de ontem é o inicial de hoje). */
export async function viaturasDaParteAnterior(data: string): Promise<{ prefixo: string; kmFinal: string }[]> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT dados FROM livro_graduado WHERE data < $1 ORDER BY data DESC LIMIT 10`, data);
  for (const r of rows) {
    const d = lerDados(r.dados);
    const com = d.viaturas.filter((v) => v.prefixo && v.kmFinal);
    if (com.length) return com.map((v) => ({ prefixo: v.prefixo, kmFinal: v.kmFinal }));
  }
  return [];
}

// prefixos já usados (sugestões no campo)
export async function prefixosUsados(): Promise<string[]> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT dados FROM livro_graduado ORDER BY data DESC LIMIT 120`);
  const set = new Set<string>();
  for (const r of rows) for (const v of lerDados(r.dados).viaturas) if (v.prefixo) set.add(v.prefixo);
  return Array.from(set).sort();
}
