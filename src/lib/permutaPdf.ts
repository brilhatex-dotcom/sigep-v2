/* =========================================================================
   LEITURA DO PDF DA SOLICITAÇÃO (permuta / substituição de serviço)

   Os dois modelos do 18º BPM, preenchidos no computador e assinados no
   gov.br (o texto sai limpo do PDF):

   PERMUTA — "Eu, Cb PM 295/15 Bezerra, integrante do 18º BPM, venho
     solicitar que seja autorizado permuta de serviço com o policial militar
     Sd PM 338/22 Danielle, para a data de 05/12/2026, com retorno para a
     data 08/12/2026 por motivos Assuntos pessoais."

   SUBSTITUIÇÃO (FT) — "Eu, CB PM 462/17 JARDEL, integrante da FT do 18º
     BPM, venho solicitar que seja autorizado a minha substituição no serviço
     do dia 30/11/2026 pelo CB PM 1597/14 RONNYE, por motivos INTERESSES
     PESSOAIS." (sem retorno)

   Se o texto fugir do modelo, cai para as linhas das assinaturas
   ("SOLICITANTE / SOLICITADO" com o posto, nº/barra e nome embaixo).
   ========================================================================= */

import { dataDaPlanilha } from "@/lib/permutaFormularioComum";

export type LeituraSolicitacao = {
  tipo: "permuta" | "substituicao" | "desconhecido";
  solicitante: string;
  solicitado: string;
  dataPermuta: string;   // aaaa-mm-dd
  dataRetorno: string;
  motivo: string;
};

const DATA = String.raw`(\d{1,2}\/\d{1,2}\/\d{2,4})`;
// "CB PM 462/17 JARDEL", "Cb pm 295/15 Bezerra", "3º SGT PM 31/14 ALISSON"
const MILITAR = String.raw`((?:\d\s*[ºo°]\s*)?[A-Za-zÀ-ú.]{2,12}\.?\s+(?:PM|QO[A-Z]{0,3})\s+(?:n[ºo°]\s*)?\d{1,5}\s*\/\s*\d{2,4}\s+[A-Za-zÀ-ú.']{2,}(?:\s+[A-Za-zÀ-ú.']{2,}){0,2})`;

function limpa(t: string): string {
  return t.replace(/[​-‍﻿]/g, "").replace(/\s+/g, " ").trim();
}

export function lerSolicitacaoDoTexto(bruto: string): LeituraSolicitacao {
  const t = limpa(bruto);
  const r: LeituraSolicitacao = { tipo: "desconhecido", solicitante: "", solicitado: "", dataPermuta: "", dataRetorno: "", motivo: "" };
  if (/SUBSTITUI[ÇC][ÃA]O\s+DE\s+SERVI[ÇC]O/i.test(t)) r.tipo = "substituicao";
  else if (/SOLICITA[ÇC][ÃA]O\s+DE\s+PERMUTA/i.test(t)) r.tipo = "permuta";

  const m1 = /\bEu,\s*(.+?)\s*,\s*integrante/i.exec(t);
  if (m1) r.solicitante = limpa(m1[1]);

  if (r.tipo === "substituicao") {
    const d = new RegExp(String.raw`servi[çc]o\s+do\s+dia\s+${DATA}`, "i").exec(t);
    if (d) r.dataPermuta = dataDaPlanilha(d[1]);
    const s = /\bpelo\s+(.+?)\s*,\s*por\s+motivo/i.exec(t);
    if (s) r.solicitado = limpa(s[1]);
  } else {
    const s = /policial\s+militar\s+(.+?)\s*,\s*para\s+a\s+data/i.exec(t);
    if (s) r.solicitado = limpa(s[1]);
    const d = new RegExp(String.raw`para\s+a\s+data\s+(?:de\s+)?${DATA}`, "i").exec(t);
    if (d) r.dataPermuta = dataDaPlanilha(d[1]);
    const rt = new RegExp(String.raw`retorno\s+para\s+(?:a\s+)?(?:data\s+)?(?:de\s+|do\s+dia\s+)?${DATA}`, "i").exec(t);
    if (rt) r.dataRetorno = dataDaPlanilha(rt[1]);
  }
  const mo = /por\s+motivos?\s+(.+?)\s*\.(?:\s|$)/i.exec(t);
  if (mo) r.motivo = limpa(mo[1]).slice(0, 200);

  // reserva: as linhas das assinaturas (1º = solicitante, 2º = solicitado)
  if (!r.solicitante || !r.solicitado) {
    const pos = t.search(/SOLICITANTE\s+SOLICITADO/i);
    if (pos >= 0) {
      const achados = Array.from(t.slice(pos).matchAll(new RegExp(MILITAR, "gi"))).map((m) => limpa(m[1]));
      if (!r.solicitante && achados[0]) r.solicitante = achados[0];
      if (!r.solicitado && achados[1]) r.solicitado = achados[1];
    }
  }
  // reserva da data: a 1ª data do corpo do texto
  if (!r.dataPermuta) {
    const d = new RegExp(DATA).exec(t.slice(Math.max(0, t.search(/\bEu,/i))));
    if (d) r.dataPermuta = dataDaPlanilha(d[1]);
  }
  return r;
}
