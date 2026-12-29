import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { emHierarquiaPorId } from "@/lib/hierarquiaDb";
import { registrar } from "@/lib/auditoria";
import { hojeISO } from "@/lib/reducaoJornadaDb";
import { inicioContinuo, lerRegistro, lerAnteriores, temRegistro, type RegistroReducao, type ReducaoAnterior } from "@/lib/reducaoJornada";

export const dynamic = "force-dynamic";

/* /api/escala/reducao-judicial
   RESTRIÇÕES DE ESCALA por militar. Duas coisas, no mesmo registro:

     · percentual — teto MÁXIMO de serviços no mês (ex.: 50 = só metade),
       tipicamente por determinação judicial;
     · dias — em quais dias da semana ele PODE ser escalado (0=domingo ...
       6=sábado). Vazio = todos. Ex.: [0,6] para quem só entra no fim de
       semana, como o militar que estuda durante a semana.

   As duas se combinam: fim de semana + 50% = metade dos fins de semana da
   equipe dele no mês. O motor distribui sozinho; o escalante ainda pode
   escalar além, com confirmação.

   · funcao — a função de lista (ftPatrulheiro/rpPatrulheiro/guardaPermanente/
     inteligencia) em que ele entra GARANTIDO como EXTRA (soma, não substitui),
     sem depender de qual equipe (A/B/C/D) está de plantão. Duas maneiras de
     entrar, e a segunda tem prioridade quando existe:

       - TURNO FIXO (usa "dias"): entra em TODO dia permitido dele.
       - GIRO SEMANAL (usa "giroDias" + "giroRef"): entra UMA vez por semana,
         num dia que GIRA. Ex.: numa semana sábado, na seguinte domingo, na
         outra segunda, e recomeça. A ORDEM de "giroDias" é o próprio giro,
         então aqui ela NÃO é ordenada nem deduplicada como em "dias".

   · processo / portaria / inicio / validade — a REDUÇÃO DE JORNADA que
     justifica o teto (lib/reducaoJornada), cadastrada no Dashboard. Fora da
     vigência o teto não vale. Renovar (renovar: true) e encerrar
     (encerrar: true) guardam a concessão antiga em "anteriores".

   A chave do Config continua "reducao_judicial" para não perder o que já
   está cadastrado; registros antigos (sem "dias"/"funcao") seguem valendo.
     GET  -> { reducoes: [{ idPmma, nome, percentual, dias, funcao, motivo }] }
     POST (admin) { idPmma, nome?, percentual?, dias?, funcao?, motivo? }
          -> define/atualiza; sem teto, sem dias e sem funcao, remove */
const CHAVE = "reducao_judicial";

const FUNCOES_EXTRA_VALIDAS = new Set(["ftPatrulheiro", "rpPatrulheiro", "guardaPermanente", "inteligencia"]);

type Reducao = {
  idPmma: string; nome: string; percentual: number; dias: number[];
  funcao: string; motivo: string;
  giroDias: number[];   // sequência do giro, NA ORDEM (vazio = sem giro)
  giroRef: string;      // data do primeiro serviço do ciclo (ISO)
  anteriores: ReducaoAnterior[];
} & RegistroReducao;

/* Dias do GIRO: mantém a ordem digitada, porque a ordem é o giro. Só tira o
   que não é dia da semana. Repetido é permitido de propósito — "sáb, sáb,
   dom" faz duas semanas de sábado antes do domingo, e isso é uma escala
   legítima. */
function giroLimpo(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out: number[] = [];
  for (const x of v) { const n = Math.trunc(Number(x)); if (n >= 0 && n <= 6) out.push(n); }
  return out.slice(0, 14);
}
const dataLimpa = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

/** Normaliza a lista de dias: só 0..6, sem repetido, em ordem. 7 dias = sem restrição. */
function diasLimpos(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const s = new Set<number>();
  for (const x of v) { const n = Math.trunc(Number(x)); if (n >= 0 && n <= 6) s.add(n); }
  const out = [...s].sort((a, b) => a - b);
  return out.length === 7 ? [] : out;
}

