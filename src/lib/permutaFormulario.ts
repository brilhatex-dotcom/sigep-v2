import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { enviarParaEfetivos } from "@/lib/push";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/datas";
import { militarConferido } from "@/lib/escalaTextoMilitar";
import {
  AVISO_RETORNO, AssinaturaPdf, EstadoLado, LadoFuturo, LadoPermuta, LeituraPdfPermuta, PermutaFormulario, PDF_TENTATIVAS, dataBRCurta, documentoDaDispensa, ehDispensa, idArquivoDrive, lerLinhaPlanilha, normCab, textoDeDispensa,
} from "@/lib/permutaFormularioComum";
import { LeituraSolicitacao } from "@/lib/permutaPdf";

/* =========================================================================
   Permutas do formulário — servidor (ver lib/permutaFormularioComum).
   Tabela própria, criada na hora (o deploy não roda migração), e a chave
   secreta da planilha guardada na Config. Nada aqui mexe na escala: quem
   lança na vaga é a tela da escala, quando o escalante aprova.
   ========================================================================= */

const CHAVE_SEGREDO = "permuta_formulario_chave";

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      const r: any[] = await prisma.$queryRawUnsafe(
        `SELECT 1 FROM information_schema.tables WHERE table_name = 'permuta_formulario'`);
      if (r.length) { await repararColunaDoPdf(); return; }
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS permuta_formulario (
        id TEXT PRIMARY KEY,
        recebido_em TEXT NOT NULL,
        data_permuta TEXT NOT NULL DEFAULT '',
        data_retorno TEXT NOT NULL DEFAULT '',
        aba TEXT NOT NULL DEFAULT '',
        linha INTEGER,
        dados TEXT NOT NULL
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS permuta_formulario_linha ON permuta_formulario (aba, linha)`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS permuta_formulario_dp ON permuta_formulario (data_permuta)`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS permuta_formulario_dr ON permuta_formulario (data_retorno)`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

/* REPARO (uma vez só) — a leitura de 10/12/2026 confundiu a coluna do PDF
   ("… ASSINADA PELO SOLICITANTE") com o nome do solicitante: entraram
   registros com um LINK no lugar do nome, e as permutas verdadeiras das mesmas
   linhas foram marcadas como "substituídas". Aqui: apaga só os registros
   com link no nome e devolve as verdadeiras à situação certa (pendente, se a
   data ainda vem; histórico, se já passou). Marca na Config que já rodou. */
const FLAG_REPARO = "permuta_formulario_reparo_coluna_pdf";
async function repararColunaDoPdf(): Promise<void> {
  try {
    const feito = await prisma.config.findUnique({ where: { chave: FLAG_REPARO } });
    if (feito) return;
    const rows: any[] = await prisma.$queryRawUnsafe(`SELECT id, dados FROM permuta_formulario`);
    const hoje = hojeISO();
    let apagadas = 0, devolvidas = 0;
    for (const row of rows) {
      let p: PermutaFormulario;
      try { p = JSON.parse(row.dados); lido.set(p, row.dados); } catch { continue; }
      if (/^https?:\/\//i.test(String(p.solicitanteTexto || "").trim())) {
        await prisma.$executeRawUnsafe(`DELETE FROM permuta_formulario WHERE id = $1`, row.id);
        apagadas++;
        continue;
      }
      let mudou = false;
      const volta = (l: LadoPermuta | null, data: string): LadoPermuta | null => {
        if (l?.estado !== "substituida") return l;
        mudou = true;
        return { estado: data < hoje ? "historico" : "pendente" };
      };
      p.ladoPermuta = volta(p.ladoPermuta, p.dataPermuta);
      p.ladoRetorno = volta(p.ladoRetorno, p.dataRetorno);
      if (mudou) { await gravar(p); devolvidas++; }
    }
    await prisma.config.upsert({
      where: { chave: FLAG_REPARO },
      update: { valor: new Date().toISOString() },
      create: { chave: FLAG_REPARO, valor: new Date().toISOString(), descricao: `Reparo permutas da planilha: ${apagadas} apagadas, ${devolvidas} devolvidas` },
    });
    console.log(`[permuta-formulario] reparo: ${apagadas} apagadas, ${devolvidas} devolvidas`);
  } catch (e) {
    console.error("[permuta-formulario] reparo", e);
  }
}

export function hojeISO(): string {
  const d = hojeBR();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------------- chave secreta da planilha ---------------- */

export async function lerChave(): Promise<string> {
  const row = await prisma.config.findUnique({ where: { chave: CHAVE_SEGREDO } });
  return row?.valor || "";
}

export async function gerarNovaChave(): Promise<string> {
  const nova = randomBytes(24).toString("base64url");
  await prisma.config.upsert({
    where: { chave: CHAVE_SEGREDO },
    update: { valor: nova },
    create: { chave: CHAVE_SEGREDO, valor: nova, descricao: "Chave da planilha de permutas (Google)" },
  });
  return nova;
}

export async function chaveConfere(recebida: unknown): Promise<boolean> {
  const certa = await lerChave();
  const r = String(recebida ?? "");
  if (!certa || !r) return false;
  const a = Buffer.from(certa), b = Buffer.from(r);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ---------------- leitura/gravação ---------------- */

/* NINGUÉM GRAVA POR CIMA DO OUTRO: a planilha sincronizando, a leitura do PDF e
   a decisão do escalante mexem no mesmo pedido, às vezes no mesmo segundo. Cada
   pedido lembra o texto que foi lido do banco e só é gravado se ele ainda for o
   mesmo. Se não for, a operação recomeça com o que está lá agora. */
const lido = new WeakMap<PermutaFormulario, string>();
class MudouNoMeio extends Error {}

async function semAtropelar<T>(fazer: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fazer(); } catch (e) {
      if (!(e instanceof MudouNoMeio) || i >= 7) throw e;
      await new Promise((ok) => setTimeout(ok, 20 + Math.random() * 60 * (i + 1)));
    }
  }
}

function parse(rows: any[]): PermutaFormulario[] {
  const out: PermutaFormulario[] = [];
  for (const r of rows) {
    try { const p = JSON.parse(r.dados) as PermutaFormulario; lido.set(p, r.dados); out.push(p); } catch { /* ignora */ }
  }
  return out;
}

const md5 = (t: string) => createHash("md5").update(t).digest("hex");

async function gravar(p: PermutaFormulario): Promise<void> {
  const dados = JSON.stringify(p), antes = lido.get(p);
  const campos = [p.dataPermuta, p.dataRetorno, p.aba || "", p.linha, dados];
  const n = antes === undefined
    ? await prisma.$executeRawUnsafe(
        `INSERT INTO permuta_formulario (data_permuta, data_retorno, aba, linha, dados, id, recebido_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`, ...campos, p.id, p.recebidoEm)
    : await prisma.$executeRawUnsafe(
        `UPDATE permuta_formulario SET data_permuta=$1, data_retorno=$2, aba=$3, linha=$4, dados=$5
         WHERE id=$6 AND md5(dados)=$7`, ...campos, p.id, md5(antes));
  if (!n) throw new MudouNoMeio();
  lido.set(p, dados);
}

/* Muitos de uma vez (uma linha nova na planilha empurra todas as de baixo). */
async function gravarVarios(ps: PermutaFormulario[]): Promise<void> {
  if (!ps.length) return;
  const linhas = ps.map((p) => {
    const dados = JSON.stringify(p);
    return { id: p.id, dp: p.dataPermuta, dr: p.dataRetorno, aba: p.aba || "", linha: p.linha, dados, antes: md5(lido.get(p) ?? "") };
  });
  const n = await prisma.$executeRawUnsafe(
    `UPDATE permuta_formulario t SET data_permuta=x.dp, data_retorno=x.dr, aba=x.aba, linha=x.linha, dados=x.dados
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, dp text, dr text, aba text, linha int, dados text, antes text)
      WHERE t.id = x.id AND md5(t.dados) = x.antes`, JSON.stringify(linhas));
  if (n < ps.length) throw new MudouNoMeio();   // os que não entraram são refeitos com o conteúdo atual
  linhas.forEach((x, i) => lido.set(ps[i], x.dados));
}

export async function obter(id: string): Promise<PermutaFormulario | null> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT dados FROM permuta_formulario WHERE id = $1`, id);
  return parse(rows)[0] ?? null;
}

