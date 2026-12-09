/* Painel "Efetivo em férias" do Dashboard: contagem regressiva, faixa de cor,
   percentual cumprido e indicadores de recomposição do efetivo.

   Só lê datas que já existem (plano de férias por equipe e férias avulsas) —
   nada aqui grava no banco.

   TÉRMINO x RETORNO: o término é o último dia de férias; o retorno é o dia em
   que o militar se apresenta pronto. No plano, o retorno é a data de
   "Apresentação" que o P/1 cadastra para o período; sem ela (e nas férias
   avulsas) vale a regra já usada no memorando e no mapa da escala: o dia
   seguinte ao término. */

import { diffDias, paraData } from "@/lib/datas";

export type FaixaFerias = "azul" | "amarelo" | "laranja" | "vermelho" | "verde";

/* Azul: 8 dias ou mais · Amarelo: 4 a 7 · Laranja: 2 a 3 · Vermelho: 1 ·
   Verde: as férias terminam hoje. */
export function faixaDias(restam: number): FaixaFerias {
  if (restam <= 0) return "verde";
  if (restam === 1) return "vermelho";
  if (restam <= 3) return "laranja";
  if (restam <= 7) return "amarelo";
  return "azul";
}

export const COR_FAIXA: Record<FaixaFerias, string> = {
  azul: "#3B82F6",
  amarelo: "#EAB308",
  laranja: "#F97316",
  vermelho: "#EF4444",
  verde: "#22C55E",
};

export type ItemFerias = {
  chave: string;
  tipo: "equipe" | "avulsa";
  titulo: string;            // "Equipe 7" ou "Cabo Ferreira"
  modalidade: string;        // "Plano de férias · 1º período" / "Férias avulsas"
  inicioBR: string;
  fimBR: string;
  retornoBR: string;         // "" = data não informada
  retornoPelaRegra: boolean; // sem data de apresentação: dia seguinte ao término
  restam: number;            // dias até o término (nunca negativo)
  totalDias: number;         // dias do período (inclusivo)
  cumpridos: number;         // dias já gozados, contando hoje
  pct: number;               // 0–100
  faixa: FaixaFerias;
  fimTime: number;
  retornoTime: number | null;
  ids: string[];             // militares do cartão
  nomes: string[];           // lista nominal (equipes)
};

export function dataBRDe(d: Date | null): string {
  if (!d) return "";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function diaSeguinte(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
}

export function montarItemFerias(p: {
  chave: string;
  tipo: "equipe" | "avulsa";
  titulo: string;
  modalidade: string;
  inicio: string | null;
  fim: string | null;
  apresentacao?: string | null;
  hoje: Date;
  ids: string[];
  nomes?: string[];
}): ItemFerias {
  const ini = paraData(p.inicio);
  const fim = paraData(p.fim);
  const apres = paraData(p.apresentacao ?? null);
  const retorno = apres ?? (fim ? diaSeguinte(fim) : null);

  const restam = fim ? Math.max(0, diffDias(p.hoje, fim)) : 0;
  const totalDias = ini && fim ? Math.max(1, diffDias(ini, fim) + 1) : 0;
  const cumpridos = ini && totalDias ? Math.min(totalDias, Math.max(0, diffDias(ini, p.hoje) + 1)) : 0;
  const pct = totalDias ? Math.round((cumpridos / totalDias) * 100) : 0;

  return {
    chave: p.chave,
    tipo: p.tipo,
    titulo: p.titulo,
    modalidade: p.modalidade,
    inicioBR: dataBRDe(ini),
    fimBR: dataBRDe(fim),
    retornoBR: dataBRDe(retorno),
    retornoPelaRegra: !apres && !!retorno,
    restam,
    totalDias,
    cumpridos,
    pct,
    faixa: faixaDias(restam),
    fimTime: fim ? fim.getTime() : Number.MAX_SAFE_INTEGER,
    retornoTime: retorno ? retorno.getTime() : null,
    ids: p.ids,
    nomes: p.nomes ?? [],
  };
}

/* Mais perto de terminar primeiro; empate: equipes antes, depois pelo nome. */
export function ordenarItensFerias(itens: ItemFerias[]): ItemFerias[] {
  return [...itens].sort((a, b) =>
    a.fimTime - b.fimTime
    || (a.tipo === b.tipo ? 0 : a.tipo === "equipe" ? -1 : 1)
    || a.titulo.localeCompare(b.titulo, "pt-BR", { numeric: true }));
}

export type IndicadoresFerias = {
  total: number;      // militares de férias (sem repetir)
  retorno7: number;   // retornam nos próximos 7 dias
  iminente: number;   // férias terminam hoje ou amanhã
};

/* Conta MILITARES, não cartões: quem aparece em mais de um cartão (equipe e
   avulsa no mesmo dia) entra uma vez só, valendo o período que termina por
   último — é nele que o militar volta de fato. */
export function indicadoresFerias(itens: ItemFerias[], hoje: Date): IndicadoresFerias {
  const porMilitar = new Map<string, ItemFerias>();
  for (const it of itens) {
    for (const id of it.ids) {
      const atual = porMilitar.get(id);
      if (!atual || it.fimTime > atual.fimTime) porMilitar.set(id, it);
    }
  }
  let retorno7 = 0, iminente = 0;
  porMilitar.forEach((it) => {
    if (it.retornoTime !== null) {
      const ate = Math.round((it.retornoTime - hoje.getTime()) / 86400000);
      if (ate >= 0 && ate <= 7) retorno7++;
    }
    if (it.restam <= 1) iminente++;
  });
  return { total: porMilitar.size, retorno7, iminente };
}
