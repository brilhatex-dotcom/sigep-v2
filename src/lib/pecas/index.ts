import type { Peca } from "./base";
import { PECAS_SINDICANCIA } from "./sindicancia";
import { PECAS_IPM } from "./ipm";
import { PECAS_IPS } from "./ips";

export * from "./base";

const POR_TIPO: Record<string, Peca[]> = { sindicancia: PECAS_SINDICANCIA, ipm: PECAS_IPM, ips: PECAS_IPS };

/** As peças do tipo, na ordem de uso (vazio = tipo sem passo a passo, como o FATD). */
export const pecasDe = (tipo: string): Peca[] => POR_TIPO[tipo] ?? [];
export const pecaDe = (tipo: string, id: string): Peca | undefined => pecasDe(tipo).find((p) => p.id === id);

export const NOME_TIPO: Record<string, string> = { sindicancia: "Sindicância", ipm: "IPM", ips: "IPS" };

/* Obrigatória = tem de existir em todo procedimento deste tipo. */
export function obrigatoria(p: Peca, temEscrivao: boolean): boolean {
  return !p.quando && !(p.semEscrivao === "opcional" && !temEscrivao);
}

/* Prazo em dias e com quantos de antecedência se pede a prorrogação.
   Sindicância: arts. 55 e § 3º do Manual · IPS: art. 6º da Port. 080/2025-GCG ·
   IPM: art. 20 do CPPM (indiciado solto; "em tempo oportuno", sem nº de dias). */
export const PRAZOS: Record<string, { dias: number; antecedencia: number | null }> = {
  sindicancia: { dias: 30, antecedencia: 5 }, ipm: { dias: 40, antecedencia: null }, ips: { dias: 15, antecedencia: 3 },
};
export function somaDias(iso: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}

export const encerrado = (status: string) => /conclu|arquivad/i.test(status || "");
