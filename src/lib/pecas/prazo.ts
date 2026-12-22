import { encerrado, NOME_TIPO, pecaResolvida, PRAZOS, type LinhaSituacao } from "./index";

/* =========================================================================
   PRAZO DOS PROCEDIMENTOS — a conta é uma só: a tela dos autos, o sino e o
   celular usam estas funções.
   ========================================================================= */

export function somaDias(iso: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}
/* Pula sábado e domingo. Feriado não: quem lança confere a data. */
export function somaDiasUteis(iso: string, n: number): string {
  let d = somaDias(iso, 0);
  while (d && n > 0) { d = somaDias(d, 1); if (![0, 6].includes(new Date(d).getUTCDay())) n--; }
  return d;
}
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);
const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

type Proc = { tipo: string; numero: string; dataInstauracao: string; prazo: string; status: string };

/* "" = não dá para saber: sem data, ou prorrogado sem a data nova no cadastro. */
export function fimDoPrazo(r: Proc): string {
  if (somaDias(r.prazo, 0)) return r.prazo.slice(0, 10);
  const regra = PRAZOS[r.tipo];
  if (!regra || /prorrog/i.test(r.status)) return "";
  return regra.uteis ? somaDiasUteis(r.dataInstauracao, regra.dias) : somaDias(r.dataInstauracao, regra.dias);
}
/* Entregue = o prazo que corria já foi cumprido (remessa feita; no FATD, a defesa resolvida). */
export function prazoCumprido(r: Proc, linhas: LinhaSituacao[]): boolean {
  return encerrado(r.status) || (PRAZOS[r.tipo]?.fim || []).some((p) => pecaResolvida(r.tipo, p, linhas));
}
/* Até quando pedir a prorrogação ("" = não cabe outra, ou a norma não dá a data). */
export function pedirAte(r: Proc, fim: string): string {
  const g = PRAZOS[r.tipo];
  if (!fim || !g || g.antecedencia === null || (/prorrog/i.test(r.status) && g.vezes < 2)) return "";
  return somaDias(fim, -g.antecedencia);
}

export type AvisoPrazo = {
  marco: string;    // muda quando a situação muda: é o que faz avisar de novo
  faltam: number;
  texto: string;    // sem nome de ninguém: pode aparecer na tela bloqueada do celular
};

/* null = nada a avisar hoje. */
export function avisoDePrazo(r: Proc, linhas: LinhaSituacao[], hoje: string): AvisoPrazo | null {
  const g = PRAZOS[r.tipo], fim = fimDoPrazo(r);
  if (!g || !fim || prazoCumprido(r, linhas)) return null;
  const faltam = diasEntre(hoje, fim);
  if (faltam > g.avisar) return null;
  const nome = `${NOME_TIPO[r.tipo]} ${r.numero || "(sem número)"}`;
  const que = r.tipo === "fatd" ? "o prazo da defesa" : "o prazo";
  if (faltam < 0) {
    const n = -faltam;
    return { marco: `venceu${Math.floor((n - 1) / 7)}`, faltam,
      texto: `${nome}: ${que} venceu há ${n} ${n === 1 ? "dia" : "dias"} (${br(fim)}).${r.tipo === "fatd" ? " Se a defesa não chegou, faça a certidão com duas testemunhas." : ""}` };
  }
  const quando = faltam === 0 ? "termina hoje" : `termina ${faltam === 1 ? "amanhã" : `em ${faltam} dias`} (${br(fim)})`;
  const ate = pedirAte(r, fim), folga = ate ? diasEntre(hoje, ate) : -1;
  const pedir = folga >= 0 ? ` Se precisar de prorrogação, peça até ${folga === 0 ? "hoje" : br(ate)}.`
    : r.tipo === "ipm" && faltam > 0 && !/prorrog/i.test(r.status) ? " Se precisar de prorrogação, peça antes de acabar." : "";
  return { marco: faltam === 0 ? "hoje" : faltam <= 2 ? "perto" : ate && folga <= 1 ? "pedir" : "aviso", faltam, texto: `${nome}: ${que} ${quando}.${pedir}` };
}
