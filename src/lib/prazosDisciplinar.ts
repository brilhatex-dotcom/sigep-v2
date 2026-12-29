import { prisma } from "@/lib/prisma";
import { acharMilitar, candidatos } from "@/lib/autosAcesso";
import { listarAbertos, type Registro } from "@/lib/disciplinarDb";
import { ENCARGOS_DISCIPLINAR, temAcessoDisciplinar } from "@/lib/disciplinarAcesso";
import { lerEncargos, podeVerP1 } from "@/lib/encargos";
import { enviarParaAdmins, enviarParaEfetivos, type Notificacao as Push } from "@/lib/push";
import { type LinhaSituacao } from "@/lib/pecas";
import { avisoDePrazo, type AvisoPrazo } from "@/lib/pecas/prazo";

/* =========================================================================
   AVISO DE PRAZO DO DISCIPLINAR — no sino e no celular

   Quem recebe: a P/1 (Chefe e Auxiliares) e, no procedimento dele, quem apura
   e o escrivão. No FATD, só a P/1.

   · Vencido há mais de 30 dias é quase sempre procedimento que terminou e
     ninguém marcou como Concluído: não avisa ninguém. Sem data de prazo,
     também não. Os dois continuam no Controle.
   · O sino pergunta de todo mundo a cada minuto, então a lista (poucos
     procedimentos abertos) fica 1 min na memória e serve a todos.
   · Celular: uma conferência por dia, a partir das 7h, na primeira vez que
     alguém usa o SIGEP. Só sai aviso quando a situação MUDA (ver "marco" em
     pecas/prazo). Sem nomes no texto: ele aparece na tela bloqueada.
   ========================================================================= */

const ANTIGO = 30;
type Item = { reg: Registro; linhas: LinhaSituacao[]; pessoas: string[] };
let guardado: { em: number; itens: Promise<Item[]> } | null = null;

async function ler(): Promise<Item[]> {
  const regs = await listarAbertos().catch(() => [] as Registro[]); // a tabela nasce no primeiro procedimento
  if (!regs.length) return [];
  const pecas = await prisma.$queryRawUnsafe<any[]>(
    `SELECT procedimento, peca, status, arquivo_id, texto <> '' AS tem FROM disciplinar_peca WHERE procedimento = ANY($1::text[])`, regs.map((r) => r.id)).catch(() => []);
  const comGente = regs.filter((r) => r.tipo !== "fatd");
  const militares = await candidatos(comGente.flatMap((r) => [r.encarregado, r.escrivao]));
  return regs.map((reg) => ({
    reg,
    linhas: pecas.filter((p) => p.procedimento === reg.id).map((p) => ({ peca: p.peca, status: p.status, temTexto: !!p.tem, arquivoId: p.arquivo_id })),
    pessoas: reg.tipo === "fatd" ? [] : [reg.encarregado, reg.escrivao].map((t) => acharMilitar(t, militares)?.id || "").filter(Boolean),
  }));
}
function abertos(): Promise<Item[]> {
  if (!guardado || Date.now() - guardado.em > 60_000)
    guardado = { em: Date.now(), itens: ler().catch((e) => { guardado = null; console.error("[prazos]", e); return []; }) };
  return guardado.itens;
}

export const hojeEm = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(d);

type Avisado = Item & { aviso: AvisoPrazo };
function comAviso(itens: Item[], hoje: string): Avisado[] {
  const out: Avisado[] = [];
  for (const i of itens) {
    const aviso = avisoDePrazo(i.reg, i.linhas, hoje);
    if (aviso && aviso.faltam >= -ANTIGO) out.push({ ...i, aviso });
  }
  return out.sort((a, b) => a.aviso.faltam - b.aviso.faltam);
}

export type AvisoSino = { id: string; texto: string; em: string; href: string };

export async function prazosParaOSino(efetivoId: string, perfil: string): Promise<AvisoSino[]> {
  const itens = await abertos();
  if (!itens.length) return [];
  const hoje = hojeEm(), em = `${hoje}T10:00:00.000Z`; // 7h da manhã aqui
  const p1 = (await podeVerP1(efetivoId || null, perfil.toLowerCase() === "admin")) && (await temAcessoDisciplinar({ refEfetivo: efetivoId, perfil }));
  const atuais = comAviso(itens, hoje);
  return atuais.filter((x) => p1 || (!!efetivoId && x.pessoas.includes(efetivoId)))
    .map((x) => ({ id: `disc:${x.reg.id}:${x.aviso.marco}`, texto: x.aviso.texto, em, href: `/disciplinar/autos/${x.reg.id}` }));
}

/* ---------------- celular ---------------- */

const CHAVE_DIA = "sinal_disciplinar_dia", CHAVE_MARCOS = "sinal_disciplinar_marcos";
let conferidoEm = "";

/* $queryRaw de propósito: gravar isto não é mudança que alguma tela mostre. */
const gravar = (chave: string, valor: string, so = "") => prisma.$queryRawUnsafe<any[]>(
  `INSERT INTO config ("Chave", "Valor", "Descricao") VALUES ($1, $2, 'Aviso de prazo do Disciplinar')
   ON CONFLICT ("Chave") DO UPDATE SET "Valor" = EXCLUDED."Valor" ${so} RETURNING "Chave"`, chave, valor);

export async function avisarPrazosNoCelular(agora = new Date()): Promise<void> {
  const hoje = hojeEm(agora);
  if (conferidoEm === hoje) return;
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Fortaleza", hour: "2-digit", hour12: false }).format(agora));
  if (hora < 7 || hora > 21) return;
  conferidoEm = hoje;
  try {
    // só um servidor por dia passa daqui
    if (!(await gravar(CHAVE_DIA, hoje, `WHERE config."Valor" IS DISTINCT FROM EXCLUDED."Valor"`)).length) return;
    const atuais = comAviso(await ler(), hoje);
    const antes: Record<string, string> = JSON.parse((await prisma.config.findUnique({ where: { chave: CHAVE_MARCOS } }))?.valor || "{}");
    const novos = atuais.filter((x) => antes[x.reg.id] !== x.aviso.marco);

    const mapa = await lerEncargos();
    const p1 = Object.keys(mapa).filter((id) => mapa[id] === "chefe_p1" || mapa[id] === "aux_p1");
    if (novos.length) {
      const n: Push = {
        title: "⏱ Prazo no Disciplinar", tag: "disc-prazo",
        body: novos.length === 1 ? novos[0].aviso.texto : `${novos.length} procedimentos pedem atenção. ${novos[0].aviso.texto}`,
        url: novos.length === 1 ? `/disciplinar/autos/${novos[0].reg.id}` : "/disciplinar/controle",
      };
      // sem nenhum encargo do Disciplinar configurado, quem entra é o admin (disciplinarAcesso)
      const envios: Promise<unknown>[] = [p1.length ? enviarParaEfetivos(p1, n)
        : Object.values(mapa).some((e) => ENCARGOS_DISCIPLINAR.includes(e)) ? Promise.resolve() : enviarParaAdmins(n)];
      for (const x of novos) envios.push(enviarParaEfetivos(x.pessoas.filter((id) => !p1.includes(id)),
        { title: "⏱ Prazo do seu procedimento", body: x.aviso.texto, url: `/disciplinar/autos/${x.reg.id}`, tag: `disc-${x.reg.id}` }));
      await Promise.all(envios);
    }
    await gravar(CHAVE_MARCOS, JSON.stringify(Object.fromEntries(atuais.map((x) => [x.reg.id, x.aviso.marco]))));
  } catch (e) { console.error("[prazos] celular", e); }
}
