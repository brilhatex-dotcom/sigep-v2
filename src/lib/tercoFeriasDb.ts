import crypto from "crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "@/lib/prisma";
import { r2, R2_BUCKET, baixarDoR2, enviarParaR2, removerDoR2, urlAssinadaUpload } from "@/lib/r2";
import { assinaturasDoPdf } from "@/lib/assinaturaPdf";
import { unirPdfs } from "@/lib/pdf";
import { disposicaoArquivo } from "@/lib/nomeArquivo";
import {
  DIAS_GUARDADOS, ENVIO_VAZIO, LIMITE_DOC, NOME_DOC, TIPOS_DOC,
  type EnvioTerco, type EstadoEnvio, type TipoDoc,
} from "@/lib/tercoFerias";

/* =========================================================================
   1/3 DE FÉRIAS — guarda dos documentos.

   · O arquivo vai do celular DIRETO ao R2 (a Vercel corta acima de ~4,5 MB);
     aqui só se confere depois que chegou.
   · Contracheque e ficha financeira são apagados 360 dias depois de lançado
     no SEI (ou do envio, se nunca foi lançado). O requerimento assinado fica.
   · Quem pode o quê é conferido nas rotas.
   Tabelas próprias, criadas na hora (o deploy não roda migração).
   ========================================================================= */

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      const r: any[] = await prisma.$queryRawUnsafe(
        `SELECT 1 FROM information_schema.tables WHERE table_name = 'terco_anexo'`);
      if (r.length) return;
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS terco_envio (
        requerimento TEXT PRIMARY KEY,
        efetivo_id TEXT NOT NULL DEFAULT '',
        estado TEXT NOT NULL DEFAULT 'montando',
        enviado_em TEXT NOT NULL DEFAULT '',
        conferido_em TEXT NOT NULL DEFAULT '',
        conferido_por TEXT NOT NULL DEFAULT '',
        sei TEXT NOT NULL DEFAULT '',
        sei_em TEXT NOT NULL DEFAULT '',
        visto TEXT NOT NULL DEFAULT '',
        unico TEXT NOT NULL DEFAULT ''
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS terco_envio_estado ON terco_envio (estado)`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS terco_anexo (
        id TEXT PRIMARY KEY,
        requerimento TEXT NOT NULL,
        tipo TEXT NOT NULL,
        chave TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pendente',
        tamanho INTEGER NOT NULL DEFAULT 0,
        resumo TEXT NOT NULL DEFAULT '',
        assinantes TEXT NOT NULL DEFAULT '[]',
        aviso TEXT NOT NULL DEFAULT '',
        devolvido TEXT NOT NULL DEFAULT '',
        em TEXT NOT NULL DEFAULT '',
        apagado_em TEXT NOT NULL DEFAULT ''
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS terco_anexo_req ON terco_anexo (requerimento)`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

const agora = () => new Date().toISOString();
const apagarArquivo = async (chave: string) => { if (chave) await removerDoR2(chave).catch((e) => console.error("[terco] R2", e)); };

/* ---------------- leitura ---------------- */

export async function lerEnvio(req: string): Promise<EnvioTerco> {
  await garantir();
  const [env, anx] = await Promise.all([
    prisma.$queryRawUnsafe<any[]>(`SELECT * FROM terco_envio WHERE requerimento = $1`, req),
    prisma.$queryRawUnsafe<any[]>(`SELECT * FROM terco_anexo WHERE requerimento = $1 AND status = 'ok'`, req),
  ]);
  const e = env[0];
  const out: EnvioTerco = {
    ...ENVIO_VAZIO,
    ...(e ? { estado: e.estado, enviadoEm: e.enviado_em, conferidoEm: e.conferido_em, conferidoPor: e.conferido_por, sei: e.sei, seiEm: e.sei_em } : {}),
    anexos: {},
  };
  for (const a of anx)
    out.anexos[a.tipo as TipoDoc] = {
      tipo: a.tipo, tamanho: Number(a.tamanho) || 0, em: a.em, aviso: a.aviso, devolvido: a.devolvido, apagadoEm: a.apagado_em,
      assinantes: JSON.parse(a.assinantes || "[]"),
    };
  return out;
}

export async function estadosDosEnvios(reqs: string[]): Promise<Map<string, EstadoEnvio>> {
  if (!reqs.length) return new Map();
  await garantir();
  const r = await prisma.$queryRawUnsafe<any[]>(
    `SELECT requerimento, estado FROM terco_envio WHERE requerimento = ANY($1::text[])`, reqs);
  return new Map(r.map((x) => [x.requerimento, x.estado]));
}

/* ---------------- envio dos arquivos ---------------- */

export async function prepararDoc(req: string, tipo: TipoDoc): Promise<{ id: string; url: string }> {
  await garantir();
  const id = crypto.randomUUID();
  const chave = `requerimentos/terco/${req}/${tipo}_${id}.pdf`;
  // $queryRaw de propósito: um envio começado não é mudança que outra tela mostre
  await prisma.$queryRawUnsafe(
    `INSERT INTO terco_anexo (id, requerimento, tipo, chave, em) VALUES ($1,$2,$3,$4,$5) RETURNING id`, id, req, tipo, chave, agora());
  return { id, url: await urlAssinadaUpload(chave, "application/pdf") };
}

const palavras = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]+/g, " ")
  .split(/\s+/).filter((p) => p.length > 2 && !["DOS", "DAS"].includes(p));
