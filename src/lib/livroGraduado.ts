import { classificarPatente } from "@/lib/patentes";

/* =========================================================================
   LIVRO DO GRADUADO — a PARTE DIÁRIA DO ADJUNTO DE DIA

   O graduado da Rádio Patrulha da sede (na escala: "ADJUNTO DE DIA") registra
   todo dia, ao SubCmt, como foi o serviço: parada diária, instalações do
   quartel, a viatura (KM), as ocorrências e a passagem de serviço. Era um
   livro de capa dura; aqui vira formulário com a MESMA ordem do livro, e a
   folha impressa sai no mesmo desenho.

   Este arquivo é só regra e texto (serve à tela e ao servidor; nada de banco).
   O dia da parte é o dia em que o serviço COMEÇA (serviço de 24h: "22 p/ 23").
   ========================================================================= */

// "S/A" (sem alteração) por padrão; "C/A" leva o que houve
export type Alteracao = { ca: boolean; texto: string };

export type Viatura = {
  prefixo: string;
  kmInicial: string;
  kmAbastecimento: string;
  litros: string;
  kmFinal: string;
};

export type Ocorrencia = { descricao: string; bo: string };

export type DadosParte = {
  adjuntoId: string;
  adjuntoNome: string;         // "3º Sgt PM 88/07 Gomes"
  substitutoId: string;
  substitutoNome: string;      // quem assume: o adjunto do dia seguinte
  parada: Alteracao;
  fisica: Alteracao;
  eletrica: Alteracao;
  hidraulica: Alteracao;
  viaturas: Viatura[];
  ocorrenciasPm: Ocorrencia[];        // vazia = S/A
  ocorrenciasDiversas: Ocorrencia[];  // vazia = S/A
  passagem: string;
  passagemEditada: boolean;    // mexeu no texto: o padrão não sobrescreve mais
  observacoes: string;
};

export type StatusParte = "rascunho" | "encerrada" | "vistada";
export type ModoAssinatura = "sigep" | "govbr" | "punho";

export const ROTULO_STATUS: Record<StatusParte, string> = {
  rascunho: "Em preenchimento",
  encerrada: "Encerrada — aguarda visto",
  vistada: "Visto do SubCmt",
};

export const ROTULO_MODO: Record<ModoAssinatura, string> = {
  sigep: "Assinatura SIGEP",
  govbr: "Assinatura gov.br",
  punho: "Assinatura a punho",
};

/* Ocorrências mais comuns da RP — escolher preenche a descrição, que continua
   editável ("Ocorrência de briga com lesão corporal"). */
export const TIPOS_OCORRENCIA = [
  "briga com lesão corporal",
  "acidente de trânsito com vítimas",
  "acidente de trânsito sem vítimas",
  "violência doméstica",
  "perturbação do sossego",
  "desinteligência",
  "ameaça",
  "furto",
  "roubo",
  "dano",
  "embriaguez ao volante",
  "porte ilegal de arma de fogo",
  "tráfico de drogas",
  "homicídio",
  "tentativa de homicídio",
  "apoio a outros órgãos",
] as const;

export function parteVazia(): DadosParte {
  const sa = (): Alteracao => ({ ca: false, texto: "" });
  return {
    adjuntoId: "", adjuntoNome: "", substitutoId: "", substitutoNome: "",
    parada: sa(), fisica: sa(), eletrica: sa(), hidraulica: sa(),
    viaturas: [viaturaVazia()],
    ocorrenciasPm: [], ocorrenciasDiversas: [],
    passagem: "", passagemEditada: false, observacoes: "",
  };
}

export function viaturaVazia(prefixo = "", kmInicial = ""): Viatura {
  return { prefixo, kmInicial, kmAbastecimento: "", litros: "", kmFinal: "" };
}

const corta = (v: unknown, max: number) => String(v ?? "").slice(0, max);

/* O que vem do navegador passa por aqui antes de ir para o banco: só os
   campos conhecidos, com tamanho limitado. */
