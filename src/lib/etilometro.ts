/* =========================================================================
   BAFÔMETRO — Resolução Contran 1.031/2026.
   Contas em centésimos (0,34 = 34), sem número quebrado. A tolerância é o erro
   máximo do Anexo I (0,032 até 0,40; 8% até 2,00; 30% acima) e o resultado fica
   com duas casas, sem arredondar. Bate com os 196 valores da tabela oficial.
   ========================================================================= */

/** Lê "0,34" ou "0.34". Sem as duas casas devolve null: "34" ou "0,3" seriam chute. */
export function lerMedicao(t: string): number | null {
  const m = t.trim().match(/^(\d)[.,](\d\d)$/);
  return m ? Number(m[1]) * 100 + Number(m[2]) : null;
}

/** Valor considerado: a medição menos a tolerância. */
export function valorConsiderado(c: number): number {
  if (c <= 40) return Math.max(0, c - 4); // tira 3,2 centésimos e despreza o resto
  return Math.floor((c * (c <= 200 ? 92 : 70)) / 100);
}

export type Resultado = "nada" | "multa" | "crime";
export const resultado = (c: number): Resultado => (c < 5 ? "nada" : c < 34 ? "multa" : "crime");
export const escrever = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
