/* =========================================================================
   PERMUTAS DO FORMULÁRIO (Google Planilhas) — parte comum (tela e servidor)

   Os policiais pedem a permuta no formulário do Google; as respostas caem na
   planilha "Solicitação de Permuta - 18ºBPM". Um script dentro da planilha
   manda cada linha para o SIGEP, e a permuta aparece na ESCALA DO DIA
   esperando a aprovação de quem faz a escala:

     · dia da permuta  → o SOLICITADO cobre a vaga do SOLICITANTE;
     · dia do retorno  → o SOLICITANTE cobre a vaga do SOLICITADO.

   Cada lado é aprovado (ou recusado) separadamente, no dia dele. Aprovar só
   lança o nome na vaga, como o "+ permuta" da escala: depois dá para editar
   ou excluir livremente, como sempre.
   ========================================================================= */

export type EstadoLado = "pendente" | "aprovada" | "recusada" | "cancelada" | "historico" | "substituida";

export type LadoPermuta = {
  estado: EstadoLado;
  por?: string | null;   // quem aprovou/recusou
  em?: string | null;    // ISO
  semAviso?: boolean;    // aprovada fora da folha: o escalante mandou não avisar mais
  vistos?: string[];     // policiais que já viram a decisão no sino
  cienteAfast?: boolean; // aprovada sabendo que o substituto está afastado: não avisa de novo
  /* a DATA mudou na planilha depois de aprovada: o que valia antes, e que pode
     ainda estar na folha daquele dia */
  antes?: { data: string; por?: string | null; em?: string | null; vistos?: string[] };
};

/* Um lado (dia da permuta ou do retorno) resumido — para conferir a folha dos
   outros dias e os serviços em dias seguidos sem baixar tudo de cada pedido. */
export type LadoFuturo = {
  id: string; lado: "permuta" | "retorno"; data: string;
  estado: "pendente" | "aprovada" | "mudou";  // "mudou": aprovada nesta data, que depois foi trocada na planilha
  nova?: string;                              // (mudou) a data que está agora na planilha
  titularId: string; substitutoId: string; dispensa: boolean; semAviso: boolean; cienteAfast?: boolean;
};

export const AVISO_RETORNO = "retorno: a planilha não tem mais a data";
export const PDF_TENTATIVAS = 3;

/* Assinatura digital gravada no PDF (ver lib/assinaturaPdf). */
export type AssinaturaPdf = {
  nome: string; govbr: boolean; integra: boolean;
  resalvo?: boolean;   // a assinatura está no arquivo, mas ele foi salvo de novo por outro aplicativo
};

/* DISPENSA (apreensão de arma): na planilha vem "DISPENSA ARMA DE FOGO" ou
   "APREENSÃO DE ARMA" no lugar do solicitado. Não é nome de substituto — o
   policial só folga. */
export const textoDeDispensa = (t: string | null | undefined): boolean => /dispensa|apreensao/.test(normCab(String(t || "")));
export function ehDispensa(p: { solicitadoTexto?: string; solicitadoId?: string }): boolean {
  return !p.solicitadoId && textoDeDispensa(p.solicitadoTexto);
}

/* Nº do documento que dá direito à dispensa ("820-09102025", "333351/2026"):
   é digitado na coluna do PDF ou, às vezes, na do e-mail. */
export function documentoDaDispensa(p: { pdf?: string; email?: string }): string {
  return [p.pdf, p.email].map((t) => String(t || "").trim()).find((t) => /\d/.test(t) && !/^https?:|@/i.test(t)) || "";
}

export type PermutaFormulario = {
  id: string;
  recebidoEm: string;
  aba: string;
  linha: number | null;
  carimbo: string;
  pdf: string;
  email: string;
  dataPermuta: string;           // aaaa-mm-dd ("" = não informada)
  dataRetorno: string;           // aaaa-mm-dd ("" = não informada)
  solicitanteTexto: string;      // como está na planilha
  solicitadoTexto: string;
  solicitanteId: string;         // "" = não reconhecido (conferir)
  solicitadoId: string;
  tipo?: "permuta" | "substituicao" | "desconhecido"; // pelo PDF (substituição = FT, sem retorno)
  pdfLeitura?: LeituraPdfPermuta;
  pdfPedidos?: { n: number; em: string };   // vezes que o PDF foi pedido ao script sem dar certo
  /* a data do retorno que a planilha informou; "" = foi apagada lá depois */
  retornoPlanilha?: string;
  divergencias?: string[];       // o que o PDF diz diferente da planilha
  avisos?: string[];             // identificação: nº/barra e nome não batem etc.
  manual?: { solicitante?: boolean; solicitado?: boolean }; // escolhido à mão no "quem é?" / ✎
  servico?: string;              // serviço informado no formulário novo
  motivo?: string;
  ladoPermuta: LadoPermuta | null;
  ladoRetorno: LadoPermuta | null;
};