export function normalizarDados(o: any): DadosParte {
  const base = parteVazia();
  const alt = (a: any): Alteracao => ({ ca: !!a?.ca, texto: corta(a?.texto, 2000) });
  const viat = (v: any): Viatura => ({
    prefixo: corta(v?.prefixo, 20).toUpperCase(),
    kmInicial: soDigitos(v?.kmInicial, 9),
    kmAbastecimento: soDigitos(v?.kmAbastecimento, 9),
    litros: corta(v?.litros, 10).replace(/[^\d.,]/g, ""),
    kmFinal: soDigitos(v?.kmFinal, 9),
  });
  const oc = (x: any): Ocorrencia => ({ descricao: corta(x?.descricao, 1500), bo: corta(x?.bo, 40) });
  const lista = <T,>(a: any, f: (x: any) => T, max: number): T[] => (Array.isArray(a) ? a.slice(0, max).map(f) : []);
  return {
    adjuntoId: corta(o?.adjuntoId, 40),
    adjuntoNome: corta(o?.adjuntoNome, 120),
    substitutoId: corta(o?.substitutoId, 40),
    substitutoNome: corta(o?.substitutoNome, 120),
    parada: alt(o?.parada), fisica: alt(o?.fisica), eletrica: alt(o?.eletrica), hidraulica: alt(o?.hidraulica),
    viaturas: lista(o?.viaturas, viat, 10),
    ocorrenciasPm: lista(o?.ocorrenciasPm, oc, 40),
    ocorrenciasDiversas: lista(o?.ocorrenciasDiversas, oc, 60),
    passagem: corta(o?.passagem, 3000) || base.passagem,
    passagemEditada: !!o?.passagemEditada,
    observacoes: corta(o?.observacoes, 4000),
  };
}

function soDigitos(v: unknown, max: number): string {
  return String(v ?? "").replace(/\D/g, "").slice(0, max);
}

// "139966" -> "139.966"
export function kmBR(v: string | number | null | undefined): string {
  const n = String(v ?? "").replace(/\D/g, "");
  if (!n) return "";
  return Number(n).toLocaleString("pt-BR");
}

// KM rodado = final − inicial (null quando falta um dos dois ou não fecha)
export function kmRodado(v: Viatura): number | null {
  const ini = Number(v.kmInicial || NaN), fim = Number(v.kmFinal || NaN);
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || !v.kmInicial || !v.kmFinal) return null;
  return fim >= ini ? fim - ini : null;
}

/* A frase da ocorrência como no livro:
   "Ocorrência de briga com lesão corporal de acordo com o B.O. de nº 1153-22112026." */
export function fraseOcorrencia(o: Ocorrencia): string {
  const d = o.descricao.trim().replace(/[.;\s]+$/, "");
  const bo = o.bo.trim();
  if (!d && !bo) return "";
  const corpo = d || "Ocorrência";
  return bo ? `${corpo} de acordo com o B.O. de nº ${bo}.` : `${corpo}.`;
}

export function descricaoDoTipo(tipo: string): string {
  return tipo ? `Ocorrência de ${tipo}` : "";
}

export function textoPassagemPadrao(substitutoNome: string): string {
  const quem = substitutoNome.trim() || "____________________";
  return `Fiz o serviço de adjunto de dia cumprindo todas as ordens e normas em vigor, as quais transmito ao meu substituto legal, o ${quem}.`;
}

// ---------------------------------------------------------------- datas

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function ehDataISO(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
}

