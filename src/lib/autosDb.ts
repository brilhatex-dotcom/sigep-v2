import { prisma } from "@/lib/prisma";
import { confirmarEnvio, linkParaAbrir, prepararEnvio } from "@/lib/acervoDisciplinarDb";
import { acharMilitar, candidatos, type Militar } from "@/lib/autosAcesso";
import { obter, type Registro } from "@/lib/disciplinarDb";
import { lerChefes } from "@/lib/disciplinarChefes";
import { refMilitar } from "@/lib/refMilitar";
import { dataLonga, numeroDoOficio, pecaDe, pecasDe, type Dados, type Peca, type Pessoa } from "@/lib/pecas";

/* =========================================================================
   AUTOS — as peças já feitas de cada procedimento (uma linha por peça e via).

   · "versao" sobe a cada gravação: quem salvar por cima de um texto que outra
     pessoa mudou recebe um aviso, em vez de apagar o trabalho dela.
   · O arquivo assinado vai para o ACERVO; aqui fica só a ligação. Desligar
     não apaga o arquivo do acervo.
   Tabela criada na hora (o deploy não roda migração).
   ========================================================================= */

export type StatusPeca = "rascunho" | "feita" | "dispensada";
export type LinhaPeca = {
  peca: string; via: number; pessoa: string; numero: number; versao: number; status: StatusPeca;
  feitaEm: string; feitaPor: string; arquivoId: string; arquivoNome: string; mexidaEm: string; mexidaPor: string;
  temTexto: boolean;
};

