import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/datas";
import { militarConferido } from "@/lib/escalaTextoMilitar";
import {
  EstadoLado, LadoFuturo, LadoPermuta, LeituraPdfPermuta, PermutaFormulario, dataBRCurta, ehDispensa, idArquivoDrive, lerLinhaPlanilha, normCab,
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
      try { p = JSON.parse(row.dados); } catch { continue; }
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

function parse(rows: any[]): PermutaFormulario[] {
  const out: PermutaFormulario[] = [];
  for (const r of rows) { try { out.push(JSON.parse(r.dados)); } catch { /* ignora */ } }
  return out;
}

async function gravar(p: PermutaFormulario): Promise<void> {
  await prisma.$executeRawUnsafe(
    `INSERT INTO permuta_formulario (id, recebido_em, data_permuta, data_retorno, aba, linha, dados)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (id) DO UPDATE SET data_permuta=$3, data_retorno=$4, aba=$5, linha=$6, dados=$7`,
    p.id, p.recebidoEm, p.dataPermuta, p.dataRetorno, p.aba || "", p.linha, JSON.stringify(p));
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
        `SELECT dados FROM permuta_formulario WHERE data_permuta >= $1 OR data_retorno >= $1`, aPartirDe);
  return parse(rows);
}

/* Os lados de hoje em diante, pendentes ou aprovados: a tela usa para o atalho
   dos dias com pendência, para conferir se as aprovadas estão mesmo na folha
   e para avisar de serviço em dias seguidos. */
