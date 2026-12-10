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

export type EstadoLado = "pendente" | "aprovada" | "recusada" | "historico" | "substituida";

export type LadoPermuta = {
  estado: EstadoLado;
  por?: string | null;   // quem aprovou/recusou
  em?: string | null;    // ISO
};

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
  ladoPermuta: LadoPermuta | null;
  ladoRetorno: LadoPermuta | null;
};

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
};

/* Lê uma linha da planilha pelo NOME das colunas (o script manda
   { "Carimbo de data/hora": "...", "Solicitante": "...", ... }). Assim, se
   alguém mudar a ordem das colunas, nada quebra. */
export function lerLinhaPlanilha(o: Record<string, unknown>): LinhaLida {
  const r: LinhaLida = { carimbo: "", pdf: "", email: "", dataPermuta: "", dataRetorno: "", solicitante: "", solicitado: "" };
  for (const [k, v] of Object.entries(o || {})) {
    const c = normCab(k);
    const val = String(v ?? "").trim();
    if (!c || c.startsWith("_")) continue;
    if (!r.carimbo && c.includes("carimbo")) r.carimbo = val;
    else if (!r.pdf && (c.includes("pdf") || c.includes("carregue"))) r.pdf = val;
    else if (!r.email && (c.includes("e-mail") || c.includes("email"))) r.email = val;
    else if (!r.dataRetorno && c.includes("retorno")) r.dataRetorno = dataDaPlanilha(val);
    else if (!r.dataPermuta && c.startsWith("data") && c.includes("perm")) r.dataPermuta = dataDaPlanilha(val);
    else if (!r.solicitante && c.includes("solicitante")) r.solicitante = val;
    else if (!r.solicitado && c.includes("solicitado")) r.solicitado = val;
  }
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