/* As permutas que tocam um dia (como dia da permuta ou como dia do retorno). */
export async function doDia(dia: string): Promise<PermutaFormulario[]> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT dados FROM permuta_formulario WHERE data_permuta = $1 OR data_retorno = $1 ORDER BY recebido_em ASC`, dia);
  return parse(rows);
}

async function futuras(aPartirDe: string, soDoMilitar = ""): Promise<PermutaFormulario[]> {
  await garantir();
  const rows: any[] = soDoMilitar
    ? await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE (data_permuta >= $1 OR data_retorno >= $1) AND strpos(dados, $2) > 0`,
        aPartirDe, JSON.stringify(soDoMilitar))
    : await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE data_permuta >= $1 OR data_retorno >= $1 OR strpos(dados, '"antes":') > 0`, aPartirDe);
  return parse(rows);
}

/* Os dois lados de um pedido no mesmo formato. `chave` identifica o SERVIÇO
   trocado (dia + quem sai + quem entra): dois pedidos com a mesma chave são o
   mesmo pedido feito duas vezes — inclusive quando cada policial mandou o seu. */
function ladosDe(p: PermutaFormulario) {
  const disp = ehDispensa(p);
  const um = (lado: "permuta" | "retorno", l: LadoPermuta | null, data: string, titularId: string, substitutoId: string) =>
    l ? [{ lado, l, data, chave: data && titularId && (substitutoId || disp) ? `${data}|${titularId}|${substitutoId || "dispensa"}` : "" }] : [];
  return [
    ...um("permuta", p.ladoPermuta, p.dataPermuta, p.solicitanteId, p.solicitadoId),
    ...um("retorno", p.ladoRetorno, p.dataRetorno, p.solicitadoId, p.solicitanteId),
  ];
}

/* PEDIDO REPETIDO: fica só o `id`. Os iguais saem da fila; o que um deles já
   tinha de aprovado, ou a data de retorno que faltava, passa para o que fica. */
export function juntarRepetidos(id: string): Promise<PermutaFormulario | null> {
  return semAtropelar(() => juntarRepetidosUma(id));
}

async function juntarRepetidosUma(id: string): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const vale = (e: EstadoLado) => e === "pendente" || e === "aprovada";
  const chaves = () => new Map(ladosDe(p).filter((x) => x.chave && vale(x.l.estado)).map((x) => [x.chave, x]));
  if (!chaves().size) return null;
  const outros = new Map<string, PermutaFormulario>();
  for (const d of [p.dataPermuta, p.dataRetorno].filter(Boolean))
    for (const q of await doDia(d)) if (q.id !== p.id) outros.set(q.id, q);

  const fechados: PermutaFormulario[] = [];
  for (const q of Array.from(outros.values())) {
    const meus = chaves();
    const dele = ladosDe(q).filter((x) => vale(x.l.estado));
    const iguais = dele.filter((x) => meus.has(x.chave));
    if (!iguais.length) continue;
    for (const x of iguais) {
      const m = meus.get(x.chave)!;
      if (x.l.estado === "aprovada" && m.l.estado === "pendente") {
        if (m.lado === "permuta") p.ladoPermuta = { ...x.l }; else p.ladoRetorno = { ...x.l };
      }
    }
    for (const x of dele) {
      const igual = iguais.includes(x);
      // o retorno que só ele tinha
      if (!igual && !p.dataRetorno && iguais.some((i) => meus.get(i.chave)!.lado === "permuta")) {
        p.dataRetorno = x.data; p.ladoRetorno = { ...x.l };
      } else if (!igual && x.l.estado === "aprovada") continue; // outro dia já aprovado: não se mexe
      if (x.lado === "permuta") q.ladoPermuta = { estado: "substituida" }; else q.ladoRetorno = { estado: "substituida" };
    }
    fechados.push(q);
  }
  if (!fechados.length) return p;
  await gravar(p);                       // primeiro o que fica: nada se perde no meio do caminho
  for (const q of fechados) await gravar(q);
  return p;
}

/* A troca de data já foi resolvida na folha antiga (ou o escalante não quer mais o aviso). */
export function esquecerDataAntiga(id: string, lado: "permuta" | "retorno"): Promise<PermutaFormulario | null> {
  return semAtropelar(() => esquecerDataAntigaUma(id, lado));
}

async function esquecerDataAntigaUma(id: string, lado: "permuta" | "retorno"): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  const l = lado === "permuta" ? p?.ladoPermuta : p?.ladoRetorno;
  if (!p || !l) return null;
  if (l.antes) { delete l.antes; await gravar(p); }
  return p;
}

/* Os lados de hoje em diante, pendentes ou aprovados: a tela usa para o atalho
   dos dias com pendência, para conferir se as aprovadas estão mesmo na folha
   e para avisar de serviço em dias seguidos. */
export async function ladosFuturos(aPartirDe: string): Promise<LadoFuturo[]> {
  const out: LadoFuturo[] = [];
  for (const p of await futuras(aPartirDe)) {
    const dispensa = ehDispensa(p);
    const por = (lado: "permuta" | "retorno", l: LadoPermuta | null, data: string, titularId: string, substitutoId: string) => {
      if (l?.antes && l.antes.data >= aPartirDe)
        out.push({ id: p.id, lado, estado: "mudou", data: l.antes.data, nova: data, titularId, substitutoId, dispensa, semAviso: !!l.semAviso });
      if (!l || data < aPartirDe || (l.estado !== "pendente" && l.estado !== "aprovada")) return;
      out.push({ id: p.id, lado, estado: l.estado, data, titularId, substitutoId, dispensa, semAviso: !!l.semAviso,
        ...(l.cienteAfast ? { cienteAfast: true } : {}) });
    };
    por("permuta", p.ladoPermuta, p.dataPermuta, p.solicitanteId, p.solicitadoId);
    por("retorno", p.ladoRetorno, p.dataRetorno, p.solicitadoId, p.solicitanteId);
  }
  return out;
}

/* ---------------- sininho ---------------- */

export type AvisoPermuta = { id: string; texto: string; em: string; data: string };
const DECIDIDOS = ["aprovada", "recusada", "cancelada"];

/* Para o P/1: pedido novo ainda sem decisão. Decidiu, sai do sino. O retorno
   de uma permuta já aprovada só volta a lembrar na véspera e no dia. */
export async function pedidosParaOSino(): Promise<AvisoPermuta[]> {
  const hoje = hojeISO();
  const amanha = new Date(Date.parse(hoje + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const out: AvisoPermuta[] = [];
  const jaAvisado = new Set<string>();   // pedido repetido: avisa uma vez só
  for (const p of await futuras(hoje)) {
    const repetido = ladosDe(p).some((x) => x.l.estado === "pendente" && x.chave && jaAvisado.has(x.chave));
    for (const x of ladosDe(p)) if (x.chave && x.l.estado === "pendente") jaAvisado.add(x.chave);
    if (repetido) continue;
    const mudou = (["permuta", "retorno"] as const).find((k) => {
      const l = k === "permuta" ? p.ladoPermuta : p.ladoRetorno;
      return l?.antes && l.estado === "pendente";
    });
    if (mudou) {
      const l = (mudou === "permuta" ? p.ladoPermuta : p.ladoRetorno)!;
      const nova = mudou === "permuta" ? p.dataPermuta : p.dataRetorno;
      out.push({
        id: `pfm:${p.id}:${mudou}:${nova}`, em: p.recebidoEm, data: nova,
        texto: `${mudou === "retorno" ? "O retorno da permuta" : ehDispensa(p) ? "A dispensa" : "A permuta"} de ${p.solicitanteTexto || "um policial"}, já aprovad${mudou === "retorno" ? "o" : "a"}, mudou na planilha de ${dataBRCurta(l.antes!.data)} para ${dataBRCurta(nova)}. Aguarda a sua aprovação.`,
      });
      continue;
    }
    const pend = (l: LadoPermuta | null, d: string) => l?.estado === "pendente" && d >= hoje;
    const quem = p.solicitanteTexto || "Um policial";
    const decidida = DECIDIDOS.includes(p.ladoPermuta?.estado || "");
    if (!decidida && pend(p.ladoPermuta, p.dataPermuta)) {
      out.push({
        id: `pfp:${p.id}`, em: p.recebidoEm, data: p.dataPermuta,
        texto: ehDispensa(p)
          ? `${quem}: dispensa do serviço em ${dataBRCurta(p.dataPermuta)}. Aguarda a sua aprovação.`
          : `Permuta do formulário: ${quem}${p.solicitadoTexto ? ` com ${p.solicitadoTexto}` : ""}, dia ${dataBRCurta(p.dataPermuta)}. Aguarda a sua aprovação.`,
      });
    } else if (pend(p.ladoRetorno, p.dataRetorno) && !["recusada", "cancelada"].includes(p.ladoPermuta?.estado || "")
               && (!decidida || p.dataRetorno <= amanha)) {
      out.push({
        id: `pfr:${p.id}`, em: p.recebidoEm, data: p.dataRetorno,
        texto: `Retorno de permuta em ${dataBRCurta(p.dataRetorno)}: ${quem} tira o serviço de ${p.solicitadoTexto || "outro policial"}. Aguarda a sua aprovação.`,
      });
    }
  }
  return out;
}

/* Para o policial: a decisão do pedido dele (some depois de vista, e no fim
   do dia do serviço). */
function textoDaDecisao(p: PermutaFormulario, lado: "permuta" | "retorno", estado: string, data: string, ehTitular: boolean): string {
  const dia = dataBRCurta(data);
  const disp = ehDispensa(p);
  const que = disp ? `Sua dispensa do dia ${dia}` : lado === "retorno" ? `O retorno da sua permuta, dia ${dia},` : `Sua permuta do dia ${dia}`;
  const fim = estado !== "aprovada" ? "" : disp || ehTitular ? " Você está fora do serviço nesse dia." : " Você tira o serviço nesse dia.";
  const res = estado === "aprovada" ? "foi APROVAD" : estado === "recusada" ? "foi RECUSAD" : "foi CANCELAD";
  return `${que} ${res}${lado === "retorno" && !disp ? "O" : "A"}.${fim}${estado === "aprovada" ? "" : " Procure o P/1."}`;
}

/* O mesmo texto do sino, na hora, no celular dos dois policiais. */
export async function pushDaDecisao(p: PermutaFormulario, lado: "permuta" | "retorno"): Promise<void> {
  const l = lado === "permuta" ? p.ladoPermuta : p.ladoRetorno;
  const data = lado === "permuta" ? p.dataPermuta : p.dataRetorno;
  if (!l || !DECIDIDOS.includes(l.estado) || !data || data < hojeISO()) return;
  const titular = lado === "permuta" ? p.solicitanteId : p.solicitadoId;
  const oque = ehDispensa(p) ? "Dispensa" : lado === "retorno" ? "Retorno de permuta" : "Permuta";
  await Promise.all(Array.from(new Set([p.solicitanteId, p.solicitadoId])).filter(Boolean).map((id) => enviarParaEfetivos([id], {
    title: `${oque} de ${dataBRCurta(data)}`,
    body: textoDaDecisao(p, lado, l.estado, data, id === titular),
    url: "/meu-mapa", tag: `pf-${p.id}-${lado}`,
  })));
}

export async function decisoesParaOSino(militarId: string): Promise<AvisoPermuta[]> {
  if (!militarId) return [];
  const hoje = hojeISO();
  const limite = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const out: AvisoPermuta[] = [];
  for (const p of await futuras(hoje, militarId)) {
    if (p.solicitanteId !== militarId && p.solicitadoId !== militarId) continue;
    const ver = (lado: "permuta" | "retorno", l: LadoPermuta | null, data: string, titularId: string) => {
      if (!l?.em || l.em < limite || data < hoje || !DECIDIDOS.includes(l.estado) || l.vistos?.includes(militarId)) return;
      out.push({ id: `pfd:${l.estado}:${p.id}:${lado}:${l.em}`, em: l.em, data, texto: textoDaDecisao(p, lado, l.estado, data, titularId === militarId) });
    };
    ver("permuta", p.ladoPermuta, p.dataPermuta, p.solicitanteId);
    ver("retorno", p.ladoRetorno, p.dataRetorno, p.solicitadoId);
  }
  return out;
}

export function marcarDecisaoVista(id: string, lado: "permuta" | "retorno", militarId: string): Promise<void> {
  return semAtropelar(() => marcarDecisaoVistaUma(id, lado, militarId));
}

async function marcarDecisaoVistaUma(id: string, lado: "permuta" | "retorno", militarId: string): Promise<void> {
  const p = await obter(id);
  if (!p || !militarId || (p.solicitanteId !== militarId && p.solicitadoId !== militarId)) return;
  const l = lado === "permuta" ? p.ladoPermuta : p.ladoRetorno;
  if (!l || l.vistos?.includes(militarId)) return;
  l.vistos = [...(l.vistos ?? []), militarId];
  await gravar(p);
}

/* Avisos que o escalante já viu e resolveu manter como está. */
export function dispensarAviso(id: string, lado: "permuta" | "retorno", qual: "afastado" | "retorno"): Promise<PermutaFormulario | null> {
  return semAtropelar(async () => {
    const p = await obter(id);
    const l = lado === "permuta" ? p?.ladoPermuta : p?.ladoRetorno;
    if (!p || !l) return null;
    if (qual === "afastado") l.cienteAfast = true;
    else p.avisos = (p.avisos ?? []).filter((d) => !d.startsWith(AVISO_RETORNO));
    await gravar(p);
    return p;
  });
}

/* "Não avisar mais" da permuta aprovada que o escalante tirou da folha de propósito. */
export function ignorarForaDaFolha(id: string, lado: "permuta" | "retorno"): Promise<PermutaFormulario | null> {
  return semAtropelar(() => ignorarForaDaFolhaUma(id, lado));
}

async function ignorarForaDaFolhaUma(id: string, lado: "permuta" | "retorno"): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  const l = lado === "permuta" ? p?.ladoPermuta : p?.ladoRetorno;
  if (!p || !l || l.estado !== "aprovada") return null;
  l.semAviso = true;
  await gravar(p);
  return p;
}

export async function contagem(): Promise<{ total: number; pendentes: number; conferir: number; ultimo: string | null }> {
  await garantir();
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT dados FROM permuta_formulario`);
  const lista = parse(rows);
  let pendentes = 0, conferir = 0, ultimo: string | null = null;
  for (const p of lista) {
    if (p.ladoPermuta?.estado === "pendente" || p.ladoRetorno?.estado === "pendente") {
      pendentes++;
      if (!p.solicitanteId || (!p.solicitadoId && !ehDispensa(p))) conferir++;
    }
    if (!ultimo || p.recebidoEm > ultimo) ultimo = p.recebidoEm;
  }
  return { total: lista.length, pendentes, conferir, ultimo };
}

