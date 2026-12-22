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
};

/* Um lado (dia da permuta ou do retorno) resumido — para conferir a folha dos
   outros dias e os serviços em dias seguidos sem baixar tudo de cada pedido. */
export type LadoFuturo = {
  id: string; lado: "permuta" | "retorno"; estado: "pendente" | "aprovada"; data: string;
  titularId: string; substitutoId: string; dispensa: boolean; semAviso: boolean;
};

/* DISPENSA (apreensão de arma): na planilha vem "DISPENSA ARMA DE FOGO" no
   lugar do solicitado. Não é nome de substituto — o policial só folga. */
export function ehDispensa(p: { solicitadoTexto?: string; solicitadoId?: string }): boolean {
  return !p.solicitadoId && /dispensa/i.test(String(p.solicitadoTexto || ""));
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
  versao?: number;              // 2 = o PDF assinado (nº/barra + nome) prevalece sobre a planilha
  solicitanteTexto?: string;
  solicitadoTexto?: string;
  dataPermuta?: string;
  dataRetorno?: string;
};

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
