import { classificarPatente } from "@/lib/patentes";
import { ehData1969, hojeBR, paraData } from "@/lib/datas";
import { anoDaBarra } from "@/lib/inclusaoBarra";

/* =========================================================================
   COMPORTAMENTO MILITAR — a regra que o P/1 passou para os requerimentos:
     · OFICIAL não tem comportamento: fica em branco;
     · PRAÇA, pelo tempo desde a INCLUSÃO:
         até 5 anos ............ BOM
         de 5 até 10 anos ...... ÓTIMO
         acima de 10 anos ...... EXCEPCIONAL

   Ficha sem data de inclusão, ou com 31/12/1969 (data vazia do computador, que
   dava 57 anos de serviço e deixava todo mundo EXCEPCIONAL): vale o ano da
   BARRA (402/18 = turma de 2018). No ano em que a turma completa 5 ou 10 anos
   o ano sozinho não decide: sai em branco, para o P/1 completar.
   ========================================================================= */

export const ehOficial = (postoGrad: string | null | undefined) => classificarPatente(postoGrad ?? null).ordem <= 7;

export function comportamentoMilitar(
  postoGrad: string | null | undefined,
  dataInclusao: string | null | undefined,
  barra?: string | null,
  hoje: Date = hojeBR(),
): string {
  if (ehOficial(postoGrad)) return "";
  const incl = paraData(dataInclusao ?? null);
  if (incl && !ehData1969(dataInclusao)) {
    const depoisDe = (anos: number) => new Date(incl.getFullYear() + anos, incl.getMonth(), incl.getDate());
    if (hoje <= depoisDe(5)) return "BOM";
    if (hoje <= depoisDe(10)) return "ÓTIMO";
    return "EXCEPCIONAL";
  }
  const ano = anoDaBarra(String(barra || "").replace(/^\D+/, ""));
  if (!ano) return "";
  const n = hoje.getFullYear() - ano;
  if (n < 0 || n === 5 || n === 10) return "";
  return n < 5 ? "BOM" : n < 10 ? "ÓTIMO" : "EXCEPCIONAL";
}