/* ---------------- recebimento da planilha ---------------- */

function idDaLinha(l: { carimbo: string; solicitante: string; solicitado: string; dataPermuta: string; dataRetorno: string }): string {
  const base = [l.carimbo, normCab(l.solicitante), normCab(l.solicitado), l.dataPermuta, l.dataRetorno].join("|");
  return "pf_" + createHash("sha1").update(base).digest("hex").slice(0, 24);
}

function ladoNovo(data: string, hoje: string): LadoPermuta | null {
  if (!data) return null;
  // o que já passou entra como histórico: não aparece para aprovar
  return { estado: data < hoje ? "historico" : "pendente" };
}

export type ResultadoRecebimento = {
  novas: number; atualizadas: number; ignoradas: number; conferir: number;
  pdfs: { id: string; arquivo: string }[];   // PDFs que o script deve mandar agora
};

/* Ler o PDF só de quem ainda vai acontecer e ainda não foi lido. */
const PDFS_POR_ENVIO = 15;
/* "Sem acesso" (ou falha) não é para sempre: depois que a pasta dos PDFs é
   liberada para a conta do script, o SIGEP volta a pedir — no máximo a cada
   20 minutos por permuta, para não insistir à toa. */
const REPETIR_PDF_MS = 20 * 60 * 1000;
/* PDF pesado (acima de ~3 MB) é barrado antes de chegar aqui: o SIGEP nem fica
   sabendo, e pedir de novo a cada 5 minutos não resolve. Depois de 3 pedidos
   sem resposta (ou com falha), só tenta outra vez no dia seguinte. */
