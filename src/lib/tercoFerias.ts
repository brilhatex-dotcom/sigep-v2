/* =========================================================================
   1/3 DE FÉRIAS — os documentos que o policial junta ao requerimento.
   Só tipos e textos: serve à tela e ao servidor (o banco está em
   lib/tercoFeriasDb).
   ========================================================================= */

export const MODALIDADE_TERCO = "1/3 DE FÉRIAS";
export const ehTerco = (modalidade: string | null | undefined) => (modalidade || "").trim() === MODALIDADE_TERCO;

export type TipoDoc = "assinado" | "contracheque" | "ficha";
// a ordem daqui é a ordem do PDF único
export const TIPOS_DOC: TipoDoc[] = ["assinado", "contracheque", "ficha"];
export const NOME_DOC: Record<TipoDoc, string> = {
  assinado: "Requerimento assinado",
  contracheque: "Contracheque atual",
  ficha: "Ficha financeira completa",
};
export const ehTipoDoc = (t: unknown): t is TipoDoc => TIPOS_DOC.includes(t as TipoDoc);

export const LIMITE_DOC = 20 * 1024 * 1024; // 20 MB
export const DIAS_GUARDADOS = 360; // contracheque e ficha financeira

/* montando -> enviado -> aceito -> no_sei; a P/1 pode devolver (e aí o
   policial troca só o que ela apontou). */
export type EstadoEnvio = "montando" | "enviado" | "devolvido" | "aceito" | "no_sei";

export type AnexoTerco = {
  tipo: TipoDoc;
  tamanho: number;
  em: string;
  assinantes: string[];   // nomes nos certificados (só no requerimento)
  aviso: string;          // o que a P/1 precisa olhar com calma
  devolvido: string;      // motivo, enquanto não for trocado
  apagadoEm: string;      // passou dos 360 dias
};

export type EnvioTerco = {
  estado: EstadoEnvio;
  enviadoEm: string;
  conferidoEm: string;
  conferidoPor: string;
  sei: string;
  seiEm: string;
  anexos: Partial<Record<TipoDoc, AnexoTerco>>;
};

export const ENVIO_VAZIO: EnvioTerco = {
  estado: "montando", enviadoEm: "", conferidoEm: "", conferidoPor: "", sei: "", seiEm: "", anexos: {},
};

export const MOTIVOS_DEVOLUCAO: Record<TipoDoc, string[]> = {
  assinado: ["Falta a assinatura do gov.br.", "Os dados do requerimento estão errados.", "Este não é o requerimento de 1/3 de férias."],
  contracheque: ["Não é o contracheque mais recente.", "A foto está escura ou cortada.", "Este documento não é o contracheque."],
  ficha: ["A ficha financeira está incompleta.", "A foto está escura ou cortada.", "Este documento não é a ficha financeira."],
};
