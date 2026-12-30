"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ORGANOGRAMA, acharNo, pertenceAoNo, type NoOrg } from "@/lib/organograma";
import FolhaUnidadeRp from "@/components/FolhaUnidadeRp";
import { tetoNoDia, type VigenciaTeto, parsePadrao, timeDoDia, incluiComReducao, podeNoDia, rotuloDias, extrasDoDia, rotuloGiro, proximosDoGiro, planejarArraste, naoAfasta, ORIGEM_DISPENSA, jmsDoDia, textoJms, permutaDoTitular, vazioNaMao, marcarVazioNaMao, type GiroSemanal } from "@/lib/escalaMotor";
import { usePulso, avisarMudanca } from "@/lib/sincronia";
import { criarGravador, useGravacao } from "@/lib/gravacaoEscala";
import { mesclar3 } from "@/lib/escalaMescla";
import { comparar, type Contexto, type Plano } from "@/lib/mapaHistorico";
import VoltarNoTempo from "./VoltarNoTempo";
import { novaEscala } from "../EscalaClient";
import { avisar, confirmar } from "@/components/Avisos";
import { compararAntiguidade } from "@/lib/antiguidade";
import { comTema, corBorda, corSombra, corTexto, fundo, letra } from "@/lib/tema";

/* Lugares selecionáveis (DPM/CIA/Pelotão/seções) para o botão "mudar de
   lotação" no quadro de equipes. Achatado do organograma (sem a raiz). */
function flattenLugares(no: NoOrg, acc: { id: string; rotulo: string; cidade?: string }[]): void {
  if (no.id !== "18bpm") acc.push({ id: no.id, rotulo: no.rotulo, cidade: (no as any).cidade });
  for (const f of no.filhos ?? []) flattenLugares(f, acc);
}
const LUGARES: { id: string; rotulo: string; cidade?: string }[] = (() => {
  const a: { id: string; rotulo: string; cidade?: string }[] = [];
  flattenLugares(ORGANOGRAMA, a);
  return a;
})();

/* =========================================================================
   SIGEP-18BPM · MAPA DE ESCALA (GUARDIAO) — semi-automatico  ·  v2 UX
   Visao do mes inteiro, gerada pelo MESMO motor da Escala de Servico,
   lendo os mesmos pools/afastamentos (sigep_cadastro) e os dias ja
   salvos/editados (sigep_escalas). Nao tem "salvar": e automatico.
   Duas visoes: Por servico (funcao x dia) e Por militar (militar x dia).
   NOVO NESTA VERSAO:
   - Contador de conflitos do mes no topo (clique = filtra so conflitos)
   - Busca por militar (visao Por militar)
   - Clique em um nome (visao Por servico) destaca todos os dias dele
   - Coluna de hoje com destaque mais forte
   Colocar em: src/app/escalas/mapa/MapaClient.tsx
   ========================================================================= */

/* ===================== MOTOR (espelho do modulo de escalas) ===================== */

type Slot = { titular: string; permuta: string | null; status?: any };
type TipoAfastamento =
  | "ferias" | "missao" | "curso" | "licenca_premio"
  | "licenca_paternidade" | "jms" | "rotam" | "outro";
type Afastamento = { militar: string; tipo: TipoAfastamento; inicio: string; fim: string;
  // Motivo vindo da situacao da ficha (Agregacao, LTIP, Reserva...), que nao
  // cabe num dos tipos fixos. Sem isto tudo virava um generico "AF/Afastado".
  rotulo?: string; sigla?: string;
  // Em qual cadastro esta ausencia foi lancada (plano da equipe, memorando
  // avulso, JMS, ficha). Vazio = lancada aqui no mapa mesmo.
  origem?: string;
  // JMS: a restricao da Junta (do "Motivo" da ficha), so para o balao.
  motivo?: string;
  // veio da chave "Nao escalar — baixado do servico ativo": este tira da escala
  baixado?: boolean };
type EquipeRotem = { nome: string; turnos: string[]; militares: string[]; diasSemana?: number[] };
type Cadastro = {
  cpu: string[]; ftGraduado: string[]; ftMotorista: string[]; ftPatrulheiro: string[];
  rpAdjunto: string[]; rpMotorista: string[]; rpPatrulheiro: string[];
  guardaPermanente: string[]; inteligencia: string[];
  rotemEquipes: EquipeRotem[]; afastamentos: Afastamento[];
  refRodizioISO: string; refCpuISO: string; refRotemISO: string;
  // Quadro por equipe A/B/C/D: quadroEquipes[letra][funcaoKey] = ID do militar.
  quadroEquipes?: Record<string, Record<string, string>>;
  // Linhas extras por funcao no quadro (ex.: um 2o patrulheiro). linhasExtras[funcaoKey] = qtde extra.
  // As vagas extras usam chave sintetica "<funcaoKey>#2", "#3"...
  linhasExtras?: Record<string, number>;
  // Excecao do CPU por dia (editado direto na linha do mapa). cpuOverrides[iso]
  // = ID do militar ou "__FOLGA__" (folga). Ausente = automatico (rodizio).
  cpuOverrides?: Record<string, string>;
  padraoEscala?: string;   // como a escala desta unidade funciona (ex.: "3 por 6")
  // Reducao judicial: idPmma -> percentual MAXIMO de servicos no mes (ex.: 50).
  reducaoJudicial?: Record<string, number>;
  reducaoVigencia?: Record<string, VigenciaTeto>;
  diasPermitidos?: Record<string, number[]>;
  // Turno fixo: idPmma -> funcao de lista em que ele entra como EXTRA (soma,
  // nao substitui) em todo dia permitido dele. Ver escalaMotor.ts.
  funcaoFixa?: Record<string, string>;
  // Giro semanal: idPmma -> uma vez por semana, num dia que gira. Ver escalaMotor.ts.
  giroSemanal?: Record<string, GiroSemanal>;
};

type Militar = {
  id: string; postoGrad: string; numeroBarra: string; nome: string;
  nomeGuerra: string; matricula: string; situacao: string; status: string;
};
const ABREV_POSTO: { re: RegExp; abbr: string }[] = [
  { re: /tenente[-\s]?coronel/i, abbr: "TC PM" },
  { re: /coronel/i, abbr: "Cel PM" },
  { re: /major/i, abbr: "Maj PM" },
  { re: /capit[a\u00e3]o/i, abbr: "Cap PM" },
  { re: /1.?\s*tenente|primeiro\s+tenente/i, abbr: "1\u00ba Ten PM" },
  { re: /2.?\s*tenente|segundo\s+tenente/i, abbr: "2\u00ba Ten PM" },
  { re: /aspirante/i, abbr: "Asp Of PM" },
  { re: /subtenente|sub\s*tenente/i, abbr: "Sub Ten PM" },
  { re: /1.?\s*sargento|primeiro\s+sargento/i, abbr: "1\u00ba Sgt PM" },
  { re: /2.?\s*sargento|segundo\s+sargento/i, abbr: "2\u00ba Sgt PM" },
  { re: /3.?\s*sargento|terceiro\s+sargento/i, abbr: "3\u00ba Sgt PM" },
  { re: /cabo/i, abbr: "Cb PM" },
  { re: /soldado/i, abbr: "Sd PM" },
];

function abreviaPosto(posto: string): string {
  const p = (posto || "").trim();
  if (!p) return "";
  for (const a of ABREV_POSTO) if (a.re.test(p)) return a.abbr;
  return p;
}

function barraValida(b: string): boolean {
  return /\d/.test((b || "").trim());
}

function capitalizaNome(s: string): string {
  const t = (s || "").trim().toLowerCase();
  if (!t) return "";
  // Mantem ligacoes em minusculo (da, de, do, dos, e). Primeira palavra sempre capitaliza.
  const liga = new Set(["da", "de", "do", "das", "dos", "e"]);
  return t.split(/\s+/).map((p, i) => {
    if (i > 0 && liga.has(p)) return p;
    return p.charAt(0).toUpperCase() + p.slice(1);
  }).join(" ");
}

function fmtMilitar(m: Militar): string {
  const posto = abreviaPosto(m.postoGrad || "");
  const barra = (m.numeroBarra || "").trim();
  const guerra = capitalizaNome(m.nomeGuerra || m.nome || "");
  if (barraValida(barra)) return [posto, "n\u00ba", barra, guerra].filter(Boolean).join(" ").trim();
  return [posto, guerra].filter(Boolean).join(" ").trim();
}

function semTags(html: string): string {
  if (!html) return "";
  if (html.indexOf("<") === -1) return html.trim();
  if (typeof document === "undefined") return html.replace(/<[^>]*>/g, "").trim();
  const d = document.createElement("div");
  d.innerHTML = html;
  return (d.textContent || "").trim();
}

const SEED_CADASTRO: Cadastro = {
  cpu: [], ftGraduado: [], ftMotorista: [], ftPatrulheiro: [],
  rpAdjunto: [], rpMotorista: [], rpPatrulheiro: [],
  guardaPermanente: [], inteligencia: [],
  rotemEquipes: [],
  afastamentos: [],
  refRodizioISO: "2026-06-01", refCpuISO: "2026-06-01", refRotemISO: "2026-06-01",
  linhasExtras: {},
};

const DAY = 86400000;
const parseISO = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
const diasEntre = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / DAY);
const proxDia = (iso: string) => toISO(new Date(parseISO(iso).getTime() + DAY));
const diaAnterior = (iso: string) => (iso ? toISO(new Date(parseISO(iso).getTime() - DAY)) : "");

/* RETORNO <-> ÚLTIMO DIA.

   O afastamento é guardado com o ÚLTIMO DIA de ausência (`fim`), porque é
   assim que o motor compara: `data >= inicio && data <= fim`. Mas ninguém
   pensa assim — o memorando diz "apresentar-se pronto para o serviço no dia
   18", e o escalante digita 18.

   O campo da tela sempre se chamou "Retorno" e gravava direto no `fim`: quem
   digitava a data do memorando deixava o militar fora JUSTAMENTE no dia em
   que ele voltava. Foi o que aconteceu com um sargento que voltou de férias e
   continuou sem aparecer na escala do dia da apresentação.

   Agora o campo faz o que o nome promete. A conversão nas duas pontas também
   conserta o que já está gravado: um registro antigo com fim=18 aparece como
   retorno 19, que é exatamente o que o sistema está fazendo com ele — em vez
   de mostrar 18 e se comportar como 19. */
const retornoDe = (fim: string) => (fim ? proxDia(fim) : "");
const fimDoRetorno = (retorno: string) => diaAnterior(retorno);
const inicioMesISO = (iso: string) => `${iso.slice(0, 7)}-01`;

/* AUSENTE no dia: sai do mapa. O JMS NAO conta — e pronto com restricao: o
   motor escala e o nome leva a marca "JMS" (so aqui dentro; a escala impressa
   sai normal). O JMS de quem foi BAIXADO do servico ativo volta a contar (ver
   lib/escalaMotor, "JMS: PRONTO, COM RESTRICAO"). */
function afastado(nome: string, data: string, lista: Afastamento[]) {
  return lista.some((a) => !naoAfasta(a) && a.militar === nome && data >= a.inicio && data <= a.fim);
}
function afastamentoDe(nome: string, data: string, lista: Afastamento[]): TipoAfastamento | null {
  const a = lista.find((x) => !naoAfasta(x) && x.militar === nome && data >= x.inicio && data <= x.fim);
  return a ? a.tipo : null;
}
// O registro inteiro, quando se precisa do motivo (rotulo/sigla) e nao so do tipo.
function afastamentoRegDe(nome: string, data: string, lista: Afastamento[]): Afastamento | null {
  return lista.find((x) => !naoAfasta(x) && x.militar === nome && data >= x.inicio && data <= x.fim) || null;
}
// Nome cheio e sigla que aparecem na tela: o motivo real quando existe.
function rotuloAf(a: Afastamento | null): string {
  if (!a) return "Afastado";
  return a.rotulo || AF_LABEL[a.tipo] || "Afastado";
}
function siglaAf(a: Afastamento | null): string {
  if (!a) return "AF";
  return a.sigla || ABBR_AF[a.tipo] || "AF";
}

/* O que o balão do nome diz quando o militar está fora: o motivo, o período e
   o dia em que volta.

   "Afastado neste dia" respondia metade da pergunta. A outra metade — ATÉ
   QUANDO — é a que resolve o problema na prática: a ausência pode vir do
   plano por equipe, de um memorando avulso, do JMS, da situação da ficha ou
   de um registro feito aqui mesmo, e quando a data mostrada não bate com o
   documento que o P/1 acabou de publicar, é ela que denuncia qual fonte está
   velha. Sem isso, resta abrir tela por tela até achar.

   Situação da ficha não tem data de fim (vai até 2099): dizer "volta em
   01/01/2100" seria pior que não dizer nada. */
/* Vaga aberta por afastamento: quem faltou, o motivo curto (para a etiqueta
   amarela) e o registro inteiro (para o balão dizer o período). */
type VagaAf = { tipo: string; nome: string; reg: Afastamento | null; id?: string };

/* Rótulo da vaga de quem saiu (férias, licença, JMS baixado...). Do policial
   BAIXADO do serviço ativo, um clique no rótulo o devolve à escala. */
function VagaRotulo({ v, onVoltar }: { v: VagaAf; onVoltar?: (id: string, ligar: boolean) => void }) {
  const baixado = !!v.reg?.baixado && !!v.id;
  return (
    <div className={"mp-vaga-af" + (baixado ? " baixado" : "")}
      title={`${v.nome}${textoAf(v.reg)} — vaga a cobrir${baixado ? " · clique para voltar a escalar" : ""}`}
      onClick={baixado ? (ev) => { ev.stopPropagation(); onVoltar?.(v.id!, false); } : undefined}>
      {sobrenome(v.nome)} · {v.tipo}
    </div>
  );
}

function textoAf(a: Afastamento | null): string {
  if (!a) return "";
  const motivo = rotuloAf(a);
  /* A origem fecha a pergunta. Saber que ele está de férias até tal dia ainda
     deixa "mas o memorando diz outra coisa — onde está essa data?". Dizendo
     "plano de férias — equipe 7", o P/1 vai direto à tela certa. Afastamento
     gravado aqui na mão não traz origem: é deste mapa mesmo. */
  const onde = a.origem || "registro feito no mapa";
  if (a.fim >= "2099-01-01") return ` · ${motivo} — sem data de retorno · ${onde}`;
  return ` · ${motivo} de ${brCurto(a.inicio)} a ${brCurto(a.fim)}`
       + ` (volta ${brCurto(proxDia(a.fim))}) · ${onde}`;
}
function rodizio(pool: string[], qtd: number, dataAlvo: string, afast: Afastamento[], ref: string): string[] {
  if (pool.length === 0 || dataAlvo < ref) return [];
  const ultimo: Record<string, string> = {};
  let alvo: string[] = [];
  const ordena = (arr: string[]) => arr.slice().sort((x, y) => {
    const lx = ultimo[x] ? parseISO(ultimo[x]).getTime() : 0, ly = ultimo[y] ? parseISO(ultimo[y]).getTime() : 0;
    if (lx !== ly) return lx - ly; return pool.indexOf(x) - pool.indexOf(y);
  });
  for (let d = ref; d <= dataAlvo; d = proxDia(d)) {
    const restOK = (m: string) => !ultimo[m] || diasEntre(ultimo[m], d) >= 3;
    let esc = ordena(pool.filter((m) => !afastado(m, d, afast) && restOK(m))).slice(0, qtd);
    if (esc.length < qtd) {
      const resto = pool.filter((m) => !afastado(m, d, afast) && !esc.includes(m));
      esc = esc.concat(ordena(resto).slice(0, qtd - esc.length));
    }
    esc.forEach((m) => (ultimo[m] = d));
    if (d === dataAlvo) alvo = esc;
  }
  return alvo;
}
function equipeRotem(data: string, equipes: EquipeRotem[], ref: string): EquipeRotem | null {
  if (equipes.length === 0) return null;
  const comDias = equipes.filter((e) => e.diasSemana && e.diasSemana.length);
  if (comDias.length) {
    const dow = parseISO(data).getDay();
    return comDias.find((e) => e.diasSemana!.includes(dow)) || null;
  }
  const bloco = Math.floor(diasEntre(ref, data) / 3);
  return equipes[(((bloco % equipes.length) + equipes.length) % equipes.length)];
}

type Assign = Record<string, string[]>;
function assignDia(iso: string, cad: Cadastro, escalas: Record<string, any>, idDe: (nome: string) => string): Assign {
  const a = cad.afastamentos;
  const semAfast = (ids: string[]) => ids.filter((id) => !afastado(id, iso, a)); // remove ausentes
  const e = escalas[iso];
  if (e) {
    // Dias salvos guardam NOMES na folha; normalizamos para ID quando possivel
    // para casar com pools/afastamentos (que sao IDs).
    const t = (s: any) => (s && s.titular ? idDe(semTags(String(s.titular))) : "");
    const arr1 = (v: any) => (Array.isArray(v) ? v : v ? [v] : []); // Slot antigo -> lista
    const lst = (arr: any[]) => arr1(arr).map(t).filter(Boolean);
    // Dia ja salvo mas o turno fixo de alguem ainda nao foi escrito nele —
    // soma na hora, pra nao sumir do mapa so porque a folha diaria daquele
    // dia foi salva antes de o turno fixo ser cadastrado.
    const comExtras = (fk: string, ids: string[]) => {
      if (vazioNaMao(e, fk)) return ids;
      const extras = extrasDoDia(fk, iso, cad).filter((id) => !ids.includes(id));
      return extras.length ? [...ids, ...extras] : ids;
    };
    return {
      cpu: [t(e.cpuDeDia)].filter(Boolean),
      ftGraduado: semAfast([t(e.ftGraduado)].filter(Boolean)),
      ftMotorista: semAfast([t(e.ftMotorista)].filter(Boolean)),
      ftPatrulheiro: comExtras("ftPatrulheiro", semAfast(lst(e.ftPatrulheiro))),
      rpAdjunto: semAfast([t(e.rpAdjunto)].filter(Boolean)),
      rpMotorista: semAfast([t(e.rpMotorista)].filter(Boolean)),
      rpPatrulheiro: comExtras("rpPatrulheiro", semAfast(lst(e.rpPatrulheiro))),
      guardaPermanente: comExtras("guardaPermanente", semAfast(lst(e.guardaPermanente))),
      inteligencia: comExtras("inteligencia", semAfast(lst(e.inteligencia))),
      rotem: semAfast(lst(e.rotemMilitares)),
    };
  }
  const r = cad.refRodizioISO;
  const eq = equipeRotem(iso, cad.rotemEquipes, cad.refRotemISO);
  // O quadro por equipes e a FONTE: a equipe do dia cobre cada funcao. A equipe
  // vem do padrao da unidade (24/72 na sede; "3 por 6" = 3 equipes; etc.).
  const padrao = parsePadrao(cad.padraoEscala);
  const times = equipesDoPadrao(cad.padraoEscala);
  const team = times[timeDoDia(diasEntre(r, iso), padrao) % times.length];
  const q = cad.quadroEquipes || {};
  // Coleta o titular da funcao + eventuais linhas extras (ex.: 2o patrulheiro).
  const nExtra = (fk: string) => cad.linhasExtras?.[fk] || 0;
  // Reducao judicial: distribui o teto mensal pulando o militar capado nos dias
  // fora da cota (conta os dias da mesma equipe ja passados no mes).
  const rj = cad.reducaoJudicial || {};
  const dp = cad.diasPermitidos || {};
  const teamDoDia = (d: string) => times[timeDoDia(diasEntre(r, d), padrao) % times.length];
  const ordEquipeMes = (d: string, tm: string, dias?: number[]) => {
    let n = -1;
    for (let x = inicioMesISO(d); x <= d; x = proxDia(x)) if (teamDoDia(x) === tm && podeNoDia(dias, x)) n++;
    return n;
  };
  const capadoHoje = (id: string) => {
    const dias = dp[id];
    if (!podeNoDia(dias, iso)) return true;   // dia da semana não permitido
    const pct = tetoNoDia(rj[id], cad.reducaoVigencia?.[id], iso);
    return pct ? !incluiComReducao(pct, ordEquipeMes(iso, team, dias)) : false;
  };
  // Pula quem está AFASTADO (férias/LP/etc.) no dia — o militar ausente sai da
  // escala a partir da data, deixando a vaga para o escalante cobrir.
  const dq = (fk: string) => {
    const ids: string[] = [];
    const b = q[team]?.[fk] || ""; if (b && !afastado(b, iso, a) && !capadoHoje(b)) ids.push(b);
    for (let k = 2; k <= nExtra(fk) + 1; k++) { const id = q[team]?.[`${fk}#${k}`] || ""; if (id && !afastado(id, iso, a) && !capadoHoje(id)) ids.push(id); }
    for (const id of extrasDoDia(fk, iso, cad)) if (!ids.includes(id)) ids.push(id);
    return ids;
  };
  return {
    cpu: rodizio(cad.cpu, 1, iso, a, cad.refCpuISO), // CPU nao entra no 24/72 por equipe
    ftGraduado: dq("ftGraduado"),
    ftMotorista: dq("ftMotorista"),
    ftPatrulheiro: dq("ftPatrulheiro"),
    rpAdjunto: dq("rpAdjunto"),
    rpMotorista: dq("rpMotorista"),
    rpPatrulheiro: dq("rpPatrulheiro"),
    guardaPermanente: dq("guardaPermanente"),
    inteligencia: dq("inteligencia"),
    rotem: eq ? semAfast(eq.militares.slice()) : [],  // ROTEM também remove ausentes
  };
}

