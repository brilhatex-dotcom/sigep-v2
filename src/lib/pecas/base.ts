/* =========================================================================
   PEÇAS DOS PROCEDIMENTOS — o que é uma peça e como o texto dela é escrito

   Cada peça tem a explicação (o que é, quem faz, prazo, base legal) e um
   modelo que já sai preenchido com os dados do procedimento. O que falta
   completar fica entre [colchetes].

   O texto é simples, uma linha por parágrafo; o começo da linha diz o jeito:
     # título      > centralizado      >> bloco à direita (Do / Ao / Assunto)
     ~ sem recuo   | a | b | tabela    @ NOME | Função (assinatura)
     @@ A | função ;; B | função (duas assinaturas lado a lado)
     sem nada = parágrafo comum
   Quem edita na tela não vê esses sinais: mexe direto na folha.
   ========================================================================= */

export type Papel = "autoridade" | "encarregado" | "escrivao";
export type Fonte = "manual" | "18bpm" | "ips" | "cppm" | "rde";

export type Pessoa = { nome: string; matricula: string; idPm: string };

export type Dados = {
  tipo: string;
  numero: string;        // "001/2026 – 18º BPM"
  portaria: string;      // "001/2026 – 18º BPM"
  dataPortaria: string;  // "22 de dezembro de 2026"
  objeto: string;
  ofendido: string;
  encarregado: Pessoa;
  escrivao: Pessoa;
  envolvido: Pessoa;
  comandante: string;
  hoje: string;          // AAAA-MM-DD
  oficio: string;        // "003/2026"
  pessoa: string;        // de quem é esta via (testemunha, sindicado…)
};

export type Peca = {
  id: string;
  fase: string;
  titulo: string;
  quem: Papel;
  oque: string;
  base?: string;
  prazo?: string;
  modelo: string;                       // "Apêndice IX", "IPM do 18º BPM"…
  fonte: Fonte;
  quando?: string;                      // só em alguns casos (peça opcional)
  semEscrivao?: "opcional";             // sem escrivão, deixa de ser obrigatória
  repete?: boolean;                     // pode ter várias vias
  pessoa?: string;                      // pergunta "de quem?" ao abrir
  faz?: string;                         // quem faz, quando não é um dos papéis (FATD)
  basta?: string[];                     // pronta também quando uma destas estiver pronta
  formulario?: boolean;                 // abre o formulário oficial, sem folha para escrever
  cabecalho?: "comando-geral";
  texto: (d: Dados) => string;
};

/* ---------------- datas ---------------- */

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const UNID = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];