export type LeituraPdfPermuta = {
  em: string;
  estado: "lido" | "sem_texto" | "sem_acesso" | "erro";
  porImagem?: boolean;          // escaneado, lido por OCR
  versao?: number;              // 2 = o PDF assinado (nº/barra + nome) prevalece sobre a planilha; 3 e 4 = lê as assinaturas
  assinaturas?: AssinaturaPdf[]; // ausente = lido antes de existir esta conferência
  marcaVisual?: boolean;        // sem assinatura digital, mas há imagem além dos brasões (à mão, ou marca do gov.br)
  tentadoEm?: string;           // última tentativa de reler que não deu certo
  solicitanteTexto?: string;
  solicitadoTexto?: string;
  dataPermuta?: string;
  dataRetorno?: string;
};

const partesDoNome = (n: string): string[] =>
  String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z\s]/g, " ")
    .split(/\s+/).filter((t) => t && !["DE", "DA", "DO", "DAS", "DOS", "E"].includes(t));

/* Nome do certificado x nome do cadastro: primeiro e último iguais, e o mais
   curto inteiro dentro do mais longo (um nome do meio a menos não reprova). */
export function mesmoNomeCompleto(a: string, b: string): boolean {
  const x = partesDoNome(a), y = partesDoNome(b);
  if (x.length < 2 || y.length < 2) return false;
  if (x[0] !== y[0] || x[x.length - 1] !== y[y.length - 1]) return false;
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  return curto.every((t) => longo.includes(t));
}

/* Quem precisava assinar assinou? "alerta" = falta assinatura; "manual" = o
   arquivo não permite afirmar, confira com os olhos. null = PDF ainda não
   lido, ou lido antes desta conferência existir. */
export function situacaoAssinaturas(
  p: PermutaFormulario, precisam: { nome: string; exibir: string }[],
): { nivel: "ok" | "alerta" | "manual"; texto: string } | null {
  const l = p.pdfLeitura;
  if (!l?.assinaturas || !precisam.length) return null;
  const a = l.assinaturas;
  if (!a.length) {
    if (l.porImagem || l.estado === "sem_texto") return { nivel: "manual", texto: "PDF escaneado, sem assinatura digital: confira a assinatura no papel" };
    if ((l.versao ?? 0) < 4) return null; // leitura antiga, que confundia: espera a releitura
    if (l.marcaVisual) return { nivel: "manual", texto: "sem assinatura digital, mas parece assinado à mão: abra o PDF e confira" };
    return { nivel: "alerta", texto: "PDF SEM ASSINATURA: abra e confira" };
  }
  const alterada = a.find((s) => !s.integra && !s.resalvo);
  if (alterada) return { nivel: "alerta", texto: `a assinatura de ${alterada.nome} não confere com o arquivo (alterado depois de assinado?)` };
  const pessoas = a.filter((s, i) => a.findIndex((o) => mesmoNomeCompleto(o.nome, s.nome)) === i || partesDoNome(s.nome).length < 2);
  const faltam = precisam.filter((m) => !a.some((s) => mesmoNomeCompleto(s.nome, m.nome)));
  const gov = a.every((s) => s.govbr) ? " no gov.br" : " digitalmente";
  if (!faltam.length && a.some((s) => s.resalvo))
    return { nivel: "ok", texto: `${precisam.length > 1 ? `assinado pelos ${precisam.length}` : "assinado"}${gov} (arquivo salvo de novo depois, por outro aplicativo)` };
  if (!faltam.length) return { nivel: "ok", texto: precisam.length > 1 ? `assinado pelos ${precisam.length}${gov}` : `assinado${gov}` };
  const falta = faltam.map((m) => m.exibir).join(" e ");
  const quem = pessoas.map((s) => s.nome).join(" e ");
  if (pessoas.length < precisam.length) return { nivel: "alerta", texto: `${pessoas.length} de ${precisam.length} assinaturas. Falta: ${falta}. Assinou: ${quem}` };
  return { nivel: "manual", texto: `${pessoas.length} assinatura${pessoas.length > 1 ? "s" : ""}, mas não reconheci a de ${falta}. Assinou: ${quem}` };
}

/* Id do arquivo no Google Drive a partir do link da planilha. */
export function idArquivoDrive(link: string): string {
  const s = String(link || "");
  const m = /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s) || /\/d\/([A-Za-z0-9_-]{10,})/.exec(s);
  return m ? m[1] : "";
}