/* ===================== util ===================== */

const SERVICOS: { key: string; label: string }[] = [
  { key: "cpu", label: "CPU de dia" },
  { key: "ftGraduado", label: "FT · Graduado" },
  { key: "ftMotorista", label: "FT · Motorista" },
  { key: "ftPatrulheiro", label: "FT · Armeiro/Patr." },
  { key: "rpAdjunto", label: "RP · Adjunto" },
  { key: "rpMotorista", label: "RP · Motorista" },
  { key: "rpPatrulheiro", label: "RP · Patrulheiro" },
  { key: "guardaPermanente", label: "Guarda · Perm." },
  { key: "inteligencia", label: "Inteligência" },
  { key: "rotem", label: "ROTEM" },
];
const ABBR_FUNC: Record<string, string> = {
  cpu: "CPU", ftGraduado: "FT-G", ftMotorista: "FT-M", ftPatrulheiro: "FT-P",
  rpAdjunto: "RP-A", rpMotorista: "RP-M", rpPatrulheiro: "RP-P",
  guardaPermanente: "GD", inteligencia: "INT", rotem: "ROT",
};
const ABBR_AF: Record<TipoAfastamento, string> = {
  ferias: "FÉR", missao: "MIS", curso: "CUR", licenca_premio: "LP",
  licenca_paternidade: "LPT", jms: "JMS", rotam: "RTM", outro: "AF",
};
// Nome COMPLETO do afastamento — usado na marca visual da vaga no mapa.
const AF_LABEL: Record<TipoAfastamento, string> = {
  ferias: "Férias", missao: "Missão", curso: "Curso", licenca_premio: "Licença-Prêmio",
  licenca_paternidade: "Lic. Paternidade", jms: "JMS", rotam: "ROTAM", outro: "Afastado",
};
const TIPOS_AF: { v: TipoAfastamento; t: string }[] = [
  { v: "missao", t: "Missão" },
  { v: "rotam", t: "ROTAM" },
  { v: "ferias", t: "Férias" },
  { v: "curso", t: "Curso" },
  { v: "licenca_premio", t: "Licença Prêmio" },
  { v: "licenca_paternidade", t: "Licença Paternidade" },
  { v: "jms", t: "JMS" },
  { v: "outro", t: "Outro" },
];

/* ===== PALETA (tokens): uma cor por servico e por situacao ===== */
const COR_SERVICO: Record<string, string> = {
  cpu: "#fb923c",           // CPU de dia — laranja
  ftGraduado: "#ef4444", ftMotorista: "#ef4444", ftPatrulheiro: "#ef4444", // Forca Tatica — vermelho
  rpAdjunto: "#3b82f6", rpMotorista: "#3b82f6", rpPatrulheiro: "#3b82f6",   // Radio Patrulha — azul
  guardaPermanente: "#94a3b8", // Permanencia — cinza-azulado
  inteligencia: "#a855f7",     // Inteligencia — roxo
  rotem: "#f59e0b",            // ROTEM — ambar
};
// mesma paleta pelas siglas de funcao (visao Por militar)
const COR_ABBR: Record<string, string> = {
  CPU: "#fb923c", "FT-G": "#ef4444", "FT-M": "#ef4444", "FT-P": "#ef4444",
  "RP-A": "#3b82f6", "RP-M": "#3b82f6", "RP-P": "#3b82f6",
  GD: "#94a3b8", INT: "#a855f7", ROT: "#f59e0b",
};
const COR_AF: Record<TipoAfastamento, string> = {
  ferias: "#14b8a6", licenca_premio: "#334155", licenca_paternidade: "#334155",
  jms: "#ec4899", curso: "#6366f1", missao: "#b45309", rotam: "#b45309", outro: "#64748b",
};
// Grupos por serviço (telas dedicadas da Fase 3). funcoes = linhas do quadro A/B/C/D.
const SERVICO_GRUPOS: Record<string, {
  titulo: string; cor: string; servicos: string[]; funcoes: string[]; card: string;
}> = {
  rp:           { titulo: "Rádio Patrulha", cor: "#3b82f6", servicos: ["rpAdjunto", "rpMotorista", "rpPatrulheiro"], funcoes: ["rpAdjunto", "rpMotorista", "rpPatrulheiro"], card: "rp" },
  ft:           { titulo: "Força Tática", cor: "#ef4444", servicos: ["ftGraduado", "ftMotorista", "ftPatrulheiro"], funcoes: ["ftGraduado", "ftMotorista", "ftPatrulheiro"], card: "ft" },
  inteligencia: { titulo: "Serviço de Inteligência", cor: "#a855f7", servicos: ["inteligencia"], funcoes: ["inteligencia"], card: "inteligencia" },
  permanencia:  { titulo: "Permanência", cor: "#94a3b8", servicos: ["guardaPermanente"], funcoes: ["guardaPermanente"], card: "permanencia" },
  rotem:        { titulo: "ROTEM", cor: "#f59e0b", servicos: ["rotem"], funcoes: [], card: "rotem" },
  cpu:          { titulo: "CPU de dia", cor: "#fb923c", servicos: ["cpu"], funcoes: [], card: "cpu" },
};