const DESCANSO_PDF_MS = 24 * 60 * 60 * 1000;
function precisaDoPdf(p: PermutaFormulario): boolean {
  const l = p.pdfLeitura;
  const ped = p.pdfPedidos;
  if (ped && ped.n >= PDF_TENTATIVAS && Date.now() - Date.parse(ped.em) < DESCANSO_PDF_MS) return false;
  if (l) {
    // lido antes da conferência das assinaturas, ou quando ela ainda deixava
    // escapar alguma (versão 3): lê uma vez de novo
    const v = l.versao ?? 0;
    const releitura = (l.estado === "lido" || l.estado === "sem_texto") && (v < 3 || (v === 3 && !l.assinaturas?.length))
      && Date.now() - Date.parse(l.tentadoEm || "1970-01-01") >= REPETIR_PDF_MS;
    if (!releitura) {
      if (l.estado !== "sem_acesso" && l.estado !== "erro") return false;
      if (Date.now() - Date.parse(l.em || "") < REPETIR_PDF_MS) return false;
    }
  }
  if (!idArquivoDrive(p.pdf)) return false;
  return p.ladoPermuta?.estado === "pendente" || p.ladoRetorno?.estado === "pendente";
}

/* O que o PDF diz das datas, comparado com o que está valendo agora. */
const DIV_DATA = ["data no PDF:", "retorno no PDF:", "o PDF é de substituição"];
function divergenciasDeData(p: PermutaFormulario): string[] {
  const l = p.pdfLeitura, out: string[] = [];
  if (l?.estado !== "lido") return out;
  if (l.dataPermuta && l.dataPermuta !== p.dataPermuta) out.push(`${DIV_DATA[0]} ${dataBRCurta(l.dataPermuta)}`);
  if (l.dataRetorno && p.dataRetorno && l.dataRetorno !== p.dataRetorno) out.push(`${DIV_DATA[1]} ${dataBRCurta(l.dataRetorno)}`);
  if (!l.dataRetorno && p.tipo === "substituicao" && p.dataRetorno) out.push(`${DIV_DATA[2]} (sem retorno)`);
  return out;
}