/* Normaliza um cabeçalho/texto para comparar: sem acento, minúsculo. */
export function normCab(t: string): string {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/* "17/08/2026", "17/08/26", "17/08/2026 20:23:43", "2026-08-17" → "2026-08-17" */
export function dataDaPlanilha(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
  if (!m) return "";
  const dia = Number(m[1]), mes = Number(m[2]);
  let ano = Number(m[3]);
  if (m[3].length === 2) ano += 2000;
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || ano < 2000 || ano > 2100) return "";
  const d = new Date(ano, mes - 1, dia);
  if (d.getMonth() !== mes - 1) return ""; // 31/02 etc.
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export type LinhaLida = {
  carimbo: string; pdf: string; email: string;
  dataPermuta: string; dataRetorno: string;
  solicitante: string; solicitado: string;
  servico: string; motivo: string;
};

type Partes = { completo: string; posto: string; barra: string; guerra: string };

/* Monta o texto do militar. Formulário NOVO: posto + nº/barra + nome de
   guerra em perguntas separadas (o nº/barra é único — o SIGEP acha o policial
   sem dúvida). Formulário ANTIGO: um texto livre só ("CB PM 729/14 Douglas"). */
function textoDoMilitar(p: Partes): string {
  if (p.barra || p.guerra) return [p.posto, "PM", p.barra, p.guerra].filter(Boolean).join(" ").trim();
  return p.completo;
}

/* Lê uma linha da planilha pelo NOME das colunas (o script manda
   { "Carimbo de data/hora": "...", "Solicitante": "...", ... }). Assim, se
   alguém mudar a ordem das colunas, nada quebra — e as colunas antigas e as
   novas do formulário convivem na mesma planilha. */
export function lerLinhaPlanilha(o: Record<string, unknown>): LinhaLida {
  const r: LinhaLida = {
    carimbo: "", pdf: "", email: "", dataPermuta: "", dataRetorno: "",
    solicitante: "", solicitado: "", servico: "", motivo: "",
  };
  const parte: Record<"solicitante" | "solicitado", Partes> = {
    solicitante: { completo: "", posto: "", barra: "", guerra: "" },
    solicitado: { completo: "", posto: "", barra: "", guerra: "" },
  };
  for (const [k, v] of Object.entries(o || {})) {
    const c = normCab(k);
    const val = String(v ?? "").trim();
    if (!c || c.startsWith("_") || !val) continue;
    /* PRIMEIRO as colunas que não são de militar: o título da coluna do PDF
       ("CARREGUE AQUI O PDF … ASSINADA PELO SOLICITANTE") também tem a
       palavra "solicitante" e não pode virar o nome de ninguém. */
    if (c.includes("carimbo")) { if (!r.carimbo) r.carimbo = val; continue; }
    if (c.includes("pdf") || c.includes("carregue") || /^https?:\/\//i.test(val)) { if (!r.pdf) r.pdf = val; continue; }
    if (c.includes("e-mail") || c.includes("email")) { if (!r.email) r.email = val; continue; }
    const papel = c.includes("solicitante") ? "solicitante" : c.includes("solicitado") ? "solicitado" : null;
    if (papel) {
      const p = parte[papel];
      if (c.includes("guerra")) { if (!p.guerra) p.guerra = val; }
      else if (/barra|numero/.test(c)) { if (!p.barra) p.barra = val; }
      else if (/posto|gradua/.test(c)) { if (!p.posto) p.posto = val; }
      else if (!p.completo) p.completo = val;
      continue;
    }
    if (c.startsWith("havera") || c.startsWith("declar")) continue; // "Haverá retorno?" (Sim/Não), declaração
    else if (!r.dataRetorno && c.includes("retorno")) r.dataRetorno = dataDaPlanilha(val);
    else if (!r.dataPermuta && c.startsWith("data") && c.includes("perm")) r.dataPermuta = dataDaPlanilha(val);
    else if (!r.servico && c.startsWith("servico")) r.servico = val;
    else if (!r.motivo && c.startsWith("motivo")) r.motivo = val;
  }
  r.solicitante = textoDoMilitar(parte.solicitante);
  r.solicitado = textoDoMilitar(parte.solicitado);
  // "DISPENSA ARMA DE FOGO" escrito só na primeira coluna
  if (!r.solicitado && textoDeDispensa(r.carimbo)) r.solicitado = r.carimbo;
  return r;
}

/* Só o endereço de um link do Google Drive vira link na tela. */
export function linkSeguro(u: string): string {
  const s = String(u || "").trim();
  return /^https:\/\/(drive|docs)\.google\.com\//i.test(s) ? s : "";
}

export function dataBRCurta(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—";
}
