import crypto from "crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "@/lib/prisma";
import { r2, R2_BUCKET, removerDoR2, urlAssinadaUpload } from "@/lib/r2";
import { indiceAcervo, notaAcervo, termosAcervo } from "@/lib/acervoBusca";

/* =========================================================================
   ACERVO DISCIPLINAR — os arquivos dos procedimentos (FATD, Sindicância,
   IPS, IPM, cartas precatórias...), guardados com as MESMAS pastas e nomes
   do computador do P/1.

   · O arquivo vai do navegador DIRETO ao armazenamento (R2), por URL
     assinada — a Vercel corta requisições acima de ~4,5 MB, e o acervo tem
     1,5 GB. Aqui só passam os dados (caminho, tamanho).
   · Reenviar a mesma pasta pula o que já subiu (mesmo caminho e tamanho).
   · Abrir gera um link que vale 5 minutos, e fica registrado quem abriu.
   · Só admin (a checagem é nas rotas).
   Tabelas próprias, criadas na hora (o deploy não roda migração).
   ========================================================================= */

export type ArquivoAcervo = {
  id: string;
  caminho: string;   // "16- PROCEDIMENTOS/FATD/FATD 003-2026.pdf"
  pasta: string;     // "16- PROCEDIMENTOS/FATD"
  nome: string;      // "FATD 003-2026.pdf"
  tamanho: number;
  tipo: string;      // content-type
  enviadoEm: string;
  enviadoPor: string;
};

export const LIMITE_ARQUIVO = 500 * 1024 * 1024; // 500 MB por arquivo

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      const r: any[] = await prisma.$queryRawUnsafe(
        `SELECT 1 FROM information_schema.tables WHERE table_name = 'acervo_disciplinar_acesso'`);
      if (r.length) return;
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS acervo_disciplinar (
        id TEXT PRIMARY KEY,
        caminho TEXT NOT NULL UNIQUE,
        pasta TEXT NOT NULL DEFAULT '',
        nome TEXT NOT NULL DEFAULT '',
        tamanho BIGINT NOT NULL DEFAULT 0,
        tipo TEXT NOT NULL DEFAULT '',
        chave TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pendente',
        busca TEXT NOT NULL DEFAULT '',
        enviado_em TEXT NOT NULL DEFAULT '',
        enviado_por TEXT NOT NULL DEFAULT ''
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS acervo_disc_pasta ON acervo_disciplinar (pasta)`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS acervo_disciplinar_acesso (
        id BIGSERIAL PRIMARY KEY,
        arquivo_id TEXT NOT NULL,
        caminho TEXT NOT NULL DEFAULT '',
        acao TEXT NOT NULL DEFAULT '',
        quem TEXT NOT NULL DEFAULT '',
        em TEXT NOT NULL DEFAULT ''
      )`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

/* Caminho seguro: barras normais, sem "..", sem controle, sem barra nas pontas. */
export function limparCaminho(c: string): string {
  return String(c || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.replace(/[\u0000-\u001f\u007f]/g, "").trim())
    .filter((p) => p && p !== "." && p !== "..")
    .join("/")
    .slice(0, 600);
}

function tipoSeguro(t: string): string {
  const s = String(t || "").trim().toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(s) ? s : "application/octet-stream";
}

function chaveR2(id: string, nome: string): string {
  const seguro = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "arquivo";
  return `acervo-disciplinar/${id}/${seguro}`;
}

function linha(r: any): ArquivoAcervo {
  return {
    id: r.id, caminho: r.caminho, pasta: r.pasta, nome: r.nome,
    tamanho: Number(r.tamanho) || 0, tipo: r.tipo, enviadoEm: r.enviado_em, enviadoPor: r.enviado_por,
  };
}

/* ---------------- envio ---------------- */

export type ItemEnvio = { caminho: string; tamanho: number; tipo: string };
export type RespostaEnvio =
  | { caminho: string; situacao: "pular" }
  | { caminho: string; situacao: "enviar"; id: string; url: string; tipo: string }
  | { caminho: string; situacao: "erro"; erro: string };

export async function prepararEnvio(itens: ItemEnvio[], quem: string): Promise<RespostaEnvio[]> {
  await garantir();
  const limpos = itens.map((i) => ({ ...i, caminho: limparCaminho(i.caminho), tamanho: Math.floor(Number(i.tamanho) || 0), tipo: tipoSeguro(i.tipo) }));
  const caminhos = limpos.map((i) => i.caminho).filter(Boolean);
  const existentes: any[] = caminhos.length
    ? await prisma.$queryRawUnsafe(`SELECT id, caminho, tamanho, status, chave FROM acervo_disciplinar WHERE caminho = ANY($1::text[])`, caminhos)
    : [];
  const porCaminho = new Map(existentes.map((e) => [e.caminho, e]));
  const out: RespostaEnvio[] = [];
  for (const i of limpos) {
    if (!i.caminho) { out.push({ caminho: "", situacao: "erro", erro: "caminho vazio" }); continue; }
    if (i.tamanho <= 0) { out.push({ caminho: i.caminho, situacao: "erro", erro: "arquivo vazio" }); continue; }
    if (i.tamanho > LIMITE_ARQUIVO) { out.push({ caminho: i.caminho, situacao: "erro", erro: "maior que 500 MB" }); continue; }
    const ex = porCaminho.get(i.caminho);
    if (ex && ex.status === "ok" && Number(ex.tamanho) === i.tamanho) {
      out.push({ caminho: i.caminho, situacao: "pular" });
      continue;
    }
    const partes = i.caminho.split("/");
    const nome = partes.pop() || i.caminho;
    const pasta = partes.join("/");
    const id = ex?.id || crypto.randomUUID();
    const chave = ex?.chave || chaveR2(id, nome);
    await prisma.$executeRawUnsafe(
      `INSERT INTO acervo_disciplinar (id, caminho, pasta, nome, tamanho, tipo, chave, status, busca, enviado_em, enviado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pendente',$8,$9,$10)
       ON CONFLICT (caminho) DO UPDATE SET tamanho=$5, tipo=$6, status='pendente', enviado_em=$9, enviado_por=$10`,
      id, i.caminho, pasta, nome, i.tamanho, i.tipo, chave, indiceAcervo(i.caminho), new Date().toISOString(), quem);
    out.push({ caminho: i.caminho, situacao: "enviar", id, url: await urlAssinadaUpload(chave, i.tipo, 3600), tipo: i.tipo });
  }
  return out;
}

export async function confirmarEnvio(ids: string[]): Promise<number> {
  await garantir();
  if (!ids.length) return 0;
  return prisma.$executeRawUnsafe(`UPDATE acervo_disciplinar SET status='ok' WHERE id = ANY($1::text[])`, ids);
}

/* ---------------- navegação ---------------- */

export type Subpasta = { nome: string; caminho: string; arquivos: number; bytes: number };

export async function listarPasta(pasta: string): Promise<{ pastas: Subpasta[]; arquivos: ArquivoAcervo[] }> {
  await garantir();
  const p = limparCaminho(pasta);
  const rows: any[] = p
    ? await prisma.$queryRawUnsafe(
        `SELECT id, caminho, pasta, nome, tamanho, tipo, enviado_em, enviado_por FROM acervo_disciplinar
         WHERE status='ok' AND (pasta = $1 OR pasta LIKE $2) ORDER BY caminho`, p, `${p.replace(/[%_]/g, "\\$&")}/%`)
    : await prisma.$queryRawUnsafe(
        `SELECT id, caminho, pasta, nome, tamanho, tipo, enviado_em, enviado_por FROM acervo_disciplinar
         WHERE status='ok' ORDER BY caminho`);
  const sub = new Map<string, Subpasta>();
  const arquivos: ArquivoAcervo[] = [];
  for (const r of rows) {
    if (r.pasta === p) { arquivos.push(linha(r)); continue; }
    const resto = p ? r.pasta.slice(p.length + 1) : r.pasta;
    const nome = resto.split("/")[0];
    if (!nome) continue;
    const caminho = p ? `${p}/${nome}` : nome;
    const s = sub.get(caminho) ?? { nome, caminho, arquivos: 0, bytes: 0 };
    s.arquivos++; s.bytes += Number(r.tamanho) || 0;
    sub.set(caminho, s);
  }
  const pastas = Array.from(sub.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  return { pastas, arquivos };
}

export async function resumo(): Promise<{ arquivos: number; bytes: number }> {
  await garantir();
  const r: any[] = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(tamanho),0)::bigint AS b FROM acervo_disciplinar WHERE status='ok'`);
  return { arquivos: Number(r[0]?.n) || 0, bytes: Number(r[0]?.b) || 0 };
}

/* ---------------- busca ---------------- */

export async function buscar(q: string, limite = 200): Promise<ArquivoAcervo[]> {
  await garantir();
  const termos = termosAcervo(q);
  if (!termos.length) return [];
  const conds = termos.map((_, i) => `busca LIKE $${i + 1}`).join(" AND ");
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT id, caminho, pasta, nome, tamanho, tipo, enviado_em, enviado_por FROM acervo_disciplinar
     WHERE status='ok' AND ${conds} LIMIT 2000`, ...termos.map((t) => `% ${t} %`));
  return rows.map(linha)
    .map((a) => ({ a, n: notaAcervo(a.nome, a.caminho, termos) }))
    .sort((x, y) => y.n - x.n || x.a.caminho.localeCompare(y.a.caminho, "pt-BR", { numeric: true }))
    .slice(0, limite)
    .map((x) => x.a);
}