// legenda de cores exibida no topo
const LEGENDA_CORES: { cor: string; nome: string }[] = [
  { cor: "#3b82f6", nome: "Rádio Patrulha" },
  { cor: "#ef4444", nome: "Força Tática" },
  { cor: "#f59e0b", nome: "ROTEM" },
  { cor: "#a855f7", nome: "Inteligência" },
  { cor: "#94a3b8", nome: "Permanência" },
  { cor: "#fb923c", nome: "CPU" },
  { cor: "#14b8a6", nome: "Férias" },
  { cor: "#6366f1", nome: "Curso" },
  { cor: "#334155", nome: "Licença" },
];
const DSEM = ["D", "S", "T", "Q", "Q", "S", "S"];
const MESNOME = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function sobrenome(n: string): string {
  const t = n.trim().split(/\s+/);
  return t[t.length - 1] || n;
}
function fimDeSemana(iso: string) { const g = parseISO(iso).getDay(); return g === 0 || g === 6; }
function brCurto(iso: string) { return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`; }
const somaDias = (iso: string, n: number) => toISO(new Date(parseISO(iso).getTime() + n * DAY));

// Funcoes do quadro por equipe (A/B/C/D). CPU fica de fora (escala diferente).
const FUNCOES_EQUIPE: { key: string; label: string }[] = [
  { key: "ftGraduado", label: "FT · Graduado" },
  { key: "ftMotorista", label: "FT · Motorista" },
  { key: "ftPatrulheiro", label: "FT · Armeiro/Patrulheiro" },
  { key: "rpAdjunto", label: "RP · Adjunto" },
  { key: "rpMotorista", label: "RP · Motorista" },
  { key: "rpPatrulheiro", label: "RP · Patrulheiro" },
  { key: "guardaPermanente", label: "Guarda · Permanente" },
  { key: "inteligencia", label: "Inteligência" },
];
// Funcoes que aceitam EXTRA (turno fixo somando, sem tirar ninguem) — so as
// que ja sao LISTA na folha diaria; nas de vaga unica (ex.: CPU, RP-Adjunto)
// nao ha onde "somar" mais um nome.
const FUNCOES_EXTRA = FUNCOES_EQUIPE.filter((f) =>
  ["ftPatrulheiro", "rpPatrulheiro", "guardaPermanente", "inteligencia"].includes(f.key)
);
const EQUIPES_ABCD = ["A", "B", "C", "D"];
const LETRAS_EQUIPE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/* Equipes conforme o padrão da unidade: 24/72 (sem padrão) = A/B/C/D;
   "3 por 6" = 3 equipes (A/B/C); etc. A sede fica igual (padrão vazio). */
function equipesDoPadrao(padraoEscala?: string): string[] {
  const p = parsePadrao(padraoEscala);
  return LETRAS_EQUIPE.slice(0, Math.max(1, Math.min(26, p.equipes)));
}

/* Editor compacto de um pool no painel de equipes: lista numerada (ordem do
   rodizio) com subir/descer/remover e uma busca para adicionar. Controles
   somem na impressao. */
function PoolMini({
  ids, onChange, efetivo, nomeDe, permiteFolga,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  efetivo: Militar[];
  nomeDe: (t: string) => string;
  permiteFolga?: boolean;
}) {
  const [q, setQ] = useState("");
  const [abrir, setAbrir] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= ids.length) return;
    const a = ids.slice(); [a[i], a[j]] = [a[j], a[i]]; onChange(a);
  };
  const soltar = (destino: number) => {
    if (dragIdx === null || dragIdx === destino) { setDragIdx(null); return; }
    const a = ids.slice(); const [item] = a.splice(dragIdx, 1); a.splice(destino, 0, item);
    onChange(a); setDragIdx(null);
  };
  const rm = (i: number) => onChange(ids.filter((_, j) => j !== i));
  const add = (id: string) => { if (!id || ids.includes(id)) return; onChange([...ids, id]); setQ(""); setAbrir(false); };
  const addFolga = () => onChange([...ids, `__FOLGA__${Date.now()}`]);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase(); if (!t) return [];
    const ex = new Set(ids);
    return efetivo.filter((m) => !ex.has(m.id))
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t))
      .slice(0, 6);
  }, [q, efetivo, ids]);

  return (
    <div className="mp-pool">
      {ids.length === 0 && <div className="mp-eq-vazio">(vazio)</div>}
      {ids.length > 0 && (
        <ol className="mp-pool-lista">
          {ids.map((id, i) => (
            <li key={id + i}
              className={"mp-pool-li" + (dragIdx === i ? " arrastando" : "") + (id.startsWith("__FOLGA") ? " folga" : "")}
              draggable
              onDragStart={() => setDragIdx(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => soltar(i)}
              onDragEnd={() => setDragIdx(null)}
              title="Arraste para reordenar (a ordem = rodízio)"
            >
              <span className="mp-pool-top">
                <span className="mp-pool-grip no-print">⋮⋮</span>
                <span className="mp-pool-ord no-print">{i + 1}º</span>
                <span className="mp-pool-nome">{nomeDe(id)}</span>
              </span>
              <span className="mp-pool-btns no-print">
                <button disabled={i === 0} title="mover para a esquerda" onClick={() => move(i, -1)}>‹</button>
                <button disabled={i === ids.length - 1} title="mover para a direita" onClick={() => move(i, 1)}>›</button>
                <button className="del" title="remover" onClick={() => rm(i)}>×</button>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="mp-pool-add no-print">
        {abrir ? (
          <div className="mp-pool-search">
            <input
              autoFocus value={q} placeholder="buscar militar..."
              onChange={(e) => setQ(e.target.value)}
              onBlur={() => setTimeout(() => setAbrir(false), 160)}
            />
            {q.trim() !== "" && (
              <div className="mp-pool-res">
                {res.length === 0
                  ? <div className="mp-pool-vazio">nenhum encontrado</div>
                  : res.map((m) => (
                      <button key={m.id} onMouseDown={(e) => e.preventDefault()} onClick={() => add(m.id)}>
                        {fmtMilitar(m)}
                      </button>
                    ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mp-pool-acoes">
            <button className="mp-pool-mais" onClick={() => setAbrir(true)}>+ adicionar</button>
            {permiteFolga && (
              <button className="mp-pool-mais folga" title="Insere uma folga na sequência (dia de descanso do CPU)" onClick={addFolga}>+ folga</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* Registrador compacto de afastamentos (busca militar, tipo, saida/retorno).
   Escreve em cad.afastamentos — o mesmo do motor, valido em todas as telas. */
function AfastamentosMini({
  cad, setCad, efetivo, nomeDe,
}: {
  cad: Cadastro;
  setCad: (updater: (c: Cadastro) => Cadastro) => void;
  efetivo: Militar[];
  nomeDe: (t: string) => string;
}) {
  const [q, setQ] = useState("");
  const list = cad.afastamentos || [];
  const jaTem = new Set(list.map((a) => a.militar));
  const res = useMemo(() => {
    const t = q.trim().toLowerCase(); if (!t) return [];
    return efetivo.filter((m) => !jaTem.has(m.id))
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t)).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, efetivo, cad.afastamentos]);
  const add = (id: string) => { setCad((c) => ({ ...c, afastamentos: [...c.afastamentos, { militar: id, tipo: "ferias", inicio: "", fim: "" }] })); setQ(""); };
  const upd = (i: number, patch: Partial<Afastamento>) => setCad((c) => ({ ...c, afastamentos: c.afastamentos.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));
  const rm = (i: number) => setCad((c) => ({ ...c, afastamentos: c.afastamentos.filter((_, j) => j !== i) }));

  return (
    <div className="mp-afm no-print">
      <div className="mp-afm-search">
        <input value={q} placeholder="Buscar militar para registrar afastamento..." onChange={(e) => setQ(e.target.value)} />
        {q.trim() !== "" && (
          <div className="mp-afm-res">
            {res.length === 0 ? <div className="mp-afm-vazio">nenhum (ou já registrado)</div>
              : res.map((m) => <button key={m.id} onMouseDown={(e) => e.preventDefault()} onClick={() => add(m.id)}>{fmtMilitar(m)}</button>)}
          </div>
        )}
      </div>
      {list.length > 0 && (
        <div className="mp-afm-list">
          {list.map((a, i) => (
            <div key={i} className="mp-afm-linha">
              <span className="mp-afm-nome">{nomeDe(a.militar)}</span>
              <select value={a.tipo} onChange={(e) => upd(i, { tipo: e.target.value as TipoAfastamento })}>
                {TIPOS_AF.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
              </select>
              {a.tipo === "jms" && (
                <span className="mp-afm-jms" title="JMS não tira da escala: o militar está pronto, com restrição, e só leva a marca JMS nas telas (a escala impressa sai normal). Se a Junta baixou do serviço ativo, use a chave 🚫 Não escalar no quadro.">
                  não tira da escala · só marca
                </span>
              )}
              {/* As duas datas apareciam sem rótulo, e a segunda guardava o
                  ÚLTIMO DIA fora enquanto o escalante lia "retorno". Agora
                  cada uma diz o que é, e a de retorno é mesmo o dia em que ele
                  se apresenta — a conversão para o último dia é do sistema. */}
              <label title="primeiro dia fora">saída
                <input type="date" value={a.inicio} onChange={(e) => upd(i, { inicio: e.target.value })} />
              </label>
              <label title="dia em que se apresenta ao serviço">retorno
                <input
                  type="date"
                  value={retornoDe(a.fim)}
                  onChange={(e) => upd(i, { fim: fimDoRetorno(e.target.value) })}
                />
              </label>
              <button className="mp-afm-del" title="remover" onClick={() => rm(i)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* RESTRIÇÕES DE ESCALA por militar, num lugar só:
     · teto percentual no mês (determinação judicial);
     · dias da semana em que ele pode entrar (ex.: só fim de semana, para quem
       estuda durante a semana).
   As duas se combinam: fim de semana + 50% = metade dos fins de semana da
   equipe dele no mês. O motor aplica sozinho; o escalante ainda pode escalar
   além, com confirmação. Salvo em Config "reducao_judicial" (fora do cad). */
const DIAS_CURTO = ["D", "S", "T", "Q", "Q", "S", "S"];
const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function RestricoesEscalaMini({
  efetivo, nomeDe, reducoes, setReducoes, vigencias, dias, setDias, funcoes, setFuncoes, giros, setGiros,
}: {
  efetivo: Militar[];
  nomeDe: (t: string) => string;
  reducoes: Record<string, number>;
  vigencias: Record<string, VigenciaTeto>;
  setReducoes: (updater: (m: Record<string, number>) => Record<string, number>) => void;
  dias: Record<string, number[]>;
  setDias: (updater: (m: Record<string, number[]>) => Record<string, number[]>) => void;
  funcoes: Record<string, string>;
  setFuncoes: (updater: (m: Record<string, string>) => Record<string, string>) => void;
  giros: Record<string, GiroSemanal>;
  setGiros: (updater: (m: Record<string, GiroSemanal>) => Record<string, GiroSemanal>) => void;
}) {
  const [q, setQ] = useState("");
  const [salvando, setSalvando] = useState(false);
  const hojeISO = toISO(new Date());
  // Todo militar que tem alguma restrição (teto, dias, giro, ou a combinação).
  // em ordem de hierarquia (quem não está no efetivo vai para o fim, pelo nome)
  const porId = useMemo(() => new Map(efetivo.map((m) => [m.id, m])), [efetivo]);
  const ids = useMemo(
    () => [...new Set([...Object.keys(reducoes), ...Object.keys(dias), ...Object.keys(giros)])]
      .sort((a, b) => compararAntiguidade(porId.get(a) ?? { nome: nomeDe(a) }, porId.get(b) ?? { nome: nomeDe(b) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reducoes, dias, giros, porId],
  );
  const jaTem = new Set(ids);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase(); if (!t) return [];
    return efetivo.filter((m) => !jaTem.has(m.id))
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t)).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, efetivo, reducoes, dias]);

  /* Grava no servidor e no estado. Campo omitido = mantém o que já estava. */
  const salvar = async (
    id: string, nome: string,
    patch: { percentual?: number; dias?: number[]; funcao?: string; giroDias?: number[]; giroRef?: string; encerrar?: boolean },
  ) => {
    setSalvando(true);
    try {
      const r = await fetch("/api/escala/reducao-judicial", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma: id, nome, ...patch }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { avisar(d?.error || "Falha ao salvar a restrição."); return; }
      setReducoes((m) => {
        const n = { ...m };
        const p = Number(d?.percentual) || 0;
        if (p > 0 && p < 100) n[id] = p; else delete n[id];
        return n;
      });
      setDias((m) => {
        const n = { ...m };
        const ds: number[] = Array.isArray(d?.dias) ? d.dias : [];
        if (ds.length) n[id] = ds; else delete n[id];
        return n;
      });
      const gd: number[] = Array.isArray(d?.giroDias) ? d.giroDias.map(Number) : [];
      const gr = String(d?.giroRef || "");
      const fx = String(d?.funcao || "");
      /* A função é a mesma nos dois casos, mas eles não convivem: com giro o
         militar entra uma vez por semana; sem giro, em todo dia permitido. */
      setFuncoes((m) => {
        const n = { ...m };
        if (fx && gd.length === 0) n[id] = fx; else delete n[id];
        return n;
      });
      setGiros((m) => {
        const n = { ...m };
        if (gd.length > 0) n[id] = { dias: gd, funcao: fx, refISO: gr }; else delete n[id];
        return n;
      });
    } catch { avisar("Falha ao salvar a restrição."); }
    finally { setSalvando(false); }
  };

  const alternarDia = (id: string, dia: number) => {
    const atual = dias[id] || [];
    const cur = new Set(atual.length ? atual : [0, 1, 2, 3, 4, 5, 6]);
    if (cur.has(dia)) cur.delete(dia); else cur.add(dia);
    salvar(id, nomeDe(id), { dias: [...cur].sort((a, b) => a - b) });
  };

  return (
    <div className="mp-afm no-print">
      <div className="mp-afm-search">
        <input value={q} placeholder="Buscar militar para restringir a escala..." onChange={(e) => setQ(e.target.value)} />
        {q.trim() !== "" && (
          <div className="mp-afm-res">
            {res.length === 0 ? <div className="mp-afm-vazio">nenhum (ou já cadastrado)</div>
              : res.map((m) => (
                <button key={m.id} onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { salvar(m.id, fmtMilitar(m), { dias: [0, 6] }); setQ(""); }}>
                  {fmtMilitar(m)}
                </button>
              ))}
          </div>
        )}
      </div>
      {q.trim() !== "" && <div className="mp-rest-dica">Ao escolher, entra como <b>só fim de semana</b> — depois é só ajustar os dias e o teto abaixo.</div>}

      {ids.length > 0 && (
        <div className="mp-rest-lista">
          {ids.map((id) => {
            const ds = dias[id] || [];
            const pct = reducoes[id] || 0;
            const bruto = giros[id];                    // pode estar pela metade
            const gd = bruto?.dias || [];
            const gr = bruto?.refISO || "";
            const fx = funcoes[id] || bruto?.funcao || "";
            // Só é giro de verdade com os três: sequência, data e função.
            const gi = gd.length > 0 && gr && fx ? { dias: gd, funcao: fx, refISO: gr } : null;
            return (
              <div key={id} className="mp-rest-linha">
                <div className="mp-rest-topo">
                  <span className="mp-afm-nome">{nomeDe(id)}</span>
                  <span className="mp-rest-tag">
                    {gi ? rotuloGiro(gi) : rotuloDias(ds)}{pct ? ` · máx. ${pct}%/mês` : ""}
                    {pct && vigencias[id]?.validade ? ` ${vigencias[id].validade! < hojeISO ? "(venceu em" : "(até"} ${vigencias[id].validade!.split("-").reverse().join("/")})` : ""}
                    {fx ? ` · ${gi ? "" : "extra fixo "}em ${FUNCOES_EXTRA.find((f) => f.key === fx)?.label || fx}` : ""}
                  </span>
                  <button className="mp-afm-del" title="tirar a restrição" disabled={salvando}
                    onClick={() => salvar(id, nomeDe(id), { percentual: 0, dias: [], funcao: "", giroDias: [], giroRef: "", encerrar: true })}>×</button>
                </div>
                <div className="mp-rest-controles">
                  <span className="mp-rest-rot">Entra em</span>
                  <div className="mp-rest-dias">
                    {DIAS_CURTO.map((d, i) => {
                      const on = ds.length === 0 || ds.includes(i);
                      return (
                        <button key={i} type="button" title={DIAS_NOME[i]} disabled={salvando}
                          className={"mp-rest-dia" + (on ? " on" : "")}
                          onClick={() => alternarDia(id, i)}>{d}</button>
                      );
                    })}
                  </div>
                  <button type="button" className="mp-rest-atalho" disabled={salvando}
                    onClick={() => salvar(id, nomeDe(id), { dias: [0, 6] })}>só fim de semana</button>
                  <label className="mp-rest-rot">
                    teto
                    <input type="number" min={0} max={99} value={pct} disabled={salvando}
                      onChange={(e) => { const v = Math.max(0, Math.min(99, Number(e.target.value) || 0)); setReducoes((m) => ({ ...m, [id]: v })); }}
                      // salva ao sair do campo OU no Enter — assim ninguém perde
                      // o que digitou por ter recarregado a página antes de clicar fora
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      onBlur={(e) => salvar(id, nomeDe(id), { percentual: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })} />
                    % do mês
                  </label>
                  <label className="mp-rest-rot">
                    {gi ? "função do giro" : "turno fixo (extra, soma)"}
                    <select value={fx} disabled={salvando}
                      onChange={(e) => salvar(id, nomeDe(id), { funcao: e.target.value })}>
                      <option value="">nenhum</option>
                      {FUNCOES_EXTRA.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                    </select>
                  </label>
                </div>

                {/* GIRO SEMANAL — uma vez por semana, num dia que muda */}
                <div className="mp-rest-controles mp-rest-giro">
                  <span className="mp-rest-rot">Giro semanal</span>
                  <div className="mp-rest-dias">
                    {DIAS_CURTO.map((d, i) => (
                      <button key={i} type="button" title={`acrescentar ${DIAS_NOME[i]} ao giro`} disabled={salvando}
                        className="mp-rest-dia"
                        onClick={() => salvar(id, nomeDe(id), {
                          giroDias: [...gd, i],
                          giroRef: gr || hojeISO,
                        })}>+{d}</button>
                    ))}
                  </div>
                  {gd.length > 0 ? (
                    <>
                      <span className="mp-rest-giro-seq">{rotuloGiro({ dias: gd, funcao: fx || "x", refISO: gr || hojeISO })}</span>
                      <label className="mp-rest-rot">
                        1º serviço
                        <input type="date" value={gr} disabled={salvando}
                          onChange={(e) => salvar(id, nomeDe(id), { giroRef: e.target.value })} />
                      </label>
                      <button type="button" className="mp-rest-atalho" disabled={salvando}
                        title="tirar o último dia da sequência"
                        onClick={() => salvar(id, nomeDe(id), { giroDias: gd.slice(0, -1) })}>desfazer</button>
                      <button type="button" className="mp-rest-atalho" disabled={salvando}
                        onClick={() => salvar(id, nomeDe(id), { giroDias: [], giroRef: "" })}>limpar giro</button>
                    </>
                  ) : (
                    <span className="mp-rest-giro-dica">clique nos dias na ordem do giro — ex.: +sáb, +dom, +seg</span>
                  )}
                </div>

                {/* A prova real: as datas que vão sair de verdade. */}
                {gi && (
                  <div className="mp-rest-giro-prev">
                    próximos serviços:{" "}
                    {proximosDoGiro(gi, hojeISO, 6).map((iso) => (
                      <span key={iso} className="mp-rest-giro-data">
                        {iso.slice(8, 10)}/{iso.slice(5, 7)} {DIAS_CURTO[parseISO(iso).getDay()]}
                      </span>
                    ))}
                  </div>
                )}
                {gd.length > 0 && !gi && (
                  <div className="mp-rest-giro-prev falta">
                    falta {(!gr ? "a data do 1º serviço" : "")}{(!gr && !fx) ? " e " : ""}{(!fx ? "a função" : "")} para o giro valer.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
function QuadroEquipes({
  cad, setCad, efetivo, nomeDe, teamDias, funcoes = FUNCOES_EQUIPE, onBaixar,
}: {
  cad: Cadastro;
  setCad: (updater: (c: Cadastro) => Cadastro) => void;
  efetivo: Militar[];
  nomeDe: (t: string) => string;
  teamDias: string[];
  funcoes?: { key: string; label: string }[];
  // chave "Nao escalar — baixado do servico ativo" (liga/desliga)
  onBaixar?: (id: string, ligar: boolean) => void;
}) {
  const quadro = cad.quadroEquipes || {};
  const cell = (team: string, fk: string) => quadro[team]?.[fk] || "";
  // Colunas do quadro conforme o padrão da unidade (A/B/C/D na sede; 3 na 3x6).
  const times = equipesDoPadrao(cad.padraoEscala);

  const [drag, setDrag] = useState<{ team: string; fk: string } | null>(null);
  const [addCell, setAddCell] = useState<{ team: string; fk: string } | null>(null);
  const [busca, setBusca] = useState("");
  const [afCell, setAfCell] = useState<{ team: string; fk: string; id: string } | null>(null);
  const [afTipo, setAfTipo] = useState<TipoAfastamento>("missao");
  const [afIni, setAfIni] = useState("");
  const [afFim, setAfFim] = useState("");
  // "mudar de quadro": mover o militar para outra função ou outra lotação
  const [movCell, setMovCell] = useState<{ team: string; fk: string; id: string } | null>(null);
  const [movBusca, setMovBusca] = useState("");
  const [movMsg, setMovMsg] = useState("");

  const slotLivre = (team: string, baseKey: string): string => {
    const n = cad.linhasExtras?.[baseKey] || 0;
    const keys = [baseKey];
    for (let k = 2; k <= n + 1; k++) keys.push(`${baseKey}#${k}`);
    for (const k of keys) if (!(quadro[team]?.[k])) return k;
    return baseKey; // todas ocupadas -> sobrescreve a base
  };
  const moverFuncao = (team: string, fromFk: string, id: string, toBase: string) => {
    const toKey = slotLivre(team, toBase);
    setCad((c) => {
      const q: Record<string, Record<string, string>> = { ...(c.quadroEquipes || {}) };
      q[team] = { ...(q[team] || {}), [toKey]: id, [fromFk]: "" };
      return { ...c, quadroEquipes: q };
    });
    setMovCell(null);
  };
  const mudarLotacao = async (team: string, fk: string, id: string, lugar: { rotulo: string }) => {
    setMovMsg("Atualizando lotação…");
    try {
      const r = await fetch(`/api/efetivo/${encodeURIComponent(id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotacao: lugar.rotulo }),
      });
      if (!r.ok) { setMovMsg("Falha ao alterar a lotação."); return; }
      // sai do quadro da sede (agora é de outro lugar)
      setCad((c) => {
        const q: Record<string, Record<string, string>> = { ...(c.quadroEquipes || {}) };
        q[team] = { ...(q[team] || {}), [fk]: "" };
        return { ...c, quadroEquipes: q };
      });
      setMovMsg(`Lotação alterada para ${lugar.rotulo}.`);
      setTimeout(() => { setMovCell(null); setMovMsg(""); setMovBusca(""); }, 1400);
    } catch { setMovMsg("Falha ao alterar a lotação."); }
  };

  const setCell = (team: string, fk: string, id: string) =>
    setCad((c) => {
      const q: Record<string, Record<string, string>> = { ...(c.quadroEquipes || {}) };
      q[team] = { ...(q[team] || {}), [fk]: id };
      return { ...c, quadroEquipes: q };
    });

  const soltar = (team: string, fk: string) => {
    if (!drag || (drag.team === team && drag.fk === fk)) { setDrag(null); return; }
    setCad((c) => {
      const q: Record<string, Record<string, string>> = { ...(c.quadroEquipes || {}) };
      const g = (t: string, f: string) => q[t]?.[f] || "";
      const origem = g(drag.team, drag.fk);
      const destino = g(team, fk);
      q[team] = { ...(q[team] || {}), [fk]: origem };
      q[drag.team] = { ...(q[drag.team] || {}), [drag.fk]: destino };
      return { ...c, quadroEquipes: q };
    });
    setDrag(null);
  };

  // Linhas do quadro = funcoes base + linhas extras (chave sintetica "<key>#2"...).
  const rows = useMemo(() => {
    const out: { key: string; label: string; baseKey: string; extra: number }[] = [];
    for (const f of funcoes) {
      out.push({ key: f.key, label: f.label, baseKey: f.key, extra: 0 });
      const n = cad.linhasExtras?.[f.key] || 0;
      for (let k = 2; k <= n + 1; k++) out.push({ key: `${f.key}#${k}`, label: `${f.label} ${k}`, baseKey: f.key, extra: k });
    }
    return out;
  }, [funcoes, cad.linhasExtras]);

  const addLinha = (baseKey: string) =>
    setCad((c) => ({ ...c, linhasExtras: { ...(c.linhasExtras || {}), [baseKey]: (c.linhasExtras?.[baseKey] || 0) + 1 } }));
  const removeLinha = (baseKey: string) =>
    setCad((c) => {
      const n = c.linhasExtras?.[baseKey] || 0;
      if (n <= 0) return c;
      const rowKey = `${baseKey}#${n + 1}`; // remove sempre a ultima linha extra e limpa suas celulas
      const q: Record<string, Record<string, string>> = { ...(c.quadroEquipes || {}) };
      for (const t of EQUIPES_ABCD) if (q[t] && q[t][rowKey] !== undefined) { const nt = { ...q[t] }; delete nt[rowKey]; q[t] = nt; }
      return { ...c, quadroEquipes: q, linhasExtras: { ...(c.linhasExtras || {}), [baseKey]: n - 1 } };
    });

  const jaNoQuadro = useMemo(() => {
    const s = new Set<string>();
    for (const t of EQUIPES_ABCD) for (const f of rows) { const id = quadro[t]?.[f.key]; if (id) s.add(id); }
    return s;
  }, [quadro, rows]);
  const resultados = useMemo(() => {
    const t = busca.trim().toLowerCase(); if (!t) return [];
    return efetivo.filter((m) => !jaNoQuadro.has(m.id))
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t)).slice(0, 6);
  }, [busca, efetivo, jaNoQuadro]);

  const salvarAf = () => {
    if (!afCell || !afIni || !afFim) return;
    // afFim é a data de RETORNO: o último dia fora é a véspera dela.
    const ultimo = fimDoRetorno(afFim);
    if (ultimo < afIni) {
      avisar("O retorno tem de ser depois da saída.", "atencao");
      return;
    }
    const alvo = afCell;
    setCad((c) => ({
      ...c,
      afastamentos: [
        ...c.afastamentos.filter((a) => !(a.militar === alvo.id && a.inicio === afIni)),
        { militar: alvo.id, tipo: afTipo, inicio: afIni, fim: ultimo },
      ],
    }));
    setAfCell(null); setAfIni(""); setAfFim(""); setAfTipo("missao");
  };

  return (
    <div className="mp-quadro-scroll">
      <table className="mp-quadro-tab">
        <thead>
          <tr>
            <th className="mp-q-func">Função</th>
            {times.map((lt, i) => (
              <th key={lt} className="mp-q-eq">
                <div className="mp-q-dia">{brCurto(teamDias[i])} <span>{DSEM[parseISO(teamDias[i]).getDay()]}</span></div>
                <div className="mp-q-letra">{lt}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => {
            const nEx = cad.linhasExtras?.[f.baseKey] || 0;
            const isLast = f.extra === 0 ? nEx === 0 : f.extra === nEx + 1;
            const btnSt = { marginLeft: 6, border: "none", borderRadius: 6, width: 18, height: 18, lineHeight: 1, cursor: "pointer", fontSize: 13, verticalAlign: "middle" } as const;
            return (
            <tr key={f.key}>
              <td className="mp-q-func">
                {f.label}
                {isLast && (
                  <button className="no-print" title="Adicionar outra linha desta função"
                    style={{ ...btnSt, ...fundo("#12351f"), color: corTexto("#9fe6bd") }}
                    onClick={() => addLinha(f.baseKey)}>＋</button>
                )}
                {f.extra !== 0 && isLast && (
                  <button className="no-print" title="Remover esta linha"
                    style={{ ...btnSt, ...fundo("#3a1d24"), color: corTexto("#f0a0a0") }}
                    onClick={() => removeLinha(f.baseKey)}>－</button>
                )}
              </td>
              {times.map((lt, i) => {
                const id = cell(lt, f.key);
                /* O REGISTRO do afastamento, e não só "sim/não": o rótulo do
                   balão diz o motivo e até quando.

                   Quem olha o mapa e vê um nome apagado precisa saber por quê
                   — e, sobretudo, ATÉ QUANDO. Há várias fontes de ausência
                   (plano por equipe, memorando avulso, JMS, situação da ficha,
                   registro feito na própria tela), e quando as datas não batem
                   com o que o P/1 acabou de publicar, a data do balão é o que
                   aponta qual delas está desatualizada. Sem ela, resta abrir
                   tela por tela até achar. */
                const afReg = id ? afastamentoRegDe(id, teamDias[i], cad.afastamentos) : null;
                const af = !!afReg;
                // JMS: continua no quadro e na escala, só com a marca (aqui dentro)
                const jmsReg = id && !af ? jmsDoDia(id, teamDias[i], cad.afastamentos) : null;
                // ligado "não escalar — baixado do serviço ativo" (vale do próximo serviço em diante)
                const baixado = id ? cad.afastamentos.some((a) => a.baixado && a.militar === id && a.fim >= teamDias[i]) : false;
                const cor = COR_SERVICO[f.baseKey];
                return (
                  <td
                    key={lt}
                    className={"mp-q-cel" + (drag ? " alvo" : "")}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => soltar(lt, f.key)}
                  >
                    {id ? (
                      <div
                        className={"mp-q-chip" + (af ? " af" : "")}
                        style={af ? undefined : (cor ? { ...fundo(cor), borderColor: corBorda(cor) } : undefined)}
                        draggable
                        onDragStart={() => setDrag({ team: lt, fk: f.key })}
                        onDragEnd={() => setDrag(null)}
                        title={nomeDe(id) + textoAf(afReg) + (jmsReg ? ` · ${textoJms(jmsReg)}` : "") + " · arraste para mover"}
                      >
                        <span className="mp-q-nome" style={af ? undefined : { color: corTexto("#0a1020") }}>{nomeDe(id)}</span>
                        {jmsReg && <span className="mp-jms-tag no-print">JMS</span>}
                        <span className="mp-q-acoes no-print">
                          {onBaixar && (
                            <button title={baixado ? "Voltar a escalar (desligar \"baixado do serviço ativo\")" : "Não escalar — baixado do serviço ativo"}
                              className={baixado ? "mp-baixado-on" : ""}
                              onClick={() => onBaixar(id, !baixado)}>{baixado ? "↩" : "🚫"}</button>
                          )}
                          <button title="Afastamento" onClick={() => { setAfCell({ team: lt, fk: f.key, id }); setBusca(""); setAddCell(null); setMovCell(null); }}>📅</button>
                          <button title="Mudar de quadro / lotação" onClick={() => { setMovCell({ team: lt, fk: f.key, id }); setMovBusca(""); setMovMsg(""); setAfCell(null); setAddCell(null); }}>⇄</button>
                          <button className="del" title="Remover" onClick={() => setCell(lt, f.key, "")}>×</button>
                        </span>
                      </div>
                    ) : addCell && addCell.team === lt && addCell.fk === f.key ? (
                      <div className="mp-q-busca no-print">
                        <input autoFocus value={busca} placeholder="buscar..." onChange={(e) => setBusca(e.target.value)} onBlur={() => setTimeout(() => setAddCell(null), 180)} />
                        {busca.trim() !== "" && (
                          <div className="mp-q-res">
                            {resultados.length === 0 ? <div className="mp-q-vazio">nenhum</div> :
                              resultados.map((m) => (
                                <button key={m.id} onMouseDown={(e) => e.preventDefault()} onClick={() => { setCell(lt, f.key, m.id); setBusca(""); setAddCell(null); }}>
                                  {fmtMilitar(m)}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <button className="mp-q-add no-print" onClick={() => { setAddCell({ team: lt, fk: f.key }); setBusca(""); }}>+ adicionar</button>
                    )}

                    {afCell && afCell.team === lt && afCell.fk === f.key && (
                      <div className="mp-q-afform no-print">
                        <select value={afTipo} onChange={(e) => setAfTipo(e.target.value as TipoAfastamento)}>
                          {TIPOS_AF.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
                        </select>
                        <label>Saída<input type="date" value={afIni} onChange={(e) => setAfIni(e.target.value)} /></label>
                        <label>Retorno<input type="date" value={afFim} onChange={(e) => setAfFim(e.target.value)} /></label>
                        {/* Diz, antes de salvar, quais dias o militar fica de
                            fora — é a leitura que o escalante precisa conferir
                            contra o memorando, e não as duas datas soltas. */}
                        {afIni && afFim && fimDoRetorno(afFim) >= afIni && (
                          <div style={{ fontSize: letra(10), color: corTexto("#9fb4d6"), lineHeight: 1.3 }}>
                            fora de <b>{brCurto(afIni)}</b> a <b>{brCurto(fimDoRetorno(afFim))}</b>
                            {" — volta "}<b>{brCurto(afFim)}</b>
                          </div>
                        )}
                        <div className="mp-q-afbtns">
                          <button className="ok" onClick={salvarAf}>Salvar</button>
                          <button onClick={() => setAfCell(null)}>Cancelar</button>
                        </div>
                      </div>
                    )}

                    {movCell && movCell.team === lt && movCell.fk === f.key && (
                      <div className="mp-q-afform no-print" style={{ minWidth: 230 }}>
                        <div style={{ fontWeight: 700, marginBottom: 2 }}>Mudar {sobrenome(nomeDe(id))}</div>
                        <div style={{ fontSize: letra(11), color: corTexto("#9fb0c7"), margin: "2px 0" }}>Para outra função (quadro):</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {FUNCOES_EQUIPE.filter((ff) => ff.key !== f.baseKey).map((ff) => (
                            <button key={ff.key} onClick={() => moverFuncao(lt, f.key, id, ff.key)}>{ff.label}</button>
                          ))}
                        </div>
                        <div style={{ fontSize: letra(11), color: corTexto("#9fb0c7"), margin: "6px 0 2px" }}>Ou mudar de lotação (DPM/CIA/Pel.):</div>
                        <input value={movBusca} placeholder="buscar lugar…" onChange={(e) => setMovBusca(e.target.value)} />
                        {movBusca.trim() !== "" && (
                          <div className="mp-q-res">
                            {LUGARES.filter((l) => (l.rotulo + " " + (l.cidade || "")).toLowerCase().includes(movBusca.trim().toLowerCase())).slice(0, 6).map((l) => (
                              <button key={l.id} onMouseDown={(e) => e.preventDefault()} onClick={() => mudarLotacao(lt, f.key, id, l)}>
                                {l.rotulo}{l.cidade ? ` — ${l.cidade}` : ""}
                              </button>
                            ))}
                          </div>
                        )}
                        {movMsg && <div style={{ fontSize: letra(11), color: corTexto("#9fe6bd"), marginTop: 4 }}>{movMsg}</div>}
                        <div className="mp-q-afbtns"><button onClick={() => { setMovCell(null); setMovMsg(""); }}>Fechar</button></div>
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mp-quadro-hint no-print">
        Arraste um nome para outra célula (muda de função) ou outra coluna (muda de equipe). Afastamentos aqui valem no motor e em todos os PCs.
      </div>
    </div>
  );
}

/* ===================== PAGINA ===================== */

export default function MapaClient({ servico, escopo }: { servico?: string; escopo?: string } = {}) {
  const grupo = servico ? SERVICO_GRUPOS[servico] : null;
  // Escala por lugar: sufixo de escopo nas APIs; sem escopo = sede (global).
  const qs = escopo ? `?escopo=${encodeURIComponent(escopo)}` : "";
  const noEscopo = escopo ? acharNo(escopo) : null; // unidade do organograma
  const [cad, setCad] = useState<Cadastro>(SEED_CADASTRO);
  const [escalas, setEscalas] = useState<Record<string, any>>({});
  const [folhaAberta, setFolhaAberta] = useState(false);
  // Abre no mes da ULTIMA data mexida na escala diaria (salva no localStorage);
  // se nao houver, usa o mes atual. Antes ficava fixo em junho/2026.
  const [mes, setMes] = useState(() => {
    if (typeof window !== "undefined") {
      const d = localStorage.getItem("sigep_escala_ultima_data");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d.slice(0, 7);
    }
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
  });
  const [vista, setVista] = useState<"servico" | "militar">("servico");
  const [hoje, setHoje] = useState("");
  const [busca, setBusca] = useState("");
  const [soConflitos, setSoConflitos] = useState(false);
  const [selNome, setSelNome] = useState<string | null>(null);
  const [efetivo, setEfetivo] = useState<Militar[]>([]);
  // Aviso pro escalante: quem da SEDE entra de ferias/LP faltando ate 5 dias.
  const [proxAusencias, setProxAusencias] = useState<{ nome: string; lotacao: string; tipo: string; inicio: string; dias: number }[]>([]);
  const [avisoDispensado, setAvisoDispensado] = useState(false);
  // Afastamentos vindos do PLANO (férias/LP das equipes) — o motor usa junto com
  // os afastamentos avulsos para REMOVER o militar ausente da escala.
  const [planoAfast, setPlanoAfast] = useState<Afastamento[]>([]);
  /* Afastamentos do plano (férias/LP/JMS/ficha/baixados) para o motor. É lido
     de novo depois de ligar/desligar a chave de "baixado". */
  const carregarPlanoAfast = useCallback(async () => {
    try {
      const r = await fetch("/api/escala/afastamentos-plano");
      const d = r.ok ? await r.json() : null;
      if (Array.isArray(d?.afastamentos)) setPlanoAfast(d.afastamentos as Afastamento[]);
    } catch { /* fica com o que já tinha */ }
  }, []);
  // Reducao judicial (idPmma -> percentual/mes) — mesclado no cadEff em memoria.
  const [reducaoJudicial, setReducaoJudicial] = useState<Record<string, number>>({});
  const [reducaoVigencia, setReducaoVigencia] = useState<Record<string, VigenciaTeto>>({});
  const [diasPermitidos, setDiasPermitidos] = useState<Record<string, number[]>>({});
  const [funcaoFixa, setFuncaoFixa] = useState<Record<string, string>>({});
  const [giroSemanal, setGiroSemanal] = useState<Record<string, GiroSemanal>>({});
  // Edicao do CPU direto na linha (excecao por dia).
  const [editCpu, setEditCpu] = useState<string | null>(null);
  const [buscaCpu, setBuscaCpu] = useState("");
  /* EDITAR UM DIA SO.
     O quadro por equipes e o MOLDE: mexer nele muda todos os dias daquela
     equipe. Mas o Cmt as vezes quer trocar o adjunto numa data especifica la
     na frente, e isso precisa ficar registrado sem virar regra. E o que este
     editor faz: grava direto no dia e marca o lugar como manual, para a
     aplicacao do quadro nao reescrever depois. */
  const [editDia, setEditDia] = useState<{ iso: string; campo: string; label: string } | null>(null);
  const [buscaDia, setBuscaDia] = useState("");

  const CAMPOS_LISTA_DIA = new Set(["ftPatrulheiro", "rpPatrulheiro", "guardaPermanente", "inteligencia", "rotem"]);
  /* A linha "rotem" do mapa é a lista "rotemMilitares" do dia salvo (o nome
     que a escala diária usa). As outras linhas têm o mesmo nome nos dois. */
  const campoDoDia = (campo: string) => (campo === "rotem" ? "rotemMilitares" : campo);

  /* Grava o dia inteiro de volta no servidor. O dia pode ainda nem existir em
     `escalas` (nunca foi salvo): neste caso partimos do que o motor calcularia,
     senao gravar so o campo editado deixaria o resto do dia em branco. */
  type Mudanca = { iso: string; campo: string; titulares: string[] };

  /* Um dia que ainda nao existe em `escalas` precisa ser materializado a partir
     do rodizio ANTES de receber a mao — senao gravar so o campo editado
     deixaria o resto do dia em branco. */
  const materializar = (iso: string, base: any): Record<string, any> => {
    /* O dia COMPLETO vem da mesma novaEscala() que a folha diaria usa.

       Antes eu montava aqui so as oito funcoes que o mapa mostra, e o dia
       gravado saia sem expediente, ROTEM, reforco e JOE — a folha diaria
       quebrava ao abrir. Um dia da escala e um documento inteiro; o mapa
       enxerga uma fatia dele e nao pode inventar o resto. */
    const completo = novaEscala(iso, cadEff as any, nomeDe) as any;
    return base ? { ...completo, ...base } : completo;
  };

  /* VARIAS mudancas numa gravacao so.

     Arrastar um militar de um dia para outro mexe em DUAS celulas ao mesmo
     tempo. Gravando uma de cada vez, um erro de rede no meio deixaria o
     militar em dois lugares (ou em nenhum) — e sao duas idas ao servidor por
     arraste. Aqui as duas viajam juntas: ou vale tudo, ou nada muda. */
  const permutasPerdidas = (antes: any, depois: any): string[] => {
    const l = (v: any): any[] => (Array.isArray(v) ? v : v ? [v] : []);
    const p = (x: any) => semTags(String(x?.permuta || "")).trim();
    const ficou = l(depois).map(p);
    return l(antes).map(p).filter((n) => n && !ficou.includes(n));
  };
  /* Grava os dias juntando com o que outra tela gravou no meio (lib/gravacaoEscala).
     Não gravou: a tela volta ao que era e avisa. */
  /* Cada gravação leva junto os lugares que mudou (lib/mapaHistorico), para o
     Desfazer. O contexto diz a que ação ela pertence: mexer no quadro grava as
     equipes E os dias, e as duas coisas se desfazem juntas. */
  const contextos = useRef(new WeakMap<object, Contexto>());
  const historicoDe = (k: "dias" | "cad") => (antes: object, depois: object, pedido: object) => {
    const muds = comparar(k, antes, depois);
    if (!muds.length) return null;
    let ctx = contextos.current.get(pedido);
    if (!ctx) contextos.current.set(pedido, ctx = { lote: crypto.randomUUID(), tipo: "edicao", ref: "" });
    return { historico: { ...ctx, muds } };
  };
  const gravDias = useMemo(() => criarGravador<Record<string, any>>(`/api/escala-dias${qs}`, "escalas", "Falha ao salvar o dia.", historicoDe("dias")), [qs]);
  const gravarDias = async (novo: Record<string, any>, antes: Record<string, any>, ctx?: Contexto): Promise<boolean> => {
    if (ctx) contextos.current.set(novo, ctx);
    setEscalas(novo);
    const r = await gravDias.gravar(novo);
    if (!r.ok) {
      setEscalas((v) => mesclar3(novo, v, antes));
      avisar(r.erro);
      return false;
    }
    if (r.mesclou) setEscalas((v) => mesclar3(novo, v, r.valor));
    avisarMudanca("escala");
    return true;
  };
  const aplicarMudancas = async (mudancas: Mudanca[], recado?: string) => {
    if (!mudancas.length) return;
    const novo: Record<string, any> = { ...escalas };
    const soltas: string[] = [];   // permutas que saíram junto com o titular
    for (const m of mudancas) {
      const dia = materializar(m.iso, novo[m.iso]);
      const f = campoDoDia(m.campo);
      const anterior = dia[f];
      if (CAMPOS_LISTA_DIA.has(m.campo)) {
        const antes: any[] = Array.isArray(anterior) ? anterior : [];
        dia[f] = m.titulares.map((t, i) => ({ titular: t, ...permutaDoTitular(antes, t, i, idDe), manual: true }));
        marcarVazioNaMao(dia, f, !m.titulares.length);
      } else {
        const t = m.titulares[0] || "";
        dia[f] = { titular: t, ...permutaDoTitular([anterior], t, 0, idDe), manual: true };
      }
      soltas.push(...permutasPerdidas(anterior, dia[f]).map((n) => `${n} (${brCurto(m.iso)})`));
      novo[m.iso] = dia;
    }
    if (!await gravarDias(novo, escalas)) return;
    const dias = [...new Set(mudancas.map((m) => m.iso))].map(brCurto).join(" e ");
    avisar(recado || `Alteração gravada para ${dias}. O quadro não vai mais reescrever estes lugares.`, "sucesso");
    if (soltas.length) avisar(`O titular mudou, então a permuta saiu junto: ${soltas.join("; ")}. Confira na escala do dia.`, "atencao");
  };

  const gravarDia = (iso: string, campo: string, titulares: string[]) =>
    aplicarMudancas([{ iso, campo, titulares }]);

  /* ======================= ARRASTAR NO MAPA =======================

     Pegar um nome e soltar em outra celula. Serve entre dias, entre funcoes e
     entre as duas coisas ao mesmo tempo — que na pratica e mudar de guarnicao,
     ja que cada dia pertence ao turno de uma equipe.

     O que acontece ao soltar, e por que:

     - destino VAZIO            -> MOVE (sai da origem, entra no destino)
     - destino OCUPADO, 1 vaga  -> TROCA os dois de lugar
     - destino e LISTA          -> ENTRA na lista do destino e sai da origem
     - soltou na lixeira        -> SAI da escala daquele dia

     A troca existe porque e o que o escalante faz de verdade: "passa o Alan
     para o dia 28 e traz o Brandao para o 19". Se fosse so mover, o militar do
     destino sumiria da escala sem ninguem pedir — e no dia 28 faltaria gente.

     Tudo passa por aplicarMudancas, entao o arraste NAO ganha caminho proprio:
     grava igual ao editor, marca manual igual, avisa as outras abas igual e a
     escala diaria enxerga igual. E so um jeito mais rapido de fazer o mesmo. */
  type Arrasto = { iso: string; campo: string; indice: number; nome: string };
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [alvo, setAlvo] = useState<string>("");            // "iso|campo" sob o cursor
  const [sobreLixo, setSobreLixo] = useState(false);

  /* Os titulares de uma celula, ja como nomes — a mesma lista que a gravacao
     espera de volta. */
  const titularesDe = (iso: string, campo: string): string[] =>
    (assign[iso]?.[campo] || []).map((id: string) => nomeDe(id));

  const soltarNoMapa = (isoDest: string, campoDest: string) => {
    const a = arrasto;
    setArrasto(null); setAlvo(""); setSobreLixo(false);
    if (!a) return;
    /* A regra mora no motor (planejarArraste), pura e testada. Aqui so
       juntamos o estado da tela e mandamos gravar — assim o arraste e o editor
       chegam ao MESMO caminho de gravacao. */
    const r = planejarArraste({
      origem: { iso: a.iso, campo: a.campo, indice: a.indice, lista: CAMPOS_LISTA_DIA.has(a.campo) },
      destino: { iso: isoDest, campo: campoDest, lista: CAMPOS_LISTA_DIA.has(campoDest) },
      nome: a.nome,
      naOrigem: titularesDe(a.iso, a.campo),
      noDestino: titularesDe(isoDest, campoDest),
    });
    if (!r.ok) {
      if (r.motivo !== "mesma célula") avisar(r.motivo, "atencao");
      return;
    }
    aplicarMudancas(r.mudancas, r.trocou ? `${a.nome} e ${r.trocou} trocaram de lugar.` : undefined);
  };

  const soltarNoLixo = () => {
    const a = arrasto;
    setArrasto(null); setAlvo(""); setSobreLixo(false);
    if (!a) return;
    const naOrigem = titularesDe(a.iso, a.campo);
    const resto = CAMPOS_LISTA_DIA.has(a.campo) ? naOrigem.filter((_, i) => i !== a.indice) : [];
    aplicarMudancas([{ iso: a.iso, campo: a.campo, titulares: resto }], `${a.nome} saiu da escala de ${brCurto(a.iso)}.`);
  };

  /* Devolve o dia ao rodizio: tira a marca manual e deixa o quadro mandar. */
  const soltarDia = async (iso: string, campo: string) => {
    const base = escalas[iso];
    if (!base) { setEditDia(null); return; }
    const dia: Record<string, any> = { ...base };
    const a = assignDia(iso, cadEff, {}, idDe);
    if (CAMPOS_LISTA_DIA.has(campo)) {
      dia[campoDoDia(campo)] = ((a as any)[campo] || []).map((id: string) => ({ titular: nomeDe(id), permuta: null, status: null }));
      marcarVazioNaMao(dia, campoDoDia(campo), false);
    } else {
      const id = (a as any)[campo]?.[0] || "";
      dia[campoDoDia(campo)] = { titular: id ? nomeDe(id) : "", permuta: null, status: null };
    }
    if (await gravarDias({ ...escalas, [iso]: dia }, escalas)) avisar(`${brCurto(iso)} voltou ao rodízio automático.`, "info");
  };

  /* Este lugar esta travado (mexido a mao) neste dia? */
  const travado = (iso: string, campo: string): boolean => {
    const v = escalas[iso]?.[campoDoDia(campo)];
    return vazioNaMao(escalas[iso], campoDoDia(campo)) || (Array.isArray(v) ? v.some((x: any) => x?.manual) : !!v?.manual);
  };

  const setCpuOverride = (iso: string, val: string | null) => setCad((c) => {
    const o = { ...(c.cpuOverrides || {}) };
    if (val === null) delete o[iso]; else o[iso] = val;
    return { ...c, cpuOverrides: o };
  });
  useEffect(() => {
    fetch("/api/escala/proximas-ausencias?dias=5")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d?.ausencias)) setProxAusencias(d.ausencias); })
      .catch(() => {});
    carregarPlanoAfast();
    fetch("/api/escala/reducao-judicial")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.reducoes)) {
          const m: Record<string, number> = {};
          const vg: Record<string, VigenciaTeto> = {};
          const dd: Record<string, number[]> = {};
          const ff: Record<string, string> = {};
          const gs: Record<string, GiroSemanal> = {};
          for (const x of d.reducoes) {
            if (!x?.idPmma) continue;
            const id = String(x.idPmma);
            if (x.percentual) m[id] = Number(x.percentual);
            if (x.inicio || x.validade) vg[id] = { inicio: x.desde || "", validade: x.validade || "" };
            // sem esta linha os dias da semana sumiam ao recarregar a página
            if (Array.isArray(x.dias) && x.dias.length) dd[id] = x.dias.map(Number);
            /* Guarda o giro CRU — até incompleto, porque o escalante monta a
               sequência aos poucos. Quem decide se ele vale é o motor
               (serveNoGiro exige dias + função + data). Giro e turno fixo usam
               a mesma função mas não convivem: com giro o militar entra uma vez
               por semana, e não em todo dia permitido. */
            const temGiroDias = Array.isArray(x.giroDias) && x.giroDias.length > 0;
            if (temGiroDias) {
              gs[id] = { dias: x.giroDias.map(Number), funcao: String(x.funcao || ""), refISO: String(x.giroRef || "") };
            } else if (x.funcao) {
              ff[id] = String(x.funcao);
            }
          }
          setReducaoJudicial(m);
          setReducaoVigencia(vg);
          setDiasPermitidos(dd);
          setFuncaoFixa(ff);
          setGiroSemanal(gs);
        }
      })
      .catch(() => {});
    // "nao lembrar ate a proxima equipe": dispensa vale so para o dia de hoje
    // (amanha e outra equipe no ciclo 24/72, entao o aviso volta).
    try {
      const hojeISO = toISO(new Date());
      if (localStorage.getItem("sigep_aviso_ausencias") === hojeISO) setAvisoDispensado(true);
    } catch {}
  }, [carregarPlanoAfast]); // estável (useCallback sem dependências): roda uma vez
  const dispensarAviso = () => {
    try { localStorage.setItem("sigep_aviso_ausencias", toISO(new Date())); } catch {}
    setAvisoDispensado(true);
  };

  const cadRef = useRef(cad); cadRef.current = cad;
  const gravCad = useGravacao<Cadastro>({
    url: `/api/escala-config${qs}`, campo: "cad", valor: cad, setValor: setCad, atraso: 800,
    falha: "Não consegui salvar as equipes no servidor.", aoFalhar: (t) => avisar(t),
    aoGravar: (v) => {
      if (!escopo) { try { localStorage.setItem("sigep_cadastro", JSON.stringify(v)); } catch {} } // cache só da sede
      avisarMudanca("escala");                 // outras abas atualizam na hora
    },
    extra: historicoDe("cad"),
  });

  /* Atualizacao ao vivo pelo pulso do sistema (lib/sincronia): mudancas de
     outro PC aparecem sem F5, e mudancas de outra ABA aparecem na hora.
     Nao sobrescreve edicao local pendente: so aplica o cad do servidor quando
     o local ja esta salvo (limpo).

     As assinaturas do pulso valem para a SEDE. Numa unidade destacada (escopo
     preenchido) elas nao servem de referencia, entao ali o pulso vale apenas
     como batida de relogio e a conferencia e feita buscando mesmo. */
  const versaoPulso = useRef<string>("");
  const puxandoMapa = useRef(false);

  const puxar = async () => {
    if (puxandoMapa.current) return;
    puxandoMapa.current = true;
    // gravando agora? não atrapalha: a próxima batida confere de novo
    if (gravDias.ocupado() || gravCad.ocupado()) { versaoPulso.current = ""; versaoEscopo.current = ""; }
    try {
      const d = await gravDias.baixar();
      if (d) setEscalas((v) => mesclar3(d.antes, v, d.valor));
      await gravCad.atualizar();
    } catch {}
    puxandoMapa.current = false;
  };

  const ultimaBuscaEscopo = useRef(0);
  const versaoEscopo = useRef<string>("");

  /* Unidade destacada: pergunta só as ASSINATURAS da escala dela (~70 bytes
     cada) e baixa a escala inteira apenas quando alguma mudou. Antes baixava
     tudo de 15 em 15 s, mudasse ou não — tráfego do banco à toa. */
  const conferirEscopo = async () => {
    try {
      const sep = qs ? "&" : "?";
      const [a, b] = await Promise.all([
        fetch(`/api/escala-dias${qs}${sep}so=versao`).then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/escala-config${qs}${sep}so=versao`).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (typeof a?.versao !== "string" || typeof b?.versao !== "string") return;
      const marca = `${a.versao}|${b.versao}`;
      if (marca === versaoEscopo.current) return;   // nada mudou
      versaoEscopo.current = marca;
      puxar();
    } catch { /* rede caiu: confere no próximo ciclo */ }
  };

  /* Ponto de partida: as assinaturas que vieram junto com a carga inicial.
     Sem isto, o primeiro pulso achava que "mudou" e baixava a escala inteira
     de novo logo depois de a página acabar de baixá-la. */
  const partida = useRef<{ dias?: string; cad?: string }>({});
  const marcarPartida = (k: "dias" | "cad", v: unknown) => {
    if (typeof v !== "string") return;
    partida.current[k] = v;
    const { dias, cad: c } = partida.current;
    if (dias === undefined || c === undefined) return;
    const marca = `${dias}|${c}`;
    if (!versaoPulso.current) versaoPulso.current = marca;
    if (!versaoEscopo.current) versaoEscopo.current = marca;
  };

  usePulso((p) => {
    if (!p.escala) return;
    if (escopo) {
      /* Unidade destacada: a assinatura do pulso e a da SEDE, nao serve de
         referencia aqui. Entao o pulso vale so como batida de relogio, e a
         conferencia (so das assinaturas) sai no maximo de 15 em 15s. */
      const agora = Date.now();
      if (agora - ultimaBuscaEscopo.current < 15000) return;
      ultimaBuscaEscopo.current = agora;
      conferirEscopo();
      return;
    }
    const marca = `${p.escala.dias}|${p.escala.cad}`;
    if (marca === versaoPulso.current) return;   // nada mudou: nem toca no servidor
    versaoPulso.current = marca;
    puxar();
  }, { escala: true });

  useEffect(() => {
    // cache local só vale para a SEDE (escopo vazio) — evita misturar unidades.
    if (!escopo) { try { const e = localStorage.getItem("sigep_escalas"); if (e) setEscalas(JSON.parse(e)); } catch {} }
    setHoje(toISO(new Date()));
    fetch("/api/efetivo")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        let lista = (d.efetivo || d || []) as Militar[];
        if (noEscopo) lista = lista.filter((m) => pertenceAoNo((m as any).lotacao ?? null, noEscopo)); // só a unidade
        setEfetivo(lista);
      })
      .catch(() => {});
    // Dias salvos vem do servidor (localStorage acima e so fallback instantaneo).
    fetch(`/api/escala-dias${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        marcarPartida("dias", d?.versao);
        if (!d?.escalas) return;
        gravDias.definir(d.escalas, String(d.versao || ""));
        if (Object.keys(d.escalas).length > 0) setEscalas(d.escalas);
      })
      .catch(() => {});
    // Equipes/afastamentos do servidor (migra o localStorage antigo se preciso).
    (async () => {
      try {
        const r = await fetch(`/api/escala-config${qs}`);
        const d = r.ok ? await r.json() : null;
        marcarPartida("cad", d?.versao);
        if (d) gravCad.definir(d.cad || SEED_CADASTRO, String(d.versao || ""));
        if (d && d.cad) { setCad(d.cad); return; }
      } catch {}
      if (escopo) return; // sem cadastro salvo ainda para a unidade -> começa do zero
      try {
        const cLS = localStorage.getItem("sigep_cadastro");
        if (cLS) setCad(JSON.parse(cLS));        // difere do exemplo: é gravado sozinho
      } catch {}
    })();
  }, []);

  const efMap = useMemo(() => {
    const mm: Record<string, Militar> = {};
    for (const x of efetivo) mm[x.id] = x;
    return mm;
  }, [efetivo]);
  const nomeDe = useMemo(() => (token: string) => {
    if (!token) return "";
    if (token.startsWith("__FOLGA")) return "Folga"; // marcador de folga do rodizio
    const mm = efMap[token];
    return mm ? fmtMilitar(mm) : token;
  }, [efMap]);
  const idDe = useMemo(() => {
    const idx: Record<string, string> = {};
    for (const x of efetivo) idx[fmtMilitar(x)] = x.id;
    return (nome: string) => idx[nome] || nome;
  }, [efetivo]);

  const [ano, m] = mes.split("-").map(Number);
  const nDias = new Date(ano, m, 0).getDate();
  const dias = useMemo(
    () => Array.from({ length: nDias }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`),
    [mes, nDias]
  );

  // cad + afastamentos do PLANO (férias/LP) — é o que o MOTOR usa, para remover
  // o militar ausente da escala em todas as funções/abas.
  const cadEff = useMemo<Cadastro>(
    () => {
      const temRj = Object.keys(reducaoJudicial).length > 0;
      const temDp = Object.keys(diasPermitidos).length > 0;
      const temFf = Object.keys(funcaoFixa).length > 0;
      const temGs = Object.keys(giroSemanal).length > 0;
      if (!planoAfast.length && !temRj && !temFf && !temGs) return cad;
      return {
        ...cad,
        afastamentos: [...(cad.afastamentos || []), ...planoAfast],
        ...(temRj ? { reducaoJudicial, reducaoVigencia } : {}),
        ...(temDp ? { diasPermitidos } : {}),
        ...(temFf ? { funcaoFixa } : {}),
        ...(temGs ? { giroSemanal } : {}),
      };
    },
    [cad, planoAfast, reducaoJudicial, reducaoVigencia, diasPermitidos, funcaoFixa, giroSemanal]
  );

  /* Chave "NÃO ESCALAR — BAIXADO DO SERVIÇO ATIVO". O JMS não tira mais da
     escala (pronto, com restrição); para quem a Junta BAIXOU do serviço, o
     escalante liga a chave — no cartão do quadro (🚫) ou na marca JMS do nome
     — e o policial sai da escala em todas as telas. No rótulo da vaga dele,
     um clique desliga. Pergunta antes. */
  const alternarBaixado = async (id: string, ligar: boolean) => {
    const quem = nomeDe(id);
    const ok = await confirmar(ligar
      ? `NÃO ESCALAR ${quem}?\n\nMarca como BAIXADO do serviço ativo: ele sai da escala a partir de hoje — se está em JMS, até o retorno do JMS. Os dias já salvos de hoje em diante perdem o nome dele.`
      : `Voltar a escalar ${quem}?\n\nDesliga a chave "baixado do serviço ativo".`,
      { rotuloOk: ligar ? "Não escalar" : "Voltar a escalar", perigo: ligar });
    if (!ok) return;
    try {
      const r = await fetch("/api/escala/baixados", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma: id, baixado: ligar }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.error || "Não foi possível salvar a chave de baixado."); return; }
      await carregarPlanoAfast();
      avisar(ligar ? `✅ ${quem}: não será escalado (baixado do serviço ativo).` : `✅ ${quem} volta a ser escalado.`);
    } catch { avisar("Não foi possível salvar a chave de baixado."); }
  };

  /* Quando uma vaga do QUADRO fica vazia porque o militar do dia está afastado,
     devolve QUEM saiu e por quê — o mesmo que a linha do ROTEM já mostrava.

     Antes só aparecia "Férias", sem nome: o escalante via o buraco na escala
     mas tinha de ir procurar no plano de férias de quem era a vaga. Agora sai
     "Vando · Férias", igual ao ROTEM, e a folha se explica sozinha.

     Lista TODOS os afastados da vaga, não só o primeiro: numa linha com vaga
     extra os dois podem estar fora ao mesmo tempo, e mostrar um só esconderia
     metade do problema justamente no dia mais crítico. */
  /* A vaga leva o REGISTRO do afastamento junto, e nao so o rotulo: e o que
     permite a etiqueta dizer ate quando o titular esta fora. Ver textoAf(). */
  const vagasAfast = (iso: string, funcaoKey: string): VagaAf[] => {
    if (funcaoKey === "cpu" || funcaoKey === "rotem") return []; // pool: o rodízio já cobre
    const times = equipesDoPadrao(cadEff.padraoEscala);
    if (!times.length) return [];
    const padrao = parsePadrao(cadEff.padraoEscala);
    const idx = ((timeDoDia(diasEntre(cadEff.refRodizioISO, iso), padrao) % times.length) + times.length) % times.length;
    const team = times[idx];
    const q = cadEff.quadroEquipes || {};
    const cands: string[] = [];
    const b = q[team]?.[funcaoKey] || ""; if (b) cands.push(b);
    const nExtra = cadEff.linhasExtras?.[funcaoKey] || 0;
    for (let k = 2; k <= nExtra + 1; k++) { const id = q[team]?.[`${funcaoKey}#${k}`] || ""; if (id) cands.push(id); }
    const out: VagaAf[] = [];
    for (const id of cands) {
      const reg = afastamentoRegDe(id, iso, cadEff.afastamentos);
      if (reg) out.push({ tipo: rotuloAf(reg), nome: nomeDe(id), reg, id });
    }
    return out;
  };

  // ROTEM é equipe FIXA com vários militares. Quando um sai (férias/etc.), os
  // outros continuam na célula, então aqui listamos QUEM saiu para a etiqueta.
  const rotemVagas = (iso: string): VagaAf[] => {
    const eq = equipeRotem(iso, cadEff.rotemEquipes, cadEff.refRotemISO);
    if (!eq) return [];
    const out: VagaAf[] = [];
    for (const id of eq.militares) {
      const reg = afastamentoRegDe(id, iso, cadEff.afastamentos);
      if (reg) out.push({ nome: nomeDe(id), tipo: rotuloAf(reg), reg, id });
    }
    return out;
  };

  const assign = useMemo(() => {
    const out: Record<string, Assign> = {};
    for (const iso of dias) {
      out[iso] = assignDia(iso, cadEff, escalas, idDe);
      // Excecao do CPU editada direto na linha tem prioridade sobre o rodizio.
      const ovr = cadEff.cpuOverrides?.[iso];
      if (ovr !== undefined) out[iso] = { ...out[iso], cpu: ovr ? [ovr] : [] };
    }
    return out;
  }, [dias, cadEff, escalas, idDe]);

  /* Aplica o QUADRO atual aos dias JÁ SALVOS a partir de hoje. Um dia salvo fica
     "congelado"; mudanças no quadro (militar novo, remoção, troca) precisam valer
     JÁ no próximo serviço. Atualiza os campos vindos do quadro (FT/RP/Permanência/
     Inteligência) nesses dias, PRESERVANDO as permutas — o expediente e o resto do
     dia não mudam. Roda AUTOMÁTICO ao mexer no quadro (silent) e também pelo botão. */
  const escalasRef = useRef(escalas); escalasRef.current = escalas;
  const planoAfastRef = useRef(planoAfast); planoAfastRef.current = planoAfast;
  const reducaoJudRef = useRef(reducaoJudicial); reducaoJudRef.current = reducaoJudicial;
  const reducaoVigRef = useRef(reducaoVigencia); reducaoVigRef.current = reducaoVigencia;
  const diasPermRef = useRef(diasPermitidos); diasPermRef.current = diasPermitidos;
  const reaplicarQuadroCore = async (silent: boolean) => {
    const escalasAtual = escalasRef.current;
    const cadBase = cadRef.current;
    // inclui afastamentos do plano (férias/LP) e a redução judicial para o motor
    // remover o ausente e respeitar o teto mensal ao reaplicar o quadro.
    const temRj = Object.keys(reducaoJudRef.current).length > 0;
    const cadAtual: Cadastro = (planoAfastRef.current.length || temRj)
      ? {
          ...cadBase,
          afastamentos: [...(cadBase.afastamentos || []), ...planoAfastRef.current],
          ...(temRj ? { reducaoJudicial: reducaoJudRef.current, reducaoVigencia: reducaoVigRef.current } : {}),
          ...(Object.keys(diasPermRef.current).length ? { diasPermitidos: diasPermRef.current } : {}),
        }
      : cadBase;
    const hj = hoje || toISO(new Date());
    const alvos = Object.keys(escalasAtual).filter((iso) => iso >= hj);
    if (!alvos.length) { if (!silent) avisar("Não há dias já salvos a partir de hoje para atualizar."); return; }
    if (!silent && !await confirmar(`Aplicar o quadro atual (equipes) a ${alvos.length} dia(s) já salvo(s) a partir de hoje?\n\nAs permutas são preservadas; o expediente e o restante do dia não mudam.`)) return;
    // ftPatrulheiro agora é lista na folha (permite acrescentar patrulheiros).
    const CAMPOS_UM = ["ftGraduado", "ftMotorista", "rpAdjunto", "rpMotorista"] as const;
    const CAMPOS_LISTA = ["ftPatrulheiro", "rpPatrulheiro", "guardaPermanente", "inteligencia"] as const;
    const nm = (id: string) => (id ? nomeDe(id) : "");
    const novo: Record<string, any> = { ...escalasAtual };
    let mudou = false;
    const soltas: string[] = [];   // permutas cujo titular saiu da vaga
    for (const iso of alvos) {
      const dia = { ...(novo[iso] || {}) };
      const a = assignDia(iso, cadAtual, {}, idDe); // {} força a fonte = QUADRO
      for (const k of CAMPOS_UM) {
        const antigo = dia[k];
        // Mexido a mao para este dia: o quadro nao encosta.
        if (antigo?.manual) continue;
        const id = (a as any)[k]?.[0] || "";
        const novoSlot = { titular: nm(id), ...permutaDoTitular([antigo], nm(id), 0, idDe, true) };
        soltas.push(...permutasPerdidas(antigo, novoSlot).map((n) => `${n} (${brCurto(iso)})`));
        if (JSON.stringify(antigo) !== JSON.stringify(novoSlot)) mudou = true;
        dia[k] = novoSlot;
      }
      for (const k of CAMPOS_LISTA) {
        const antigo: any[] = Array.isArray(dia[k]) ? dia[k] : [];
        /* Basta UM lugar travado para o quadro deixar a funcao inteira deste
           dia em paz. E a regra que da para explicar ao P/1 numa frase:
           "mexeu a mao nesta funcao neste dia? entao o quadro nao mexe mais". */
        if (vazioNaMao(dia, k) || antigo.some((x) => x?.manual)) continue;
        const ids: string[] = (a as any)[k] || [];
        const novoArr = ids.map((id, i) => ({ titular: nm(id), ...permutaDoTitular(antigo, nm(id), i, idDe) }));
        soltas.push(...permutasPerdidas(antigo, novoArr).map((n) => `${n} (${brCurto(iso)})`));
        if (JSON.stringify(antigo) !== JSON.stringify(novoArr)) mudou = true;
        dia[k] = novoArr;
        if (dia.vaziosNaMao) marcarVazioNaMao(dia, k, false);
      }
      novo[iso] = dia;
    }
    if (silent && !mudou) return; // nada mudou de fato
    if (!await gravarDias(novo, escalasAtual, silent && loteQuadro.current ? { lote: loteQuadro.current, tipo: "edicao", ref: "" } : undefined)) return;
    if (!silent) avisar("Quadro aplicado aos dias futuros. ✅");
    if (soltas.length) avisar(`O titular mudou, então a permuta saiu junto: ${soltas.join("; ")}. Confira na escala do dia.`, "atencao");
  };
  const aplicarQuadroFuturo = () => reaplicarQuadroCore(false);

  // Auto: ao editar o QUADRO, reaplica sozinho aos dias futuros (debounce).
  const autoTimer = useRef<any>(null);
  const loteQuadro = useRef("");
  const setCadQuadro = (updater: (c: Cadastro) => Cadastro) => {
    if (!autoTimer.current) loteQuadro.current = crypto.randomUUID();
    const ctx: Contexto = { lote: loteQuadro.current, tipo: "edicao", ref: "" };
    setCad((c) => { const n = updater(c); if (n !== c) contextos.current.set(n, ctx); return n; });
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(() => { autoTimer.current = null; reaplicarQuadroCore(true); }, 1200);
  };

  /* Desfazer / voltar no tempo: parte sempre do que está gravado AGORA. */
  const estadoGravado = async () => {
    if (!gravDias.pronto() || !gravCad.pronto()) return "O Mapa ainda está carregando. Tente de novo em alguns segundos.";
    if (autoTimer.current || gravDias.ocupado() || gravCad.ocupado() || !gravCad.igualABase(cadRef.current))
      return "Ainda estou gravando a última mudança. Tente de novo em alguns segundos.";
    await puxar();
    return { valores: { dias: gravDias.base()!, cad: gravCad.base()! as Record<string, any> }, marca: `${gravDias.versao()}|${gravCad.versao()}` };
  };
  const aplicarPlano = async (p: Plano): Promise<boolean> => {
    if (p.volta.some((x) => x.k === "dias") && !await gravarDias(p.valores.dias, gravDias.base()!, p.ctx)) return false;
    if (p.volta.some((x) => x.k === "cad")) {
      const n = p.valores.cad as Cadastro;
      contextos.current.set(n, p.ctx);
      setCad(n);                                  // grava sozinho (useGravacao)
    }
    return true;
  };

  // Quando numa tela por serviço, o "Por militar" mostra só a força daquela tela.
  const chavesGrupo = grupo ? grupo.servicos : ["cpu", "ftGraduado", "ftMotorista", "ftPatrulheiro", "rpAdjunto", "rpMotorista", "rpPatrulheiro", "guardaPermanente", "inteligencia", "rotem"];
  const militares = useMemo(() => {
    const ordem: string[] = chavesGrupo.flatMap((k) =>
      k === "rotem" ? cad.rotemEquipes.flatMap((e) => e.militares) : ((cad as any)[k] || [])
    );
    const set = new Set(ordem);
    for (const iso of dias) for (const k of Object.keys(assign[iso])) {
      if (!chavesGrupo.includes(k)) continue;
      for (const n of assign[iso][k]) if (!set.has(n)) { set.add(n); ordem.push(n); }
    }
    return Array.from(new Set(ordem));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cad, dias, assign, grupo]);

  const porMilitar = useMemo(() => {
    const map: Record<string, Record<string, string[]>> = {};
    const total: Record<string, number> = {};
    for (const nome of militares) { map[nome] = {}; total[nome] = 0; }
    for (const iso of dias) {
      for (const key of Object.keys(assign[iso])) {
        if (!chavesGrupo.includes(key)) continue;
        for (const n of assign[iso][key]) {
          if (!map[n]) { map[n] = {}; total[n] = 0; }
          if (!map[n][iso]) map[n][iso] = [];
          map[n][iso].push(ABBR_FUNC[key] || key);
          total[n]++;
        }
      }
    }
    return { map, total };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [militares, dias, assign, grupo]);

  // Conflitos do mes: escalado em dia de afastamento.
  const conflitos = useMemo(() => {
    const lista: { nome: string; iso: string }[] = [];
    for (const iso of dias)
      for (const k of Object.keys(assign[iso]))
        for (const n of assign[iso][k])
          if (afastado(n, iso, cadEff.afastamentos)) lista.push({ nome: n, iso });
    return lista;
  }, [dias, assign, cad.afastamentos]);
  const nomesComConflito = useMemo(() => new Set(conflitos.map((c) => c.nome)), [conflitos]);

  // Lista exibida na visao Por militar (busca + filtro de conflitos).
  const militaresVisiveis = useMemo(() => {
    let lista = militares;
    if (soConflitos) lista = lista.filter((n) => nomesComConflito.has(n));
    const q = busca.trim().toLowerCase();
    if (q) lista = lista.filter((n) => nomeDe(n).toLowerCase().includes(q));
    return lista;
  }, [militares, soConflitos, nomesComConflito, busca, nomeDe]);

  const irParaDia = (iso: string) => { window.location.href = `/escalas?data=${iso}`; };
  const voltar = () => {
    if (typeof window === "undefined") return;
    if (window.history.length > 1) window.history.back();
    else window.location.href = "/dashboard";
  };
  const mudaMes = (delta: number) => { const d = parseISO(`${mes}-01`); d.setMonth(d.getMonth() + delta); setMes(toISO(d).slice(0, 7)); };

  const clickConflitos = () => {
    if (conflitos.length === 0) return;
    setVista("militar");
    setSoConflitos((v) => !v);
  };
  const clickNome = (n: string) => setSelNome((s) => (s === n ? null : n));

  const setPool = (patch: Partial<Cadastro>) => setCad((c) => ({ ...c, ...patch }));
  const setRotemMil = (i: number, ids: string[]) =>
    setCad((c) => ({ ...c, rotemEquipes: c.rotemEquipes.map((eq, j) => (j === i ? { ...eq, militares: ids } : eq)) }));

  // Dia de servico (proximo) de cada equipe, conforme o padrao da unidade.
  // 24/72 -> 1 dia por equipe; "3 por 6" -> mostra o 1o dia do bloco da equipe.
  /* DESLIZAR OS DIAS DO QUADRO.
     Por padrao o quadro mostra a PROXIMA vez que cada equipe entra, contada de
     hoje. Com as setas o escalante anda pelos ciclos e enxerga em que data cada
     equipe cai la na frente — util para conferir quem pega o fim do mes antes
     de combinar uma troca. Andar aqui so MUDA O QUE SE VE: o quadro continua
     sendo o molde, e quem altera um dia so e o clique na celula do mapa. */
  const [desloc, setDesloc] = useState(0);   // em dias, a partir de hoje
  const cicloDias = useMemo(() => {
    const p = parsePadrao(cad.padraoEscala);
    return Math.max(1, p.trabalho * p.equipes);
  }, [cad.padraoEscala]);

  const teamDias = useMemo(() => {
    const ref = cad.refRodizioISO || `${mes}-01`;
    const base = somaDias(hoje || `${mes}-01`, desloc);
    const p = parsePadrao(cad.padraoEscala);
    const times = equipesDoPadrao(cad.padraoEscala);
    const ciclo = p.trabalho * p.equipes;
    return times.map((_, i) => {
      for (let d = 0; d < ciclo; d++) {
        const dia = somaDias(base, d);
        if (timeDoDia(diasEntre(ref, dia), p) === i) return dia;
      }
      return base;
    });
  }, [cad.refRodizioISO, cad.padraoEscala, hoje, mes, desloc]);

  // Filtros da tela por serviço (Fase 3). Sem grupo = mapa mensal completo.
  const servicosView = grupo ? SERVICOS.filter((s) => grupo.servicos.includes(s.key)) : SERVICOS;
  const funcoesView = grupo ? FUNCOES_EQUIPE.filter((f) => grupo.funcoes.includes(f.key)) : FUNCOES_EQUIPE;
  // FT/RP/Inteligencia/Permanencia agora sao editados pelo QUADRO (a fonte);
  // seus cartoes de fila somem. CPU (sequencia) e ROTEM (equipes) continuam.
  const CARDS_QUADRO = new Set(["ft", "rp", "inteligencia", "permanencia"]);
  const mostraCard = (key: string) => !CARDS_QUADRO.has(key) && (!grupo || grupo.card === key);
  const mostraComposicao = !grupo || grupo.card === "cpu" || grupo.card === "rotem";

  // Saidas previstas: afastamentos que COMECAM no mes exibido — aviso pro escalante.
  const saidasPrevistas = useMemo(() => {
    const ini = `${mes}-01`;
    const fim = `${mes}-${String(nDias).padStart(2, "0")}`;
    return cad.afastamentos
      .filter((a) => a.inicio && a.inicio >= ini && a.inicio <= fim && a.origem !== ORIGEM_DISPENSA)
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
  }, [cad.afastamentos, mes, nDias]);

  return (
    <div className="mapa-shell">
      <style dangerouslySetInnerHTML={{ __html: comTema(CSS) }} />

      {/* ---- Cabecalho ---- */}
      <div className="mp-top no-print">
        <div className="mp-top-l">
          <button className="mp-btn back" onClick={voltar}>← Voltar</button>
          <div>
            <div className="mp-title">
              {grupo ? grupo.titulo : "Mapa de Escala"}{" "}
              {grupo
                ? <span className="mp-tag" style={{ ...fundo(grupo.cor + "22"), color: corTexto(grupo.cor), borderColor: corBorda(grupo.cor) }}>serviço</span>
                : <span className="mp-tag">Guardião</span>}
            </div>
            <div className="mp-sub">{grupo ? "Tela do serviço · mapa colorido + equipes editáveis" : "Visão do mês inteiro, gerada automaticamente. Atualiza sozinho — não precisa salvar."}</div>
            {escopo && (
              <div className="no-print" style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: letra(12.5), color: corTexto("#9fb0c7") }}>Como funciona a escala desta unidade:</span>
                <input
                  value={cad.padraoEscala ?? "3 por 6"}
                  onChange={(e) => setCad((c) => ({ ...c, padraoEscala: e.target.value }))}
                  placeholder="ex.: 3 por 6"
                  style={{ ...fundo("#0a1626"), color: corTexto("#E8EEF6"), border: corBorda("1px solid #28395a"), borderRadius: 8, padding: "6px 10px", fontSize: letra(13), minWidth: 140 }}
                />
                <span style={{ fontSize: letra(11), color: corTexto("#6f82a0") }}>(cada unidade define o seu padrão)</span>
                <button className="mp-btn" style={{ ...fundo("#1b3a2a"), borderColor: corBorda("#2e6b48"), color: corTexto("#bff0d0") }} onClick={() => setFolhaAberta(true)}>📄 Folha da semana (RP)</button>
              </div>
            )}
          </div>
        </div>
        <div className="mp-controls">
          <div className="mp-nav">
            <button className="mp-btn" onClick={() => mudaMes(-1)} title="Mês anterior">‹</button>
            <span className="mp-mes">{MESNOME[m - 1]} / {ano}</span>
            <button className="mp-btn" onClick={() => mudaMes(1)} title="Próximo mês">›</button>
            <input className="mp-mesin" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
          </div>
          <div className="mp-toggle">
            <button className={vista === "servico" ? "on" : ""} onClick={() => setVista("servico")}>Por serviço</button>
            <button className={vista === "militar" ? "on" : ""} onClick={() => setVista("militar")}>Por militar</button>
          </div>
          {!grupo && <VoltarNoTempo qs={qs} nomeDe={nomeDe} estado={estadoGravado} aplicar={aplicarPlano} />}
          <button className="mp-btn print" onClick={() => window.print()}>🖨 Imprimir</button>
          <a className="mp-btn" href="/escalas">Escala diária →</a>
        </div>
      </div>

      {/* ---- Painel de status: conflitos + busca + destaque ---- */}
      <div className="mp-status no-print">
        <button
          className={"mp-conf-chip" + (conflitos.length > 0 ? " tem" : " zero") + (soConflitos ? " on" : "")}
          onClick={clickConflitos}
          title={conflitos.length > 0
            ? "Clique para " + (soConflitos ? "mostrar todos" : "filtrar so quem tem conflito") + ". Conflitos: " + conflitos.map((c) => `${sobrenome(nomeDe(c.nome))} (${brCurto(c.iso)})`).join(", ")
            : "Nenhum militar escalado durante afastamento neste mês"}
        >
          {conflitos.length > 0
            ? `⚠ ${conflitos.length} conflito${conflitos.length > 1 ? "s" : ""} no mês${soConflitos ? " · filtrando" : " · clique para filtrar"}`
            : "✓ Sem conflitos no mês"}
        </button>

        {vista === "militar" && (
          <input
            className="mp-busca"
            value={busca}
            placeholder="Buscar militar..."
            onChange={(e) => setBusca(e.target.value)}
          />
        )}

        {selNome && (
          <button className="mp-sel-chip" onClick={() => setSelNome(null)} title="Clique para limpar o destaque">
            ★ Destacando: {sobrenome(nomeDe(selNome))} ({porMilitar.total[selNome] || 0} servicos) \u00b7 limpar ×
          </button>
        )}
      </div>

      {/* ---- Ajuda / como ler ---- */}
      <div className="mp-ajuda no-print">
        <b>Como ler:</b> cada coluna é um dia do mês. Em <b>Por serviço</b> você vê quem cobre cada função
        (clique em um nome para destacar todos os dias dele); em <b>Por militar</b>, a carga de cada policial
        (coluna <b>Tot.</b>) e os conflitos.{" "}
        <b>Clique no número do dia</b> para abrir e editar a escala daquele dia — o que você salvar lá aparece aqui na hora.
            {" "}<b>Clique num nome</b> para alterar aquele dia, ou <b>arraste o nome</b> para outra célula: solto em lugar vazio ele muda de dia/função, solto em cima de outro militar os dois <b>trocam</b>, e solto na lixeira sai da escala. Vale entre dias e entre funções.
      </div>

      <div className="mp-legenda no-print">
        <span><i className="lg af" /> afastado (FÉR/MIS/LP/JMS...)</span>
        <span><i className="lg conf" /> escalado durante afastamento (corrigir)</span>
        <span><i className="lg dobra" /> dois serviços no mesmo dia</span>
        <span><i className="lg hoje" /> hoje</span>
        <span><i className="lg fds" /> fim de semana</span>
        <span><i className="lg sel" /> militar destacado</span>
      </div>

      <div className="mp-legenda cores no-print">
        <b className="mp-leg-tit">Cores:</b>
        {LEGENDA_CORES.map((c) => (
          <span key={c.nome}><i className="lg" style={{ ...fundo(c.cor) }} /> {c.nome}</span>
        ))}
      </div>

      {saidasPrevistas.length > 0 && (
        <div className="mp-saidas no-print">
          <b>📌 Saídas previstas em {MESNOME[m - 1]}:</b>{" "}
          {saidasPrevistas.map((a, i) => (
            <span key={i}>
              {sobrenome(nomeDe(a.militar))} <span className="mp-saida-tag">{ABBR_AF[a.tipo]}</span> a partir de {brCurto(a.inicio)}
              {i < saidasPrevistas.length - 1 ? "  ·  " : ""}
            </span>
          ))}
        </div>
      )}

      {!grupo && !avisoDispensado && proxAusencias.length > 0 && (
        <div className="mp-proxaus no-print">
          <div className="mp-proxaus-cab">
            <b>⚠️ Atenção, escalante — saídas da SEDE (faltando 5 dias):</b>
            <button className="mp-proxaus-x" onClick={dispensarAviso} title="Não lembrar até a próxima equipe (volta amanhã)">Não lembrar ✕</button>
          </div>
          <ul>
            {proxAusencias.map((a, i) => (
              <li key={i}>
                <b>{a.nome}</b> <span className="mp-proxaus-lot">({a.lotacao})</span> entra de <b>{a.tipo}</b>{" "}
                {a.dias <= 0 ? "hoje" : a.dias === 1 ? "amanhã" : `em ${a.dias} dias`} — {brCurto(a.inicio)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mp-print-titulo">
        Mapa de Escala — {MESNOME[m - 1]} / {ano} — {vista === "servico" ? "Por serviço" : "Por militar"} — 18º BPM
      </div>

      {/* ---- Tabela ---- */}
      <div className={"mp-scroll" + (grupo ? " grande" : "")}>
        {vista === "servico" ? (
          <table className="mp-tab">
            <thead>
              <tr>
                <th className="mp-rot">Serviço</th>
                {dias.map((iso) => (
                  <th key={iso} className={`mp-dia${fimDeSemana(iso) ? " fds" : ""}${iso === hoje ? " hoje" : ""}`} onClick={() => irParaDia(iso)} title={`Abrir escala de ${iso}`}>
                    <div className="mp-dnum">{parseISO(iso).getDate()}</div>
                    <div className="mp-dsem">{DSEM[parseISO(iso).getDay()]}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {servicosView.map((srv) => (
                <tr key={srv.key}>
                  <td className="mp-rot">{srv.label}</td>
                  {dias.map((iso) => {
                    const nomes = assign[iso][srv.key] || [];
                    const ehCpu = srv.key === "cpu";
                    const temOvr = ehCpu && cad.cpuOverrides?.[iso] !== undefined;
                    /* ROTEM tem equipe propria e o CPU ja tem editor; o resto
                       passa a ser editavel DIA A DIA. Dias passados ficam de
                       fora: escala cumprida nao se altera por aqui. */
                    // ROTEM também: cada integrante pode ser trocado/arrastado/tirado no dia, como FT, RP e Permanente
                    const editavelDia = !ehCpu && iso >= (hoje || "");
                    const estaTravado = editavelDia && travado(iso, srv.key);
                    return (
                      <td
                        key={iso}
                        className={`mp-cel${fimDeSemana(iso) ? " fds" : ""}${iso === hoje ? " hoje" : ""}${ehCpu || editavelDia ? " editavel" : ""}${temOvr ? " ovr" : ""}${estaTravado ? " travado" : ""}${alvo === `${iso}|${srv.key}` && arrasto ? " alvo" : ""}`}
                        onClick={
                          ehCpu ? () => { setBuscaCpu(""); setEditCpu(iso); }
                          : editavelDia ? () => { setBuscaDia(""); setEditDia({ iso, campo: srv.key, label: srv.label }); }
                          : undefined
                        }
                        onDragOver={editavelDia ? (e) => { e.preventDefault(); setAlvo(`${iso}|${srv.key}`); } : undefined}
                        onDragLeave={editavelDia ? () => setAlvo((v) => (v === `${iso}|${srv.key}` ? "" : v)) : undefined}
                        onDrop={editavelDia ? (e) => { e.preventDefault(); soltarNoMapa(iso, srv.key); } : undefined}
                        title={
                          ehCpu ? "Clique para editar o CPU deste dia"
                          : editavelDia ? (estaTravado
                              ? `${srv.label} · ${brCurto(iso)} — alterado à mão (o quadro não reescreve). Clique para mudar.`
                              : `Clique para alterar ${srv.label} só no dia ${brCurto(iso)}`)
                          : undefined
                        }
                      >
                        {nomes.length === 0 && ehCpu && <div className="mp-cel-vazio no-print">+</div>}
                        {nomes.length === 0 && !ehCpu && vagasAfast(iso, srv.key).map((v, i) => (
                          <VagaRotulo key={`a${i}`} v={v} onVoltar={alternarBaixado} />
                        ))}
                        {nomes.map((n, i) => {
                          const conf = afastado(n, iso, cad.afastamentos);
                          // em JMS: escalado normalmente, só com a marca (aqui dentro)
                          const jmsCel = jmsDoDia(n, iso, cadEff.afastamentos);
                          let cls = "mp-nome";
                          if (conf) cls += " conf";
                          if (selNome === n) cls += " sel";
                          const cor = COR_SERVICO[srv.key];
                          return (
                            <div
                              key={i}
                              className={cls + (arrasto && arrasto.iso === iso && arrasto.campo === srv.key && arrasto.indice === i ? " arrastando" : "")}
                              draggable={editavelDia}
                              onDragStart={editavelDia ? (ev) => {
                                ev.stopPropagation();
                                /* Sem isto o Firefox nao inicia o arraste. */
                                try { ev.dataTransfer.setData("text/plain", nomeDe(n)); } catch {}
                                ev.dataTransfer.effectAllowed = "move";
                                setArrasto({ iso, campo: srv.key, indice: i, nome: nomeDe(n) });
                              } : undefined}
                              onDragEnd={editavelDia ? () => { setArrasto(null); setAlvo(""); setSobreLixo(false); } : undefined}
                              style={conf ? undefined : (cor ? { ...fundo(cor), color: corTexto("#0a1020") } : undefined)}
                              /* O nome ocupa quase toda a celula, entao ELE e o alvo natural
                                 do clique. Antes o clique aqui so destacava o militar no mes, e
                                 para abrir a alteracao do dia era preciso acertar a tira de
                                 celula que sobra ao lado — dificil e nada obvio. Agora o nome
                                 abre o editor do dia, e o destacar virou um botao dentro dele. */
                              title={
                                ehCpu ? "Clique para editar o CPU deste dia"
                                : (editavelDia ? `${nomeDe(n)} — clique para alterar ${srv.label} no dia ${brCurto(iso)}`
                                : nomeDe(n) + (selNome === n ? "" : " \u00b7 clique para destacar no mes")
                              ) + (jmsCel ? ` \u00b7 ${textoJms(jmsCel)}` : "")
                              }
                              onClick={
                                ehCpu ? undefined
                                : editavelDia
                                  ? (ev) => { ev.stopPropagation(); setBuscaDia(""); setEditDia({ iso, campo: srv.key, label: srv.label }); }
                                  : (ev) => { ev.stopPropagation(); clickNome(n); }
                              }
                            >
                              {nomeDe(n)}
                              {jmsCel && (
                                <span className="mp-jms-tag no-print" role="button"
                                  title={`${textoJms(jmsCel)}. Não sai na escala impressa. Clique se foi BAIXADO do serviço ativo (não escalar).`}
                                  onClick={(ev) => { ev.stopPropagation(); alternarBaixado(n, true); }}>JMS</span>
                              )}
                            </div>
                          );
                        })}
                        {srv.key === "rotem" && rotemVagas(iso).map((v, i) => (
                          <VagaRotulo key={`v${i}`} v={v} onVoltar={alternarBaixado} />
                        ))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="mp-tab">
            <thead>
              <tr>
                <th className="mp-rot">Militar</th>
                {dias.map((iso) => (
                  <th key={iso} className={`mp-dia${fimDeSemana(iso) ? " fds" : ""}${iso === hoje ? " hoje" : ""}`} onClick={() => irParaDia(iso)} title={`Abrir escala de ${iso}`}>
                    <div className="mp-dnum">{parseISO(iso).getDate()}</div>
                    <div className="mp-dsem">{DSEM[parseISO(iso).getDay()]}</div>
                  </th>
                ))}
                <th className="mp-tot">Tot.</th>
              </tr>
            </thead>
            <tbody>
              {militaresVisiveis.map((nome) => (
                <tr key={nome} className={selNome === nome ? "sel-row" : ""}>
                  <td
                    className={"mp-rot mp-mil" + (nomesComConflito.has(nome) ? " tem-conf" : "")}
                    title={nomeDe(nome) + " \u00b7 clique para destacar"}
                    onClick={() => clickNome(nome)}
                  >
                    {nomesComConflito.has(nome) && <span className="mp-mil-alerta" title="Tem conflito neste mes">⚠ </span>}
                    {nomeDe(nome)}
                  </td>
                  {dias.map((iso) => {
                    const funcs = porMilitar.map[nome]?.[iso] || [];
                    const reg = afastamentoRegDe(nome, iso, cad.afastamentos);
                    const af = reg ? reg.tipo : null;
                    const sig = siglaAf(reg);
                    const escalado = funcs.length > 0;
                    let cls = "mp-cel mil";
                    if (fimDeSemana(iso)) cls += " fds";
                    if (iso === hoje) cls += " hoje";
                    if (af && escalado) cls += " conf";
                    else if (af) cls += " afast";
                    else if (funcs.length > 1) cls += " dobra";
                    if (selNome === nome && escalado) cls += " sel";
                    // JMS: não é ausência — o dia mostra o serviço normal, com a marca JMS (cor + balão)
                    const jmsReg = af ? null : jmsDoDia(nome, iso, cadEff.afastamentos);
                    const txt = af && !escalado ? sig : funcs.join("/");
                    let corCel = "";
                    if (af && escalado) corCel = "";                       // conflito: mantem vermelho
                    else if (af) corCel = COR_AF[af];                      // afastado: cor da situacao
                    else if (funcs.length === 1) corCel = COR_ABBR[funcs[0]] || ""; // servico
                    const stCel = corCel ? { background: corCel, color: "#0a1020" } : undefined;
                    const tituloCel = reg
                      ? `${rotuloAf(reg)}${escalado ? " + escalado!" : ""}`
                      : [funcs.join(" / "), jmsReg ? textoJms(jmsReg) : ""].filter(Boolean).join(" · ");
                    return <td key={iso} className={cls + (jmsReg ? " jms" : "")} style={stCel} title={tituloCel}>{txt}</td>;
                  })}
                  <td className="mp-tot">{porMilitar.total[nome] || 0}</td>
                </tr>
              ))}
              {militaresVisiveis.length === 0 && (
                <tr>
                  <td className="mp-rot">-</td>
                  <td className="mp-cel" colSpan={dias.length + 1} style={{ textAlign: "left", padding: "8px 10px" }}>
                    Nenhum militar encontrado com os filtros atuais.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* ---- Quadro de escala por equipes A/B/C/D ---- */}
      {funcoesView.length > 0 && (
        <div className="mp-quadro no-print">
          <div className="mp-quadro-tit">{grupo ? `${grupo.titulo} · por equipes` : "Escala por equipes"}</div>
          <div className="mp-quadro-sub">
            <b style={{ color: corTexto("#9fe6bd") }}>Este quadro é a fonte da escala</b> — mexeu aqui, muda o mapa e a diária. Equipes {equipesDoPadrao(cad.padraoEscala).join("/")} no {cad.padraoEscala ? `padrão ${cad.padraoEscala}` : "ciclo 24/72"}; em cima de cada letra, o dia de serviço.{!grupo && " O CPU não entra aqui."}
          </div>
          <div style={{ margin: "0 0 10px" }}>
            <button className="mp-btn" style={{ ...fundo("#1b3a2a"), borderColor: corBorda("#2e6b48"), color: corTexto("#bff0d0") }}
              onClick={aplicarQuadroFuturo}
              title="Aplica o quadro atual aos dias JÁ SALVOS a partir de hoje (ex.: militar novo passa a valer já no próximo dia). Preserva as permutas.">
              🔄 Aplicar o quadro aos dias futuros
            </button>
            <span style={{ marginLeft: 8, fontSize: letra(11.5), color: corTexto("#8fa3bf") }}>Agora é <b>automático</b> ao mexer no quadro; este botão é só para reforçar/forçar quando quiser.</span>
          </div>

          {/* Correr os dias: mostra em que data cada equipe cai mais a frente. */}
          <div className="mp-desliza">
            <button className="mp-btn" onClick={() => setDesloc((d) => d - cicloDias)} title="Ciclo anterior">‹</button>
            <button className="mp-btn" onClick={() => setDesloc((d) => d - 1)} title="Um dia para trás">− 1 dia</button>
            <span className={"mp-desliza-info" + (desloc ? " on" : "")}>
              {desloc === 0
                ? "próximo serviço de cada equipe"
                : `${brCurto(teamDias[0])} em diante · ${desloc > 0 ? "+" : ""}${desloc} dia(s) de hoje`}
            </span>
            <button className="mp-btn" onClick={() => setDesloc((d) => d + 1)} title="Um dia para frente">+ 1 dia</button>
            <button className="mp-btn" onClick={() => setDesloc((d) => d + cicloDias)} title="Próximo ciclo">›</button>
            {desloc !== 0 && (
              <button className="mp-btn" style={{ borderColor: corBorda("#6b5320"), color: corTexto("#f3df9d") }}
                onClick={() => setDesloc(0)}>voltar para hoje</button>
            )}
            <span className="mp-desliza-aviso">
              Correr aqui é só para <b>ver</b>. Para mudar <b>um dia só</b> (ex.: a troca do Cmt no fim do mês),
              clique na célula daquele dia no mapa acima.
            </span>
          </div>

          <QuadroEquipes cad={cadEff} setCad={setCadQuadro} efetivo={efetivo} nomeDe={nomeDe} teamDias={teamDias} funcoes={funcoesView} onBaixar={alternarBaixado} />
        </div>
      )}

      {/* ---- Composicao (só CPU/ROTEM; FT/RP/Intel/Perm são editados pelo quadro) ---- */}
      {mostraComposicao && (
      <div className="mp-equipes">
        <div className="mp-equipes-tit">{grupo ? `${grupo.titulo} · sequência do rodízio` : "Filas: CPU e ROTEM"}</div>
        <div className="mp-equipes-sub no-print">
          {grupo ? "Ordem da fila (mover ↑ ↓), adicionar e remover — salva no servidor." : "Quem entra no rodízio de cada serviço (na ordem da fila) e as equipes da ROTEM."}
        </div>
        <div className="mp-eq-grid">
          {mostraCard("cpu") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">CPU de dia (oficiais)</div>
            <PoolMini ids={cad.cpu} onChange={(v) => setPool({ cpu: v })} efetivo={efetivo} nomeDe={nomeDe} permiteFolga />
          </div>
          )}

          {mostraCard("ft") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">Força Tática</div>
            <div className="mp-eq-sub">Graduado</div><PoolMini ids={cad.ftGraduado} onChange={(v) => setPool({ ftGraduado: v })} efetivo={efetivo} nomeDe={nomeDe} />
            <div className="mp-eq-sub">Motorista</div><PoolMini ids={cad.ftMotorista} onChange={(v) => setPool({ ftMotorista: v })} efetivo={efetivo} nomeDe={nomeDe} />
            <div className="mp-eq-sub">Armeiro / Patrulheiro</div><PoolMini ids={cad.ftPatrulheiro} onChange={(v) => setPool({ ftPatrulheiro: v })} efetivo={efetivo} nomeDe={nomeDe} />
          </div>
          )}

          {mostraCard("rp") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">Rádio Patrulha</div>
            <div className="mp-eq-sub">Adjunto de dia</div><PoolMini ids={cad.rpAdjunto} onChange={(v) => setPool({ rpAdjunto: v })} efetivo={efetivo} nomeDe={nomeDe} />
            <div className="mp-eq-sub">Motorista</div><PoolMini ids={cad.rpMotorista} onChange={(v) => setPool({ rpMotorista: v })} efetivo={efetivo} nomeDe={nomeDe} />
            <div className="mp-eq-sub">Patrulheiro</div><PoolMini ids={cad.rpPatrulheiro} onChange={(v) => setPool({ rpPatrulheiro: v })} efetivo={efetivo} nomeDe={nomeDe} />
          </div>
          )}

          {mostraCard("inteligencia") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">Serviço de Inteligência</div>
            <PoolMini ids={cad.inteligencia} onChange={(v) => setPool({ inteligencia: v })} efetivo={efetivo} nomeDe={nomeDe} />
          </div>
          )}

          {mostraCard("permanencia") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">Guarda do Quartel</div>
            <PoolMini ids={cad.guardaPermanente} onChange={(v) => setPool({ guardaPermanente: v })} efetivo={efetivo} nomeDe={nomeDe} />
          </div>
          )}

          {mostraCard("rotem") && (
          <div className="mp-eq-grupo">
            <div className="mp-eq-h">ROTEM · equipes</div>
            {cad.rotemEquipes.length === 0 ? (
              <div className="mp-eq-vazio">(sem equipes)</div>
            ) : (
              cad.rotemEquipes.map((eq, i) => (
                <div key={i} className="mp-eq-rotem">
                  {/* O horário da ROTEM é por dia da semana (configurado na
                      Escala de Serviço); aqui mostramos os dias que a equipe cobre. */}
                  <div className="mp-eq-sub">
                    {eq.nome}
                    {eq.diasSemana?.length
                      ? " · " + eq.diasSemana.map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d]).join(", ")
                      : " · rodízio de 3 em 3 dias"}
                  </div>
                  <PoolMini ids={eq.militares} onChange={(v) => setRotemMil(i, v)} efetivo={efetivo} nomeDe={nomeDe} />
                </div>
              ))
            )}
          </div>
          )}
        </div>
      </div>
      )}

      <div className="mp-equipes no-print" style={{ marginTop: 14 }}>
        <div className="mp-equipes-tit">Afastamentos</div>
        <div className="mp-equipes-sub">
          Registre férias, missão, ROTAM, curso... O motor pula o militar em <b>todas as forças</b>, avisa nas “saídas previstas” e marca conflitos. Vale em todos os PCs.
        </div>
        <AfastamentosMini cad={cad} setCad={setCad} efetivo={efetivo} nomeDe={nomeDe} />
      </div>

      <div className="mp-equipes no-print" style={{ marginTop: 14 }}>
        <div className="mp-equipes-tit">Restrições de escala por militar</div>
        <div className="mp-equipes-sub">
          Para quem <b>não entra em qualquer dia</b>: militar que estuda e só é escalado no fim de semana, ou com <b>determinação judicial</b> de trabalhar parte do mês (ex.: 50%). Dá para usar as duas coisas juntas — fim de semana <i>e</i> 50% = metade dos fins de semana da equipe dele. O motor aplica sozinho; você ainda pode escalá-lo fora disso, com confirmação.
          {" "}Se marcar um <b>turno fixo</b>, ele entra GARANTIDO nessa função em todo dia permitido dele — somando com quem o rodízio da equipe já colocaria, sem depender de qual equipe (A/B/C/D) está de plantão naquele dia.
          {" "}Já o <b>giro semanal</b> é para quem serve <b>uma vez por semana num dia que muda</b>: você monta a sequência (ex.: sábado, domingo, segunda) e diz a data do primeiro serviço — o sistema segue o giro sozinho e mostra as próximas datas para você conferir. Quem tem giro entra <b>só</b> nos dias do giro (não em todo dia permitido), e como ele soma ao rodízio, tire o militar do rodízio normal da função se não quiser que apareça duas vezes.
        </div>
        <RestricoesEscalaMini
          efetivo={efetivo} nomeDe={nomeDe}
          reducoes={reducaoJudicial} setReducoes={setReducaoJudicial} vigencias={reducaoVigencia}
          dias={diasPermitidos} setDias={setDiasPermitidos}
          funcoes={funcaoFixa} setFuncoes={setFuncaoFixa}
          giros={giroSemanal} setGiros={setGiroSemanal}
        />
      </div>

      <div className="mp-rodape no-print">
        Gerado pelo motor (24/72 + ROTEM por equipes). Dias já salvos na escala diária aparecem como estão; os demais vêm do rodízio automático.
      </div>

      {/* Editor do CPU do dia (excecao na linha) */}
      {editCpu && (
        <div className="no-print" onClick={() => setEditCpu(null)}
          style={{ position: "fixed", inset: 0, zIndex: 80, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 380, ...fundo("#0F1B2D"), border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 14, boxShadow: corSombra("0 20px 60px rgba(0,0,0,.5)") }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: corBorda("1px solid rgba(255,255,255,.1)") }}>
              <b style={{ color: corTexto("#fff") }}>CPU de dia · {brCurto(editCpu)}</b>
              <button onClick={() => setEditCpu(null)} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", fontSize: letra(18) }}>×</button>
            </div>
            <div style={{ padding: 14 }}>
              <div style={{ fontSize: letra(12), color: corTexto("#94A3B8"), marginBottom: 8 }}>
                Atual: <b style={{ color: corTexto("#E8EEF6") }}>{(() => { const c = assign[editCpu]?.cpu?.[0]; return c ? nomeDe(c) : "—"; })()}</b>
                {cad.cpuOverrides?.[editCpu] !== undefined && <span style={{ color: corTexto("#e8c877") }}> · (editado manualmente)</span>}
              </div>
              <input autoFocus value={buscaCpu} onChange={(e) => setBuscaCpu(e.target.value)} placeholder="Buscar militar para colocar como CPU..."
                style={{ width: "100%", ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.12)"), borderRadius: 8, padding: "8px 10px", color: corTexto("#fff"), outline: "none", fontSize: letra(13) }} />
              {buscaCpu.trim().length >= 1 && (
                <div style={{ marginTop: 6, maxHeight: 220, overflowY: "auto", border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 8 }}>
                  {efetivo.filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(buscaCpu.trim().toLowerCase())).slice(0, 12).map((m) => (
                    <button key={m.id} onClick={() => { setCpuOverride(editCpu, m.id); setEditCpu(null); }}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", background: "none", border: "none", borderBottom: corBorda("1px solid rgba(255,255,255,.05)"), color: corTexto("#fff"), cursor: "pointer", fontSize: letra(13) }}>
                      {fmtMilitar(m)}{m.matricula ? <span style={{ color: corTexto("#94A3B8"), fontSize: letra(11) }}> · {m.matricula}</span> : null}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button onClick={() => { setCpuOverride(editCpu, "__FOLGA__"); setEditCpu(null); }}
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#241a08"), border: corBorda("1px solid #6b5320"), borderRadius: 8, color: corTexto("#e8c877"), cursor: "pointer", fontSize: letra(13), fontWeight: 600 }}>Folga</button>
                <button onClick={() => { setCpuOverride(editCpu, ""); setEditCpu(null); }}
                  title="Deixa o dia sem CPU (célula em branco)"
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 8, color: corTexto("#ffb3b3"), cursor: "pointer", fontSize: letra(13), fontWeight: 600 }}>Excluir</button>
                <button onClick={() => { setCpuOverride(editCpu, null); setEditCpu(null); }}
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.15)"), borderRadius: 8, color: corTexto("#cdd9ea"), cursor: "pointer", fontSize: letra(13) }}>Automático (rodízio)</button>
              </div>
              <p style={{ fontSize: letra(11), color: corTexto("#94A3B8"), marginTop: 10 }}>
                Vale só para <b>{brCurto(editCpu)}</b> e reflete na escala do dia.
                <b> Folga</b> escreve &ldquo;Folga&rdquo;; <b>Excluir</b> deixa em branco; <b>Automático</b> volta ao rodízio.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Lixeira: so existe enquanto se arrasta, e some depois. Ocupar espaco
          permanente na tela por uma acao ocasional nao se justifica. */}
      {arrasto && (
        <div
          className="no-print mp-lixo"
          onDragOver={(e) => { e.preventDefault(); setSobreLixo(true); }}
          onDragLeave={() => setSobreLixo(false)}
          onDrop={(e) => { e.preventDefault(); soltarNoLixo(); }}
          style={sobreLixo ? { ...fundo("#7a1f1f"), borderColor: corBorda("#ffb3b3"), color: corTexto("#fff") } : undefined}
        >
          🗑 Solte aqui para <b>tirar {arrasto.nome}</b> da escala de {brCurto(arrasto.iso)}
        </div>
      )}

      {/* ---- editar UMA funcao em UM dia ---- */}
      {editDia && (() => {
        const { iso, campo, label } = editDia;
        const ehLista = CAMPOS_LISTA_DIA.has(campo);
        /* O destaque do mes trabalha com o TOKEN do militar (o mesmo que a
           celula usa), nao com o nome formatado. Guardamos os dois: o token
           para destacar, o nome para gravar e para mostrar. */
        const tokens: string[] = assign[iso]?.[campo] || [];
        const atuais: string[] = tokens.map((id) => nomeDe(id));
        const estaTravado = travado(iso, campo);
        const t = buscaDia.trim().toLowerCase();
        const achados = t.length >= 1
          ? efetivo.filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t)).slice(0, 12)
          : [];
        const por = (nome: string) => {
          gravarDia(iso, campo, ehLista ? [...atuais, nome] : [nome]);
          setEditDia(null);
        };
        return (
          <div className="no-print" onClick={() => setEditDia(null)}
            style={{ position: "fixed", inset: 0, zIndex: 80, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 420, ...fundo("#0F1B2D"), border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 14, boxShadow: corSombra("0 20px 60px rgba(0,0,0,.5)") }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: corBorda("1px solid rgba(255,255,255,.1)") }}>
                <b style={{ color: corTexto("#fff") }}>{label} · {brCurto(iso)} {DSEM[parseISO(iso).getDay()]}</b>
                <button onClick={() => setEditDia(null)} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", fontSize: letra(18) }}>×</button>
              </div>
              <div style={{ padding: 14 }}>
                <div style={{ fontSize: letra(12), color: corTexto("#94A3B8"), marginBottom: 8 }}>
                  Neste dia
                  {estaTravado && <span style={{ color: corTexto("#D4AF37") }}> · 🔒 alterado à mão</span>}
                </div>

                {/* Quem esta no dia, com as duas acoes ao lado. O "destacar"
                    mora aqui porque o clique no nome, no mapa, agora abre esta
                    caixa — sem este botao a funcao teria se perdido. */}
                {atuais.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                    {atuais.map((n, i) => (
                      <div key={n + i}
                        style={{ display: "flex", alignItems: "center", gap: 6, ...fundo("#0b1626"), border: corBorda("1px solid #2b3f63"), borderRadius: 8, padding: "5px 6px 5px 9px" }}>
                        <span style={{ flex: 1, color: corTexto("#E8EEF6"), fontSize: letra(13) }}>{n}</span>
                        <button title="Destacar este militar em todo o mês"
                          onClick={() => { clickNome(tokens[i]); setEditDia(null); }}
                          style={{ ...fundo("#241a08"), border: corBorda("1px solid #6b5320"), borderRadius: 6, padding: "3px 8px", color: corTexto("#e8c877"), fontSize: letra(11.5), cursor: "pointer", whiteSpace: "nowrap" }}>
                          ★ destacar
                        </button>
                        <button title={ehLista ? "Tirar deste dia" : "Deixar o lugar vazio neste dia"}
                          onClick={() => { gravarDia(iso, campo, ehLista ? atuais.filter((_, k) => k !== i) : []); setEditDia(null); }}
                          style={{ ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 6, padding: "3px 8px", color: corTexto("#ffb3b3"), fontSize: letra(11.5), cursor: "pointer", whiteSpace: "nowrap" }}>
                          × tirar
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: letra(12.5), color: corTexto("#6f82a0"), marginBottom: 10, fontStyle: "italic" }}>ninguém escalado aqui neste dia</div>
                )}

                <input autoFocus value={buscaDia} onChange={(e) => setBuscaDia(e.target.value)}
                  placeholder={ehLista ? "Buscar militar para ACRESCENTAR neste dia..." : "Buscar militar para COLOCAR neste dia..."}
                  style={{ width: "100%", ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.12)"), borderRadius: 8, padding: "8px 10px", color: corTexto("#fff"), outline: "none", fontSize: letra(13) }} />
                {achados.length > 0 && (
                  <div style={{ marginTop: 6, maxHeight: 220, overflowY: "auto", border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 8 }}>
                    {achados.map((m) => (
                      <button key={m.id} onClick={() => por(fmtMilitar(m))}
                        style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", background: "none", border: "none", borderBottom: corBorda("1px solid rgba(255,255,255,.05)"), color: corTexto("#fff"), cursor: "pointer", fontSize: letra(13) }}>
                        {fmtMilitar(m)}{m.matricula ? <span style={{ color: corTexto("#94A3B8"), fontSize: letra(11) }}> · {m.matricula}</span> : null}
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  {estaTravado && (
                    <button onClick={() => { soltarDia(iso, campo); setEditDia(null); }}
                      style={{ flex: 1, minWidth: 140, padding: "8px 10px", ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.15)"), borderRadius: 8, color: corTexto("#cdd9ea"), cursor: "pointer", fontSize: letra(13) }}>
                      Voltar ao rodízio
                    </button>
                  )}
                </div>

                <p style={{ fontSize: letra(11), color: corTexto("#94A3B8"), marginTop: 10, lineHeight: 1.5 }}>
                  Vale <b>só para {brCurto(iso)}</b>. O lugar fica marcado com 🔒 e a
                  aplicação do quadro por equipes <b>não reescreve</b> — é assim que uma
                  troca combinada para o fim do mês sobrevive até chegar o dia.
                </p>
              </div>
            </div>
          </div>
        );
      })()}

      {folhaAberta && escopo && (
        <FolhaUnidadeRp
          cad={cad}
          efetivo={efetivo as any}
          rotuloUnidade={noEscopo?.rotulo || ""}
          cidadeUnidade={noEscopo?.cidade || ""}
          escopo={escopo}
          onFechar={() => setFolhaAberta(false)}
        />
      )}
    </div>
  );
}

/* ===================== CSS ===================== */

const CSS = `
.mapa-shell{ color:#E8EEF6;
  font-family: ui-sans-serif, system-ui, Segoe UI, Roboto, Arial, sans-serif; }

.mp-top{ display:flex; flex-wrap:wrap; gap:14px; justify-content:space-between; align-items:center;
  background:#0F1B2D; border:1px solid #1d2c44; border-radius:12px; padding:12px 14px; }
.mp-top-l{ display:flex; gap:12px; align-items:center; }
.mp-title{ font-weight:700; color:#D4AF37; font-size:17px; }
.mp-tag{ font-size:11px; background:#1b3a2a; color:#bff0d0; border:1px solid #2e6b48; border-radius:999px; padding:2px 8px; margin-left:6px; }
.mp-sub{ font-size:12px; color:#9fb0c7; margin-top:2px; }
.mp-controls{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.mp-nav{ display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.mp-btn{ background:#16243a; color:#E8EEF6; border:1px solid #2b3f63; border-radius:8px; padding:8px 12px; font-size:13px; cursor:pointer; text-decoration:none; display:inline-block; }
.mp-btn:hover{ border-color:#D4AF37; }
.mp-btn:disabled{ opacity:.55; cursor:wait; }
.mp-btn.back{ background:#22324f; font-weight:600; }
.mp-btn.print{ background:#1b3a2a; border-color:#2e6b48; color:#bff0d0; }
.mp-mes{ min-width:120px; text-align:center; font-weight:600; text-transform:capitalize; }
.mp-mesin{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:6px 8px; font-size:13px; }
.mp-toggle{ display:flex; border:1px solid #2b3f63; border-radius:8px; overflow:hidden; }
.mp-toggle button{ background:#0a1626; color:#9fb0c7; border:0; padding:8px 13px; font-size:13px; cursor:pointer; }
.mp-toggle button.on{ background:#D4AF37; color:#0a1020; font-weight:700; }

.mp-status{ display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:12px 2px 0; }
.mp-conf-chip{ font-size:12.5px; border-radius:999px; padding:6px 14px; cursor:pointer; border:1px solid transparent; }
.mp-conf-chip.tem{ background:#3a1414; color:#ffb3b3; border-color:#7a1f1f; font-weight:700; }
.mp-conf-chip.tem:hover{ border-color:#e06464; }
.mp-conf-chip.tem.on{ background:#7a1f1f; color:#ffe1e1; }
.mp-conf-chip.zero{ background:#10301f; color:#9fe6bd; border-color:#235b3c; cursor:default; }
.mp-busca{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 11px; font-size:13px; min-width:220px; }
.mp-busca:focus{ outline:none; border-color:#D4AF37; }
.mp-sel-chip{ font-size:12.5px; background:#2a2410; color:#f3df9d; border:1px solid #D4AF37; border-radius:999px; padding:6px 14px; cursor:pointer; font-weight:600; }
.mp-sel-chip:hover{ background:#3a3215; }

.mp-ajuda{ margin:10px 2px 6px; font-size:12.5px; color:#cdd9ea; background:#0d1830; border:1px solid #1d2c44; border-left:3px solid #D4AF37; border-radius:8px; padding:9px 12px; line-height:1.5; }
.mp-ajuda b{ color:#E8EEF6; }
.mp-legenda{ display:flex; flex-wrap:wrap; gap:14px; align-items:center; font-size:12px; color:#9fb0c7; margin:8px 2px 10px; }
.mp-legenda i.lg{ display:inline-block; width:14px; height:14px; border-radius:3px; vertical-align:-2px; margin-right:5px; }
.lg.af{ background:#2a3550; } .lg.conf{ background:#7a1f1f; } .lg.dobra{ background:#7a5a17; }
.lg.hoje{ background:transparent; border:2px solid #D4AF37; } .lg.fds{ background:#13203a; border:1px solid #24365c; }
.lg.sel{ background:transparent; border:2px solid #f3df9d; }

.mp-scroll{ overflow:auto; border:1px solid #1d2c44; border-radius:10px; max-height:72vh; }
.mp-tab{ border-collapse:collapse; font-size:11px; }
.mp-tab th, .mp-tab td{ border:1px solid #18263d; }
.mp-rot{ position:sticky; left:0; z-index:2; background:#0F1B2D; text-align:left; padding:5px 9px; min-width:236px; max-width:236px; font-weight:600; }
.mp-mil{ font-weight:400; color:#cdd9ea; white-space:normal; line-height:1.25; cursor:pointer; }
.mp-mil:hover{ color:#D4AF37; }
.mp-mil.tem-conf{ color:#ffb3b3; }
.mp-mil-alerta{ font-size:10px; }
.mp-dia{ background:#0F1B2D; position:sticky; top:0; z-index:1; cursor:pointer; width:30px; min-width:30px; padding:2px; text-align:center; }
.mp-dia:hover .mp-dnum{ color:#D4AF37; }
.mp-dia.fds{ background:#13203a; }
.mp-dia.hoje{ background:#3a3215; box-shadow:inset 0 -2px 0 #D4AF37; }
.mp-dia.hoje .mp-dnum{ color:#D4AF37; }
.mp-dnum{ font-weight:700; } .mp-dsem{ font-size:9px; color:#6f82a0; }
.mp-tot{ position:sticky; right:0; background:#0F1B2D; font-weight:700; text-align:center; width:36px; z-index:1; }

.mp-cel{ background:#0a1424; vertical-align:top; padding:2px 3px; text-align:center; min-width:30px; }
.mp-cel.fds{ background:#0d1830; }
.mp-cel.hoje{ background:#1d1a0a; }
.mp-cel.editavel{ cursor:pointer; }
.mp-cel.editavel:hover{ box-shadow:inset 0 0 0 1px #D4AF37; }
.mp-cel.ovr{ box-shadow:inset 0 0 0 1px #6b5320; }
/* Barra para correr os dias no quadro por equipes. */
.mp-desliza{ display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin:0 0 10px;
  padding:7px 9px; background:#0b1626; border:1px solid #2b3f63; border-radius:10px; }
.mp-desliza-info{ font-size:12px; color:#94A3B8; padding:0 4px; }
.mp-desliza-info.on{ color:#f3df9d; font-weight:700; }
.mp-desliza-aviso{ flex:1 1 100%; font-size:11px; color:#6f82a0; line-height:1.5; }
/* Travado = alterado a mao para este dia. O cadeado no canto e o aviso de que
   aquele lugar nao obedece mais ao quadro — sem ele, o P/1 nao teria como
   saber por que um dia destoa dos vizinhos. */
/* Celula sob o cursor durante o arraste. Precisa ser inconfundivel: soltar no
   dia errado troca a escala de um policial sem ninguem perceber. */
.mp-cel.alvo{ box-shadow:inset 0 0 0 2px #D4AF37; background:rgba(212,175,55,0.14) !important; }
.mp-nome.arrastando{ opacity:.35; }
.mp-nome[draggable="true"]{ cursor:grab; }
.mp-nome[draggable="true"]:active{ cursor:grabbing; }
.mp-lixo{ position:fixed; left:50%; bottom:calc(18px + var(--barra-cel,0px)); transform:translateX(-50%); z-index:90;
  background:#2a1414; border:1px dashed #7a1f1f; color:#ffb3b3; border-radius:12px;
  padding:10px 18px; font-size:13px; box-shadow:0 10px 30px rgba(0,0,0,.5); pointer-events:auto; }
.mp-cel.travado{ box-shadow:inset 0 0 0 1px #D4AF37; position:relative; }
.mp-cel.travado::after{ content:"🔒"; position:absolute; top:0; right:1px; font-size:8px; opacity:.85; line-height:1; }
.mp-cel-vazio{ color:#4a5a72; font-weight:700; }
.mp-vaga-af{ display:inline-block; white-space:nowrap; font-size:10px; font-style:italic; font-weight:700; color:#f0b24b; background:#3a2f12; border:1px dashed #6b5320; border-radius:4px; padding:1px 5px; }
.mp-nome{ white-space:nowrap; cursor:pointer; border-radius:4px; padding:1px 5px; font-weight:600; }
/* JMS: pronto com restricao — a "marcadinha" ao lado do nome, so na tela
   (no-print): a escala impressa sai normal */
.mp-jms-tag{ display:inline-block; margin-left:4px; font-size:9.5px; font-style:italic; font-weight:700; color:#f0b24b; background:#3a2f12; border:1px dashed #6b5320; border-radius:4px; padding:0 4px; vertical-align:middle; cursor:pointer; }
.mp-cel.mil.jms{ box-shadow:inset 0 -3px 0 #f0b24b; }
.mp-vaga-af.baixado{ cursor:pointer; border-style:solid; }
.mp-q-acoes button.mp-baixado-on{ background:#3a2f12; color:#f0b24b; }
.mp-nome:hover{ background:#1a2a45; }
.mp-leg-tit{ color:#D4AF37; }
/* Telas por servico: tudo maior/espacado para o escalante */
.mp-scroll.grande .mp-tab{ font-size:13px; }
.mp-scroll.grande .mp-cel{ padding:5px 5px; }
.mp-scroll.grande .mp-nome{ font-size:14px; padding:4px 9px; }
.mp-scroll.grande .mp-dia{ padding:5px; } .mp-scroll.grande .mp-dnum{ font-size:14px; }
.mp-scroll.grande .mp-rot{ font-size:13px; padding:8px 10px; }
.mp-scroll.grande .mp-cel.mil{ font-size:13.5px; }
.mp-nome.conf{ background:#7a1f1f; color:#ffd9d9; }
.mp-nome.sel{ background:#3a3215; color:#f3df9d; box-shadow:0 0 0 1px #D4AF37; font-weight:700; }
.mp-cel.mil{ font-weight:700; color:#9fd9ff; }
.mp-cel.mil.afast{ background:#2a3550; color:#9fb0c7; font-weight:400; }
.mp-cel.mil.conf{ background:#7a1f1f; color:#ffd9d9; }
.mp-cel.mil.dobra{ background:#7a5a17; color:#ffeaa8; }
.mp-cel.mil.sel{ box-shadow:inset 0 0 0 1px #D4AF37; background:#3a3215; color:#f3df9d; }
.sel-row .mp-rot{ color:#f3df9d; box-shadow:inset 3px 0 0 #D4AF37; }

.mp-rodape{ margin-top:10px; font-size:12px; color:#6f82a0; }

/* Composicao das equipes */
.mp-equipes{ margin-top:14px; background:#0F1B2D; border:1px solid #1d2c44; border-radius:16px; padding:14px; }
.mp-equipes-tit{ color:#D4AF37; font-weight:700; font-size:15px; }
.mp-equipes-sub{ font-size:12px; color:#9fb0c7; margin:3px 0 12px; }
.mp-eq-grid{ display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:12px; }
.mp-eq-grupo{ background:#0d1830; border:1px solid #1d2c44; border-radius:10px; padding:10px 12px; }
.mp-eq-h{ font-size:12.5px; font-weight:700; color:#D4AF37; margin-bottom:6px; padding-bottom:4px; border-bottom:1px solid #1d2c44; }
.mp-eq-sub{ font-size:10.5px; font-weight:700; color:#9fd9ff; margin:7px 0 2px; text-transform:uppercase; letter-spacing:.3px; }
.mp-eq-lista{ margin:0; padding-left:20px; font-size:12px; color:#cdd9ea; }
.mp-eq-lista li{ margin:1px 0; }
.mp-eq-vazio{ font-size:11.5px; color:#6f82a0; font-style:italic; padding:1px 0; }
.mp-eq-rotem{ margin-bottom:4px; }
.mp-pool{ margin-bottom:2px; }
/* rodizio em lista HORIZONTAL (fica melhor para mudar a ordem) */
.mp-pool-lista{ list-style:none; margin:0; padding:0; display:flex; flex-wrap:wrap; gap:6px; }
.mp-pool-lista .mp-pool-li{ flex-direction:column; align-items:stretch; gap:3px; background:#0e1a2b; border:1px solid #28395a; border-radius:8px; padding:5px 7px; min-width:104px; }
.mp-pool-top{ display:flex; align-items:center; gap:5px; }
.mp-pool-ord{ color:#D4AF37; font-size:10px; font-weight:700; }
.mp-pool-li{ display:flex; align-items:center; gap:6px; cursor:grab; border-radius:6px; padding:1px 2px; }
.mp-pool-li:hover{ background:#0e1a2b; }
.mp-pool-li.arrastando{ opacity:.45; }
.mp-pool-lista .mp-pool-btns{ justify-content:center; }
.mp-pool-grip{ color:#6b7f9c; cursor:grab; font-size:11px; user-select:none; letter-spacing:-2px; }
.mp-pool-nome{ flex:1; }
.mp-pool-btns{ display:inline-flex; gap:2px; }
.mp-pool-btns button{ background:#0a1626; color:#9fb0c7; border:1px solid #28395a; border-radius:5px; width:20px; height:20px; font-size:11px; line-height:1; cursor:pointer; padding:0; }
.mp-pool-btns button:hover:not(:disabled){ border-color:#D4AF37; color:#E8EEF6; }
.mp-pool-btns button:disabled{ opacity:.3; cursor:default; }
.mp-pool-btns button.del:hover{ border-color:#e06464; color:#ffb3b3; }
.mp-pool-add{ margin-top:4px; }
.mp-pool-acoes{ display:flex; gap:6px; flex-wrap:wrap; }
.mp-pool-lista .mp-pool-li.folga{ background:#241a08; border-color:#6b5320; }
.mp-pool-lista .mp-pool-li.folga .mp-pool-nome{ color:#e8c877; font-style:italic; }
.mp-pool-mais.folga{ border-color:#6b5320; color:#e8c877; }
.mp-pool-mais.folga:hover{ border-color:#D4AF37; color:#ffe6a3; }
.mp-pool-mais{ background:none; border:1px dashed #2b3f63; color:#9fb0c7; border-radius:6px; padding:3px 8px; font-size:11px; cursor:pointer; }
.mp-pool-mais:hover{ border-color:#D4AF37; color:#E8EEF6; }
.mp-pool-search{ position:relative; }
.mp-pool-search input{ width:100%; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:6px; padding:5px 8px; font-size:11.5px; }
.mp-pool-search input:focus{ outline:none; border-color:#D4AF37; }
.mp-pool-res{ position:absolute; z-index:20; left:0; right:0; top:calc(100% + 3px); background:#0d1830; border:1px solid #2b3f63; border-radius:6px; max-height:180px; overflow:auto; box-shadow:0 8px 24px rgba(0,0,0,.5); }
.mp-pool-res button{ display:block; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid #18263d; color:#E8EEF6; padding:6px 9px; font-size:11.5px; cursor:pointer; }
.mp-pool-res button:hover{ background:#16243a; }
.mp-pool-vazio{ padding:6px 9px; font-size:11px; color:#6f82a0; }

/* Registrador de afastamento no mapa */
.mp-afm{ display:flex; flex-direction:column; gap:8px; }
.mp-afm-search{ position:relative; max-width:520px; }
.mp-afm-search input{ width:100%; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:8px 10px; font-size:13px; }
.mp-afm-search input:focus{ outline:none; border-color:#D4AF37; }
.mp-afm-res{ position:absolute; z-index:25; left:0; right:0; top:calc(100% + 3px); background:#0d1830; border:1px solid #2b3f63; border-radius:8px; max-height:200px; overflow:auto; box-shadow:0 8px 24px rgba(0,0,0,.5); }
.mp-afm-res button{ display:block; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid #18263d; color:#E8EEF6; padding:8px 11px; font-size:13px; cursor:pointer; }
.mp-afm-res button:hover{ background:#16243a; }
.mp-afm-vazio{ padding:8px 11px; font-size:12px; color:#6f82a0; }
.mp-afm-list{ display:flex; flex-direction:column; gap:6px; }
.mp-afm-linha{ display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.mp-afm-nome{ flex:1; min-width:200px; font-size:13px; color:#E8EEF6; }

/* Restrições de escala por militar (dias da semana + teto no mês) */
.mp-rest-dica{ font-size:11px; color:#9fb3c8; margin:6px 2px 0; }
.mp-rest-lista{ display:flex; flex-direction:column; gap:8px; margin-top:10px; }
.mp-rest-linha{ background:#0d1830; border:1px solid #1d2c44; border-radius:10px; padding:9px 11px; }
.mp-rest-topo{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.mp-rest-tag{ font-size:11px; color:#f3df9d; background:#3a2f10; border:1px solid #6b5320;
  border-radius:999px; padding:2px 9px; white-space:nowrap; }
.mp-rest-controles{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:8px; }
.mp-rest-rot{ font-size:11px; color:#9fb3c8; display:inline-flex; align-items:center; gap:4px; }
.mp-rest-rot input{ width:52px; background:#0a1626; color:#E8EEF6; border:1px solid #28395a;
  border-radius:7px; padding:5px 7px; font-size:12px; }
.mp-rest-rot select{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a;
  border-radius:7px; padding:5px 7px; font-size:12px; }
.mp-rest-dias{ display:flex; gap:3px; }
.mp-rest-dia{ width:26px; height:26px; border-radius:7px; border:1px solid #28395a;
  background:#0a1626; color:#5b6b85; font-size:11px; font-weight:700; cursor:pointer; }
.mp-rest-dia.on{ background:#D4AF37; border-color:#D4AF37; color:#1a1205; }
.mp-rest-dia:hover:not(.on){ border-color:#D4AF37; color:#9fb3c8; }
.mp-rest-atalho{ font-size:11px; color:#9fb3c8; background:#16243a; border:1px solid #2b3f63;
  border-radius:7px; padding:5px 9px; cursor:pointer; }
.mp-rest-atalho:hover{ border-color:#D4AF37; color:#fff; }
/* Giro semanal: linha propria, separada por um fio, para nao se confundir
   com os "dias permitidos" logo acima — sao coisas diferentes. */
.mp-rest-giro{ border-top:1px dashed #24344f; padding-top:8px; }
.mp-rest-giro .mp-rest-dia{ width:auto; padding:0 7px; }
.mp-rest-giro-seq{ font-size:12px; font-weight:700; color:#7dd3fc; background:#0c2733;
  border:1px solid #1e556b; border-radius:7px; padding:5px 9px; white-space:nowrap; }
.mp-rest-giro-dica{ font-size:11px; color:#6f82a0; font-style:italic; }
/* A prova real: as datas que vao sair mesmo. E o que evita o escalante
   descobrir no mes seguinte que o giro nao era o que ele imaginava. */
.mp-rest-giro-prev{ margin-top:6px; font-size:11.5px; color:#9fb3c8; display:flex;
  align-items:center; gap:6px; flex-wrap:wrap; }
.mp-rest-giro-prev.falta{ color:#f0b24b; }
.mp-rest-giro-data{ background:#0c2733; border:1px solid #1e556b; border-radius:6px;
  padding:2px 7px; color:#7dd3fc; font-weight:600; white-space:nowrap; }
.mp-afm-linha select, .mp-afm-linha input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:6px 9px; font-size:12.5px; }
/* rótulo em cima da data: "saída" e "retorno" deixaram de ser adivinhação */
.mp-afm-linha label{ display:flex; flex-direction:column; gap:2px; font-size:10px; color:#8fa3bf; text-transform:uppercase; letter-spacing:.4px; }
.mp-afm-del{ background:#0a1626; color:#9fb0c7; border:1px solid #28395a; border-radius:6px; width:28px; height:30px; cursor:pointer; }
.mp-afm-jms{ font-size:11px; color:#f9a8d4; background:#3b1230; border:1px solid #9d174d; border-radius:999px; padding:2px 8px; white-space:nowrap; cursor:help; }
.mp-afm-del:hover{ border-color:#e06464; color:#ffb3b3; }

/* Aviso de saidas previstas (ferias etc.) */
.mp-saidas{ margin:10px 2px; font-size:12.5px; color:#f3df9d; background:#2a2410; border:1px solid #6b5320; border-radius:8px; padding:9px 12px; line-height:1.7; }
.mp-saidas b{ color:#ffe9a8; }
/* Aviso de saidas da SEDE (ferias/LP) para o escalante */
.mp-proxaus{ margin:10px 2px; font-size:12.5px; color:#ffd9b0; background:#3a2410; border:1px solid #8a5a1f; border-radius:8px; padding:10px 12px; }
.mp-proxaus-cab{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:5px; }
.mp-proxaus-cab b{ color:#ffe1b0; }
.mp-proxaus-x{ background:#5a3a15; color:#ffd9b0; border:1px solid #8a5a1f; border-radius:7px; padding:3px 10px; font-size:11.5px; cursor:pointer; white-space:nowrap; }
.mp-proxaus-x:hover{ background:#6b4519; }
.mp-proxaus ul{ margin:0; padding-left:18px; line-height:1.7; }
.mp-proxaus b{ color:#fff2df; }
.mp-proxaus-lot{ color:#c9a37a; font-size:11px; }
.mp-saida-tag{ font-size:10px; background:#6b5320; color:#ffe9a8; border-radius:999px; padding:1px 7px; }

/* Quadro de escala por equipes A/B/C/D (visual) */
.mp-quadro{ margin-top:14px; background:#0F1B2D; border:1px solid #1d2c44; border-radius:16px; padding:14px; }
.mp-quadro-tit{ color:#D4AF37; font-weight:700; font-size:15px; }
.mp-quadro-sub{ font-size:12px; color:#9fb0c7; margin:3px 0 12px; }
.mp-quadro-scroll{ overflow:auto; }
.mp-quadro-tab{ border-collapse:collapse; width:100%; }
.mp-quadro-tab th, .mp-quadro-tab td{ border:1px solid #1d2c44; padding:8px 10px; text-align:center; }
.mp-q-func{ text-align:left !important; background:#13223a; color:#E8EEF6; font-weight:600; font-size:12.5px; min-width:180px; position:sticky; left:0; z-index:1; }
.mp-q-eq{ background:#0d1830; min-width:120px; }
.mp-q-dia{ font-size:11px; color:#9fd9ff; }
.mp-q-dia span{ color:#6f82a0; }
.mp-q-letra{ font-size:22px; font-weight:800; color:#D4AF37; margin-top:2px; }
.mp-q-cel{ background:#0a1424; color:#cdd9ea; font-size:13px; padding:5px 6px !important; vertical-align:middle; position:relative; }
.mp-q-cel.alvo{ outline:1px dashed #3d5580; outline-offset:-3px; }
.mp-q-chip{ display:flex; align-items:center; justify-content:space-between; gap:6px; background:#13223a; border:1px solid #28395a; border-radius:7px; padding:5px 7px; cursor:grab; }
.mp-q-chip:active{ cursor:grabbing; }
.mp-q-chip.af{ background:#3a1414; border-color:#7a1f1f; }
.mp-q-nome{ font-size:12.5px; color:#E8EEF6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mp-q-chip.af .mp-q-nome{ color:#ffd9d9; }
.mp-q-acoes{ display:inline-flex; gap:2px; }
.mp-q-acoes button{ background:#0a1626; color:#9fb0c7; border:1px solid #28395a; border-radius:5px; width:22px; height:22px; font-size:11px; cursor:pointer; padding:0; line-height:1; }
.mp-q-acoes button:hover{ border-color:#D4AF37; }
.mp-q-acoes button.del:hover{ border-color:#e06464; color:#ffb3b3; }
.mp-q-add{ background:none; border:1px dashed #2b3f63; color:#6f82a0; border-radius:6px; padding:4px 8px; font-size:11px; cursor:pointer; width:100%; }
.mp-q-add:hover{ border-color:#D4AF37; color:#cdd9ea; }
.mp-q-busca{ position:relative; }
.mp-q-busca input{ width:100%; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:6px; padding:5px 7px; font-size:11.5px; }
.mp-q-busca input:focus{ outline:none; border-color:#D4AF37; }
.mp-q-res{ position:absolute; z-index:25; left:0; right:0; top:calc(100% + 3px); background:#0d1830; border:1px solid #2b3f63; border-radius:6px; max-height:170px; overflow:auto; box-shadow:0 8px 24px rgba(0,0,0,.5); }
.mp-q-res button{ display:block; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid #18263d; color:#E8EEF6; padding:6px 8px; font-size:11.5px; cursor:pointer; }
.mp-q-res button:hover{ background:#16243a; }
.mp-q-vazio{ padding:6px 8px; font-size:11px; color:#6f82a0; }
.mp-q-afform{ margin-top:6px; background:#0d1830; border:1px solid #2b3f63; border-radius:8px; padding:8px; display:flex; flex-direction:column; gap:6px; text-align:left; }
.mp-q-afform select, .mp-q-afform input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:6px; padding:5px 7px; font-size:11.5px; width:100%; }
.mp-q-afform label{ display:flex; flex-direction:column; gap:3px; font-size:10px; color:#9fb0c7; }
.mp-q-afbtns{ display:flex; gap:6px; }
.mp-q-afbtns button{ flex:1; background:#16243a; color:#E8EEF6; border:1px solid #2b3f63; border-radius:6px; padding:5px; font-size:11.5px; cursor:pointer; }
.mp-q-afbtns button.ok{ background:#1b3a2a; border-color:#2e6b48; color:#bff0d0; font-weight:600; }
.mp-quadro-hint{ font-size:11.5px; color:#6f82a0; margin-top:8px; line-height:1.5; }

.mp-print-titulo{ display:none; }

@media print{
  @page{ size:A4 landscape; margin:6mm; }
  body{ background:#fff !important; }
  body *{ visibility:hidden !important; }
  .mapa-shell, .mapa-shell *{ visibility:visible !important; }
  .no-print{ display:none !important; }
  .mp-print-titulo{ display:block !important; text-align:center; font-weight:700; font-size:12px; color:#000 !important; margin-bottom:6px; }
  .mp-scroll{ overflow:visible !important; max-height:none !important; border:none !important; }
  .mp-tab{ font-size:8px; }
  .mp-tab th, .mp-tab td{ border:1px solid #999 !important; }
  .mp-rot, .mp-dia, .mp-tot{ position:static !important; background:#eee !important; color:#000 !important; }
  .mp-dia.hoje{ background:#fff2c2 !important; box-shadow:none !important; }
  .mp-dnum, .mp-dia.hoje .mp-dnum{ color:#000 !important; }
  .mp-cel, .mp-cel.mil{ background:#fff !important; color:#000 !important; box-shadow:none !important; }
  .mp-nome{ background:transparent !important; color:#000 !important; }
  .mp-vaga-af{ background:#f6eecb !important; color:#000 !important; border:1px dashed #999 !important; }
  .mp-cel.fds, .mp-dia.fds{ background:#f2f2f2 !important; }
  .mp-cel.mil.afast{ background:#ececec !important; color:#000 !important; }
  .mp-cel.mil.conf, .mp-nome.conf{ background:#f4c6c6 !important; color:#000 !important; }
  .mp-cel.mil.dobra{ background:#f3e3a6 !important; color:#000 !important; }
  .mp-nome.sel{ background:#fff !important; color:#000 !important; box-shadow:none !important; font-weight:400 !important; }
  .sel-row .mp-rot{ box-shadow:none !important; }
  /* Composicao das equipes na impressao */
  .mp-equipes{ background:#fff !important; border:none !important; margin-top:12px; padding:0 !important; break-before:page; }
  .mp-equipes *{ color:#000 !important; }
  .mp-equipes-tit{ font-size:12px; margin-bottom:6px; }
  .mp-eq-grid{ display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; }
  .mp-eq-grupo{ background:#fff !important; border:1px solid #999 !important; break-inside:avoid; }
  .mp-eq-h{ color:#000 !important; border-bottom:1px solid #999 !important; }
  .mp-eq-lista{ font-size:9px; }
}
`;
