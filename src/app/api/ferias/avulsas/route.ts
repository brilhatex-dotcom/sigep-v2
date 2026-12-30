import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";
import { anoDaAvulsa, numeracaoDoAno, type AvulsaBruta } from "@/lib/numeracaoMemorandos";
import { isoBR, periodosDaAvulsa } from "@/lib/feriasAtrasadas";
import { motivosSustacao, motivoDe } from "@/lib/feriasSustacao";
import { paraData } from "@/lib/datas";
import { CHAVE_ADIADAS } from "@/lib/feriasAdiadas";

export const dynamic = "force-dynamic";

/* /api/ferias/avulsas
   Ferias em DATAS SOLTAS (individual), fora do plano por equipes. Salvo na
   tabela Config (chave "ferias_avulsas"). Conta como "Férias" na situacao.
   ATRASADAS (lib/feriasAtrasadas): o POST com `atrasada` inclui, com motivo,
   as férias devidas de quem JÁ está numa equipe do ano, junto com outra equipe.
   GET ?ano=2026 -> { avulsas }     POST -> cria (admin)     DELETE ?id -> remove */
const CHAVE = "ferias_avulsas";

type Avulsa = AvulsaBruta;

function ehAdmin(perfil?: string | null): boolean {
  return (perfil || "").toLowerCase() === "admin";
}
function ler(v?: string | null): Avulsa[] {
  try { const a = v ? JSON.parse(v) : []; return Array.isArray(a) ? a : []; } catch { return []; }
}
async function salvar(lista: Avulsa[]) {
  await prisma.config.upsert({
    where: { chave: CHAVE },
    update: { valor: JSON.stringify(lista) },
    create: { chave: CHAVE, valor: JSON.stringify(lista), descricao: "Ferias em datas soltas (individual)" },
  });
}

async function lerAdiados(): Promise<any[]> {
  return ler((await prisma.config.findUnique({ where: { chave: CHAVE_ADIADAS } }))?.valor) as any[];
}
async function salvarAdiados(lista: any[]) {
  await prisma.config.upsert({
    where: { chave: CHAVE_ADIADAS },
    update: { valor: JSON.stringify(lista) },
    create: { chave: CHAVE_ADIADAS, valor: JSON.stringify(lista), descricao: "Militares que postergaram/nao vao gozar ferias agora (controle)" },
  });
}

