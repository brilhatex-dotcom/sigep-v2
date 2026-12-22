/* =========================================================================
   O TEXTO LIVRE É ESTE MILITAR?

   No cadastro do procedimento, o encarregado e o escrivão são texto ("SD PM
   169/24 Fulano de Tal"). É por esse texto que eles ganham acesso aos autos,
   então a conferência é dupla: o nº/barra E o nome. Bater só um dos dois não
   basta. Sem nº/barra no texto (oficiais), o nome tem de ser o completo.
   ========================================================================= */

export type MilitarConferir = { numeroBarra?: string | null; nome?: string | null; nomeGuerra?: string | null };

const PARTICULAS = new Set(["DA", "DE", "DO", "DAS", "DOS", "E"]);
const POSTOS = new Set([
  "CEL", "CORONEL", "TC", "TEN", "TENENTE", "MAJ", "MAJOR", "CAP", "CAPITAO", "ASP", "ASPIRANTE", "OF", "OFICIAL", "A",
  "SUB", "SUBTEN", "SUBTENENTE", "ST", "SGT", "SARGENTO", "CB", "CABO", "SD", "SOLDADO", "PM", "PMMA", "SR", "RR", "N", "NO", "Nº",
]);

function palavras(t: string): string[] {
  return String(t || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9/ºª° ]+/g, " ").split(/\s+/).filter(Boolean);
}
const nomes = (t: string) => palavras(t).filter((w) => !/\d/.test(w) && !PARTICULAS.has(w));

export function barraDe(t: string): string {
  const m = /(\d{1,5})\s*\/\s*(\d{4}|\d{2})(?!\d)/.exec(String(t || ""));
  return m ? `${Number(m[1])}/${m[2].slice(-2)}` : "";
}

/* As palavras do nome no texto, sem o posto, o quadro e o número. */
export function nomeNoTexto(texto: string): string[] {
  const w = palavras(texto).filter((x) => !/\d/.test(x));
  let i = 0;
  while (i < w.length && (POSTOS.has(w[i]) || /^Q[OP][A-Z]{1,5}$/.test(w[i]))) i++;
  return w.slice(i).filter((x) => !PARTICULAS.has(x));
}

export function casaMilitar(texto: string, m: MilitarConferir): boolean {
  const doTexto = nomeNoTexto(texto);
  if (!doTexto.length) return false;
  const completo = nomes(m.nome || "");
  const conhecidos = new Set([...completo, ...nomes(m.nomeGuerra || "")]);
  const barra = barraDe(texto);
  if (barra) return barraDe(m.numeroBarra || "") === barra && doTexto.every((x) => conhecidos.has(x));
  return completo.length >= 2 && doTexto.join(" ") === completo.join(" ");
}