let pronto: Promise<void> | null = null;
export function garantirAutos(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      const r: any[] = await prisma.$queryRawUnsafe(`SELECT 1 FROM information_schema.tables WHERE table_name = 'disciplinar_peca'`);
      if (r.length) return;
      await obter(""); // garante a tabela dos procedimentos, que vem antes
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS disciplinar_peca (
        procedimento text NOT NULL REFERENCES disciplinar_procedimento(id) ON DELETE CASCADE,
        peca text NOT NULL,
        via integer NOT NULL DEFAULT 1,
        pessoa text NOT NULL DEFAULT '',
        texto text NOT NULL DEFAULT '',
        numero integer NOT NULL DEFAULT 0,
        versao integer NOT NULL DEFAULT 1,
        status text NOT NULL DEFAULT 'rascunho',
        feita_em text NOT NULL DEFAULT '',
        feita_por text NOT NULL DEFAULT '',
        arquivo_id text NOT NULL DEFAULT '',
        arquivo_nome text NOT NULL DEFAULT '',
        arquivo_pendente text NOT NULL DEFAULT '',
        mexida_em text NOT NULL DEFAULT '',
        mexida_por text NOT NULL DEFAULT '',
        PRIMARY KEY (procedimento, peca, via)
      )`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

const COLUNAS = `peca, via, pessoa, numero, versao, status, feita_em, feita_por, arquivo_id, arquivo_nome, mexida_em, mexida_por, texto <> '' AS tem_texto`;
function linha(r: any): LinhaPeca {
  return {
    peca: r.peca, via: Number(r.via), pessoa: r.pessoa, numero: Number(r.numero), versao: Number(r.versao), status: r.status,
    feitaEm: r.feita_em, feitaPor: r.feita_por, arquivoId: r.arquivo_id, arquivoNome: r.arquivo_nome,
    mexidaEm: r.mexida_em, mexidaPor: r.mexida_por, temTexto: !!r.tem_texto,
  };
}
const agora = () => new Date().toISOString();
export const hojeIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());

export async function listarPecas(proc: string): Promise<LinhaPeca[]> {
  await garantirAutos();
  const r: any[] = await prisma.$queryRawUnsafe(`SELECT ${COLUNAS} FROM disciplinar_peca WHERE procedimento=$1 ORDER BY peca, via`, proc);
  return r.map(linha);
}
export async function lerPeca(proc: string, peca: string, via: number): Promise<(LinhaPeca & { texto: string }) | null> {
  await garantirAutos();
  const r: any[] = await prisma.$queryRawUnsafe(
    `SELECT ${COLUNAS}, texto FROM disciplinar_peca WHERE procedimento=$1 AND peca=$2 AND via=$3`, proc, peca, via);
  return r[0] ? { ...linha(r[0]), texto: r[0].texto } : null;
}

/* ---------------- os dados do procedimento, prontos para o modelo ---------------- */

const pessoaDe = (texto: string, m: Militar | null): Pessoa => ({
  nome: m ? refMilitar({
    id: m.id, postoGrad: m.postoGrad || "", nome: m.nome || "", nomeGuerra: m.nomeGuerra || "",
    numeroBarra: m.numeroBarra || "", quadro: m.quadro || "",
  }) : texto.trim(),
  matricula: m?.matricula?.trim() || "", idPm: m?.id || "",
});
const comBpm = (n: string) => (!n || /BPM/i.test(n) ? n : `${n} – 18º BPM`);

export async function dadosDe(reg: Registro, pessoa: string, numeroOficio: number): Promise<Dados> {
  const [lista, chefes] = await Promise.all([candidatos([reg.encarregado, reg.escrivao, reg.envolvido]), lerChefes()]);
  const hoje = hojeIso();
  // no FATD, sem participante no cadastro vale o Chefe do P/1, como no formulário
  const encarregado = reg.encarregado || (reg.tipo === "fatd" ? chefes.chefeP1 : "");
  const portaria = reg.portaria.replace(/^\s*port(aria)?\.?\s*(de\s+delega[çc][ãa]o\s*)?(n[º°o.]*\s*)?/i, "").trim();
  return {
    tipo: reg.tipo, numero: comBpm(reg.numero), portaria: comBpm(portaria || reg.numero), dataPortaria: dataLonga(reg.dataInstauracao),
    objeto: reg.objeto, ofendido: reg.ofendido,
    encarregado: pessoaDe(encarregado, acharMilitar(encarregado, lista)),
    escrivao: pessoaDe(reg.escrivao, acharMilitar(reg.escrivao, lista)),
    envolvido: pessoaDe(reg.envolvido, acharMilitar(reg.envolvido, lista)),
    comandante: chefes.comandante, hoje,
    oficio: numeroOficio ? `${String(numeroOficio).padStart(3, "0")}/${hoje.slice(0, 4)}` : `[nº]/${hoje.slice(0, 4)}`,
    pessoa,
  };
}

/* Só os ofícios do encarregado seguem a sequência do procedimento (001, 002…);
   os do comandante usam a numeração do batalhão, que fica para preencher. */
const contaOficio = (p: Peca, texto: string) => p.quem !== "autoridade" && numeroDoOficio(texto) > 0;

/* ---------------- abrir, salvar, marcar ---------------- */

export async function abrirPeca(reg: Registro, p: Peca, via: number, pessoa: string, quem: string, nova: boolean) {
  await garantirAutos();
  if (!nova) {
    const ja = await lerPeca(reg.id, p.id, via);
    if (ja && (ja.temTexto || ja.status === "feita")) return ja;
  }
  const base = await dadosDe(reg, pessoa, 1);
  const ehOficio = contaOficio(p, p.texto(base));
  const final = await prisma.$transaction(async (tx) => {
    // uma peça de cada vez por procedimento: dois ofícios não saem com o mesmo número
    await tx.$queryRawUnsafe(`SELECT 1 FROM disciplinar_procedimento WHERE id=$1 FOR UPDATE`, reg.id);
    const r: any[] = await tx.$queryRawUnsafe(
      `SELECT COALESCE(MAX(numero),0)::int AS n, COALESCE(MAX(via) FILTER (WHERE peca=$2),0)::int AS v FROM disciplinar_peca WHERE procedimento=$1`, reg.id, p.id);
    const alvo = nova ? Number(r[0].v) + 1 : via;
    const numero = ehOficio ? Number(r[0].n) + 1 : 0;
    const texto = p.texto({ ...base, oficio: numero ? `${String(numero).padStart(3, "0")}/${base.hoje.slice(0, 4)}` : `[nº]/${base.hoje.slice(0, 4)}` });
    await tx.$executeRawUnsafe(
      `INSERT INTO disciplinar_peca (procedimento, peca, via, pessoa, texto, numero, mexida_em, mexida_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (procedimento, peca, via) DO UPDATE SET pessoa=$4, texto=$5, numero=$6, status='rascunho',
         versao=disciplinar_peca.versao+1, mexida_em=$7, mexida_por=$8
       WHERE disciplinar_peca.texto = '' AND disciplinar_peca.status <> 'feita'`,
      reg.id, p.id, alvo, pessoa, texto, numero, agora(), quem);
    return alvo;
  });
  return lerPeca(reg.id, p.id, final);
}

/* O modelo de novo, com os dados de agora (a tela decide se usa). */
export async function textoDoModelo(reg: Registro, p: Peca, l: LinhaPeca): Promise<string> {
  return p.texto(await dadosDe(reg, l.pessoa, l.numero));
}

/* false = alguém gravou antes (a versão mudou) ou a peça já está marcada como feita. */
export async function salvarPeca(reg: Registro, p: Peca, via: number, versao: number, texto: string, quem: string): Promise<boolean> {
  await garantirAutos();
  const n = await prisma.$executeRawUnsafe(
    `UPDATE disciplinar_peca SET texto=$5, numero=$6, status='rascunho', feita_em='', feita_por='', versao=versao+1, mexida_em=$7, mexida_por=$8
     WHERE procedimento=$1 AND peca=$2 AND via=$3 AND versao=$4 AND status <> 'feita'`,
    reg.id, p.id, via, versao, texto, contaOficio(p, texto) ? numeroDoOficio(texto) : 0, agora(), quem);
  return n > 0;
}

export async function marcarPeca(reg: Registro, p: Peca, via: number, status: StatusPeca, quem: string): Promise<void> {
  await garantirAutos();
  const em = status === "rascunho" ? "" : agora();
  await prisma.$executeRawUnsafe(
    `INSERT INTO disciplinar_peca (procedimento, peca, via, status, feita_em, feita_por, mexida_em, mexida_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (procedimento, peca, via) DO UPDATE SET status=$4, feita_em=$5, feita_por=$6, mexida_em=$7, mexida_por=$8,
       versao=disciplinar_peca.versao+1`,
    reg.id, p.id, via, status, em, em ? quem : "", agora(), quem);
}

/* Só rascunho sem arquivo. Devolve false se não podia. */
export async function excluirPeca(reg: Registro, p: Peca, via: number): Promise<boolean> {
  await garantirAutos();
  return (await prisma.$executeRawUnsafe(
    `DELETE FROM disciplinar_peca WHERE procedimento=$1 AND peca=$2 AND via=$3 AND status <> 'feita' AND arquivo_id = ''`,
    reg.id, p.id, via)) > 0;
}

/* ---------------- arquivo assinado (fica no acervo) ---------------- */

const PASTA: Record<string, [string, string]> = { sindicancia: ["SINDICÂNCIA", "SIND"], ipm: ["IPM", "IPM"], ips: ["IPS", "IPS"], fatd: ["FATD", "FATD"] };
const semBarra = (t: string) => t.replace(/[\\/:*?"<>|]+/g, "-").trim();
export const EXTENSOES = /\.(pdf|jpe?g|png|docx?|odt)$/i;

export async function prepararArquivo(reg: Registro, p: Peca, via: number, a: { nome: string; tamanho: number; tipo: string }, quem: string) {
  await garantirAutos();
  const ext = (EXTENSOES.exec(a.nome)?.[0] || "").toLowerCase();
  if (!ext) return { erro: "Envie o arquivo em PDF, foto (JPG/PNG) ou Word." };
  if (a.tamanho > 100 * 1024 * 1024) return { erro: "O arquivo passa de 100 MB." };
  const l = await lerPeca(reg.id, p.id, via);
  const [pasta, sigla] = PASTA[reg.tipo];
  const ano = /(\d{4})/.exec(reg.numero)?.[1] || reg.dataInstauracao.slice(0, 4) || hojeIso().slice(0, 4);
  const num = semBarra(reg.numero.replace(/\s*[–-]\s*18.*$/, "")) || `sem número ${reg.id.slice(0, 4)}`;
  const ordem = String(pecasDe(reg.tipo).findIndex((x) => x.id === p.id) + 1).padStart(2, "0");
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "medium" }).format(new Date()).replace(/, /, " ").replace(/[/:]/g, "-");
  const nome = semBarra([`${ordem} ${p.titulo}`, l?.pessoa, quando].filter(Boolean).join(" - ")) + ext;
  const [r] = await prepararEnvio([{ caminho: `AUTOS DO SIGEP/${pasta}/${ano}/${sigla} ${num}/${nome}`, tamanho: a.tamanho, tipo: a.tipo }], quem);
  if (!r || r.situacao !== "enviar") return { erro: r?.situacao === "erro" ? `Não deu para enviar: ${r.erro}.` : "Tente enviar de novo." };
  await prisma.$executeRawUnsafe(
    `INSERT INTO disciplinar_peca (procedimento, peca, via, arquivo_pendente, mexida_em, mexida_por) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (procedimento, peca, via) DO UPDATE SET arquivo_pendente=$4`,
    reg.id, p.id, via, `${r.id}|${nome}`, agora(), quem);
  return { url: r.url, tipo: r.tipo };
}

/* O id vem do banco, não do navegador: ninguém liga à peça um arquivo alheio. */
export async function confirmarArquivo(reg: Registro, p: Peca, via: number, quem: string): Promise<string | null> {
  await garantirAutos();
  const r: any[] = await prisma.$queryRawUnsafe(
    `SELECT arquivo_pendente AS a FROM disciplinar_peca WHERE procedimento=$1 AND peca=$2 AND via=$3`, reg.id, p.id, via);
  const [id, ...resto] = String(r[0]?.a || "").split("|");
  if (!id) return null;
  await confirmarEnvio([id]);
  await prisma.$executeRawUnsafe(
    `UPDATE disciplinar_peca SET arquivo_id=$4, arquivo_nome=$5, arquivo_pendente='', status='feita', feita_em=$6, feita_por=$7,
       mexida_em=$6, mexida_por=$7, versao=versao+1 WHERE procedimento=$1 AND peca=$2 AND via=$3`,
    reg.id, p.id, via, id, resto.join("|"), agora(), quem);
  return resto.join("|");
}
export async function desligarArquivo(reg: Registro, p: Peca, via: number, quem: string): Promise<void> {
  await garantirAutos();
  await prisma.$executeRawUnsafe(
    `UPDATE disciplinar_peca SET arquivo_id='', arquivo_nome='', status='rascunho', feita_em='', feita_por='', mexida_em=$4, mexida_por=$5, versao=versao+1
     WHERE procedimento=$1 AND peca=$2 AND via=$3`, reg.id, p.id, via, agora(), quem);
}
export async function linkDoArquivo(reg: Registro, p: Peca, via: number, quem: string, baixar: boolean): Promise<string | null> {
  const l = await lerPeca(reg.id, p.id, via);
  return l?.arquivoId ? linkParaAbrir(l.arquivoId, quem, baixar) : null;
}

/* ---------------- quem consegue entrar (para o comando conferir) ---------------- */

export type SituacaoAcesso = "ok" | "sem-login" | "nao-achado" | "vazio";
export async function situacaoAcessos(reg: Registro): Promise<{ encarregado: SituacaoAcesso; escrivao: SituacaoAcesso }> {
  const lista = await candidatos([reg.encarregado, reg.escrivao]);
  const enc = acharMilitar(reg.encarregado, lista), esc = acharMilitar(reg.escrivao, lista);
  const ids = [enc?.id, esc?.id].filter(Boolean) as string[];
  const logins = ids.length ? await prisma.usuario.findMany({ where: { refEfetivo: { in: ids } }, select: { refEfetivo: true, ativo: true } }) : [];
  const temLogin = new Set(logins.filter((l) => !/^(n|0|false|inativo)/i.test(l.ativo || "")).map((l) => l.refEfetivo));
  const de = (texto: string, m: Militar | null): SituacaoAcesso =>
    !texto.trim() ? "vazio" : !m ? "nao-achado" : temLogin.has(m.id) ? "ok" : "sem-login";
  return { encarregado: de(reg.encarregado, enc), escrivao: de(reg.escrivao, esc) };
}

export { pecaDe };