function ehAdmin(perfil?: string | null): boolean {
  return (perfil || "").toLowerCase() === "admin";
}
function ler(v?: string | null): Reducao[] {
  try {
    const a = v ? JSON.parse(v) : [];
    return Array.isArray(a)
      ? a.filter((x) => x && x.idPmma).map((x) => ({
          idPmma: String(x.idPmma),
          nome: String(x.nome || ""),
          percentual: Number(x.percentual) || 0,
          dias: diasLimpos(x.dias),
          funcao: FUNCOES_EXTRA_VALIDAS.has(String(x.funcao || "")) ? String(x.funcao) : "",
          motivo: String(x.motivo || ""),
          giroDias: giroLimpo(x.giroDias),
          giroRef: dataLimpa(x.giroRef),
          anteriores: lerAnteriores(x.anteriores),
          ...lerRegistro(x),
        }))
      : [];
  } catch { return []; }
}
async function salvar(lista: Reducao[]) {
  await prisma.config.upsert({
    where: { chave: CHAVE },
    update: { valor: JSON.stringify(lista) },
    create: { chave: CHAVE, valor: JSON.stringify(lista), descricao: "Restricoes de escala por militar: teto percentual no mes e dias da semana permitidos" },
  });
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  let lista: any[] = ler((await prisma.config.findUnique({ where: { chave: CHAVE } }))?.valor);
  // "desde" é o que a escala usa: emenda a renovação feita antes de vencer
  lista = lista.map((r) => ({ ...r, desde: inicioContinuo(r) }));
  // o processo e o motivo são do P/1; as escalas das unidades só usam o efeito
  if (!ehAdmin((session.user as any).perfil)) lista = lista.map(({ processo, portaria, motivo, anteriores, ...r }) => r);
  // em ordem de hierarquia (antes, alfabética)
  return NextResponse.json({ reducoes: await emHierarquiaPorId(lista, (x) => x.idPmma, (x) => x.nome || "") });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (!ehAdmin((session.user as any).perfil)) return NextResponse.json({ error: "Apenas o admin" }, { status: 403 });
  try {
    const b = await req.json();
    const idPmma = String(b?.idPmma || "").trim();
    if (!idPmma) return NextResponse.json({ error: "Informe o militar." }, { status: 400 });
    let lista = ler((await prisma.config.findUnique({ where: { chave: CHAVE } }))?.valor);
    const atual = lista.find((r) => r.idPmma === idPmma);

    // Campo ausente no corpo = mantém o que já estava (permite mexer só nos
    // dias sem zerar o percentual, e vice-versa).
    let pct = atual?.percentual ?? 0;
    if (b?.percentual !== undefined) {
      const n = Math.round(Number(b.percentual));
      pct = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
    }
    const dias = b?.dias !== undefined ? diasLimpos(b.dias) : (atual?.dias ?? []);
    const motivo = b?.motivo !== undefined ? String(b.motivo || "").trim() : (atual?.motivo ?? "");
    const funcaoBruta = b?.funcao !== undefined ? String(b.funcao || "").trim() : (atual?.funcao ?? "");
    const funcao = FUNCOES_EXTRA_VALIDAS.has(funcaoBruta) ? funcaoBruta : "";
    const giroDias = b?.giroDias !== undefined ? giroLimpo(b.giroDias) : (atual?.giroDias ?? []);
    const giroRef = b?.giroRef !== undefined ? dataLimpa(b.giroRef) : (atual?.giroRef ?? "");

    /* Giro pela metade PODE ser gravado: o escalante monta a sequência clicando
       nos dias, e só depois escolhe a função e a data. O que não pode é um giro
       incompleto ESCALAR alguém — quem decide isso é o motor (serveNoGiro só
       aceita giro com dias, função e data). Aqui a gravação é só rascunho, e a
       tela avisa o que ainda falta. */

    /* Redução de jornada: processo, portaria e vigência. Só muda o campo que
       veio no corpo — o painel do Mapa mexe no teto sem tocar no processo. */
    const reg = lerRegistro({ ...(atual || {}), ...Object.fromEntries(["processo", "portaria", "inicio", "validade"].filter((k) => b?.[k] !== undefined).map((k) => [k, b[k]])) });
    if (reg.inicio && reg.validade && reg.validade < reg.inicio)
      return NextResponse.json({ error: "A validade não pode ser antes do início." }, { status: 400 });
    let anteriores = atual?.anteriores ?? [];
    if ((b?.renovar || b?.encerrar) && atual && temRegistro(atual))
      anteriores = [{ ...lerRegistro(atual), percentual: atual.percentual, encerradaEm: hojeISO(), renovada: !b?.encerrar }, ...anteriores].slice(0, 20);
    const registro: RegistroReducao = b?.encerrar ? lerRegistro(null) : reg;
    if (b?.encerrar) pct = 0;

    lista = lista.filter((r) => r.idPmma !== idPmma); // idempotente
    const temTeto = pct > 0 && pct < 100;
    const temDias = dias.length > 0;
    const temFuncao = funcao !== "";
    const temGiro = giroDias.length > 0;
    if (temTeto || temDias || temFuncao || temGiro || temRegistro(registro) || anteriores.length) {
      lista.push({
        idPmma, nome: String(b?.nome || atual?.nome || "").trim(),
        percentual: temTeto ? pct : 0, dias, funcao, motivo, giroDias, giroRef, anteriores, ...registro,
      });
    }
    await salvar(lista);
    if (b?.jornada || (b?.encerrar && atual && temRegistro(atual))) {
      const br = (d: string) => (d ? d.split("-").reverse().join("/") : "sem data");
      await registrar({
        acao: b?.encerrar ? "encerrar_reducao_jornada" : b?.renovar ? "renovar_reducao_jornada" : "salvar_reducao_jornada",
        alvo: idPmma, alvoNome: String(b?.nome || atual?.nome || ""),
        detalhe: b?.encerrar ? `Processo ${atual?.processo || "não informado"}` : `Processo ${registro.processo || "não informado"} · até ${temTeto ? pct : 100}% dos serviços · validade ${br(registro.validade)}`,
      });
    }
    return NextResponse.json({ ok: true, percentual: temTeto ? pct : 0, dias, funcao, motivo, giroDias, giroRef });
  } catch (err) {
    console.error("[POST /api/escala/reducao-judicial]", err);
    return NextResponse.json({ error: "Falha ao salvar" }, { status: 500 });
  }
}