/* Mesmo primeiro nome e mais um nome igual: o certificado pode trazer o nome
   de solteiro, ou o cadastro estar abreviado. */
export function pareceMesmoNome(a: string, b: string): boolean {
  const x = palavras(a), y = palavras(b);
  return !!x.length && x[0] === y[0] && x.slice(1).some((p) => y.slice(1).includes(p));
}

export async function confirmarDoc(
  req: { id: string; efetivoId: string; nome: string }, anexoId: string, p1: boolean,
): Promise<{ erro?: string }> {
  await garantir();
  const [a] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM terco_anexo WHERE id = $1 AND requerimento = $2 AND status = 'pendente'`, anexoId, req.id);
  if (!a) return { erro: "Não achei este envio. Escolha o arquivo de novo." };
  const tipo = a.tipo as TipoDoc;
  const recusar = async (erro: string) => {
    await apagarArquivo(a.chave);
    await prisma.$queryRawUnsafe(`DELETE FROM terco_anexo WHERE id = $1 RETURNING id`, anexoId);
    return { erro };
  };

  let pdf: Buffer;
  try { pdf = await baixarDoR2(a.chave); } catch { return recusar("O arquivo não chegou inteiro. Veja se a internet está boa e tente de novo."); }
  if (pdf.length > LIMITE_DOC) return recusar(`O arquivo é grande demais (o limite é ${LIMITE_DOC / 1048576} MB).`);
  if (pdf.subarray(0, 1024).indexOf("%PDF") < 0) return recusar("Este arquivo não é um PDF. Escolha outro arquivo.");

  const resumo = crypto.createHash("sha256").update(pdf).digest("hex");
  const outros = await prisma.$queryRawUnsafe<any[]>(
    `SELECT id, tipo, chave, resumo FROM terco_anexo WHERE requerimento = $1 AND status = 'ok'`, req.id);
  const igual = outros.find((o) => o.resumo === resumo && o.tipo !== tipo);
  if (igual) return recusar(`Este arquivo é o mesmo que você já mandou como “${NOME_DOC[igual.tipo as TipoDoc]}”. Aqui vai: ${NOME_DOC[tipo]}.`);

  let assinantes: string[] = [], aviso = "";
  if (tipo === "assinado") {
    const as = assinaturasDoPdf(pdf);
    assinantes = Array.from(new Set(as.map((x) => x.nome)));
    if (!as.length) {
      if (!p1) return recusar("Este arquivo ainda NÃO está assinado. Mande o arquivo que o gov.br devolveu depois da assinatura (o nome dele costuma terminar com “_assinado”).");
      aviso = "Não há assinatura digital neste arquivo.";
    } else if (!as.some((x) => pareceMesmoNome(x.nome, req.nome))) {
      aviso = `A assinatura está em nome de ${assinantes.join(" e ")}, e o requerimento é de ${req.nome}.`;
    } else if (as.some((x) => x.resalvo)) {
      aviso = "O PDF foi salvo por outro aplicativo depois de assinado. Confira em validar.iti.gov.br.";
    } else if (as.some((x) => !x.integra)) {
      aviso = "O arquivo mudou depois da assinatura. Confira em validar.iti.gov.br.";
    }
  }

  await prisma.$queryRawUnsafe(
    `INSERT INTO terco_envio (requerimento, efetivo_id) VALUES ($1,$2) ON CONFLICT (requerimento) DO NOTHING RETURNING requerimento`, req.id, req.efetivoId);
  await prisma.$executeRawUnsafe(
    `UPDATE terco_anexo SET status='ok', tamanho=$2, resumo=$3, assinantes=$4, aviso=$5, em=$6 WHERE id=$1`,
    anexoId, pdf.length, resumo, JSON.stringify(assinantes), aviso, agora());
  // o arquivo que este substitui sai de vez
  for (const o of outros.filter((x) => x.tipo === tipo)) {
    await prisma.$queryRawUnsafe(`DELETE FROM terco_anexo WHERE id = $1 RETURNING id`, o.id);
    await apagarArquivo(o.chave);
  }
  await esquecerUnico(req.id);
  return {};
}

/* ---------------- andamento ---------------- */

// true se a mudança valeu (o pedido estava mesmo num dos estados `de`)
async function mudar(req: string, de: EstadoEnvio[], campos: Record<string, string>): Promise<boolean> {
  await garantir();
  const nomes = Object.keys(campos);
  const n = await prisma.$executeRawUnsafe(
    `UPDATE terco_envio SET ${nomes.map((c, i) => `${c} = $${i + 3}`).join(", ")} WHERE requerimento = $1 AND estado = ANY($2::text[])`,
    req, de, ...nomes.map((c) => campos[c]));
  return n > 0;
}

export const mandarParaP1 = (req: string) => mudar(req, ["montando", "devolvido"], { estado: "enviado", enviado_em: agora(), visto: "" });
export const aceitar = (req: string, quem: string) => mudar(req, ["enviado"], { estado: "aceito", conferido_em: agora(), conferido_por: quem, visto: "" });
export const lancarNoSei = (req: string, numero: string) => mudar(req, ["aceito", "no_sei"], { estado: "no_sei", sei: numero, sei_em: agora(), visto: "" });

export async function devolver(req: string, quem: string, motivos: Partial<Record<TipoDoc, string>>): Promise<boolean> {
  if (!(await mudar(req, ["enviado", "aceito"], { estado: "devolvido", conferido_em: agora(), conferido_por: quem, visto: "" }))) return false;
  for (const t of TIPOS_DOC) if (motivos[t])
    await prisma.$executeRawUnsafe(`UPDATE terco_anexo SET devolvido = $3 WHERE requerimento = $1 AND tipo = $2 AND status = 'ok'`, req, t, motivos[t]);
  return true;
}

// o policial abriu e viu a resposta: sai do sino dele
export async function marcarVisto(req: string): Promise<void> {
  await prisma.$queryRawUnsafe(
    `UPDATE terco_envio SET visto = $2 WHERE requerimento = $1 AND visto = '' AND estado IN ('aceito','no_sei') RETURNING requerimento`, req, agora());
}

/* O requerimento foi editado: o assinado é de um texto que não vale mais.
   Depois de lançado no SEI fica como está (é o que foi para o processo). */
export async function requerimentoEditado(req: string): Promise<void> {
  await garantir();
  const [e] = await prisma.$queryRawUnsafe<any[]>(`SELECT estado FROM terco_envio WHERE requerimento = $1`, req);
  if (!e || e.estado === "no_sei") return;
  const r = await prisma.$queryRawUnsafe<any[]>(
    `DELETE FROM terco_anexo WHERE requerimento = $1 AND tipo = 'assinado' RETURNING chave`, req);
  for (const x of r) await apagarArquivo(x.chave);
  await esquecerUnico(req);
  if (e.estado !== "devolvido") await mudar(req, ["enviado", "aceito"], { estado: "montando" });
}

export async function apagarEnvio(req: string): Promise<void> {
  await garantir();
  await esquecerUnico(req);
  const r = await prisma.$queryRawUnsafe<any[]>(`DELETE FROM terco_anexo WHERE requerimento = $1 RETURNING chave`, req);
  for (const x of r) await apagarArquivo(x.chave);
  await prisma.$executeRawUnsafe(`DELETE FROM terco_envio WHERE requerimento = $1`, req);
}

/* ---------------- abrir e juntar ---------------- */

const link = (chave: string, disposicao: string) => getSignedUrl(r2, new GetObjectCommand({
  Bucket: R2_BUCKET, Key: chave, ResponseContentType: "application/pdf", ResponseContentDisposition: disposicao,
}), { expiresIn: 300 });

export async function linkDoDoc(req: string, tipo: TipoDoc, nome: string, baixar: boolean): Promise<string | null> {
  await garantir();
  const [a] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT chave FROM terco_anexo WHERE requerimento = $1 AND tipo = $2 AND status = 'ok' AND apagado_em = ''`, req, tipo);
  return a?.chave ? link(a.chave, disposicaoArquivo(nome, "pdf", !baixar)) : null;
}

