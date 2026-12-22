/* Arquivo do levantamento de procedimentos (JSON): uma lista, cada um com "tipo".
   Usado na aba de cada tipo e no Controle (que importa todos de uma vez). */

export function dataParaISO(v: string): string {
  const s = (v || "").trim();
  const br = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/);
  if (br) { const a = br[3].length === 2 ? "20" + br[3] : br[3]; return `${a}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`; }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : "";
}

const CAMPOS_JSON = ["numero", "envolvido", "objeto", "encarregado", "portaria", "dataInstauracao", "status", "obs", "escrivao", "testemunhas", "ofendido", "especie", "prazo"];

/* null = não é JSON (pode ser texto colado do Excel). Sem `tipo`, traz todos. */
export function lerLevantamento(texto: string, tipo = "", statusPadrao = "Concluído"): any[] | null {
  const t = texto.replace(/^\uFEFF/, "").trim();
  if (!t.startsWith("[") && !t.startsWith("{")) return null;
  try {
    const bruto = JSON.parse(t);
    const lista: any[] = Array.isArray(bruto) ? bruto : Array.isArray(bruto?.procedimentos) ? bruto.procedimentos : [];
    return lista
      .filter((x) => x && typeof x === "object" && (!tipo || !x.tipo || String(x.tipo) === tipo))
      .map((x) => {
        const o: any = { tipo: String(x.tipo || tipo) };
        for (const c of CAMPOS_JSON) o[c] = String(x[c] ?? "").trim();
        o.dataInstauracao = dataParaISO(o.dataInstauracao);
        o.status = o.status || statusPadrao;
        return o;
      })
      .filter((o) => o.numero || o.envolvido || o.objeto);
  } catch { return []; }
}
