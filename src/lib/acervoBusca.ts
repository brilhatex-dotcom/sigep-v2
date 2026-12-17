/* =========================================================================
   BUSCA DO ACERVO DISCIPLINAR — normalização (tela e servidor)

   O P/1 procura do jeito que lembra: "ipm 003", "IPM 3", "ipm 3/26",
   "sind 12/2025", "Portaria IPM nº 003-2026". Para tudo isso achar o mesmo
   arquivo, o caminho de cada arquivo vira uma lista de PALAVRAS:
     · sem acento, minúsculo, pontuação vira espaço;
     · número sem zero à esquerda ("003" → "3");
     · ano de 4 dígitos também em 2 ("2026" → "2026" e "26");
     · "nº", "n°", "no" (de número) somem;
     · sinônimos: "sindicancia" ↔ "sind", "portaria" ↔ "port".
   A busca acha o arquivo quando TODAS as palavras pedidas estão nele.
   ========================================================================= */

const SINONIMOS: Record<string, string[]> = {
  sindicancia: ["sind"],
  sindicancias: ["sind"],
  sind: ["sindicancia"],
  portaria: ["port"],
  port: ["portaria"],
  relatorio: ["rel"],
  solucao: ["sol"],
  precatoria: ["precatoria"],
};

const DESCARTAR = new Set(["n", "no", "nr", "num", "numero", "o", "a", "de", "do", "da", "dos", "das", "e"]);

function semAcento(t: string): string {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/* Palavras de um texto, já normalizadas (a ordem é mantida). */
export function palavrasAcervo(texto: string): string[] {
  const base = semAcento(texto)
    .replace(/n[ºo°]\s*(?=\d)/g, " ")      // "nº003" → " 003"
    .replace(/(\d)([a-z])/g, "$1 $2")       // "003ipm" → "003 ipm"
    .replace(/([a-z])(\d)/g, "$1 $2")       // "ipm003" → "ipm 003"
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const out: string[] = [];
  for (const w of base.split(" ")) {
    if (!w || DESCARTAR.has(w)) continue;
    out.push(/^\d+$/.test(w) ? String(Number(w)) : w);
  }
  return out;
}

const TIPOS = ["ipm", "sind", "sindicancia", "fatd", "ips"];

/* Pasta "geral", que cita vários tipos ao mesmo tempo — "16- PROCEDIMENTOS
   (SIND, IPM E FATD)", "ARQUIVO---SIND---IPM": não diz de qual tipo é o
   arquivo. Se entrasse no índice, todo arquivo do acervo "teria" ipm, e
   "ipm 003" acharia também o FATD 003. O nome do arquivo nunca é descartado. */
function pastaGeral(segmento: string): boolean {
  const ws = new Set(palavrasAcervo(segmento).map((w) => (w === "sindicancia" ? "sind" : w)));
  return TIPOS.filter((t) => t !== "sindicancia" && ws.has(t)).length >= 2;
}

/* Texto indexado do arquivo: " palavra palavra ... " (com espaço nas pontas,
   para achar a palavra inteira com LIKE '% x %'). Acrescenta os anos em 2
   dígitos e os sinônimos. */
export function indiceAcervo(caminho: string): string {
  const segs = String(caminho || "").split("/").filter(Boolean);
  const nome = segs.pop() || "";
  const ps = palavrasAcervo([...segs.filter((s) => !pastaGeral(s)), nome].join(" "));
  const extra: string[] = [];
  for (const w of ps) {
    if (/^20\d\d$/.test(w)) extra.push(String(Number(w.slice(2))));
    for (const s of SINONIMOS[w] ?? []) extra.push(s);
  }
  return ` ${[...ps, ...extra].join(" ")} `;
}

/* Termos da busca (cada um precisa estar no índice). */
export function termosAcervo(q: string): string[] {
  return Array.from(new Set(palavrasAcervo(q))).slice(0, 8);
}

/* Nota para ordenar os achados: termos no NOME valem mais que na pasta, e
   "ipm 3" juntinho (tipo seguido do número) vale mais ainda. */
export function notaAcervo(nome: string, caminho: string, termos: string[]): number {
  const n = ` ${palavrasAcervo(nome).join(" ")} `;
  const c = ` ${palavrasAcervo(caminho).join(" ")} `;
  let nota = 0;
  for (const t of termos) if (n.includes(` ${t} `)) nota += 2;
  const seq = ` ${termos.join(" ")} `;
  if (termos.length > 1 && n.includes(seq)) nota += 5;
  else if (termos.length > 1 && c.includes(seq)) nota += 3;
  return nota;
}

/* "16- PROCEDIMENTOS/FATD/2026" → ["16- PROCEDIMENTOS", "FATD", "2026"] */
export function partesCaminho(pasta: string): string[] {
  return String(pasta || "").split("/").filter(Boolean);
}

export function tamanhoLegivel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB`;
  return `${(bytes / 1073741824).toFixed(2).replace(".", ",")} GB`;
}