/* A DATA mudou na planilha. Ainda pendente: só troca. Já APROVADA (e o dia
   ainda não passou): volta para aprovação na data nova, lembrando a antiga,
   que pode continuar na folha. Se a planilha voltar atrás, a aprovação volta. */
function mudarDatas(p: PermutaFormulario, l: { dataPermuta: string; dataRetorno: string }, hoje: string): boolean {
  const trocar = (velha: string, nova: string, atual: LadoPermuta | null): LadoPermuta | null => {
    if (atual?.antes?.data === nova) { const { data: _d, ...resto } = atual.antes; return { estado: "aprovada", ...resto }; }
    const novo = ladoNovo(nova, hoje)!;
    const antes = atual?.antes ?? (atual?.estado === "aprovada" && velha >= hoje
      ? { data: velha, por: atual.por, em: atual.em, vistos: atual.vistos } : undefined);
    return antes ? { ...novo, antes } : novo;
  };
  let mudou = false;
  if (l.dataPermuta && l.dataPermuta !== p.dataPermuta) {
    p.ladoPermuta = trocar(p.dataPermuta, l.dataPermuta, p.ladoPermuta); p.dataPermuta = l.dataPermuta; mudou = true;
  }
  if (l.dataRetorno && l.dataRetorno !== p.dataRetorno) {
    p.ladoRetorno = trocar(p.dataRetorno, l.dataRetorno, p.ladoRetorno); p.dataRetorno = l.dataRetorno; mudou = true;
    if (p.retornoPlanilha !== "") p.retornoPlanilha = l.dataRetorno;
  }
  if (mudou) p.divergencias = [...(p.divergencias ?? []).filter((d) => !DIV_DATA.some((x) => d.startsWith(x))), ...divergenciasDeData(p)];
  return mudou;
}

/* O RETORNO foi apagado na planilha. Não some sozinho daqui (pode ter sido
   aprovado, ou apagado sem querer): fica o aviso para o escalante decidir.
   Retorno que só o PDF trouxe nunca esteve na planilha: não conta. */
function conferirRetorno(p: PermutaFormulario, naPlanilha: string, hoje: string): boolean {
  if (naPlanilha) {
    if (p.retornoPlanilha !== "") return false;
    delete p.retornoPlanilha;                                  // voltou para a planilha
    p.avisos = (p.avisos ?? []).filter((d) => !d.startsWith(AVISO_RETORNO));
    return true;
  }
  const vale = p.ladoRetorno?.estado === "pendente" || p.ladoRetorno?.estado === "aprovada";
  if (!p.dataRetorno || p.dataRetorno < hoje || !vale || p.retornoPlanilha === "") return false;
  const veioDela = p.retornoPlanilha || idDaLinha({
    carimbo: p.carimbo, solicitante: p.solicitanteTexto, solicitado: p.solicitadoTexto, dataPermuta: p.dataPermuta, dataRetorno: p.dataRetorno,
  }) === p.id;
  if (!veioDela) return false;
  p.retornoPlanilha = "";
  p.avisos = [...(p.avisos ?? []), `${AVISO_RETORNO} (era ${dataBRCurta(p.dataRetorno)})`];
  return true;
}