async function esquecerUnico(req: string): Promise<void> {
  const [e] = await prisma.$queryRawUnsafe<any[]>(`SELECT unico FROM terco_envio WHERE requerimento = $1`, req);
  if (!e?.unico) return;
  await prisma.$queryRawUnsafe(`UPDATE terco_envio SET unico = '' WHERE requerimento = $1 RETURNING requerimento`, req);
  await apagarArquivo(e.unico);
}

/* Os três num PDF só, na ordem. Fica guardado até algum deles ser trocado
   (o arquivo pode passar do que a Vercel devolve; por isso sai por link). */
export async function linkDoUnico(req: string, nome: string): Promise<{ url?: string; erro?: string }> {
  await garantir();
  const [e] = await prisma.$queryRawUnsafe<any[]>(`SELECT unico FROM terco_envio WHERE requerimento = $1`, req);
  let chave: string = e?.unico || "";
  if (!chave) {
    const anx = await prisma.$queryRawUnsafe<any[]>(
      `SELECT tipo, chave FROM terco_anexo WHERE requerimento = $1 AND status = 'ok' AND apagado_em = ''`, req);
    const partes: Buffer[] = [];
    for (const t of TIPOS_DOC) {
      const a = anx.find((x) => x.tipo === t);
      if (!a) return { erro: `Falta: ${NOME_DOC[t]}.` };
      const b = await baixarDoR2(a.chave);
      try { await unirPdfs([b]); } catch { return { erro: `O arquivo “${NOME_DOC[t]}” é protegido e não pode ser juntado aos outros. Baixe os três separados.` }; }
      partes.push(b);
    }
    chave = `requerimentos/terco/${req}/unico_${crypto.randomUUID()}.pdf`;
    await enviarParaR2(chave, await unirPdfs(partes), "application/pdf");
    await prisma.$queryRawUnsafe(`UPDATE terco_envio SET unico = $2 WHERE requerimento = $1 RETURNING requerimento`, req, chave);
  }
  return { url: await link(chave, disposicaoArquivo(nome, "pdf")) };
}