/* Texto = por que não dá para incluir. */
async function incluirAtrasada(b: any, idPmma: string, inicio: string, fim: string, lista: Avulsa[]): Promise<string | true> {
  const reISO = /^\d{4}-\d{2}-\d{2}$/;
  const motivo = String(b?.obs || "").trim(), equipe = String(b?.equipe || "").trim();
  const anoPlano = String(b?.anoPlano || "").trim(), exercicio = String(b?.exercicio || "").trim();
  if (!motivo) return "Escreva o motivo.";
  if (!/^20\d{2}$/.test(exercicio) || exercicio >= anoPlano) return `Informe de que plano eram as férias atrasadas (antes de ${anoPlano}).`;
  if (inicio.slice(0, 4) !== anoPlano) return `As férias precisam começar em ${anoPlano}, o ano deste plano.`;
  let periodo2: Avulsa["periodo2"];
  if (b?.inicio2 || b?.fim2) {
    const i2 = String(b.inicio2 || ""), f2 = String(b.fim2 || "");
    if (!reISO.test(i2) || !reISO.test(f2) || f2 < i2 || i2 <= fim) return "Confira as datas do 2º período.";
    periodo2 = { inicio: i2, fim: f2, motivo: motivoDe(await motivosSustacao(), anoPlano, equipe) };
  }
  const [alvo, membros] = await Promise.all([
    prisma.equipeFerias.findFirst({ where: { numeroEquipe: equipe, anoGozo: anoPlano } }),
    prisma.membroFerias.findMany({ where: { idPmma } }),
  ]);
  if (!alvo) return `A equipe ${equipe} não existe no plano de ${anoPlano}.`;
  if (membros.some((m) => m.anoGozo === anoPlano && m.numeroEquipe === equipe)) return "Este militar já está nesta equipe.";

  // não pode cair em cima de outras férias dele
  const novos = periodosDaAvulsa({ inicio, fim, periodo2 });
  const cruza = (i: string, f: string) => novos.some((p) => p.inicio <= f && i <= p.fim);
  const iso = (v: string | null) => { const d = paraData(v); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : ""; };
  const equipes = membros.length ? await prisma.equipeFerias.findMany({ where: { OR: membros.map((m) => ({ numeroEquipe: m.numeroEquipe, anoGozo: m.anoGozo })) } }) : [];
  for (const e of equipes)
    for (const [i, f] of [[iso(e.periodo1Inicio), iso(e.periodo1Fim)], [iso(e.periodo2Inicio), iso(e.periodo2Fim)]])
      if (i && f && cruza(i, f)) return `As datas batem com as férias da equipe ${e.numeroEquipe}/${e.anoGozo} (${isoBR(i)} a ${isoBR(f)}). Escolha outras datas.`;
  for (const a of lista) {
    if (a.idPmma !== idPmma) continue;
    if (a.atrasada && a.exercicio === exercicio && a.anoPlano === anoPlano) return `As férias atrasadas do plano de ${exercicio} deste militar já estão lançadas na equipe ${a.equipe}.`;
    for (const p of periodosDaAvulsa(a)) if (cruza(p.inicio, p.fim)) return `As datas batem com outras férias dele (${isoBR(p.inicio)} a ${isoBR(p.fim)}).`;
  }

  /* Estava marcado "Adiado" por estas férias? Agora elas têm data: a marca sai
     da lista de vencidas e fica guardada aqui, para voltar se for cancelado. */
  const adiados = await lerAdiados();
  const adiado = adiados.find((p) => String(p?.idPmma) === idPmma && (!p.exercicio || String(p.exercicio) === exercicio));
  lista.push({
    id: crypto.randomUUID(), idPmma, nome: String(b?.nome || "").trim(), inicio, fim, obs: motivo,
    criadoEm: new Date().toISOString().slice(0, 10), atrasada: true, anoPlano, equipe, exercicio,
    ...(periodo2 ? { periodo2 } : {}), ...(adiado ? { adiado } : {}),
  });
  await salvar(lista);
  if (adiado) await salvarAdiados(adiados.filter((p) => p !== adiado));
  return true;
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const ano = new URL(req.url).searchParams.get("ano") || "";
  const lista = ler((await prisma.config.findUnique({ where: { chave: CHAVE } }))?.valor);
  let saida = lista;
  if (ano) saida = saida.filter((a) => (a.inicio || "").slice(0, 4) === ano || (a.fim || "").slice(0, 4) === ano);
  saida = [...saida].sort((a, b) => (a.inicio || "").localeCompare(b.inicio || ""));

  // O numero do memorando e derivado da fila do plano do ano a que a avulsa
  // pertence (ano de inicio das ferias) — nao fica gravado. Uma avulsa que
  // atravessa o reveillon aparece nas duas listagens, mas sai sempre com o
  // numero e o ano do plano em que foi numerada.
  const numeros: Record<string, number> = {};
  for (const anoPlano of new Set(saida.map(anoDaAvulsa).filter(Boolean))) {
    Object.assign(numeros, (await numeracaoDoAno(anoPlano)).avulsas);
  }

  // o motivo das atrasadas é assunto da seção: só o admin recebe
  const admin = ehAdmin((session.user as any).perfil);
  return NextResponse.json({ avulsas: saida.map(({ adiado: _a, ...a }) => ({ ...a, ...(a.atrasada && !admin ? { obs: "" } : {}), numero: numeros[a.id] })) });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (!ehAdmin((session.user as any).perfil)) return NextResponse.json({ error: "Apenas o admin" }, { status: 403 });
  try {
    const b = await req.json();
    const idPmma = String(b?.idPmma || "").trim();
    const inicio = String(b?.inicio || "").trim();
    const fim = String(b?.fim || "").trim();
    const reISO = /^\d{4}-\d{2}-\d{2}$/;
    if (!idPmma || !reISO.test(inicio) || !reISO.test(fim)) {
      return NextResponse.json({ error: "Informe o militar e as datas (início e fim)." }, { status: 400 });
    }
    if (fim < inicio) return NextResponse.json({ error: "A data final deve ser após a inicial." }, { status: 400 });
    const lista = ler((await prisma.config.findUnique({ where: { chave: CHAVE } }))?.valor);
    if (b?.atrasada === true) {
      const r = await incluirAtrasada(b, idPmma, inicio, fim, lista);
      return typeof r === "string" ? NextResponse.json({ error: r }, { status: 409 }) : NextResponse.json({ ok: true });
    }
    // `criadoEm` ancora a avulsa na fila: ela entra logo depois da equipe que
    // estava de ferias nesta data. Gravado uma vez, no cadastro.
    const criadoEm = new Date().toISOString().slice(0, 10);
    lista.push({ id: crypto.randomUUID(), idPmma, nome: String(b?.nome || "").trim(), inicio, fim, obs: String(b?.obs || "").trim(), criadoEm });
    await salvar(lista);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/ferias/avulsas]", err);
    return NextResponse.json({ error: "Falha ao salvar" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (!ehAdmin((session.user as any).perfil)) return NextResponse.json({ error: "Apenas o admin" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id obrigatorio" }, { status: 400 });
  const lista = ler((await prisma.config.findUnique({ where: { chave: CHAVE } }))?.valor);
  const saiu = lista.find((a) => a.id === id);
  await salvar(lista.filter((a) => a.id !== id));
  // cancelou atrasadas que ainda não terminaram: voltam para "vencidas / a gozar"
  const ultimo = saiu ? periodosDaAvulsa(saiu).pop()?.fim || "" : "";
  if (saiu?.adiado && ultimo >= new Date().toISOString().slice(0, 10)) {
    const adiados = await lerAdiados();
    if (!adiados.some((p) => String(p?.idPmma) === saiu.idPmma)) await salvarAdiados([...adiados, saiu.adiado]);
  }
  return NextResponse.json({ ok: true });
}
