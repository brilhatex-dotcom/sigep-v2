import type { Peca } from "./base";
import { PECAS_SINDICANCIA } from "./sindicancia";
import { PECAS_IPM } from "./ipm";
import { PECAS_IPS } from "./ips";
import { PECAS_FATD } from "./fatd";

export * from "./base";

const POR_TIPO: Record<string, Peca[]> = { sindicancia: PECAS_SINDICANCIA, ipm: PECAS_IPM, ips: PECAS_IPS, fatd: PECAS_FATD };

/** As peças do tipo, na ordem de uso (vazio = tipo sem passo a passo). */
export const pecasDe = (tipo: string): Peca[] => POR_TIPO[tipo] ?? [];
export const pecaDe = (tipo: string, id: string): Peca | undefined => pecasDe(tipo).find((p) => p.id === id);

export const NOME_TIPO: Record<string, string> = { sindicancia: "Sindicância", ipm: "IPM", ips: "IPS", fatd: "FATD" };

/* Obrigatória = tem de existir em todo procedimento deste tipo. */
export function obrigatoria(p: Peca, temEscrivao: boolean): boolean {
  return !p.quando && !(p.semEscrivao === "opcional" && !temEscrivao);
}

/* A peça está resolvida: existe e nenhuma via dela ficou em rascunho. */
export type LinhaSituacao = { peca: string; status: string; temTexto: boolean; arquivoId: string };
export const viaValida = (l: LinhaSituacao) => l.temTexto || !!l.arquivoId || l.status !== "rascunho";
export function pecaResolvida(tipo: string, id: string, linhas: LinhaSituacao[]): boolean {
  const vias = linhas.filter((l) => l.peca === id && viaValida(l));
  if (vias.length && vias.every((l) => l.status !== "rascunho")) return true;
  // a alternativa vale quando foi feita (marcar "não se aplica" nela não resolve esta)
  return (pecaDe(tipo, id)?.basta || []).some((x) => linhas.some((l) => l.peca === x && l.status === "feita"));
}

/* Prazos. dias: do início · antecedencia: com quantos dias se pede a prorrogação ·
   prorroga/vezes: de quanto e quantas vezes · avisar: quantos dias antes o sino
   acende · fim: as peças que encerram a contagem.
   Sindicância: art. 55 e § 3º do Manual · IPS: art. 6º da Port. 080/2025-GCG ·
   IPM: art. 20 do CPPM (indiciado solto; "em tempo oportuno", sem nº de dias) ·
   FATD: 3 dias úteis de defesa (RDE, Anexo IV, 4, "a"). */
export const PRAZOS: Record<string, { dias: number; uteis?: boolean; antecedencia: number | null; prorroga: number; vezes: number; avisar: number; fim: string[] }> = {
  sindicancia: { dias: 30, antecedencia: 5, prorroga: 30, vezes: 2, avisar: 10, fim: ["remessa"] },
  ipm: { dias: 40, antecedencia: null, prorroga: 20, vezes: 1, avisar: 10, fim: ["remessa"] },
  ips: { dias: 15, antecedencia: 3, prorroga: 15, vezes: 1, avisar: 6, fim: ["remessa"] },
  fatd: { dias: 3, uteis: true, antecedencia: null, prorroga: 0, vezes: 0, avisar: 1, fim: ["defesa", "conclusao", "decisao"] },
};

export const encerrado = (status: string) => /conclu|arquivad/i.test(status || "");