/* ---------------- sino ---------------- */

export type AvisoTerco = { id: string; texto: string; em: string; href: string; paraP1: boolean; estado: EstadoEnvio };

export async function tercoParaOSino(efetivoId: string, p1: boolean): Promise<AvisoTerco[]> {
  if (!efetivoId && !p1) return [];
  await garantir();
  const r = await prisma.$queryRawUnsafe<any[]>(
    `SELECT t.requerimento, t.efetivo_id, t.estado, t.enviado_em, t.conferido_em, t.sei_em, t.sei,
            COALESCE(NULLIF(TRIM(COALESCE(e."Posto_Grad",'') || ' ' || COALESCE(e."NomeGuerra",'')), ''), 'Um policial') AS quem
       FROM terco_envio t LEFT JOIN efetivo e ON e."ID" = t.efetivo_id
      WHERE ($2 AND t.estado = 'enviado')
         OR (t.efetivo_id = $1 AND $1 <> '' AND (t.estado = 'devolvido' OR (t.estado IN ('aceito','no_sei') AND t.visto = '')))
      ORDER BY t.enviado_em DESC LIMIT 60`, efetivoId, p1);
  return r.map((x) => {
    const href = `/requerimentos/${x.requerimento}`;
    if (x.estado === "enviado")
      return { id: `terco:p1:${x.requerimento}`, texto: `${x.quem} mandou os documentos do 1/3 de férias. Falta conferir.`, em: x.enviado_em, href, paraP1: true, estado: x.estado };
    const texto = x.estado === "devolvido" ? "A P/1 devolveu um documento do seu 1/3 de férias. Toque para ver o que corrigir."
      : x.estado === "aceito" ? "Seus documentos do 1/3 de férias estão certos. Agora é com a P/1."
      : `Seu 1/3 de férias foi lançado no SEI${x.sei ? ` (processo ${x.sei})` : ""}.`;
    return { id: `terco:${x.estado}:${x.requerimento}`, texto, em: x.estado === "no_sei" ? x.sei_em : x.conferido_em, href, paraP1: false, estado: x.estado };
  });
}