/* Só o carimbo com hora identifica uma resposta: as linhas antigas da FT têm
   todas o mesmo texto, "Solicitação da FT", sem data nem hora. */
const temHora = (carimbo: string) => /\d{1,2}:\d{2}:\d{2}/.test(carimbo || "");

/* PDF trocado na planilha (o certo, agora assinado): a leitura antiga não vale. */
function trocarPdf(p: PermutaFormulario, novo: string): boolean {
  if (p.pdf === novo) return false;
  const outro = idArquivoDrive(novo) && idArquivoDrive(novo) !== idArquivoDrive(p.pdf);
  p.pdf = novo;
  if (outro) delete p.pdfPedidos;
  if (outro && (p.ladoPermuta?.estado === "pendente" || p.ladoRetorno?.estado === "pendente")) { delete p.pdfLeitura; p.divergencias = []; }
  return true;
}

export function receberLinhas(aba: string, linhas: Record<string, unknown>[]): Promise<ResultadoRecebimento> {
  return semAtropelar(() => receberLinhasUma(aba, linhas));
}

/* "DISPENSA ARMA DE FOGO" não é nome de ninguém: não procura no cadastro. */
const solicitadoConferido = (texto: string, efetivo: Parameters<typeof militarConferido>[1]) =>
  textoDeDispensa(texto) ? { id: "", aviso: "", porBarra: false } : militarConferido(texto, efetivo);

