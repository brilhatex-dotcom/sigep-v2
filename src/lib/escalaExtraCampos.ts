/* =========================================================================
   CAMPOS DA ESCALA EXTRAORDINÁRIA / JOE (OPERAÇÃO, CMT DA OPERAÇÃO, LOCAL...)

   Os seis campos de sempre continuam guardados onde sempre estiveram
   (extraOperacao, extraLocal...) — a JOE os preenche sozinha. Por cima deles,
   o escalante pode:
     · TROCAR O RÓTULO ("LOCAL DO EVENTO" → "LOCAL")  — extraRotulos
     · APAGAR A LINHA (não sai na folha nem no Word/PDF) — extraOcultos
     · ACRESCENTAR LINHAS próprias ("VIATURAS: ...")    — extraCamposLivres

   A tela, a folha publicada e o Word/PDF montam as linhas por aqui, então o
   que se vê na tela é o que sai no papel.
   ========================================================================= */

export const CAMPOS_EXTRA_FIXOS = [
  { chave: "extraOperacao", rotulo: "OPERAÇÃO", dica: "ex: ANIVERSÁRIO DA CIDADE..." },
  { chave: "extraCmtOperacao", rotulo: "CMT DA OPERAÇÃO", dica: "ex: 1º TEN QOEM SILAS" },
  { chave: "extraLocal", rotulo: "LOCAL DO EVENTO", dica: "ex: PRESIDENTE DUTRA-MA" },
  { chave: "extraHorario", rotulo: "HORÁRIO DO EVENTO", dica: "ex: 23H AO TÉRMINO DO EVENTO" },
  { chave: "extraApresentacao", rotulo: "APRESENTAÇÃO", dica: "ex: 22H NA SEDE DO 18º BPM" },
  { chave: "extraUniforme", rotulo: "UNIFORME", dica: "ex: 4ªA (ARMADO E EQUIPADO)" },
] as const;

export type ChaveExtraFixa = (typeof CAMPOS_EXTRA_FIXOS)[number]["chave"];
export type CampoExtraLivre = { id: string; rotulo: string; valor: string };

export type EscalaComCamposExtra = {
  [K in ChaveExtraFixa]?: string;
} & {
  extraRotulos?: Partial<Record<ChaveExtraFixa, string>>;
  extraOcultos?: ChaveExtraFixa[];
  extraCamposLivres?: CampoExtraLivre[];
};

/* rotulo: como sai na folha (limpo); rotuloBruto: como está gravado — é o
   que o campo editável da tela mostra (limpar enquanto se digita come os
   espaços e pula o cursor). */
export type LinhaExtra =
  | { tipo: "fixo"; chave: ChaveExtraFixa; rotulo: string; rotuloBruto: string; rotuloPadrao: string; valor: string; dica: string }
  | { tipo: "livre"; id: string; rotulo: string; rotuloBruto: string; rotuloPadrao: string; valor: string; dica: string };

// rótulo sem os dois-pontos do fim (eles entram na hora de mostrar)
export function limparRotulo(t: string | null | undefined): string {
  return String(t ?? "")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ").trim().replace(/\s*:+\s*$/, "").slice(0, 60);
}

/* As linhas na ordem da folha: os campos de sempre que não foram apagados
   (com o rótulo trocado, se houver) e, depois, os acrescentados. */
export function linhasExtra(e: EscalaComCamposExtra | null | undefined): LinhaExtra[] {
  if (!e) return [];
  const ocultos = new Set(e.extraOcultos || []);
  const rotulos = e.extraRotulos || {};
  const fixos: LinhaExtra[] = CAMPOS_EXTRA_FIXOS
    .filter((c) => !ocultos.has(c.chave))
    .map((c) => ({
      tipo: "fixo" as const, chave: c.chave,
      rotulo: limparRotulo(rotulos[c.chave]) || c.rotulo, rotuloBruto: rotulos[c.chave] ?? c.rotulo, rotuloPadrao: c.rotulo,
      valor: String(e[c.chave] ?? ""), dica: c.dica,
    }));
  const livres: LinhaExtra[] = (Array.isArray(e.extraCamposLivres) ? e.extraCamposLivres : [])
    .filter((c) => c && typeof c.id === "string")
    .map((c) => ({
      tipo: "livre" as const, id: c.id,
      rotulo: limparRotulo(c.rotulo), rotuloBruto: String(c.rotulo ?? ""), rotuloPadrao: "NOVO CAMPO",
      valor: String(c.valor ?? ""), dica: "escreva aqui...",
    }));
  return [...fixos, ...livres];
}

// os campos de sempre que estão apagados (para "restaurar")
export function camposExtraApagados(e: EscalaComCamposExtra | null | undefined) {
  const ocultos = new Set(e?.extraOcultos || []);
  return CAMPOS_EXTRA_FIXOS.filter((c) => ocultos.has(c.chave));
}

export function novoCampoLivre(): CampoExtraLivre {
  return { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, rotulo: "", valor: "" };
}
