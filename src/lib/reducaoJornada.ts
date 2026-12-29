/* =========================================================================
   REDUÇÃO DE JORNADA — concedida por portaria/processo SEI, por tempo certo.

   Mora no MESMO registro das restrições de escala (Config "reducao_judicial",
   app/api/escala/reducao-judicial): o percentual que o rodízio respeita e o
   processo que o autoriza são uma coisa só. Aqui fica a parte do registro
   (processo, portaria, vigência) e a conta do vencimento.

   Passada a validade, o teto deixa de valer na escala (tetoNoDia, em
   escalaMotor) e o Dashboard avisa em vermelho até renovar ou encerrar.
   ========================================================================= */

export type RegistroReducao = {
  processo: string;   // nº do processo SEI
  portaria: string;   // portaria / BG que concedeu
  inicio: string;     // ISO
  validade: string;   // ISO — último dia em que vale
};
export type ReducaoAnterior = RegistroReducao & { percentual: number; encerradaEm: string; renovada?: boolean };

const dataLimpa = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
const texto = (v: unknown, max: number) => String(v || "").trim().slice(0, max);

export function lerRegistro(x: any): RegistroReducao {
  return { processo: texto(x?.processo, 60), portaria: texto(x?.portaria, 120), inicio: dataLimpa(x?.inicio), validade: dataLimpa(x?.validade) };
}
export const temRegistro = (r: RegistroReducao) => !!(r.processo || r.portaria || r.inicio || r.validade);
export function lerAnteriores(v: unknown): ReducaoAnterior[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => ({ ...lerRegistro(x), percentual: Number(x?.percentual) || 0, encerradaEm: dataLimpa(x?.encerradaEm), renovada: !!x?.renovada })).slice(0, 20);
}

/* Renovada antes de vencer: o processo novo costuma começar no dia seguinte ao
   fim do antigo. Sem emendar os dois, a escala ficaria sem o teto nos dias que
   ainda restavam do antigo. Devolve o início da sequência sem intervalo. */
export function inicioContinuo(r: RegistroReducao & { anteriores: ReducaoAnterior[] }): string {
  let ini = r.inicio;
  for (const a of r.anteriores) {
    if (!ini || !a.renovada || !a.validade || emDias(a.validade) < emDias(ini) - 1) break;
    ini = a.inicio && a.inicio > ini ? ini : a.inicio;
  }
  return ini;
}

export type SituacaoReducao = "vencida" | "vencendo" | "vigente" | "futura" | "sem";
export const DIAS_AVISO = 30;

const emDias = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
/** Dias que faltam para o último dia de validade (0 = vence hoje, negativo = venceu). */
export const diasParaVencer = (validade: string, hoje: string) => emDias(validade) - emDias(hoje);

export function situacaoReducao(r: Pick<RegistroReducao, "inicio" | "validade">, hoje: string): SituacaoReducao {
  if (!r.validade) return "sem";
  const d = diasParaVencer(r.validade, hoje);
  if (d < 0) return "vencida";
  if (r.inicio && r.inicio > hoje) return "futura";
  return d <= DIAS_AVISO ? "vencendo" : "vigente";
}

/* O aviso pode ser dispensado; a chave muda a cada marco (30, 15 e 7 dias, e
   o vencimento), então dispensar um não cala o seguinte. */
export function marcoAviso(dias: number): string {
  return dias < 0 ? "venceu" : dias <= 7 ? "7" : dias <= 15 ? "15" : "30";
}