function ate99(n: number): string {
  if (n < 20) return UNID[n];
  return UNID[n % 10] ? `${DEZ[Math.floor(n / 10)]} e ${UNID[n % 10]}` : DEZ[Math.floor(n / 10)];
}
function partes(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
/* "22 de dezembro de 2026" */
export function dataLonga(iso: string): string {
  const p = partes(iso);
  return p ? `${p[2] === 1 ? "1º" : p[2]} de ${MESES[p[1] - 1]} de ${p[0]}` : "";
}
/* "Aos vinte e dois dias do mês de dezembro do ano de dois mil e vinte e seis" */
export function aosDias(iso: string): string {
  const p = partes(iso);
  if (!p) return "Aos [dia] dias do mês de [mês] do ano de [ano]";
  const ano = p[0] > 2000 && p[0] < 2100 ? `dois mil e ${ate99(p[0] - 2000)}` : String(p[0]);
  const dia = p[2] === 1 ? "Ao primeiro dia" : `Aos ${ate99(p[2])} dias`;
  return `${dia} do mês de ${MESES[p[1] - 1]} do ano de ${ano}`;
}

/* ---------------- pedaços que se repetem ---------------- */

export const CMT = "Comandante do 18º BPM";
export const v = (valor: string, falta: string) => (valor || "").trim() || `[${falta}]`;
export const maiusc = (t: string) => t.toLocaleUpperCase("pt-BR");
export const enc = (d: Dados) => v(d.encarregado.nome, "posto e nome do encarregado");
export const esc = (d: Dados) => v(d.escrivao.nome, "posto/graduação e nome do escrivão");
export const acusado = (d: Dados) => v(d.pessoa || d.envolvido.nome, "posto/graduação e nome do militar");
export const cmt = (d: Dados) => v(d.comandante, "posto e nome do comandante");
export const objeto = (d: Dados) => v(d.objeto, "breve relato dos fatos").replace(/[.\s]+$/, "");
export const quartel = (d: Dados) => `> Quartel do 18º BPM, em Presidente Dutra-MA, ${dataLonga(d.hoje)}.`;
export const localData = (d: Dados) => `> Presidente Dutra-MA, ${dataLonga(d.hoje)}.`;
export const assina = (nome: string, papel: string) => `@ ${maiusc(nome)} | ${papel}`;
export const comDados = (p: Pessoa, falta: string) => {
  const extra = [p.matricula ? `matrícula nº ${p.matricula}` : "matrícula nº [matrícula]", p.idPm ? `ID nº ${p.idPm}` : "ID nº [ID]"];
  return `${v(p.nome, falta)}, ${extra.join(", ")}`;
};
export const temEscrivao = (d: Dados) => !!d.escrivao.nome.trim();

export function oficio(d: Dados, sigla: string, bloco: string[], corpo: string[], nome: string, papel: string): string {
  return [
    localData(d),
    `~ Ofício nº ${d.oficio} – ${sigla}`,
    "",
    ...bloco.map((l) => `>> ${l}`),
    "",
    ...corpo,
    "",
    "Respeitosamente,",
    assina(nome, papel),
  ].join("\n");
}

/* ---------------- texto → blocos (tela, PDF e Word usam o mesmo) ---------------- */

export type Bloco =
  | { t: "titulo" | "centro" | "direita" | "solto" | "p"; x: string }
  | { t: "vazio" }
  | { t: "tabela"; linhas: string[][] }
  | { t: "assina"; quem: { nome: string; papel: string }[] };

const par = (s: string) => {
  const [nome, ...r] = s.split("|");
  return { nome: nome.trim(), papel: r.join("|").trim() };
};
export function blocosDe(texto: string): Bloco[] {
  const out: Bloco[] = [];
  for (const crua of String(texto || "").replace(/\r/g, "").split("\n")) {
    const l = crua.trim();
    if (!l) out.push({ t: "vazio" });
    else if (l.startsWith("# ")) out.push({ t: "titulo", x: l.slice(2).trim() });
    else if (l.startsWith(">> ")) out.push({ t: "direita", x: l.slice(3).trim() });
    else if (l.startsWith("> ")) out.push({ t: "centro", x: l.slice(2).trim() });
    else if (l.startsWith("~ ")) out.push({ t: "solto", x: l.slice(2).trim() });
    else if (l.startsWith("@@ ")) out.push({ t: "assina", quem: l.slice(3).split(";;").map(par) });
    else if (l.startsWith("@ ")) out.push({ t: "assina", quem: [par(l.slice(2))] });
    else if (l.startsWith("|")) {
      const cels = l.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const ult = out[out.length - 1];
      if (ult && ult.t === "tabela") ult.linhas.push(cels);
      else out.push({ t: "tabela", linhas: [cels] });
    } else out.push({ t: "p", x: l });
  }
  return out;
}

/* blocos → texto (o que a tela grava). Uma quebra dentro do bloco viraria outro
   parágrafo, e "|" viraria outra célula: por isso são trocados. */
const limpo = (t: string) => t.replace(/\s*[\r\n]+\s*/g, " ");
const celula = (t: string) => limpo(t).replace(/\|/g, "/").trim();
const SINAL: Record<string, string> = { titulo: "# ", centro: "> ", direita: ">> ", solto: "~ ", p: "" };
export function textoDe(blocos: Bloco[]): string {
  return blocos.map((b) => {
    if (b.t === "vazio") return "";
    if (b.t === "tabela") return b.linhas.map((l) => `| ${l.map(celula).join(" | ")} |`).join("\n");
    if (b.t === "assina") {
      const q = b.quem.map((x) => `${celula(x.nome).replace(/;;/g, ";")} | ${celula(x.papel).replace(/;;/g, ";")}`);
      return `${q.length > 1 ? "@@" : "@"} ${q.join(" ;; ")}`;
    }
    const x = limpo(b.x).trim();
    // um parágrafo comum que comece com um dos sinais vira "sem recuo" para não ser lido como outra coisa
    return b.t === "p" && /^([#>~@|]|>>|@@)/.test(x) ? `~ ${x}` : x || b.t === "p" ? SINAL[b.t] + x : "";
  }).join("\n");
}

/* Medidas da folha (twips), iguais na tela, no PDF e no Word. */
export function medidas(t: Bloco["t"]): { alinhar: "center" | "justify" | "left"; negrito: boolean; recuo: number; esquerda: number; altura: number; depois: number } {
  switch (t) {
    case "titulo": return { alinhar: "center", negrito: true, recuo: 0, esquerda: 0, altura: 276, depois: 160 };
    case "centro": return { alinhar: "center", negrito: false, recuo: 0, esquerda: 0, altura: 276, depois: 120 };
    case "direita": return { alinhar: "left", negrito: false, recuo: 0, esquerda: 3900, altura: 252, depois: 0 };
    case "solto": return { alinhar: "justify", negrito: false, recuo: 0, esquerda: 0, altura: 324, depois: 80 };
    default: return { alinhar: "justify", negrito: false, recuo: 1134, esquerda: 0, altura: 324, depois: 120 };
  }
}
/* A data e o último parágrafo vão para a mesma folha da assinatura (ela nunca fica sozinha). */
export const juntoDaAssinatura = (b: Bloco[], i: number) => b[i].t !== "assina" && b.slice(i + 1, i + 4).some((x) => x.t === "assina");

/* "Assunto: ..." — o rótulo do bloco à direita sai em negrito. */
export const rotuloDe = (x: string) => /^(Do|Da|Ao|À|Assunto|Ref\.?|Anexo):/.exec(x)?.[0] || "";

/* Campos que ainda faltam preencher. */
export const camposFaltando = (texto: string): number => (String(texto || "").match(/\[[^\[\]\n]+\]/g) || []).length;

/* Número do ofício escrito no texto ("Ofício nº 003/2026 – SIND" → 3). */
export function numeroDoOficio(texto: string): number {
  const m = /^~?\s*Of[ií]cio n[º°o.]*\s*(\d+)\s*\//im.exec(texto || "");
  return m ? Number(m[1]) : 0;
}
