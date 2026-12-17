/* =========================================================================
   GRU da TAXA DE AQUISIÇÃO DE PCE (Lei nº 10.834/2003)

   Todos os requerimentos de arma de fogo (compra direta e transferência)
   pedem nos anexos a "cópia da GRU e do comprovante de pagamento da taxa de
   aquisição de PCE". A guia é emitida no PagTesouro, sempre com os mesmos
   códigos — só mudam o contribuinte (o adquirente) e a competência (mês/ano).

   Quando o Exército trocar algum código, é AQUI que se muda: a tela do
   requerimento e o documento de instruções leem daqui.

   Desde 09/2025 (DFPC) a emissão no PagTesouro é por "Pagamento de GRU":
   Órgão Arrecadador → Unidade Gestora Arrecadadora → Serviço, e depois o
   número de referência (código da Região Militar + código da taxa),
   competência, vencimento e valor. O antigo código de recolhimento 11300-0
   não se digita mais: vem embutido no serviço 000835.
   ========================================================================= */

export const GRU_TAXA_PCE = {
  // (1) Órgão Arrecadador
  orgao: "52904",
  orgaoNome: "Fundo do Exército",
  // (2) Unidade Gestora Arrecadadora
  ug: "167086",
  gestao: "00001",
  ugNome: "Fundo do Exército",
  ugNomeGuia: "FUNDO DO EXERCITO",
  // (3) Serviço
  servico: "000835",
  servicoNome: "Taxa de Fiscalização de Produtos Controlados",
  // no boleto (GRU Simples) o serviço aparece como este código de recolhimento
  codigoRecolhimento: "11300-0",
  // (4) Número de referência — Região Militar + código da taxa
  referencia: "20841",
  referenciaNome: "08ª Região Militar",
  // (6) Valor correspondente (R$)
  valor: "25,00",
  site: "https://pagtesouro.tesouro.gov.br/portal-gru/#/pagamento-gru",
} as const;

// (4) Competência: mês/ano de hoje no fuso de Brasília -> "09/2026"
export function competenciaAtual(agora: Date = new Date()): string {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
  });
  const partes = Object.fromEntries(f.formatToParts(agora).map((p) => [p.type, p.value]));
  return `${partes.month}/${partes.year}`;
}