/* ---------------- abrir / excluir ---------------- */

export async function linkParaAbrir(id: string, quem: string, baixar: boolean): Promise<string | null> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT caminho, nome, tipo, chave FROM acervo_disciplinar WHERE id = $1 AND status='ok'`, id);
  const a = rows[0];
  if (!a) return null;
  await prisma.$executeRawUnsafe(
    `INSERT INTO acervo_disciplinar_acesso (arquivo_id, caminho, acao, quem, em) VALUES ($1,$2,$3,$4,$5)`,
    id, a.caminho, baixar ? "baixou" : "abriu", quem, new Date().toISOString());
  const nomeAscii = a.nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  const disp = `${baixar ? "attachment" : "inline"}; filename="${nomeAscii}"; filename*=UTF-8''${encodeURIComponent(a.nome)}`;
  return getSignedUrl(r2, new GetObjectCommand({
    Bucket: R2_BUCKET, Key: a.chave, ResponseContentDisposition: disp, ResponseContentType: a.tipo || undefined,
  }), { expiresIn: 300 });
}

export async function excluir(id: string, quem: string): Promise<boolean> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT caminho, chave FROM acervo_disciplinar WHERE id = $1`, id);
  const a = rows[0];
  if (!a) return false;
  try { await removerDoR2(a.chave); } catch (e) { console.error("[acervo] remover R2", e); }
  await prisma.$executeRawUnsafe(`DELETE FROM acervo_disciplinar WHERE id = $1`, id);
  await prisma.$executeRawUnsafe(
    `INSERT INTO acervo_disciplinar_acesso (arquivo_id, caminho, acao, quem, em) VALUES ($1,$2,'excluiu',$3,$4)`,
    id, a.caminho, quem, new Date().toISOString());
  return true;
}
