// scripts/restaurar-backup.mjs
// Reconstrói o banco do SIGEP a partir do arquivo de backup (.json.gz).
// Só grava em banco VAZIO (sem nenhuma tabela): nunca escreve por cima de dados.
//
// Uso:
//   node scripts/restaurar-backup.mjs arquivo.json.gz              -> só confere o arquivo
//   DATABASE_URL=<banco novo e vazio> NEXTAUTH_SECRET=<o mesmo do sistema> \
//     node scripts/restaurar-backup.mjs arquivo.json.gz --executar --admin=LOGIN -> RESTAURA
//
// As senhas não vão no backup. O admin indicado recebe uma senha provisória (mostrada no
// fim) e, dentro do sistema, gera as dos outros em "Gerenciar Acessos".
// Os arquivos (PDFs, fotos, acervo) continuam no Cloudflare R2.

import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

const [arquivo, ...opcoes] = process.argv.slice(2);
const EXECUTAR = opcoes.includes('--executar');
const ADMIN = opcoes.find((o) => o.startsWith('--admin='))?.slice(8) || '';
const LOTE = 200;

const parar = (msg) => { console.error('\n✗ ' + msg); process.exit(1); };
const aspas = (n) => `"${String(n).replace(/"/g, '""')}"`;

// IDENTICO ao lib/cripto.ts
function decifrar(v, segredo) {
  if (typeof v !== 'string' || !v.startsWith('enc:1:')) return v;
  const buf = Buffer.from(v.slice(6), 'base64');
  const chave = crypto.createHash('sha256').update(segredo, 'utf8').digest();
  const d = crypto.createDecipheriv('aes-256-gcm', chave, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}
// No Efetivo esses campos já moram cifrados no banco; nas outras tabelas, não.
const decifraNaVolta = (tabela, coluna) =>
  tabela !== 'efetivo' && (/^(cpf|banco|agencia|conta)$/i.test(coluna) || (tabela === 'chat_mensagens' && coluna === 'Texto'));

if (!arquivo) parar('Diga qual é o arquivo de backup.');
const bruto = readFileSync(arquivo);
const b = JSON.parse((bruto[0] === 0x1f && bruto[1] === 0x8b ? gunzipSync(bruto) : bruto).toString('utf8'));
if (b.versao !== 2 || !b.estrutura) parar('Este arquivo é do formato antigo (incompleto) e não pode ser restaurado por aqui.');

const nomes = Object.keys(b.estrutura);
console.log(`Backup de ${b.geradoEm}: ${nomes.length} tabelas`);
for (const t of nomes) console.log(`  ${t.padEnd(32)} ${String(b.contagem[t] ?? 'NÃO COPIADA').padStart(8)}`);
if (b.erros.length) console.log('\n⚠ Falhas na hora do backup:\n  ' + b.erros.join('\n  '));
for (const t of nomes) if (b.contagem[t] !== undefined && b.tabelas[t]?.length !== b.contagem[t]) parar(`${t}: o arquivo está incompleto.`);
console.log('\n✓ Arquivo íntegro.');
if (!EXECUTAR) { console.log('Nada foi gravado. Para restaurar num banco vazio, use --executar.'); process.exit(0); }

const linhaAdmin = (b.tabelas.usuarios || []).find((u) => u.Login === ADMIN && String(u.Perfil).toLowerCase() === 'admin');
if (!linhaAdmin) parar('Diga com --admin=LOGIN qual admin vai receber a senha provisória (o login precisa ser de um admin deste backup).');

const segredo = process.env.NEXTAUTH_SECRET || process.env.DADOS_SENSIVEIS_KEY || '';
try { if (decifrar(b.prova, segredo) !== 'SIGEP') throw new Error(); }
catch { parar('O NEXTAUTH_SECRET não é o mesmo do sistema que gerou o backup: CPF e dados bancários ficariam ilegíveis.'); }

const prisma = new PrismaClient();
try {
  const [{ n }] = await prisma.$queryRawUnsafe(
    `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'r'`);
  if (n > 0) parar(`O banco de destino não está vazio (${n} tabelas). Nada foi gravado. Crie um banco novo.`);

  await prisma.$transaction(async (tx) => {
    // o provedor pode ter extensão própria que o banco novo não oferece: só faz falta se um índice usar
    for (const x of b.extensoes || []) {
      const [tem] = await tx.$queryRawUnsafe(`SELECT 1 AS ok FROM pg_available_extensions WHERE name = $1`, x);
      if (tem) await tx.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS ${aspas(x)}`);
      else console.log(`⚠ Extensão ${x} não existe neste servidor.`);
    }
    const sequencias = [];
    for (const t of nomes) {
      const e = b.estrutura[t];
      for (const c of e.colunas) {
        const s = /^nextval\('(.+)'::regclass\)$/.exec(c.padrao || '')?.[1];
        if (s) { await tx.$executeRawUnsafe(`CREATE SEQUENCE ${s}`); sequencias.push([s, t, c.nome]); }
      }
      await tx.$executeRawUnsafe(`CREATE TABLE ${aspas(t)} (${e.colunas.map((c) =>
        `${aspas(c.nome)} ${c.tipo}${c.padrao ? ` DEFAULT ${c.padrao}` : ''}${c.obrigatoria ? ' NOT NULL' : ''}`).join(', ')})`);

      const linhas = (b.tabelas[t] || []).map((l) => {
        const o = { ...l };
        for (const k of Object.keys(o)) if (decifraNaVolta(t, k)) o[k] = decifrar(o[k], segredo);
        return o;
      });
      for (let i = 0; i < linhas.length; i += LOTE) {
        await tx.$executeRawUnsafe(`INSERT INTO ${aspas(t)} SELECT * FROM jsonb_populate_recordset(NULL::${aspas(t)}, $1::jsonb)`,
          JSON.stringify(linhas.slice(i, i + LOTE)));
      }
    }
    // chaves e índices depois dos dados; as ligações entre tabelas por último
    for (const tipo of ['p', 'u', 'f']) for (const t of nomes) for (const r of b.estrutura[t].restricoes) {
      if (r.tipo === tipo) await tx.$executeRawUnsafe(`ALTER TABLE ${aspas(t)} ADD CONSTRAINT ${aspas(r.nome)} ${r.def}`);
    }
    for (const t of nomes) for (const i of b.estrutura[t].indices) await tx.$executeRawUnsafe(i);
    for (const [s, t, c] of sequencias) {
      await tx.$executeRawUnsafe(`ALTER SEQUENCE ${s} OWNED BY ${aspas(t)}.${aspas(c)}`);
      await tx.$executeRawUnsafe(`SELECT setval('${s}', COALESCE((SELECT max(${aspas(c)}) FROM ${aspas(t)}), 0) + 1, false)`);
    }
  }, { timeout: 30 * 60_000, maxWait: 30_000 });

  for (const t of nomes) {
    const [{ n: tem }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM ${aspas(t)}`);
    if (tem !== (b.contagem[t] ?? 0)) parar(`${t}: esperava ${b.contagem[t]} e gravou ${tem}.`);
  }
  // formato legado do lib/senha.ts: sha256(salt + senha + salt); vira bcrypt no primeiro acesso
  const senha = crypto.randomBytes(9).toString('base64url');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(salt + senha + salt, 'utf8').digest('hex');
  await prisma.$executeRawUnsafe(
    `UPDATE usuarios SET "SenhaHash" = $1, "Salt" = $2, "PrecisaTrocar" = true, "Tentativas" = 0, "BloqueadoAte" = NULL WHERE "Login" = $3`, hash, salt, ADMIN);
  console.log(`\n✓ Restaurado e conferido. Entre com o login ${ADMIN} e a senha provisória ${senha} (o sistema pede para trocar).`);
  console.log('  Os outros continuam sem senha: gere as deles em "Gerenciar Acessos".');
} catch (e) {
  console.error('\n✗ A restauração parou e nada foi gravado:\n  ' + String(e?.message || e).trim().split('\n').pop());
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
