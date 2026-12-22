import { gzipSync } from "zlib";
import { prisma } from "@/lib/prisma";
import { cifrar } from "@/lib/cripto";

/* =========================================================================
   Backup externo — cópia completa do banco em JSON (compactado, .json.gz).
   Serve para o admin guardar uma cópia FORA do provedor do banco (Neon):
   e-mail, Google Drive, pen-drive. Se o banco cair, some ou a conta for
   perdida, o sistema é reconstruído com  scripts/restaurar-backup.mjs.

   As tabelas NÃO ficam numa lista escrita à mão: quem diz quais existem é o
   próprio banco. Assim uma tabela nova entra no backup sozinha (antes, o Livro
   do Graduado, as permutas e outras ficavam de fora sem ninguém notar). Junto
   vai a estrutura de cada uma, para dar para recriar tudo do zero.

   O que NÃO vai: as senhas (depois de restaurar, são redefinidas) e os ARQUIVOS
   (PDFs, fotos, acervo), que ficam no Cloudflare R2 — aqui vai só o endereço deles.

   Vão cifrados: CPF, dados bancários e o texto das conversas do chat. Só abrem
   com o NEXTAUTH_SECRET do sistema.
   ========================================================================= */

export type EstruturaTabela = {
  colunas: { nome: string; tipo: string; obrigatoria: boolean; padrao: string | null }[];
  restricoes: { nome: string; tipo: string; def: string }[]; // p = chave, u = única, f = ligação
  indices: string[];
};

export type Backup = {
  geradoEm: string;
  origem: string;
  versao: 2;
  prova: string; // "SIGEP" cifrado: a restauração confere se o segredo é o mesmo
  extensoes: string[]; // recursos do Postgres que os índices usam (ex.: pg_trgm)
  estrutura: Record<string, EstruturaTabela>;
  tabelas: Record<string, Record<string, unknown>[]>;
  contagem: Record<string, number>;
  erros: string[];
};

const CHAVE_ULTIMO = "backup_ultimo_email";

// Nunca saem no arquivo.
const OMITIR = /^(senha|senhahash|hashsenha|password|salt)$/i;
// Saem cifrados, em qualquer tabela. (scripts/restaurar-backup.mjs desfaz.)
const SENSIVEL = /^(cpf|banco|agencia|conta)$/i;
const ehSensivel = (tabela: string, coluna: string) =>
  SENSIVEL.test(coluna) || (tabela === "chat_mensagens" && coluna === "Texto");

const aspas = (nome: string) => `"${nome.replace(/"/g, '""')}"`;

async function lerEstrutura(): Promise<Record<string, EstruturaTabela>> {
  const linhas = await prisma.$queryRawUnsafe<{ tabela: string; e: EstruturaTabela }[]>(`
    SELECT c.relname AS tabela, json_build_object(
      'colunas', (SELECT json_agg(json_build_object(
          'nome', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
          'obrigatoria', a.attnotnull, 'padrao', pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
      'restricoes', COALESCE((SELECT json_agg(json_build_object(
          'nome', k.conname, 'tipo', k.contype, 'def', pg_get_constraintdef(k.oid)) ORDER BY k.conname)
        FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype IN ('p','u','f')), '[]'::json),
      'indices', COALESCE((SELECT json_agg(pg_get_indexdef(i.indexrelid) ORDER BY i.indexrelid)
        FROM pg_index i WHERE i.indrelid = c.oid
         AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid)), '[]'::json)
    ) AS e
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY c.relname`);
  return Object.fromEntries(linhas.map((l) => [l.tabela, l.e]));
}

export async function gerarBackup(): Promise<Backup> {
  const estrutura = await lerEstrutura();
  const extensoes = (await prisma.$queryRawUnsafe<{ n: string }[]>(
    `SELECT extname::text AS n FROM pg_extension WHERE extname <> 'plpgsql' ORDER BY 1`)).map((x) => x.n);
  const tabelas: Backup["tabelas"] = {};
  const contagem: Record<string, number> = {};
  const erros: string[] = [];

  // Uma de cada vez: se uma falhar, as outras seguem e a falha aparece no aviso.
  for (const t of Object.keys(estrutura)) {
    try {
      const rows = await prisma.$queryRawUnsafe<{ r: string }[]>(`SELECT to_jsonb(t)::text AS r FROM ${aspas(t)} t`);
      tabelas[t] = rows.map(({ r }) => {
        const o = JSON.parse(r) as Record<string, unknown>;
        for (const k of Object.keys(o)) {
          if (OMITIR.test(k)) delete o[k];
          else if (typeof o[k] === "string" && ehSensivel(t, k)) o[k] = cifrar(o[k] as string);
        }
        return o;
      });
      contagem[t] = rows.length;
    } catch (e) {
      console.error("[backup]", t, e);
      erros.push(`${t}: ${(e as Error).message}`);
    }
  }

  return {
    geradoEm: new Date().toISOString(),
    origem: "SIGEP-18º BPM",
    versao: 2,
    prova: String(cifrar("SIGEP")),
    extensoes, estrutura, tabelas, contagem, erros,
  };
}

export const totalDoBackup = (b: Backup) => Object.values(b.contagem).reduce((a, n) => a + n, 0);
export const nomeDoBackup = (b: Backup) => `sigep-18bpm-backup-${b.geradoEm.slice(0, 10)}.json.gz`;
export const compactar = (b: Backup): Buffer => gzipSync(Buffer.from(JSON.stringify(b), "utf-8"));

/* O último envio por e-mail, para a tela da Governança mostrar se a cópia
   automática de segunda-feira está mesmo saindo. */
export type UltimoEnvio = { em: string; ok: boolean; registros?: number; tabelas?: number; bytes?: number; erro?: string };

export async function anotarEnvio(u: UltimoEnvio): Promise<void> {
  const valor = JSON.stringify(u);
  await prisma.config.upsert({
    where: { chave: CHAVE_ULTIMO },
    update: { valor },
    create: { chave: CHAVE_ULTIMO, valor, descricao: "Último backup enviado por e-mail" },
  }).catch((e) => console.error("[backup] anotar envio", e));
}

export async function ultimoEnvio(): Promise<UltimoEnvio | null> {
  try {
    const row = await prisma.config.findUnique({ where: { chave: CHAVE_ULTIMO } });
    return row?.valor ? JSON.parse(row.valor) : null;
  } catch { return null; }
}