export function diaSeguinte(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function dataBR(iso: string): string {
  return ehDataISO(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";
}

/* "22 p/ 23 de novembro de 2026", "30 de novembro p/ 01 de dezembro de 2026",
   "31 de dezembro de 2026 p/ 01 de janeiro de 2027". */
export function servicoPorExtenso(iso: string): string {
  if (!ehDataISO(iso)) return "";
  const fim = diaSeguinte(iso);
  const [a1, m1, d1] = iso.split("-");
  const [a2, m2, d2] = fim.split("-");
  const mes = (m: string) => MESES[Number(m) - 1];
  if (a1 !== a2) return `${d1} de ${mes(m1)} de ${a1} p/ ${d2} de ${mes(m2)} de ${a2}`;
  if (m1 !== m2) return `${d1} de ${mes(m1)} p/ ${d2} de ${mes(m2)} de ${a2}`;
  return `${d1} p/ ${d2} de ${mes(m2)} de ${a2}`;
}

// "agora" no fuso do Batalhão: o serviço vira às 08h (antes disso, ainda é o de ontem)
export function servicoAtualISO(agora: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const v = (t: string) => p.find((x) => x.type === t)?.value || "";
  const hoje = `${v("year")}-${v("month")}-${v("day")}`;
  return Number(v("hour")) < 8 ? diaAnterior(hoje) : hoje;
}

// ---------------------------------------------------------------- militar

const ABREV: [RegExp, string][] = [
  [/^coronel$/i, "Cel"], [/^tenente[- ]coronel$/i, "TC"], [/^major$/i, "Maj"], [/^capit[aã]o$/i, "Cap"],
  [/^1[º°o]?\s*tenente$/i, "1º Ten"], [/^2[º°o]?\s*tenente$/i, "2º Ten"], [/^aspirante/i, "Asp Of"],
  [/^subtenente$/i, "ST"], [/^1[º°o]?\s*sargento$/i, "1º Sgt"], [/^2[º°o]?\s*sargento$/i, "2º Sgt"],
  [/^3[º°o]?\s*sargento$/i, "3º Sgt"], [/^cabo$/i, "Cb"], [/^soldado$/i, "Sd"],
];

function capitaliza(t: string): string {
  const liga = new Set(["da", "de", "do", "das", "dos", "e"]);
  return t.toLocaleLowerCase("pt-BR").split(/\s+/).filter(Boolean)
    .map((w, i) => (i > 0 && liga.has(w) ? w : w.charAt(0).toLocaleUpperCase("pt-BR") + w.slice(1))).join(" ");
}

/* Como o militar sai na parte: "3º Sgt PM 88/07 Gomes" (posto, quadro, nº/barra
   e nome de guerra — o jeito que o livro escreve). */
export function nomeNaParte(m: {
  postoGrad?: string | null; quadro?: string | null; numeroBarra?: string | null; nomeGuerra?: string | null; nome?: string | null;
} | null | undefined): string {
  if (!m) return "";
  const postoTxt = String(m.postoGrad || "").trim();
  const abrev = ABREV.find(([re]) => re.test(postoTxt))?.[1] || postoTxt;
  const ordem = classificarPatente(postoTxt || null).ordem;
  const oficial = ordem >= 1 && ordem <= 7;
  const quadro = oficial ? (String(m.quadro || "").trim().toUpperCase() || "PM") : "PM";
  const barra = String(m.numeroBarra || "").trim();
  let guerra = String(m.nomeGuerra || "").trim();
  if (!guerra) {
    const partes = String(m.nome || "").trim().split(/\s+/).filter(Boolean);
    guerra = partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : partes[0] || "";
  }
  return [abrev, quadro, /\d/.test(barra) ? barra : "", capitaliza(guerra)].filter(Boolean).join(" ").trim();
}

// ---------------------------------------------------------------- resumo

// quantas coisas "com alteração" a parte tem (para a lista do livro)
export function contarAlteracoes(d: DadosParte): number {
  return [d.parada, d.fisica, d.eletrica, d.hidraulica].filter((a) => a.ca).length
    + d.ocorrenciasPm.length + d.ocorrenciasDiversas.length;
}

/* O que falta para ENCERRAR (passar o serviço). Rascunho salva incompleto. */
export function pendenciasParaEncerrar(d: DadosParte): string[] {
  const falta: string[] = [];
  if (!d.adjuntoNome.trim()) falta.push("o adjunto de dia");
  for (const [rot, a] of [["Parada diária", d.parada], ["Instalação física", d.fisica], ["Instalação elétrica", d.eletrica], ["Instalação hidráulica", d.hidraulica]] as const) {
    if (a.ca && !a.texto.trim()) falta.push(`o que houve em "${rot}" (marcada C/A)`);
  }
  d.viaturas.forEach((v, i) => {
    const vazia = !v.prefixo && !v.kmInicial && !v.kmFinal && !v.kmAbastecimento && !v.litros;
    if (vazia) return;
    const n = `viatura ${v.prefixo || i + 1}`;
    if (!v.prefixo) falta.push(`o prefixo da viatura ${i + 1}`);
    if (!v.kmInicial) falta.push(`o KM inicial da ${n}`);
    if (!v.kmFinal) falta.push(`o KM final da ${n}`);
    if (v.kmInicial && v.kmFinal && Number(v.kmFinal) < Number(v.kmInicial)) falta.push(`KM final menor que o inicial na ${n}`);
  });
  [...d.ocorrenciasPm, ...d.ocorrenciasDiversas].forEach((o, i) => {
    if (!o.descricao.trim()) falta.push(`a descrição da ocorrência ${i + 1}`);
  });
  if (!d.passagem.trim()) falta.push("o texto da passagem de serviço");
  return falta;
}

/* Conteúdo que a assinatura SIGEP lacra (qualquer mudança depois quebra o
   lacre): o dia, o adjunto e tudo o que foi registrado. */
export function conteudoAssinado(data: string, d: DadosParte): string {
  return JSON.stringify({ tipo: "livro_graduado", data, ...d });
}

// ---------------------------------------------------------------- pesquisa

/* Texto da parte como se lê na folha: é nele que a pesquisa procura (nomes,
   datas, viatura, KM, ocorrências, nº de B.O., passagem, observações). */
export function textoParaBusca(data: string, d: DadosParte): string {
  // só o que teve ALTERAÇÃO entra: "S/A" em toda parte faria "elétrica" achar todas
  const alt = (rot: string, a: Alteracao) => (a.ca ? `${rot} C/A ${a.texto}` : "");
  const partes = [
    `Serviço de ${servicoPorExtenso(data)} (${dataBR(data)})`,
    `Adjunto de dia ${d.adjuntoNome}`,
    d.substitutoNome && `Substituto legal ${d.substitutoNome}`,
    alt("Parada diária", d.parada),
    alt("Instalação física", d.fisica), alt("Instalação elétrica", d.eletrica), alt("Instalação hidráulica", d.hidraulica),
    ...d.viaturas.filter((v) => v.prefixo || v.kmInicial || v.kmFinal).map((v) => {
      const rod = kmRodado(v);
      return `Viatura ${v.prefixo} KM inicial ${kmBR(v.kmInicial)} KM abastecimento ${kmBR(v.kmAbastecimento)} litros ${v.litros} KM final ${kmBR(v.kmFinal)} KM rodado ${rod === null ? "" : kmBR(rod)}`;
    }),
    ...d.ocorrenciasPm.map((o, i) => `Ocorrência policial militar ${i + 1}. ${fraseOcorrencia(o)}`),
    ...d.ocorrenciasDiversas.map((o, i) => `Ocorrência diversa ${i + 1}. ${fraseOcorrencia(o)}`),
    `Passagem de serviço: ${d.passagem}`,
    d.observacoes && `Observações: ${d.observacoes}`,
  ];
  return partes.filter(Boolean).join(" · ").replace(/\s+/g, " ").trim();
}

/* Minúsculas e sem acento, LETRA A LETRA (cada caractere vira um só): assim a
   posição do achado no texto normalizado é a mesma no texto original, e dá
   para recortar o trecho certo para mostrar. */
export function normalizarBusca(t: string): string {
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const base = c.normalize("NFD").replace(/[̀-ͯ]/g, "") || c;
    out += (base.toLowerCase()[0] || c);
  }
  return out;
}

/* Versão do texto de pesquisa: mudou o que entra em textoParaBusca, sobe o
   número — as partes gravadas com a versão anterior são refeitas sozinhas. */
export const VERSAO_BUSCA = 2;

// "briga  B.O. 1153" -> ["briga", "b.o.", "1153"] (até 8 termos)
export function termosBusca(q: string): string[] {
  return normalizarBusca(String(q || "")).split(/\s+/).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 8);
}

// recorte do texto em volta do primeiro termo achado
export function trechoDaBusca(texto: string, termos: string[], raio = 70): string {
  const norm = normalizarBusca(texto);
  let pos = -1;
  for (const t of termos) { const p = norm.indexOf(t); if (p >= 0 && (pos < 0 || p < pos)) pos = p; }
  if (pos < 0) return texto.slice(0, raio * 2) + (texto.length > raio * 2 ? "…" : "");
  const ini = Math.max(0, pos - raio);
  const fim = Math.min(texto.length, pos + raio);
  return `${ini > 0 ? "…" : ""}${texto.slice(ini, fim).trim()}${fim < texto.length ? "…" : ""}`;
}