export async function ladosFuturos(aPartirDe: string): Promise<LadoFuturo[]> {
  const out: LadoFuturo[] = [];
  for (const p of await futuras(aPartirDe)) {
    const dispensa = ehDispensa(p);
    const por = (lado: "permuta" | "retorno", l: LadoPermuta | null, data: string, titularId: string, substitutoId: string) => {
      if (!l || data < aPartirDe || (l.estado !== "pendente" && l.estado !== "aprovada")) return;
      out.push({ id: p.id, lado, estado: l.estado, data, titularId, substitutoId, dispensa, semAviso: !!l.semAviso });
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
  for (const p of await futuras(hoje)) {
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
export async function decisoesParaOSino(militarId: string): Promise<AvisoPermuta[]> {
  if (!militarId) return [];
  const hoje = hojeISO();
  const limite = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const out: AvisoPermuta[] = [];
  for (const p of await futuras(hoje, militarId)) {
    if (p.solicitanteId !== militarId && p.solicitadoId !== militarId) continue;
    const ver = (lado: "permuta" | "retorno", l: LadoPermuta | null, data: string, titularId: string) => {
      if (!l?.em || l.em < limite || data < hoje || !DECIDIDOS.includes(l.estado) || l.vistos?.includes(militarId)) return;
      const dia = dataBRCurta(data);
      const disp = ehDispensa(p);
      const que = disp ? `Sua dispensa do dia ${dia}` : lado === "retorno" ? `O retorno da sua permuta, dia ${dia},` : `Sua permuta do dia ${dia}`;
      const fim = l.estado !== "aprovada" ? "" : disp || titularId === militarId ? " Você está fora do serviço nesse dia." : " Você tira o serviço nesse dia.";
      const res = l.estado === "aprovada" ? "foi APROVAD" : l.estado === "recusada" ? "foi RECUSAD" : "foi CANCELAD";
      out.push({
        id: `pfd:${l.estado}:${p.id}:${lado}:${l.em}`, em: l.em, data,
        texto: `${que} ${res}${lado === "retorno" && !disp ? "O" : "A"}.${fim}${l.estado === "aprovada" ? "" : " Procure o P/1."}`,
      });
    };
    ver("permuta", p.ladoPermuta, p.dataPermuta, p.solicitanteId);
    ver("retorno", p.ladoRetorno, p.dataRetorno, p.solicitadoId);
  }
  return out;
}

export async function marcarDecisaoVista(id: string, lado: "permuta" | "retorno", militarId: string): Promise<void> {
  const p = await obter(id);
  if (!p || !militarId || (p.solicitanteId !== militarId && p.solicitadoId !== militarId)) return;
  const l = lado === "permuta" ? p.ladoPermuta : p.ladoRetorno;
  if (!l || l.vistos?.includes(militarId)) return;
  l.vistos = [...(l.vistos ?? []), militarId];
  await gravar(p);
}

/* "Não avisar mais" da permuta aprovada que o escalante tirou da folha de propósito. */
export async function ignorarForaDaFolha(id: string, lado: "permuta" | "retorno"): Promise<PermutaFormulario | null> {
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
function precisaDoPdf(p: PermutaFormulario): boolean {
  const l = p.pdfLeitura;
  if (l) {
    // lida antes de o PDF prevalecer, com divergência: lê uma vez de novo
    const releitura = l.estado === "lido" && !l.versao && (p.divergencias?.length ?? 0) > 0;
    if (!releitura) {
      if (l.estado !== "sem_acesso" && l.estado !== "erro") return false;
      if (Date.now() - Date.parse(l.em || "") < REPETIR_PDF_MS) return false;
    }
  }
  if (!idArquivoDrive(p.pdf)) return false;
  return p.ladoPermuta?.estado === "pendente" || p.ladoRetorno?.estado === "pendente";
}

export async function receberLinhas(aba: string, linhas: Record<string, unknown>[]): Promise<ResultadoRecebimento> {
  await garantir();
  const res: ResultadoRecebimento = { novas: 0, atualizadas: 0, ignoradas: 0, conferir: 0, pdfs: [] };
  const pedirPdf = (p: PermutaFormulario) => {
    if (res.pdfs.length < PDFS_POR_ENVIO && precisaDoPdf(p) && !res.pdfs.some((x) => x.id === p.id))
      res.pdfs.push({ id: p.id, arquivo: idArquivoDrive(p.pdf) });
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
  for (const x of lidas) {
    const p = existentes.get(x.id);
    if (!p) continue;
    pedirPdf(p);
    if (p.pdf !== x.l.pdf || p.email !== x.l.email || p.linha !== x.linha || p.aba !== aba) {
      p.pdf = x.l.pdf; p.email = x.l.email; p.linha = x.linha; p.aba = aba;
      await gravar(p);
      res.atualizadas++;
    }
  }

  // 2) as novas — o cadastro só é lido se houver alguma (a conferência de
  // rotina, sem nada novo, não pesa no banco)
  const novas = lidas.filter((x) => !existentes.has(x.id));
  const efetivo = novas.length
    ? await prisma.efetivo.findMany({ select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true } })
    : [];
  for (const x of novas) {
    /* MESMO PEDIDO, nomes digitados depois: mesma linha, mesmo PDF e mesma
       data — completa a permuta que já chegou (que pode até já ter sido
       aprovada), em vez de criar outra. */
    if (x.linha && idArquivoDrive(x.l.pdf)) {
      const mesmas = parse(await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE aba = $1 AND data_permuta = $2`, aba, x.l.dataPermuta))
        .filter((a) => a.pdf === x.l.pdf && a.ladoPermuta?.estado !== "substituida");
      if (mesmas.length) {
        const a = mesmas[0];
        let mudou = false;
        const completar = (papel: "solicitante" | "solicitado", texto: string) => {
          const campoTxt = papel === "solicitante" ? "solicitanteTexto" : "solicitadoTexto";
          const campoId = papel === "solicitante" ? "solicitanteId" : "solicitadoId";
          if (!texto || (a as any)[campoTxt] === texto) return;
          (a as any)[campoTxt] = texto;
          mudou = true;
          if (!(a as any)[campoId]) {
            const c = militarConferido(texto, efetivo);
            (a as any)[campoId] = c.id;
            if (c.aviso) a.avisos = [...(a.avisos ?? []), `${papel}: ${c.aviso}`];
          }
        };
        completar("solicitante", x.l.solicitante);
        completar("solicitado", x.l.solicitado);
        if (x.l.dataRetorno && !a.dataRetorno) { a.dataRetorno = x.l.dataRetorno; a.ladoRetorno = ladoNovo(x.l.dataRetorno, hoje); mudou = true; }
        if (a.linha !== x.linha) { a.linha = x.linha; mudou = true; }
        if (mudou) { await gravar(a); res.atualizadas++; }
        pedirPdf(a);
        continue;
      }
    }
    /* A linha foi EDITADA na planilha (mesma linha, conteúdo novo): a versão
       antiga, se ainda não foi decidida, sai da fila. */
    if (x.linha) {
      const antigas = parse(await prisma.$queryRawUnsafe(
        `SELECT dados FROM permuta_formulario WHERE aba = $1 AND linha = $2`,
        aba, x.linha));
      for (const a of antigas) {
        if (a.id === x.id) continue;
        // outro PDF = outro pedido (a linha só mudou de lugar): não é edição
        if (idArquivoDrive(a.pdf) && idArquivoDrive(x.l.pdf) && idArquivoDrive(a.pdf) !== idArquivoDrive(x.l.pdf)) continue;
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
    };
    /* dupla conferência: nº/barra E nome de guerra do mesmo policial */
    const ste = militarConferido(x.l.solicitante, efetivo);
    const sdo = militarConferido(x.l.solicitado, efetivo);
    p.solicitanteId = ste.id;
    p.solicitadoId = sdo.id;
    p.avisos = [
      ste.aviso && `solicitante: ${ste.aviso}`,
      sdo.aviso && `solicitado: ${sdo.aviso}`,
    ].filter(Boolean) as string[];
    if (!p.solicitanteId || (!p.solicitadoId && !ehDispensa(p))) res.conferir++;
    await gravar(p);
    res.novas++;
    pedirPdf(p);
  }
  return res;
}

/* ---------------- decisões da tela da escala ---------------- */

export async function decidirLado(
  id: string, lado: "permuta" | "retorno", estado: EstadoLado, por: string,
): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const alvo = lado === "permuta" ? p.ladoPermuta : p.ladoRetorno;
  if (!alvo) return null;
  const novo: LadoPermuta = estado === "pendente"
    ? { estado: "pendente" }
    : { estado, por, em: new Date().toISOString() };
  if (lado === "permuta") p.ladoPermuta = novo; else p.ladoRetorno = novo;
  await gravar(p);
  return p;
}

export async function identificar(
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
export async function aplicarLeituraPdf(
  id: string, leitura: LeituraSolicitacao | null, estado: LeituraPdfPermuta["estado"], porImagem = false,
): Promise<PermutaFormulario | null> {
  const p = await obter(id);
  if (!p) return null;
  const reg: LeituraPdfPermuta = { em: new Date().toISOString(), estado, porImagem, versao: 2 };
  const div: string[] = [];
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

    if (leitura.dataPermuta && leitura.dataPermuta !== p.dataPermuta) div.push(`data no PDF: ${dataBRCurta(leitura.dataPermuta)}`);
    if (leitura.dataRetorno) {
      if (!p.dataRetorno) { p.dataRetorno = leitura.dataRetorno; p.ladoRetorno = ladoNovo(leitura.dataRetorno, hojeISO()); }
      else if (leitura.dataRetorno !== p.dataRetorno) div.push(`retorno no PDF: ${dataBRCurta(leitura.dataRetorno)}`);
    } else if (leitura.tipo === "substituicao" && p.dataRetorno) {
      div.push("o PDF é de substituição (sem retorno)");
    }
  }
  p.pdfLeitura = reg;
  p.divergencias = div;
  await gravar(p);
  return p;
}

