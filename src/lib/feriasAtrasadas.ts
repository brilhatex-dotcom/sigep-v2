import type { DadosMemorando } from "@/components/MemorandoFerias";
import { classificarPatente } from "@/lib/patentes";

/* =========================================================================
   FÉRIAS ATRASADAS — a exceção à regra "uma férias por plano".

   O militar continua na equipe dele e, com motivo escrito, goza também as
   férias que ficaram devendo junto com outra equipe do mesmo ano. Fica na
   MESMA lista das férias avulsas (Config "ferias_avulsas"), porque é de lá que
   a escala, o Dashboard e o memorando já leem; duplicar o militar em duas
   equipes quebraria a contagem, a troca de equipe e a remoção.
   ========================================================================= */

export type FeriasAvulsa = {
  id: string;
  idPmma: string;
  nome: string;
  inicio: string;            // ISO
  fim: string;
  obs: string;               // nas atrasadas: o motivo
  criadoEm?: string;         // data do cadastro (ISO), que ancora a avulsa na fila
  // só nas atrasadas:
  atrasada?: boolean;
  anoPlano?: string;
  equipe?: string;           // junto com qual equipe sai
  exercicio?: string;        // ano do PLANO em que deviam ter sido gozadas (como em "Adiado")
  periodo2?: { inicio: string; fim: string; motivo?: string };   // equipe com férias sustadas
  adiado?: unknown;          // a marca "Adiado" que saiu da lista de vencidas (volta se cancelar)
};

type ComPeriodos = Pick<FeriasAvulsa, "inicio" | "fim" | "periodo2">;
export function periodosDaAvulsa(a: Partial<ComPeriodos>): { inicio: string; fim: string }[] {
  return [{ inicio: String(a?.inicio || ""), fim: String(a?.fim || "") }, ...(a?.periodo2 ? [{ inicio: String(a.periodo2.inicio || ""), fim: String(a.periodo2.fim || "") }] : [])]
    .filter((p) => p.inicio && p.fim);
}

export const isoBR = (iso: string) => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
export function diasInclusivo(inicio: string, fim: string): number {
  if (inicio.length < 10 || fim.length < 10) return 0;
  return Math.max(0, Math.round((Date.parse(fim + "T12:00:00Z") - Date.parse(inicio + "T12:00:00Z")) / 86_400_000) + 1);
}
export function diaSeguinteBR(fimIso: string): string {
  if (fimIso.length < 10) return "";
  return isoBR(new Date(Date.parse(fimIso + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10));
}
// Sem número (ex.: avulsa sem data de início) cai na linha em branco.
export const numeroMemo = (n?: number) => (typeof n === "number" && n > 0 ? String(n).padStart(3, "0") : "____");

// O memorando cita o exercício, que é o ano anterior ao do plano.
export const exercicioNoMemorando = (anoDoPlano: string) => String(Number(anoDoPlano) - 1);

type Ficha = { postoGrad?: string | null; numeroBarra?: string | null; nome?: string | null; nomeGuerra?: string | null; quadro?: string | null };
export function memorandoDaAvulsa(a: FeriasAvulsa & { numero?: number }, f?: Ficha | null): DadosMemorando {
  const posto = f?.postoGrad || "";
  return {
    numero: numeroMemo(a.numero),
    postoGrad: posto,
    numeroBarra: f?.numeroBarra || "",
    nome: f?.nome || a.nome || "",
    quadro: f?.quadro || "",
    ehOficial: classificarPatente(posto).ordem <= 7,
    inicioBR: isoBR(a.inicio),
    apresentacaoBR: diaSeguinteBR(a.fim),
    diasFerias: periodosDaAvulsa(a).reduce((s, p) => s + diasInclusivo(p.inicio, p.fim), 0),
    nomeGuerra: f?.nomeGuerra || "",
    ...(a.atrasada && a.exercicio ? { exercicio: exercicioNoMemorando(a.exercicio) } : {}),
    ...(a.periodo2 ? { sustacao: { motivo: a.periodo2.motivo || "", inicio2BR: isoBR(a.periodo2.inicio), apres2BR: diaSeguinteBR(a.periodo2.fim) } } : {}),
  };
}
