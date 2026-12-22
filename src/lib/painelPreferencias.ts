/* Arrumação do Dashboard, guardada em cookie do aparelho:
   "centro.posto.situacao!jms" = ordem dos quadros ! escondidos. */
export type ArrumacaoPainel = { ordem: string[]; escondidos: string[] };
export const COOKIE_PAINEL = "sigep-painel";

export function lerPainel(cookie: string | undefined): ArrumacaoPainel {
  let v = cookie || "";
  try { v = decodeURIComponent(v); } catch { v = ""; }
  const [o, e] = v.split("!");
  const lista = (t?: string) => (t || "").split(".").filter((x) => /^[a-z]{2,20}$/.test(x));
  return { ordem: lista(o), escondidos: lista(e) };
}
export const escreverPainel = (a: ArrumacaoPainel) => `${a.ordem.join(".")}!${a.escondidos.join(".")}`;

/** Só quadros que existem, sem repetir; quadro novo do sistema entra no fim. */
export function arrumarPainel(a: ArrumacaoPainel, ids: string[]): ArrumacaoPainel {
  const ordem = Array.from(new Set(a.ordem.filter((x) => ids.includes(x))));
  return { ordem: [...ordem, ...ids.filter((x) => !ordem.includes(x))], escondidos: Array.from(new Set(a.escondidos.filter((x) => ids.includes(x)))) };
}
