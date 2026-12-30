import { igual } from "@/lib/escalaMescla";

/* =========================================================================
   DESFAZER NO MAPA MENSAL — as contas (sem tela e sem banco)

   Cada gravação do Mapa guarda só os LUGARES que mudou, com o antes e o
   depois. Voltar é percorrer isso de trás para a frente: um lugar só volta se
   ainda estiver como o Mapa deixou. Se a escala do dia mexeu nele depois (uma
   permuta aprovada, por exemplo), fica como está e a tela avisa.
   ========================================================================= */

export type Mud = { k: "dias" | "cad"; c: string[]; a?: any; d?: any };   // sem "a"/"d" = o lugar não existia
export type TipoLote = "edicao" | "desfazer" | "refazer" | "voltar";
export type Contexto = { lote: string; tipo: TipoLote; ref: string };
export type Reg = Contexto & { id: number; quando: string; quem: string; muds: Mud[] };
export type Lote = Contexto & { quando: string; quem: string; regs: Reg[] };
export type Valores = { dias: Record<string, any>; cad: Record<string, any> };

const objeto = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const vaga = (v: any) => objeto(v) && "titular" in v;   // titular + permuta não se separam

export function comparar(k: Mud["k"], antes: any, depois: any, c: string[] = []): Mud[] {
  if (igual(antes, depois)) return [];
  if (objeto(antes) && objeto(depois) && !vaga(antes) && !vaga(depois))
    return Object.keys({ ...antes, ...depois }).flatMap((x) => comparar(k, antes[x], depois[x], [...c, x]));
  return [{ k, c, ...(antes === undefined ? {} : { a: antes }), ...(depois === undefined ? {} : { d: depois }) }];
}

const ler = (o: any, c: string[]) => c.reduce((v, x) => (objeto(v) ? v[x] : undefined), o);
function por(o: any, [x, ...resto]: string[], valor: any): any {
  const n = { ...(objeto(o) ? o : {}) };
  const v = resto.length ? por(n[x], resto, valor) : valor;
  if (v === undefined) delete n[x]; else n[x] = v;
  return n;
}

export function rebobinar(v: Valores, regs: Reg[]): { valores: Valores; pulados: Mud[] } {
  const out: Valores = { ...v };
  const pulados = new Map<string, Mud>();
  for (const r of [...regs].sort((a, b) => b.id - a.id))
    for (const m of [...r.muds].reverse()) {
      if (igual(ler(out[m.k], m.c), m.d)) out[m.k] = por(out[m.k], m.c, m.a);
      else pulados.set(`${m.k}|${m.c.join("|")}`, m);
    }
  return { valores: out, pulados: [...pulados.values()] };
}

export function emLotes(regs: Reg[]): Lote[] {
  const m = new Map<string, Lote>();
  for (const r of [...regs].sort((a, b) => a.id - b.id)) {
    const l = m.get(r.lote);
    if (l) l.regs.push(r);
    else m.set(r.lote, { lote: r.lote, tipo: r.tipo, ref: r.ref, quando: r.quando, quem: r.quem, regs: [r] });
  }
  return [...m.values()];
}

/* O que ainda dá para desfazer (pilha) e refazer, lendo a história em ordem. */
export function situacao(lotes: Lote[]): { pilha: string[]; refaz: string[] } {
  let pilha: string[] = [], refaz: string[] = [];
  const antesDe = new Map<string, string[]>(), depoisDe = new Map<string, string[]>();
  for (const l of lotes) {
    antesDe.set(l.lote, pilha);
    if (l.tipo === "edicao") { pilha = [...pilha, l.lote]; refaz = []; }
    else if (l.tipo === "refazer") { pilha = antesDe.get(l.ref) ?? pilha; refaz = refaz.filter((x) => x !== l.ref); }
    else {
      pilha = l.tipo === "desfazer" ? pilha.filter((x) => x !== l.ref) : depoisDe.get(l.ref) ?? [];
      refaz = [...refaz, l.lote];
    }
    depoisDe.set(l.lote, pilha);
  }
  return { pilha, refaz };
}

export type Plano = { ctx: Contexto; valores: Valores; volta: Mud[]; pulados: Mud[]; alvo: Lote | null };

export function planejar(acao: { tipo: "desfazer" | "refazer" } | { tipo: "voltar"; hora: string }, regs: Reg[], atual: Valores, novoLote: string): Plano | null {
  const lotes = emLotes(regs);
  const montar = (tipo: TipoLote, ref: string, rs: Reg[], alvo: Lote | null): Plano => {
    const r = rebobinar(atual, rs);
    const volta = [...comparar("dias", atual.dias, r.valores.dias), ...comparar("cad", atual.cad, r.valores.cad)];
    return { ctx: { lote: novoLote, tipo, ref }, valores: r.valores, volta, pulados: r.pulados, alvo };
  };
  if (acao.tipo === "voltar") {
    const t = new Date(acao.hora).getTime();
    const i = lotes.findIndex((l) => new Date(l.quando).getTime() >= t);
    if (i < 0) return null;
    return montar("voltar", lotes[i - 1]?.lote ?? "", lotes.slice(i).flatMap((l) => l.regs), null);
  }
  const s = situacao(lotes);
  const fila = acao.tipo === "desfazer" ? s.pilha : s.refaz;
  let primeiro: Plano | null = null;
  // a última que ainda dá para desfazer (as que a escala do dia já cobriu são puladas)
  for (const id of [...fila].reverse()) {
    const l = lotes.find((x) => x.lote === id);
    if (!l) continue;
    const p = montar(acao.tipo, id, l.regs, l);
    if (p.volta.length) return p;
    primeiro ??= p;
    if (acao.tipo === "refazer") break;
  }
  return primeiro;
}