/* ---------------- 360 dias ---------------- */

const CHAVE_DIA = "terco_limpeza_dia";
let conferidoEm = "";

/* Uma vez por dia, no primeiro uso do sistema: apaga o contracheque e a ficha
   financeira que passaram dos 360 dias, e os envios largados pela metade. */
export async function limparTercoVencidos(quando = new Date()): Promise<number> {
  const hoje = quando.toISOString().slice(0, 10);
  if (conferidoEm === hoje) return 0;
  conferidoEm = hoje;
  try {
    const vez = await prisma.$queryRawUnsafe<any[]>(
      `INSERT INTO config ("Chave", "Valor", "Descricao") VALUES ($1, $2, 'Limpeza dos documentos do 1/3 de férias')
       ON CONFLICT ("Chave") DO UPDATE SET "Valor" = EXCLUDED."Valor" WHERE config."Valor" IS DISTINCT FROM EXCLUDED."Valor" RETURNING "Chave"`, CHAVE_DIA, hoje);
    if (!vez.length) return 0; // outro servidor já fez hoje
    await garantir();
    const antes = (dias: number) => new Date(quando.getTime() - dias * 86400000).toISOString();
    const largados = await prisma.$queryRawUnsafe<any[]>(
      `DELETE FROM terco_anexo WHERE status = 'pendente' AND em < $1 RETURNING chave`, antes(1));
    for (const x of largados) await apagarArquivo(x.chave);

    const vencidos = await prisma.$queryRawUnsafe<any[]>(
      `SELECT a.id, a.chave, a.requerimento FROM terco_anexo a LEFT JOIN terco_envio e ON e.requerimento = a.requerimento
        WHERE a.status = 'ok' AND a.apagado_em = '' AND a.tipo IN ('contracheque','ficha')
          AND COALESCE(NULLIF(e.sei_em, ''), a.em) < $1 LIMIT 200`, antes(DIAS_GUARDADOS));
    let n = 0;
    for (const v of vencidos) {
      await esquecerUnico(v.requerimento);
      // só marca como apagado se o arquivo saiu mesmo; senão tenta amanhã
      try { await removerDoR2(v.chave); } catch (e) { console.error("[terco] limpeza", e); continue; }
      await prisma.$queryRawUnsafe(`UPDATE terco_anexo SET chave = '', resumo = '', apagado_em = $2 WHERE id = $1 RETURNING id`, v.id, agora());
      n++;
    }
    return n;
  } catch (e) { conferidoEm = ""; console.error("[terco] limpeza", e); return 0; }
}