async function receberLinhasUma(aba: string, linhas: Record<string, unknown>[]): Promise<ResultadoRecebimento> {
  await garantir();
  const res: ResultadoRecebimento = { novas: 0, atualizadas: 0, ignoradas: 0, conferir: 0, pdfs: [] };
  // true = pediu (e contou o pedido: falta gravar)
  const pedirPdf = (p: PermutaFormulario): boolean => {
    if (res.pdfs.length >= PDFS_POR_ENVIO || !precisaDoPdf(p) || res.pdfs.some((x) => x.id === p.id)) return false;
    res.pdfs.push({ id: p.id, arquivo: idArquivoDrive(p.pdf) });
    p.pdfPedidos = { n: ((p.pdfPedidos?.n ?? 0) % PDF_TENTATIVAS) + 1, em: new Date().toISOString() };
    return true;
  };
  const hoje = hojeISO();

  // lê as linhas válidas
  const lidas = linhas.map((o) => {
    const l = lerLinhaPlanilha(o);
    // dispensa: às vezes a data só vem na coluna do retorno — não há retorno, é o dia
    if (ehDispensa({ solicitadoTexto: l.solicitado }) && !l.dataPermuta) { l.dataPermuta = l.dataRetorno; l.dataRetorno = ""; }
    return { o, l };
  })
    .filter(({ l }) => {
      /* Os nomes podem vir em branco — o solicitado nas "Solicitação da FT",
         e às vezes os dois, quando a planilha só é completada depois. Com a
         data e o PDF assinado, a linha entra: os nomes saem do PDF. */
      const ok = !!(l.dataPermuta && (l.solicitante || idArquivoDrive(l.pdf)));
      if (!ok) res.ignoradas++;
      return ok;
    })
    .map(({ o, l }) => {
      const n = Number((o as any)?._linha);
      return { l, id: idDaLinha(l), linha: Number.isFinite(n) && n > 0 ? n : null };
    });
  if (!lidas.length) return res;

  const ids = lidas.map((x) => x.id);
  const existentes = new Map(parse(await prisma.$queryRawUnsafe(
    `SELECT dados FROM permuta_formulario WHERE id = ANY($1::text[])`, ids)).map((p) => [p.id, p]));

  // 1) as que já existem: só atualiza o que é da planilha (link, e-mail, linha)
  const mexidas = new Set<PermutaFormulario>();
  for (const x of lidas) {
    const p = existentes.get(x.id);
    if (!p) continue;
    const dataMudou = mudarDatas(p, x.l, hoje);   // a planilha voltou à data original
    const retornoMudou = conferirRetorno(p, x.l.dataRetorno, hoje);
    if (trocarPdf(p, x.l.pdf) || dataMudou || retornoMudou || p.email !== x.l.email || p.linha !== x.linha || p.aba !== aba) {
      p.email = x.l.email; p.linha = x.linha; p.aba = aba;
      if (!mexidas.has(p)) res.atualizadas++;
      mexidas.add(p);
    }
    if (pedirPdf(p)) mexidas.add(p);
  }
  await gravarVarios(Array.from(mexidas));

  // 2) as novas — o cadastro só é lido se houver alguma (a conferência de
  // rotina, sem nada novo, não pesa no banco)
  const novas = lidas.filter((x) => !existentes.has(x.id));
  const efetivo = novas.length
    ? await prisma.efetivo.findMany({ select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true } })
    : [];
  const conhecidas = novas.length
    ? parse(await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE aba = $1 AND (data_permuta >= $2 OR data_retorno >= $2 OR data_permuta = ANY($3::text[]))`,
        aba, hoje, novas.map((x) => x.l.dataPermuta)))
    : [];
  const presentes = new Set(ids);
  for (const x of novas) {
    /* MESMA RESPOSTA, editada na planilha: o carimbo do formulário ou o PDF é
       o mesmo, mas mudou um nome ou uma data. Atualiza a que já chegou (que
       pode até estar aprovada), em vez de criar outra. */
    const pdfX = idArquivoDrive(x.l.pdf);
    /* dispensa não tem carimbo nem PDF: é a mesma quando é do mesmo policial,
       com o mesmo nº de documento (só a data mudou) */
    const dispensaX = textoDeDispensa(x.l.solicitado);
    const docX = dispensaX ? documentoDaDispensa(x.l) : "";
    const mesmaDispensa = (a: PermutaFormulario) => !!docX && ehDispensa(a) && !presentes.has(a.id)
      && documentoDaDispensa(a) === docX && normCab(a.solicitanteTexto) === normCab(x.l.solicitante);
    const mesmaResposta = conhecidas.filter((a) => a.ladoPermuta?.estado !== "substituida"
      && (mesmaDispensa(a) || (!!pdfX && a.pdf === x.l.pdf) || (temHora(x.l.carimbo) && a.carimbo === x.l.carimbo && !presentes.has(a.id))));
    /* com outra data só vale se a versão antiga não está mais na planilha (duas
       linhas podem dividir o mesmo PDF) e se o dia dela ainda não passou */
    const deOutraData = mesmaResposta.filter((a) => !presentes.has(a.id) && a.dataPermuta >= hoje);
    const a = mesmaResposta.find((q) => q.dataPermuta === x.l.dataPermuta)
      ?? deOutraData.find((q) => q.linha === x.linha)
      ?? (deOutraData.length === 1 ? deOutraData[0] : undefined);
    if (a) {
      let mudou = false;
      const completar = (papel: "solicitante" | "solicitado", texto: string) => {
        const campoTxt = papel === "solicitante" ? "solicitanteTexto" : "solicitadoTexto";
        const campoId = papel === "solicitante" ? "solicitanteId" : "solicitadoId";
        if (!texto || (a as any)[campoTxt] === texto) return;
        const c = papel === "solicitado" ? solicitadoConferido(texto, efetivo) : militarConferido(texto, efetivo);
        const atual = String((a as any)[campoId] || "");
        const firme = a.manual?.[papel] || a.pdfLeitura?.estado === "lido"
          || a.ladoPermuta?.estado === "aprovada" || a.ladoRetorno?.estado === "aprovada";
        if (atual && c.id !== atual && firme) {
          // já conferido ou aprovado com outro policial: não troca sozinho, avisa
          const aviso = `${papel}: a planilha agora diz "${texto}"`;
          if (!a.avisos?.includes(aviso)) { a.avisos = [...(a.avisos ?? []), aviso]; mudou = true; }
          return;
        }
        (a as any)[campoTxt] = texto;
        mudou = true;
        if (c.id !== atual) {
          (a as any)[campoId] = c.id;
          a.avisos = [...(a.avisos ?? []).filter((d) => !d.startsWith(papel)), ...(c.aviso ? [`${papel}: ${c.aviso}`] : [])];
        }
      };
      completar("solicitante", x.l.solicitante);
      completar("solicitado", x.l.solicitado);
      if (mudarDatas(a, x.l, hoje)) mudou = true;
      // (se a versão com retorno continua em outra linha, esta não a desmente)
      if (!presentes.has(a.id) && conferirRetorno(a, x.l.dataRetorno, hoje)) mudou = true;
      if (trocarPdf(a, x.l.pdf)) mudou = true;
      if (a.linha !== x.linha) { a.linha = x.linha; mudou = true; }
      if (mudou) res.atualizadas++;
      if (pedirPdf(a) || mudou) await gravar(a);
      continue;
    }
    /* A linha foi EDITADA na planilha (mesma linha, conteúdo novo): a versão
       antiga, se ainda não foi decidida, sai da fila. */
    if (x.linha) {
      const antigas = parse(await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE aba = $1 AND linha = $2`,
        aba, x.linha));
      for (const a of antigas) {
        if (a.id === x.id) continue;
        // resposta nova do formulário empurrou a dispensa para baixo: não é edição dela
        if (pdfX && !dispensaX && ehDispensa(a)) continue;
        // outro PDF = outro pedido (a linha só mudou de lugar): não é edição
        if (idArquivoDrive(a.pdf) && idArquivoDrive(x.l.pdf) && idArquivoDrive(a.pdf) !== idArquivoDrive(x.l.pdf)
            && a.carimbo !== x.l.carimbo) continue;
        const intocada = (l: LadoPermuta | null) => !l || l.estado === "pendente" || l.estado === "historico";
        if (intocada(a.ladoPermuta) && intocada(a.ladoRetorno)) {
          if (a.ladoPermuta) a.ladoPermuta = { estado: "substituida" };
          if (a.ladoRetorno) a.ladoRetorno = { estado: "substituida" };
          a.linha = null;
          await gravar(a);
        }
      }
    }
    const p: PermutaFormulario = {
      id: x.id,
      recebidoEm: new Date().toISOString(),
      aba,
      linha: x.linha,
      carimbo: x.l.carimbo,
      pdf: x.l.pdf,
      email: x.l.email,
      dataPermuta: x.l.dataPermuta,
      dataRetorno: x.l.dataRetorno,
      solicitanteTexto: x.l.solicitante,
      solicitadoTexto: x.l.solicitado,
      solicitanteId: "",
      solicitadoId: "",
      servico: x.l.servico,
      motivo: x.l.motivo,
      ladoPermuta: ladoNovo(x.l.dataPermuta, hoje),
      ladoRetorno: ladoNovo(x.l.dataRetorno, hoje),
      ...(x.l.dataRetorno ? { retornoPlanilha: x.l.dataRetorno } : {}),
    };
    /* dupla conferência: nº/barra E nome de guerra do mesmo policial */
    const ste = militarConferido(x.l.solicitante, efetivo);
    const sdo = solicitadoConferido(x.l.solicitado, efetivo);
    p.solicitanteId = ste.id;
    p.solicitadoId = sdo.id;
    p.avisos = [
      ste.aviso && `solicitante: ${ste.aviso}`,
      sdo.aviso && `solicitado: ${sdo.aviso}`,
    ].filter(Boolean) as string[];
    if (!p.solicitanteId || (!p.solicitadoId && !ehDispensa(p))) res.conferir++;
    pedirPdf(p);
    await gravar(p);
    res.novas++;
  }
  return res;
}

/* ---------------- decisões da tela da escala ---------------- */

export function decidirLado(
  id: string, lado: "permuta" | "retorno", estado: EstadoLado, por: string, cienteAfast = false,
): Promise<PermutaFormulario | null> {
  return semAtropelar(() => decidirLadoUma(id, lado, estado, por, cienteAfast));
}

async function decidirLadoUma(
  id: string, lado: "permuta" | "retorno", estado: EstadoLado, por: string, cienteAfast: boolean,
): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const alvo = lado === "permuta" ? p.ladoPermuta : p.ladoRetorno;
  if (!alvo) return null;
  const novo: LadoPermuta = estado === "pendente"
    ? { estado: "pendente" }
    : { estado, por, em: new Date().toISOString(), ...(estado === "aprovada" && cienteAfast ? { cienteAfast: true } : {}) };
  // aprovou na data nova: a antiga já foi tirada da folha pela tela
  if (alvo.antes && estado !== "aprovada") novo.antes = alvo.antes;
  if (lado === "permuta") p.ladoPermuta = novo; else p.ladoRetorno = novo;
  await gravar(p);
  return p;
}

export function identificar(
  id: string, papel: "solicitante" | "solicitado", efetivoId: string,
): Promise<PermutaFormulario | null> {
  return semAtropelar(() => identificarUma(id, papel, efetivoId));
}

async function identificarUma(
  id: string, papel: "solicitante" | "solicitado", efetivoId: string,
): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const ok = await prisma.efetivo.findUnique({ where: { id: efetivoId }, select: { id: true } });
  if (!ok) return null;
  if (papel === "solicitante") p.solicitanteId = efetivoId; else p.solicitadoId = efetivoId;
  p.manual = { ...(p.manual ?? {}), [papel]: true };
  // escolhido à mão: os avisos antigos sobre esse policial já não valem
  p.divergencias = (p.divergencias ?? []).filter((d) => !d.startsWith(papel));
  p.avisos = (p.avisos ?? []).filter((d) => !d.startsWith(papel));
  await gravar(p);
  return p;
}

/* ---------------- leitura do PDF da solicitação ---------------- */

/* Junta o que o PDF diz com o que veio da planilha. O PDF COMPLETA o que a
   planilha não trouxe (solicitado em branco, nome não reconhecido, retorno)
   e APONTA o que diz diferente — não troca sozinho o que já estava certo. */
export function aplicarLeituraPdf(
  id: string, leitura: LeituraSolicitacao | null, estado: LeituraPdfPermuta["estado"], porImagem = false,
  assinaturas?: AssinaturaPdf[], marcaVisual = false,
): Promise<PermutaFormulario | null> {
  return semAtropelar(() => aplicarLeituraPdfUma(id, leitura, estado, porImagem, assinaturas, marcaVisual));
}

async function aplicarLeituraPdfUma(
  id: string, leitura: LeituraSolicitacao | null, estado: LeituraPdfPermuta["estado"], porImagem = false,
  assinaturas?: AssinaturaPdf[], marcaVisual = false,
): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const agora = new Date().toISOString();
  // era só uma releitura e o arquivo não veio: fica o que já se sabia
  if ((estado === "sem_acesso" || estado === "erro") && p.pdfLeitura?.estado === "lido") {
    p.pdfLeitura.tentadoEm = agora;
    await gravar(p);
    return p;
  }
  const reg: LeituraPdfPermuta = { em: agora, estado, porImagem, versao: 4, ...(assinaturas ? { assinaturas, marcaVisual } : {}) };
  // numa releitura, a correção feita pelo PDF já está aplicada: o aviso dela continua
  const div: string[] = (p.divergencias ?? []).filter((d) => d.includes("corrigido pelo PDF"));
  if (leitura && estado === "lido") {
    const efetivo = await prisma.efetivo.findMany({
      select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true },
    });
    const cSte = militarConferido(leitura.solicitante, efetivo);
    const cSdo = militarConferido(leitura.solicitado, efetivo);
    if (cSte.aviso) div.push(`solicitante no PDF: ${cSte.aviso}`);
    if (cSdo.aviso) div.push(`solicitado no PDF: ${cSdo.aviso}`);
    Object.assign(reg, {
      solicitanteTexto: leitura.solicitante, solicitadoTexto: leitura.solicitado,
      dataPermuta: leitura.dataPermuta, dataRetorno: leitura.dataRetorno,
    });
    if (leitura.tipo !== "desconhecido") p.tipo = leitura.tipo;
    if (!p.motivo && leitura.motivo) p.motivo = leitura.motivo;

    /* O PDF ASSINADO prevalece quando o nº/barra E o nome dele apontam para
       o mesmo policial — é a prova mais forte que existe. A planilha (só o
       nome, às vezes digitado errado) cede, e fica o aviso do que ela dizia.
       Quem o escalante escolheu à mão ("quem é?" / ✎) não é trocado. */
    const usarPdf = (papel: "solicitante" | "solicitado", c: { id: string; porBarra: boolean }, textoPdf: string) => {
      const campoId = papel === "solicitante" ? "solicitanteId" : "solicitadoId";
      const campoTxt = papel === "solicitante" ? "solicitanteTexto" : "solicitadoTexto";
      const atual = String((p as any)[campoId] || "");
      if (!c.id) {
        if (!atual && !(p as any)[campoTxt] && textoPdf) (p as any)[campoTxt] = textoPdf; // ao menos o nome aparece
        return;
      }
      if (!atual) { (p as any)[campoId] = c.id; if (!(p as any)[campoTxt]) (p as any)[campoTxt] = textoPdf; return; }
      if (atual === c.id) return;
      if (c.porBarra && !p.manual?.[papel]) {
        div.push(`${papel} corrigido pelo PDF assinado (${textoPdf}) — a planilha dizia "${(p as any)[campoTxt] || "outro"}"`);
        (p as any)[campoId] = c.id;
        (p as any)[campoTxt] = textoPdf;
      } else {
        div.push(`${papel} no PDF: ${textoPdf}`);
      }
    };
    usarPdf("solicitante", cSte, leitura.solicitante);
    usarPdf("solicitado", cSdo, leitura.solicitado);

    if (leitura.dataRetorno && !p.dataRetorno) { p.dataRetorno = leitura.dataRetorno; p.ladoRetorno = ladoNovo(leitura.dataRetorno, hojeISO()); }
  }
  p.pdfLeitura = reg;
  if (estado !== "erro") delete p.pdfPedidos;
  p.divergencias = [...div, ...divergenciasDeData(p)];
  await gravar(p);
  return p;
}

