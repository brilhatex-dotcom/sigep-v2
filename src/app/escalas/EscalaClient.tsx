"use client";

import { idDoTextoEscala } from "@/lib/escalaTextoMilitar";
import { linhasExtra, camposExtraApagados, novoCampoLivre, type ChaveExtraFixa, type CampoExtraLivre } from "@/lib/escalaExtraCampos";
import { classificarPatente } from "@/lib/patentes";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { padronizarBrasao } from "@/lib/imagem";
import { usePulso, avisarMudanca } from "@/lib/sincronia";
import { useGravacao } from "@/lib/gravacaoEscala";
import CarimboSigep from "@/components/CarimboSigep";
import { compararAntiguidade } from "@/lib/antiguidade";
import { vazioNaMao, tetoNoDia, type VigenciaTeto, incluiComReducao, podeNoDia, rotuloDias, ROTEM_HORARIOS_PADRAO, horariosRotemDoDia, extrasDoDia, proximosDoGiro, rotuloGiro, serveNoGiro, naoAfasta, dispensadoNoDia, marcaDaVaga, marcarDispensas, ORIGEM_DISPENSA, TEXTO_DISPENSA, type MarcaDispensa, jmsDoDia, textoJms, assignDia, type GiroSemanal } from "@/lib/escalaMotor";
import { acharPerdidos, devolverAoExpediente, type ForaDoExpediente } from "@/lib/expedienteRetorno";
import { avisar, confirmar } from "@/components/Avisos";
import { AVISO_RETORNO, LadoFuturo, PDF_TENTATIVAS, PermutaFormulario, dataBRCurta, documentoDaDispensa, ehDispensa, linkSeguro, situacaoAssinaturas } from "@/lib/permutaFormularioComum";
import { comTema, corBorda, corTexto, fundo, letra } from "@/lib/tema";

/* =========================================================================
   SIGEP-18BPM  ·  MODULO DE ESCALAS  (Escala de Servico diaria)  ·  v2 UX
   - MOTOR automatico: 24/72 (round-robin por pool, folga >=72h, pula afastados)
   - ROTEM: equipes fixas em blocos de 3 dias
   - NOVA UX:
     * Duas abas: "Escala do dia" (previa do rodizio + folha) e
       "Configuracao do motor" (cartoes-resumo por pool + editor focado)
     * Pools editados por CHIPS ordenaveis (setas + arrastar), com busca e
       sugestoes - fim dos textareas "um por linha"
     * Afastados aparecem riscados DENTRO do pool, com badge do tipo
     * Previa do rodizio: quem cobre cada funcao hoje / +1 / +2
     * Alerta de conflito do dia (escalado durante afastamento)
     * Datas de referencia escondidas em "Configuracao avancada"
   - Mesmas chaves de localStorage (sigep_cadastro / sigep_escalas):
     o Mapa de Escala continua lendo tudo sem mudanca.
   Tema app: SIGEP escuro. Folha impressa: branca, serifada, layout oficial.
   ========================================================================= */

/* ============================== TIPOS ============================== */

type PermutaStatus = null | "pendente" | "aprovada" | "negada";
type Slot = { titular: string; permuta: string | null; status?: PermutaStatus; dispensa?: MarcaDispensa };
type Tipo = "normal" | "feriado" | "facultativo" | "extraordinaria" | "joe";

// Linha da tabela REFORÇO SEDE da escala extraordinaria (print 3).
type ReforcoLinha = { postoGrad: string; nome: string };

// Linha da escala da JOE/RENE (print 4, paisagem).
type JoeEscalaLinha = {
  nome: string; id: string; cpf: string;
  local: string; horario: string; funcao: string;
};

type Expediente = {
  horario: string;
  cmt: string;
  subcmt: string;
  // Listas (nao campo unico): permite mais de uma pessoa em cada papel da
  // FT, com busca/adicionar/remover iguais ao P1, P4 etc.
  cmtFt: Slot[];
  subcmtFt: Slot[];
  adm: Slot[];
  p4: Slot[];
  p1: Slot[];
  rondaEscolar: Slot[];
  p3: Slot[];
  patrulha: Slot[];
  fora?: ForaDoExpediente[];   // saiu por férias/afastamento e volta sozinho
};

type Escala = {
  data: string;
  tipo: Tipo;
  feriadoLabel: string;
  apresentacao: string;
  servicoHoras: string;
  dataConfeccao: string;
  expediente: Expediente;
  cpuDeDia: Slot;
  guardaPermanente: Slot[];
  rpAdjunto: Slot;
  rpMotorista: Slot;
  rpPatrulheiro: Slot[];
  inteligencia: Slot[];
  ftGraduado: Slot;
  ftMotorista: Slot;
  ftPatrulheiro: Slot[];
  rotemHorarios: string[];
  rotemMilitares: Slot[];
  // ---- Escala Extraordinaria (tipo "extraordinaria", print 3) ----
  extraOperacao?: string;
  extraCmtOperacao?: string;
  /* Na escala da JOE o CMT DA OPERACAO sai sozinho: e o 1º policial da tabela.
     true = alguem escreveu no campo (mesmo apagando tudo), e ai vale o que
     esta escrito. Escalas antigas sem a marca: o que ja estava digitado vale. */
  extraCmtManual?: boolean;
  /* LOCAL e HORARIO sao do EVENTO; APRESENTACAO e onde e a que horas a tropa
     se apresenta, que costuma ser antes e noutro lugar (o quartel). Eram uma
     coisa so, e o escalante tinha de espremer as duas informacoes na mesma
     linha. Os nomes dos dois primeiros campos ficam como estao: renomear
     apagaria o que ja esta gravado nas escalas antigas. */
  extraLocal?: string;
  extraHorario?: string;
  extraApresentacao?: string;
  extraUniforme?: string;
  // rótulos trocados, linhas apagadas e linhas acrescentadas (lib/escalaExtraCampos)
  extraRotulos?: Partial<Record<ChaveExtraFixa, string>>;
  extraOcultos?: ChaveExtraFixa[];
  extraCamposLivres?: CampoExtraLivre[];
  extraReforco?: ReforcoLinha[];
  // ---- Escala da JOE/RENE (tipo "joe", print 4, paisagem) ----
  joeId?: string;
  joeRows?: JoeEscalaLinha[];
  // Observação/nota livre no rodapé (opcional; só aparece/imprime se preenchida).
  observacao?: string;
  /* IDs que o quadro por equipes põe neste dia, mas que o escalante tirou de
     propósito: o aviso "falta na folha" não volta a falar deles neste dia. */
  quadroIgnorados?: string[];
  /* Funções de lista que o escalante deixou vazias neste dia (lib/escalaMotor). */
  vaziosNaMao?: string[];
  // Observação POR SEÇÃO: sai numa linha fina logo abaixo do bloco a que se
  // refere (ex.: uma nota da Rádio Patrulha fica embaixo da Rádio Patrulha).
  // Só ocupa espaço quando preenchida — a folha continua cabendo numa página.
  obsCpu?: string;
  obsGuarda?: string;
  obsRp?: string;
  obsInteligencia?: string;
  obsFt?: string;
  obsRotem?: string;
  obsExpediente?: string;
};

type TipoAfastamento =
  | "ferias" | "missao" | "curso" | "licenca_premio"
  | "licenca_paternidade" | "jms" | "rotam" | "outro";

type Afastamento = {
  militar: string;
  tipo: TipoAfastamento;
  inicio: string;
  fim: string;
  // Motivo vindo da situacao da ficha (Agregacao, LTIP, Reserva...), que nao
  // cabe num dos tipos fixos. Sem isto tudo virava um generico "AF".
  rotulo?: string;
  sigla?: string;
  origem?: string;
  // JMS: a restricao da Junta (do "Motivo" da ficha). So na tela; nao imprime.
  motivo?: string;
  // veio da chave "Nao escalar — baixado do servico ativo": este tira da escala
  baixado?: boolean;
};

type EquipeRotem = { nome: string; turnos: string[]; militares: string[]; diasSemana?: number[] };

type PoolKey =
  | "cpu" | "ftGraduado" | "ftMotorista" | "ftPatrulheiro"
  | "rpAdjunto" | "rpMotorista" | "rpPatrulheiro"
  | "guardaPermanente" | "inteligencia";

type Cadastro = {
  cpu: string[];
  ftGraduado: string[];
  ftMotorista: string[];
  ftPatrulheiro: string[];
  rpAdjunto: string[];
  rpMotorista: string[];
  rpPatrulheiro: string[];
  guardaPermanente: string[];
  inteligencia: string[];
  rotemEquipes: EquipeRotem[];
  afastamentos: Afastamento[];
  refRodizioISO: string;
  refCpuISO: string;
  refRotemISO: string;
  // Quadro por equipe A/B/C/D (editado no Mapa): quadroEquipes[letra][funcao] = ID.
  quadroEquipes?: Record<string, Record<string, string>>;
  // Linhas extras por funcao no quadro (ex.: 2o patrulheiro); vagas usam chave "<funcao>#2"...
  linhasExtras?: Record<string, number>;
  // Excecao do CPU por dia (editada na linha do Mapa): cpuOverrides[iso] = ID ou "__FOLGA__".
  cpuOverrides?: Record<string, string>;
  // Reducao judicial: idPmma -> percentual MAXIMO de servicos no mes (ex.: 50).
  reducaoJudicial?: Record<string, number>;
  reducaoVigencia?: Record<string, VigenciaTeto>;
  // ROTEM: horario padrao por dia da semana (0=domingo ... 6=sabado).
  rotemHorariosPadrao?: string[][];
  // Dias da semana em que o militar pode ser escalado (0=dom ... 6=sab).
  // Ausente/vazio = todos. Ex.: [0,6] = so fim de semana (quem estuda).
  diasPermitidos?: Record<string, number[]>;
  // Giro semanal: idPmma -> uma vez por semana, num dia que gira. Ver escalaMotor.ts.
  giroSemanal?: Record<string, GiroSemanal>;
  // Turno fixo: idPmma -> funcao de lista em que ele entra como EXTRA (soma,
  // nao substitui) em todo dia permitido dele. Ver escalaMotor.ts.
  funcaoFixa?: Record<string, string>;
};

type Brasoes = {
  pmma: string; ma: string; bpm: string; vistoCmt: string; assinaturaChefe: string;
};
type CmtModo = "imagem" | "sigep" | "gov";
type Chefe = { nome: string; funcao: string; assinatura?: string; assinarGov?: boolean; cmtAssinatura?: string; cmtModo?: CmtModo; comandante?: string };

/* Efetivo (Cadastro de Efetivo via Prisma). Os POOLS guardam o ID PMMA;
   o nome exibido/impresso e montado a partir da ficha em fmtMilitar(). */
type Militar = {
  id: string;
  postoGrad: string;
  numeroBarra: string;
  dataPromocao?: string;
  nome: string;
  nomeGuerra: string;
  matricula: string;
  situacao: string;
  status: string;
  funcao?: string;
  lotacao?: string;
  quadro?: string;
  cpf?: string;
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

/* AVISO DE ESTOURO DE FOLHA

   Enquanto a auxiliar alimenta a escala, mede a altura real da folha e compara
   com o que cabe numa pagina A4. Assim ela ve na hora que a escala passou de
   uma folha, em vez de descobrir so na impressao.

   Na impressao o padding da .doc-paper vira 0 e a pagina fica com margem de
   6mm (ver o @media print la embaixo), entao o limite util e a altura da
   pagina menos as duas margens, e da altura medida descontamos o padding que
   nao vai existir.

   A conta e uma ESTIMATIVA: ao imprimir, a folha fica um pouco mais estreita
   que na tela e o texto pode reflowar. Por isso avisamos ja perto do limite,
   e nao so depois de passar. */

/* Regras que a impressao aplica e que MUDAM A ALTURA da folha. Ficam aqui
   (e nao so no @media print la embaixo) porque a medicao e feita numa copia
   fora da tela, e uma copia so vale se estiver montada como no papel.

   Sem isso, a medicao contava toda a interface de edicao que existe DENTRO da
   folha branca — o buscador de militar de cada secao (.slotlist-busca, que e
   display:block), os botoes "+ linha em branco" / "+ permuta" / "+ horario",
   as linhas de OBS vazias — e dava quase o dobro da altura real: uma escala
   que imprime em 1 pagina era anunciada como 2. */
const CSS_MEDICAO_FOLHA = `
  #sigep-medindo-folha .no-print,
  #sigep-medindo-folha .obs-rodape.vazio-noprint,
  #sigep-medindo-folha .obs-sec-tr.vazio-noprint { display: none !important; }
  #sigep-medindo-folha .editavel:empty:before { content: "" !important; }
  #sigep-medindo-folha .brasao { border: none !important; }
`;
function AvisoFolha({ alvo, landscape }: { alvo: React.RefObject<HTMLDivElement>; landscape: boolean }) {
  const [medida, setMedida] = useState<{ usado: number; limite: number } | null>(null);

  useEffect(() => {
    const el = alvo.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const medir = () => {
      // 1mm em px medido de verdade — muda com o zoom do navegador.
      const regua = document.createElement("div");
      regua.style.cssText = "position:absolute;visibility:hidden;height:100mm;pointer-events:none";
      document.body.appendChild(regua);
      const mm = regua.getBoundingClientRect().height / 100;
      regua.remove();
      if (!mm) return;

      // NAO medimos a folha visivel na tela: o container pode estar mais
      // estreito que os 210mm reais (zoom do navegador, barra lateral, janela
      // nao maximizada), o que quebra mais linha e faz a altura medida ficar
      // bem maior do que sai de verdade no papel — foi exatamente o que
      // aconteceu aqui (444mm medidos numa folha que imprimia em 1 pagina).
      //
      // Em vez disso, cria uma COPIA fora da tela, fixada na largura REAL de
      // impressao (a pagina menos as margens de 6mm do @page) e sem o padding
      // da tela (que na impressao vira 0mm) — a mesma configuracao que vale
      // no papel, seja qual for o tamanho da janela do navegador.
      //
      // E a copia precisa ser montada COMO SAI NO PAPEL, nao como esta na
      // tela: a folha branca carrega junto a interface de edicao (o buscador
      // de militar de cada secao, os botoes de "+ linha", as OBS vazias), que
      // some na impressao. Contar essa interface dobrava a altura — era isso
      // que fazia uma escala de 1 pagina ser anunciada como 2.
      const larguraMm = (landscape ? 297 : 210) - 12; // menos 6mm de cada lado
      const clone = el.cloneNode(true) as HTMLElement;
      clone.id = "sigep-medindo-folha";
      clone.style.cssText =
        `position:fixed; left:-9999px; top:0; width:${larguraMm}mm; max-width:none; ` +
        "padding:0; margin:0; box-shadow:none; outline:none;";
      const regras = document.createElement("style");
      regras.textContent = CSS_MEDICAO_FOLHA;
      document.body.appendChild(regras);
      document.body.appendChild(clone);
      const usado = clone.getBoundingClientRect().height / mm;
      clone.remove();
      regras.remove();

      const limite = (landscape ? 210 : 297) - 12; // altura util (menos as margens)
      setMedida({ usado, limite });
    };

    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [alvo, landscape]);

  if (!medida) return null;
  const { usado, limite } = medida;
  const pct = usado / limite;
  if (pct < 0.9) return null; // longe do limite: nao enche a tela de aviso

  const estourou = pct > 1;
  const sobra = Math.max(0, Math.round(limite - usado));

  return (
    <div className={`no-print mb-3 rounded-lg border px-3 py-2 text-sm ${
      estourou ? "border-red-500/40 bg-red-500/10 text-red-200" : "border-amber-500/40 bg-amber-500/10 text-amber-200"
    }`}>
      {estourou ? (
        <>
          <b>Passou de uma folha.</b> A escala está com cerca de {Math.round(usado)} mm de conteúdo e a
          página comporta {limite} mm — vai sair em 2 páginas. Tire alguma linha em branco ou encurte uma
          observação para caber.
        </>
      ) : (
        <>
          <b>Perto do limite da folha.</b> Sobram cerca de {sobra} mm — aproximadamente
          {" "}{Math.max(1, Math.floor(sobra / 5))} linha(s). Mais que isso e a escala passa para a 2ª página.
        </>
      )}
    </div>
  );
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

// Oficiais usam o QUADRO (QOEM/QOE/...) no lugar de "PM"; subtenente e praca nao.
function ehOficialAbbr(posto: string): boolean {
  if (/sub\s*ten/i.test(posto)) return false; // subtenente e praca
  return /\bTC\b|\bCel\b|\bMaj\b|\bCap\b|\bAsp\b|\d\S*\s*Ten/i.test(posto);
}

function fmtMilitar(m: Militar): string {
  let posto = abreviaPosto(m.postoGrad || "");
  const quadro = (m.quadro || "").trim().toUpperCase();
  if (quadro && ehOficialAbbr(posto)) posto = posto.replace(/\bPM\b/, quadro);
  const barra = (m.numeroBarra || "").trim();
  const guerra = capitalizaNome(m.nomeGuerra || m.nome || "");
  if (barraValida(barra)) return [posto, "n\u00ba", barra, guerra].filter(Boolean).join(" ").trim();
  return [posto, guerra].filter(Boolean).join(" ").trim();
}

// Divide o militar em (POST/GRAD, NOME) para a tabela REFOR\u00c7O SEDE (extraordinaria).
function fmtMilitarPartes(m: Militar): ReforcoLinha {
  let posto = abreviaPosto(m.postoGrad || "");
  const quadro = (m.quadro || "").trim().toUpperCase();
  if (quadro && ehOficialAbbr(posto)) posto = posto.replace(/\bPM\b/, quadro);
  const barra = (m.numeroBarra || "").trim();
  const postoGrad = barraValida(barra) ? [posto, "n\u00ba", barra].filter(Boolean).join(" ").trim() : posto;
  return { postoGrad, nome: capitalizaNome(m.nomeGuerra || m.nome || "") };
}

// CPF 00000000000 -> 000.000.000-00 (se nao tiver 11 digitos, devolve limpo).
function formatCpf(cpf: string): string {
  const so = (cpf || "").replace(/\D/g, "");
  if (so.length === 11) return `${so.slice(0, 3)}.${so.slice(3, 6)}.${so.slice(6, 9)}-${so.slice(9)}`;
  return (cpf || "").trim();
}

// JOE puxado da /api/joe (para a escala da JOE/RENE).
type JoeLite = {
  id: string;
  evento: string;
  local: string | null;
  data: string;
  horario?: string | null;
  apresentacao?: string;   // apresentação da tropa preenchida no JOE
  candidatos?: {
    efetivoId: string | null;
    status: string;
    ficha: { nome?: string | null } | null;
    extNome?: string | null;
    extMatricula?: string | null;
  }[];
};

/* ============================== CONSTANTES ============================== */

const MESES_ACENTO = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const DIAS_SEMANA = [
  "DOMINGO", "SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA",
  "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO",
];
const DSEM_CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const TIPOS_AFASTAMENTO: { v: TipoAfastamento; t: string; abbr: string }[] = [
  { v: "ferias", t: "Férias", abbr: "FÉR" },
  { v: "missao", t: "Missão", abbr: "MIS" },
  { v: "curso", t: "Curso", abbr: "CUR" },
  { v: "licenca_premio", t: "Licença Prêmio", abbr: "LP" },
  { v: "licenca_paternidade", t: "Licença Paternidade", abbr: "LPT" },
  { v: "jms", t: "JMS", abbr: "JMS" },
  { v: "rotam", t: "ROTAM", abbr: "RTM" },
  { v: "outro", t: "Outro", abbr: "AF" },
];
const LABEL_AF: Record<TipoAfastamento, string> = TIPOS_AFASTAMENTO.reduce(
  (acc, t) => ({ ...acc, [t.v]: t.abbr }),
  {} as Record<TipoAfastamento, string>
);

const POOLS_META: { key: PoolKey; label: string; cardLabel: string; grupo: string }[] = [
  { key: "cpu", label: "CPU de dia", cardLabel: "Oficial de dia", grupo: "CPU de dia (oficiais)" },
  { key: "guardaPermanente", label: "Guarda · Permanente", cardLabel: "Permanente", grupo: "Guarda do Quartel" },
  { key: "rpAdjunto", label: "RP · Adjunto de dia", cardLabel: "Adjunto de dia", grupo: "Rádio Patrulha" },
  { key: "rpMotorista", label: "RP · Motorista", cardLabel: "Motorista", grupo: "Rádio Patrulha" },
  { key: "rpPatrulheiro", label: "RP · Patrulheiro", cardLabel: "Patrulheiro", grupo: "Rádio Patrulha" },
  { key: "inteligencia", label: "Inteligência", cardLabel: "Inteligência 24h", grupo: "Inteligência" },
  { key: "ftGraduado", label: "FT · Graduado", cardLabel: "Graduado", grupo: "Força Tática" },
  { key: "ftMotorista", label: "FT · Motorista", cardLabel: "Motorista", grupo: "Força Tática" },
  { key: "ftPatrulheiro", label: "FT · Armeiro/Patrulheiro", cardLabel: "Armeiro/Patrulheiro", grupo: "Força Tática" },
];
const GRUPOS_ORDEM = Array.from(new Set(POOLS_META.map((p) => p.grupo)));

const ORG_TEXTO = [
  "ESTADO DO MARANHÃO",
  "SECRETARIA DE ESTADO DA SEGURANÇA PÚBLICA",
  "POLÍCIA MILITAR DO MARANHÃO",
  "COMANDO DO POLICIAMENTO DE ÁREA I/2",
  "18º BATALHÃO DE POLÍCIA MILITAR",
  "Rua do Sol, S/N, Cohab, Presidente Dutra-MA, CEP-65.760-000",
  "(99) 98509-5005(Permanência) – 18batalhaopmma@gmail.com",
];

/* Cadastro semente: pools VAZIOS. O efetivo real vem de /api/efetivo e os
   militares sao selecionados pelo nome. Equipes ROTEM ja vem com turnos
   padrao para o usuario so encaixar os militares. */
const SEED_CADASTRO: Cadastro = {
  cpu: [],
  ftGraduado: [],
  ftMotorista: [],
  ftPatrulheiro: [],
  rpAdjunto: [],
  rpMotorista: [],
  rpPatrulheiro: [],
  guardaPermanente: [],
  inteligencia: [],
  rotemEquipes: [
    { nome: "Equipe A", turnos: ["07h \u00e0s 12h", "18h \u00e0s 23h"], militares: [] },
    { nome: "Equipe B", turnos: ["19h30min \u00e0s 02h"], militares: [] },
    { nome: "Equipe C", turnos: ["07h \u00e0s 12h", "18h \u00e0s 23h"], militares: [] },
  ],
  rotemHorariosPadrao: ROTEM_HORARIOS_PADRAO.map((t) => t.slice()),
  afastamentos: [],
  refRodizioISO: "2026-06-01",
  refCpuISO: "2026-06-01",
  refRotemISO: "2026-06-01",
};

/* ============================== MOTOR ============================== */

const DAY = 86400000;

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function toISO(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}
function diasEntre(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / DAY);
}
function proxDia(iso: string): string {
  return toISO(new Date(parseISO(iso).getTime() + DAY));
}
function inicioMesISO(iso: string): string { return `${iso.slice(0, 7)}-01`; }
function diaAnteriorISO(iso: string): string {
  return toISO(new Date(parseISO(iso).getTime() - DAY));
}
function somaDias(iso: string, n: number): string {
  return toISO(new Date(parseISO(iso).getTime() + n * DAY));
}
function diaSemana(iso: string): string {
  return DIAS_SEMANA[parseISO(iso).getDay()];
}
function ehFimDeSemana(iso: string): boolean {
  const g = parseISO(iso).getDay();
  return g === 0 || g === 6;
}
function extensoUpper(iso: string): string {
  const dt = parseISO(iso);
  return `${String(dt.getDate()).padStart(2, "0")} DE ${MESES_ACENTO[
    dt.getMonth()
  ].toUpperCase()} DE ${dt.getFullYear()}`;
}
function extensoLow(iso: string): string {
  const dt = parseISO(iso);
  return `${String(dt.getDate()).padStart(2, "0")} de ${
    MESES_ACENTO[dt.getMonth()]
  } de ${dt.getFullYear()}`;
}
function brCurto(iso: string): string {
  if (!iso || iso.length < 10) return iso || "";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
function sobrenome(n: string): string {
  const t = n.trim().split(/\s+/);
  return t[t.length - 1] || n;
}

/* AUSENTE no dia: sai da escala. O JMS NAO conta — e pronto com restricao, o
   motor escala e so a tela marca "JMS" (a folha impressa sai normal). O JMS
   de quem foi BAIXADO do servico ativo volta a contar (ver lib/escalaMotor,
   "JMS: PRONTO, COM RESTRICAO"). */
function afastado(nome: string, data: string, lista: Afastamento[]): boolean {
  return lista.some((a) => !naoAfasta(a) && a.militar === nome && data >= a.inicio && data <= a.fim);
}
function afastamentoDe(nome: string, data: string, lista: Afastamento[]): Afastamento | null {
  return lista.find((a) => !naoAfasta(a) && a.militar === nome && data >= a.inicio && data <= a.fim) || null;
}

// Rodizio 24/72: 1 dia de servico, folga >=72h. Round-robin justo, pula afastados.
function rodizio(
  pool: string[],
  qtd: number,
  dataAlvo: string,
  afast: Afastamento[],
  ref: string
): string[] {
  if (pool.length === 0 || dataAlvo < ref) return [];
  const ultimo: Record<string, string> = {};
  let alvo: string[] = [];
  const ordena = (arr: string[]) =>
    arr.slice().sort((x, y) => {
      const lx = ultimo[x] ? parseISO(ultimo[x]).getTime() : 0;
      const ly = ultimo[y] ? parseISO(ultimo[y]).getTime() : 0;
      if (lx !== ly) return lx - ly;
      return pool.indexOf(x) - pool.indexOf(y);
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

// ROTEM: equipes fixas em blocos de 3 dias.
function equipeRotem(data: string, equipes: EquipeRotem[], ref: string): EquipeRotem | null {
  if (equipes.length === 0) return null;
  // Se as equipes definem dias da semana (o Cmt da ROTEM configura), o dia é
  // coberto pela equipe daquele dia da semana. Senão, cai no rodízio 3/3 dias.
  const comDias = equipes.filter((e) => e.diasSemana && e.diasSemana.length);
  if (comDias.length) {
    const dow = parseISO(data).getDay();
    return comDias.find((e) => e.diasSemana!.includes(dow)) || null;
  }
  const bloco = Math.floor(diasEntre(ref, data) / 3);
  const i = ((bloco % equipes.length) + equipes.length) % equipes.length;
  return equipes[i];
}

function s(titular = ""): Slot {
  return { titular, permuta: null, status: null };
}
function sList(nomes: string[]): Slot[] {
  return nomes.length ? nomes.map((n) => s(n)) : [s()];
}
// Coage um campo que pode ser Slot (formato antigo) OU Slot[] (novo) para lista.
// Usado no ftPatrulheiro, que virou lista (permite acrescentar patrulheiros na
// folha, igual à Rádio Patrulha) — dias salvos antigos guardam um Slot único.
function asSlots(v: any): Slot[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return v.trim() ? [s(v)] : [];
  if (v && typeof v === "object" && "titular" in v) return [v as Slot];
  return [];
}

function expedientePadrao(): Expediente {
  return {
    horario: "07h30 às 13h30min",
    cmt: "TC QOEM Flávio",
    subcmt: "Major QOEM Frans",
    cmtFt: [s("Major QOEM Paulo Roberto")],
    subcmtFt: [],
    adm: [],
    p4: [
      s("Major QOE Herbert"),
      s("2º Sgt. PM nº 122/07- Júlio"),
      s("Cb PM n° 755/17 Josué"),
    ],
    p1: [s("3º Sgt PM nº 837/14 Moraes"), s("Cb PM nº 017/17 Elyanna")],
    rondaEscolar: [s("Cb. PM n° 126/15 F Santo"), s("Sd. PM nº 068/18 Edson")],
    p3: [
      s("1º Ten QOEM Joelson"),
      s("2º Sgt. PM nº 296/07- Saniety"),
      s("Cb. PM n° 748/14 Magalhães"),
    ],
    patrulha: [s("Cb PM nº 252/17- Francilea"), s("Sd PM nº 1089/18 Filho")],
  };
}

// Gera a escala do dia ja preenchida pelo motor (tudo continua editavel depois).
type NomeDe = (token: string) => string;

export function novaEscala(iso: string, cad: Cadastro, nomeDe: NomeDe): Escala {
  // O motor trabalha com IDs; aqui convertemos para o nome formatado, pois
  // a folha e texto livre (editavel/imprimivel). nm() resolve ID -> nome.
  const nm = (id: string) => (id ? (id.startsWith("__FOLGA") ? "Folga" : nomeDe(id)) : "");
  const nmList = (ids: string[]) => (ids.length ? ids.map(nm) : []);

  // Excecao do CPU do dia (editada na linha do Mapa) tem prioridade sobre o rodizio.
  const ovrCpu = cad.cpuOverrides?.[iso];
  const cpuId = ovrCpu !== undefined ? ovrCpu : (rodizio(cad.cpu, 1, iso, cad.afastamentos, cad.refCpuISO)[0] || "");
  const cpuNome = nm(cpuId);
  const exp = expedientePadrao();
  // O oficial de CPU folga o expediente.
  exp.p1 = exp.p1.filter((x) => x.titular.trim() !== cpuNome.trim());
  exp.p3 = exp.p3.filter((x) => x.titular.trim() !== cpuNome.trim());

  const eq = equipeRotem(iso, cad.rotemEquipes, cad.refRotemISO);
  const r = cad.refRodizioISO;
  // O quadro A/B/C/D e a FONTE: a equipe do dia (ciclo 24/72) cobre cada funcao.
  const team = ["A", "B", "C", "D"][(((diasEntre(r, iso) % 4) + 4) % 4)];
  const q = cad.quadroEquipes || {};
  // Reducao judicial: pula o militar capado nos dias fora da cota do mes.
  const rj = cad.reducaoJudicial || {};
  const dp = cad.diasPermitidos || {};
  const teamDoDia = (d: string) => ["A", "B", "C", "D"][(((diasEntre(r, d) % 4) + 4) % 4)];
  // Conta só os dias da equipe em que o militar PODE entrar: o teto percentual
  // incide sobre os dias que sobram, não sobre o mês inteiro.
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
  // Pula quem está AFASTADO (férias/LP/etc.) no dia — o ausente sai da escala a
  // partir da data, deixando a vaga em branco para o escalante cobrir.
  const dqNome = (fk: string) => { const id = q[team]?.[fk] || ""; return id && !afastado(id, iso, cad.afastamentos) && !capadoHoje(id) ? nm(id) : ""; };
  // Titular + linhas extras (ex.: 2o patrulheiro) definidas no Mapa.
  const dqNomes = (fk: string) => {
    const out: string[] = [];
    const idsOut: string[] = [];
    const b = dqNome(fk); if (b) out.push(b);
    const bId = q[team]?.[fk] || ""; if (bId && b) idsOut.push(bId);
    const n = cad.linhasExtras?.[fk] || 0;
    for (let k = 2; k <= n + 1; k++) {
      const id = q[team]?.[`${fk}#${k}`] || "";
      if (id && !afastado(id, iso, cad.afastamentos) && !capadoHoje(id)) { out.push(nm(id)); idsOut.push(id); }
    }
    // turno fixo: soma quem tem essa funcao como extra fixo, no dia permitido dele
    for (const id of extrasDoDia(fk, iso, cad)) if (!idsOut.includes(id)) { out.push(nm(id)); idsOut.push(id); }
    return out;
  };

  return {
    data: iso,
    tipo: "normal",
    feriadoLabel: "FERIADO",
    apresentacao: "08H",
    servicoHoras: "24 HORAS",
    dataConfeccao: diaAnteriorISO(iso),
    expediente: exp,
    cpuDeDia: s(cpuNome),
    guardaPermanente: sList(dqNomes("guardaPermanente")),
    rpAdjunto: s(dqNome("rpAdjunto")),
    rpMotorista: s(dqNome("rpMotorista")),
    rpPatrulheiro: sList(dqNomes("rpPatrulheiro")),
    inteligencia: sList(dqNomes("inteligencia")),
    ftGraduado: s(dqNome("ftGraduado")),
    ftMotorista: s(dqNome("ftMotorista")),
    ftPatrulheiro: sList(dqNomes("ftPatrulheiro")),
    // Horario da ROTEM: vem pre-ajustado pelo dia da semana (seg-qui em dois
    // turnos, sex/sab a noite, domingo a tarde) e continua editavel na folha.
    rotemHorarios: horariosRotemDoDia(iso, cad),
    rotemMilitares: eq ? sList(nmList(eq.militares.filter((id) => !afastado(id, iso, cad.afastamentos)))) : [s(), s(), s()],
    extraOperacao: "",
    extraCmtOperacao: "",
    extraLocal: "",
    extraHorario: "",
    extraApresentacao: "",
    extraUniforme: "4\u00aaA (ARMADO E EQUIPADO)",
    extraReforco: [{ postoGrad: "", nome: "" }],
    joeId: "",
    joeRows: [],
    observacao: "",
  };
}

function s2(v: string): Slot {
  return { titular: v, permuta: null, status: null };
}

function refDoPool(key: PoolKey, cad: Cadastro): string {
  return key === "cpu" ? cad.refCpuISO : cad.refRodizioISO;
}
function proximoDoPool(key: PoolKey, dataISO: string, cad: Cadastro): string {
  // O CPU tem excecao por dia (cad.cpuOverrides), preenchida no "CPU de dia".
  // Aqui ela tem prioridade sobre o rodizio, para a previa e o cabecalho da
  // escala falarem a mesma coisa que a tela de CPU.
  if (key === "cpu") {
    const ovr = cad.cpuOverrides?.[dataISO];
    if (ovr !== undefined) return ovr; // ID | "__FOLGA__" | "" (vazio)
  }
  return rodizio(cad[key], 1, dataISO, cad.afastamentos, refDoPool(key, cad))[0] || "";
}

// Extrai o titular de cada funcao a partir da Escala JA MONTADA (mesma fonte da
// folha: quadro A/B/C/D + excecoes). Assim a previa mostra o que a folha mostra.
function tituloDaEscala(e: any, key: PoolKey): string {
  const one = (sl: any) => semTags(sl?.titular || "");
  const first = (arr: any) => semTags(arr?.[0]?.titular || "");
  switch (key) {
    case "cpu": return one(e?.cpuDeDia);
    case "guardaPermanente": return first(e?.guardaPermanente);
    case "rpAdjunto": return one(e?.rpAdjunto);
    case "rpMotorista": return one(e?.rpMotorista);
    case "rpPatrulheiro": return first(e?.rpPatrulheiro);
    case "inteligencia": return first(e?.inteligencia);
    case "ftGraduado": return one(e?.ftGraduado);
    case "ftMotorista": return one(e?.ftMotorista);
    case "ftPatrulheiro": return first(e?.ftPatrulheiro);
    default: return "";
  }
}

/* ============================== EDICAO EM LINHA (folha) ============================== */

// Remove tags HTML, devolvendo so o texto (para comparacoes e para o Mapa).
function semTags(html: string): string {
  if (!html) return "";
  if (html.indexOf("<") === -1) return html.trim();
  if (typeof document === "undefined") return html.replace(/<[^>]*>/g, "").trim();
  const d = document.createElement("div");
  d.innerHTML = html;
  return (d.textContent || "").trim();
}

// Campo editavel rico: guarda innerHTML (negrito/italico/cor sobrevivem e
// imprimem). A barra flutuante (BarraFormatacao) age sobre a selecao.
// rótulo limpo para mostrar nos botões da tela
function limparRotuloTela(t: string | null | undefined): string {
  return semTags(String(t ?? "")).replace(/\s*:+\s*$/, "").trim();
}

function Editable({
  value, onChange, placeholder, className,
}: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string;
}) {
  const ref = (el: HTMLSpanElement | null) => {
    if (el && el.innerHTML !== (value || "")) el.innerHTML = value || "";
  };
  return (
    <span
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-ph={placeholder || ""}
      onInput={(e) => onChange(e.currentTarget.innerHTML)}
      className={"editavel " + (className || "")}
    />
  );
}

// Leva o efetivo ate os SlotInline (autocomplete de permuta) sem prop-drilling.
const EfetivoCtx = createContext<Militar[]>([]);
// Redução judicial (idPmma -> %/mês) para avisar ao escalar manualmente.
// jmsNome: o JMS do dia pelo nome escrito na folha (marca "JMS" so na tela);
// baixarNome: liga a chave "Nao escalar — baixado do servico ativo".
type Restricoes = {
  pct: Record<string, number>; dias: Record<string, number[]>; data: string;
  vig?: Record<string, VigenciaTeto>;
  jmsNome?: (nome: string) => Afastamento | null;
  baixarNome?: (nome: string) => void;
  dispensado?: (nome: string) => boolean;   // dispensa do serviço aprovada para o dia
};
const ReducaoCtx = createContext<Restricoes>({ pct: {}, dias: {}, data: "" });

/* Quem de fato SERVE na vaga: com permuta ativa e preenchida é o substituto
   (o mesmo critério da limpeza de afastados); senão, o titular. */
function quemServe(sl: { titular?: string; permuta?: string | null } | null | undefined): string {
  if (!sl) return "";
  const p = sl.permuta ? semTags(String(sl.permuta)).trim() : "";
  return p || semTags(sl.titular || "").trim();
}

/* Marca "JMS" ao lado do nome — SO NA TELA (no-print): a escala impressa, o
   Word/PDF e a publicada saem normais. Clicar oferece "Nao escalar — baixado
   do servico ativo". */
function TagJms({ a, nome }: { a: Afastamento | null | undefined; nome: string }) {
  const restr = useContext(ReducaoCtx);
  if (!a) return null;
  return (
    <button type="button" className="jms-tag no-print"
      title={`${textoJms(a)}. Não sai na escala impressa. Clique se ele foi BAIXADO do serviço ativo (não escalar).`}
      onClick={() => restr.baixarNome?.(nome)}>JMS</button>
  );
}

/* Autocomplete do substituto da permuta: digita e sugere policiais do efetivo,
   guardando o NOME formatado. Na tela mostra input + sugestoes; na impressao,
   so o texto puro. */
function PermutaBusca({ value, onPick }: { value: string; onPick: (nome: string) => void }) {
  const efetivo = useContext(EfetivoCtx);
  const [q, setQ] = useState(value);
  const [aberto, setAberto] = useState(false);
  useEffect(() => { setQ(value); }, [value]);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return efetivo
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t))
      .slice(0, 8);
  }, [q, efetivo]);
  return (
    <span className="perm-busca">
      <span className="only-print">{value}</span>
      <span className="no-print perm-ed">
        <input
          value={q}
          placeholder="buscar substituto..."
          onChange={(ev) => { setQ(ev.target.value); setAberto(true); }}
          onFocus={() => setAberto(true)}
          onBlur={() => setTimeout(() => { setAberto(false); onPick(q.trim()); }, 150)}
          onKeyDown={(ev) => { if (ev.key === "Enter" && res[0]) { ev.preventDefault(); onPick(fmtMilitar(res[0])); setAberto(false); } }}
        />
        {aberto && q.trim() !== "" && (
          <div className="sel-mil-list perm-list">
            {res.length === 0 && <div className="sel-mil-vazio">nenhum</div>}
            {res.map((m) => (
              <button key={m.id} className="sel-mil-item" onMouseDown={(ev) => ev.preventDefault()} onClick={() => { onPick(fmtMilitar(m)); setAberto(false); }}>
                <span className="sel-mil-nome">{fmtMilitar(m)}</span>
                {m.matricula && <span className="sel-mil-mat">mat {m.matricula}</span>}
              </button>
            ))}
          </div>
        )}
      </span>
    </span>
  );
}

/* Aviso de restricao (teto no mes e/ou dia da semana) antes de escalar alguem.
   Vale tanto para as listas quanto para os campos de UM nome so (CMT, SUBCMT,
   CMT FT). Retorna false quando a auxiliar desiste no aviso. */
function confirmaRestricao(m: Militar, restr: Restricoes): boolean {
  const pct = tetoNoDia(restr.pct[m.id], restr.vig?.[m.id], restr.data);
  const dias = restr.dias[m.id];
  const avisos: string[] = [];
  if (!podeNoDia(dias, restr.data)) avisos.push(`só pode ser escalado ${rotuloDias(dias)}`);
  if (pct && pct > 0 && pct < 100) avisos.push(`tem REDUÇÃO de ${pct}% dos serviços no mês`);
  if (!avisos.length) return true;
  return window.confirm(`⚠️ ${fmtMilitar(m)} ${avisos.join(" e ")}.\n\nEscalar mesmo assim?`);
}

function SlotInline({ slot, onChange, semPermuta, efetivo }: { slot: Slot; onChange: (s: Slot) => void; semPermuta?: boolean; efetivo?: Militar[] }) {
  const restr = useContext(ReducaoCtx);
  const ativo = slot.permuta !== null;
  // Buscador do efetivo nos campos de UM nome so: escolher no buscador troca o
  // titular pelo nome ja formatado, sem precisar digitar.
  const escolher = (id: string) => {
    const m = efetivo?.find((x) => x.id === id);
    if (!m || !confirmaRestricao(m, restr)) return;
    onChange({ ...slot, titular: fmtMilitar(m) });
  };
  // JMS de quem SERVE na vaga: a marca (so na tela) vai ao lado desse nome
  const serve = quemServe(slot);
  const jms = serve ? restr.jmsNome?.(serve) ?? null : null;
  const jmsNoSubstituto = !!jms && serve !== semTags(slot.titular || "").trim();
  // dispensa aprovada: o nome fica, com o motivo ao lado (sai também na impressa)
  const disp = restr.dispensado ? marcaDaVaga(slot, restr.dispensado) : undefined;
  const marcaDisp = <span className="perm">{" "}({TEXTO_DISPENSA})</span>;
  return (
    <span className="slot">
      <Editable value={slot.titular} placeholder="..." onChange={(v) => onChange({ ...slot, titular: v })} />
      {!jmsNoSubstituto && <TagJms a={jms} nome={serve} />}
      {disp === "titular" && marcaDisp}
      {!semPermuta && (ativo ? (
        <span className="perm">
          {" "}(PERMUTA-{" "}
          {/* nome, ")" e × andam juntos: nome comprido desce inteiro, o ")" não cai sozinho */}
          <span className="perm-junto">
            <PermutaBusca value={slot.permuta ?? ""} onPick={(nome) => onChange({ ...slot, permuta: nome, status: "aprovada" })} />
            {jmsNoSubstituto && <TagJms a={jms} nome={serve} />}
            )
            <button className="no-print mini" title="remover permuta" onClick={() => onChange({ ...slot, permuta: null, status: null })}>×</button>
          </span>
          {disp === "permuta" && marcaDisp}
        </span>
      ) : (
        <button className="no-print mini add" title="adicionar permuta" onClick={() => onChange({ ...slot, permuta: "", status: "aprovada" })}>+ permuta</button>
      ))}
      {efetivo && efetivo.length > 0 && (
        <span className="no-print slotlist-busca slot-busca">
          <SeletorMilitar efetivo={efetivo} exclude={[]} onPick={escolher} placeholder="🔎 buscar militar..." />
        </span>
      )}
    </span>
  );
}

/* Resolve o titular (texto da folha) de volta para a ficha do efetivo, para
   podermos usar a data de promocao e o Numero/Barra na antiguidade. Casa por
   nome formatado exato e, se nao achar, pelo Numero/Barra que aparece no texto. */
function fichaDoTitular(titular: string, efetivo?: Militar[]): Militar | undefined {
  if (!efetivo?.length) return undefined;
  const t = semTags(titular || "").trim();
  if (!t) return undefined;
  const exato = efetivo.find((m) => fmtMilitar(m) === t);
  if (exato) return exato;
  const barra = (t.match(/\d+\s*\/\s*\d+/) || [])[0]?.replace(/\s/g, "");
  if (barra) return efetivo.find((m) => (m.numeroBarra || "").replace(/\s/g, "") === barra);
  return undefined;
}

/* Ordena a lista por ANTIGUIDADE (o mesmo criterio do "Efetivo por
   Antiguidade"): posto -> data de promocao -> Numero/Barra -> nome. Assim,
   entre dois do MESMO posto (ex.: dois cabos), o mais antigo sobe sozinho,
   independente da ordem em que foram digitados. Linhas em branco ficam no fim. */
function ordenaPorPatente(slots: Slot[], efetivo?: Militar[]): Slot[] {
  return slots
    .map((sl, i) => ({ sl, i }))
    .sort((a, b) => {
      const ta = semTags(a.sl.titular || "").trim();
      const tb = semTags(b.sl.titular || "").trim();
      if (!ta && !tb) return a.i - b.i;
      if (!ta) return 1;   // em branco por ultimo
      if (!tb) return -1;
      const fa = fichaDoTitular(ta, efetivo);
      const fb = fichaDoTitular(tb, efetivo);
      const c = compararAntiguidade(
        { postoGrad: fa?.postoGrad ?? ta, dataPromocao: fa?.dataPromocao, numeroBarra: fa?.numeroBarra ?? (ta.match(/\d+\s*\/\s*\d+/) || [])[0], nome: fa?.nome ?? ta },
        { postoGrad: fb?.postoGrad ?? tb, dataPromocao: fb?.dataPromocao, numeroBarra: fb?.numeroBarra ?? (tb.match(/\d+\s*\/\s*\d+/) || [])[0], nome: fb?.nome ?? tb },
      );
      return c !== 0 ? c : a.i - b.i; // estavel: empate total mantem a ordem
    })
    .map((x) => x.sl);
}

function SlotList({
  slots, onChange, center, centro, semPermuta, efetivo, ordenar,
}: { slots: Slot[]; onChange: (s: Slot[]) => void; center?: boolean; centro?: boolean; semPermuta?: boolean; efetivo?: Militar[]; ordenar?: boolean }) {
  const restr = useContext(ReducaoCtx);
  const upd = (i: number, ns: Slot) => { const a = slots.slice(); a[i] = ns; onChange(a); };
  const rm = (i: number) => onChange(slots.filter((_, j) => j !== i));
  const add = () => onChange([...slots, s()]);
  // Busca no efetivo: preenche a 1ª linha vazia ou adiciona uma nova ja com o
  // nome formatado — evita digitar tudo do zero. Quando "ordenar" (seções), o
  // recem-adicionado sobe para a posicao da patente (maior antiguidade no topo).
  const addMilitar = (id: string) => {
    const m = efetivo?.find((x) => x.id === id); if (!m) return;
    // Avisa quando o militar tem restrição — teto no mês e/ou dia da semana.
    if (!confirmaRestricao(m, restr)) return;
    const nome = fmtMilitar(m);
    const iVazia = slots.findIndex((sl) => !semTags(sl.titular || "").trim());
    let novo: Slot[];
    if (iVazia >= 0) { novo = slots.slice(); novo[iVazia] = { ...slots[iVazia], titular: nome }; }
    else novo = [...slots, { ...s(), titular: nome }];
    onChange(ordenar ? ordenaPorPatente(novo, efetivo) : novo);
  };
  return (
    <div className={centro ? "lista centro" : center ? "lista center" : "lista"}>
      {slots.map((sl, i) => (
        <div key={i} className="linha">
          <SlotInline slot={sl} onChange={(ns) => upd(i, ns)} semPermuta={semPermuta} />
          {slots.length > 1 && <button className="no-print mini" title="remover" onClick={() => rm(i)}>×</button>}
        </div>
      ))}
      {efetivo && efetivo.length > 0 && (
        <div className="no-print slotlist-busca">
          <SeletorMilitar efetivo={efetivo} exclude={[]} onPick={addMilitar} placeholder="🔎 buscar militar..." />
        </div>
      )}
      <button className="no-print mini add" onClick={add}>+ linha em branco</button>
    </div>
  );
}

/* Observação de UMA SEÇÃO da folha (Rádio Patrulha, Força Tática, ROTEM...).
   Sai numa linha fina logo abaixo do bloco a que se refere. Vazia, some da
   impressão e do Word/PDF — então não empurra a escala para a 2ª página; na
   tela fica esmaecida, convidando a auxiliar a escrever ali. */
function ObsSecao({ valor, onChange }: { valor?: string; onChange: (v: string) => void }) {
  const vazia = !semTags(valor || "").trim();
  return (
    <tr className={vazia ? "obs-sec-tr vazio-noprint" : "obs-sec-tr"}>
      <td className="obs-sec" colSpan={2}>
        <span className="obs-sec-lbl">OBS:</span>{" "}
        <Editable value={valor || ""} placeholder="observação desta seção (opcional)" onChange={onChange} />
      </td>
    </tr>
  );
}

function HorarioList({ horarios, onChange }: { horarios: string[]; onChange: (h: string[]) => void }) {
  const upd = (i: number, v: string) => { const a = horarios.slice(); a[i] = v; onChange(a); };
  const rm = (i: number) => onChange(horarios.filter((_, j) => j !== i));
  const add = () => onChange([...horarios, ""]);
  return (
    <div className="lista centro bold-italic">
      {horarios.map((h, i) => (
        <div key={i} className="linha">
          <Editable value={h} placeholder="00h às 00h" onChange={(v) => upd(i, v)} />
          {horarios.length > 1 && <button className="no-print mini" onClick={() => rm(i)}>×</button>}
        </div>
      ))}
      <button className="no-print mini add" onClick={add}>+ horário</button>
    </div>
  );
}

function BrasaoSlot({
  src, alt, onPick, w, h,
}: { src: string; alt: string; onPick: () => void; w: number; h: number }) {
  return (
    <div className="brasao" style={{ width: w, height: h }} onClick={onPick} title="Clique para enviar imagem">
      {src ? <img src={src} alt={alt} /> : <span className="brasao-ph no-print">{alt}</span>}
    </div>
  );
}

/* Ordena o REFORÇO por ANTIGUIDADE (posto -> data de promoção -> barra -> nome),
   o mesmo critério da escala diária. Resolve a ficha do efetivo pela barra do
   POST/GRAD (ex.: "2º Sgt PM nº 312/10") ou pelo nome. Linhas vazias vão ao fim. */
function ordenaReforco(linhas: ReforcoLinha[], efetivo: Militar[]): ReforcoLinha[] {
  const barraDe = (s: string) => (s.match(/\d+\s*\/\s*\d+/) || [])[0]?.replace(/\s/g, "") || "";
  const fichaDe = (l: ReforcoLinha): Militar | undefined => {
    const b = barraDe(l.postoGrad);
    if (b) { const m = efetivo.find((x) => (x.numeroBarra || "").replace(/\s/g, "") === b); if (m) return m; }
    const n = (l.nome || "").trim().toLowerCase();
    return n ? efetivo.find((x) => (x.nomeGuerra || "").toLowerCase() === n || (x.nome || "").toLowerCase() === n) : undefined;
  };
  return linhas
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      const va = !a.l.postoGrad.trim() && !a.l.nome.trim();
      const vb = !b.l.postoGrad.trim() && !b.l.nome.trim();
      if (va && vb) return a.i - b.i;
      if (va) return 1; if (vb) return -1;
      const fa = fichaDe(a.l), fb = fichaDe(b.l);
      const c = compararAntiguidade(
        { postoGrad: fa?.postoGrad ?? a.l.postoGrad, dataPromocao: fa?.dataPromocao, numeroBarra: fa?.numeroBarra ?? barraDe(a.l.postoGrad), nome: fa?.nome ?? a.l.nome },
        { postoGrad: fb?.postoGrad ?? b.l.postoGrad, dataPromocao: fb?.dataPromocao, numeroBarra: fb?.numeroBarra ?? barraDe(b.l.postoGrad), nome: fb?.nome ?? b.l.nome },
      );
      return c !== 0 ? c : a.i - b.i;
    })
    .map((x) => x.l);
}

/* Tabela REFORÇO SEDE da escala extraordinaria (print 3): ORD | POST/GRAD | NOME.
   Celulas editaveis; busca no efetivo preenche uma linha automaticamente. */
function ReforcoTabela({
  linhas, onChange, efetivo,
}: {
  linhas: ReforcoLinha[];
  onChange: (l: ReforcoLinha[]) => void;
  efetivo: Militar[];
}) {
  const upd = (i: number, patch: Partial<ReforcoLinha>) =>
    onChange(linhas.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const rm = (i: number) => onChange(linhas.filter((_, j) => j !== i));
  const add = () => onChange([...linhas, { postoGrad: "", nome: "" }]);
  const addMilitar = (id: string) => {
    const m = efetivo.find((x) => x.id === id);
    if (!m) return;
    const p = fmtMilitarPartes(m);
    const iVazia = linhas.findIndex((l) => !l.postoGrad.trim() && !l.nome.trim());
    const novo = iVazia >= 0 ? linhas.map((l, j) => (j === iVazia ? p : l)) : [...linhas, p];
    onChange(ordenaReforco(novo, efetivo)); // sobe o mais antigo sozinho
  };

  return (
    <div className="reforco">
      <div className="reforco-add no-print">
        <SeletorMilitar efetivo={efetivo} exclude={[]} onPick={addMilitar} placeholder="Buscar militar para adicionar ao reforço..." />
      </div>
      <table className="tbl reforco-tbl"><tbody>
        <tr><td className="hd" colSpan={3}>REFORÇO SEDE</td></tr>
        <tr>
          <td className="lbl reforco-ord">ORD</td>
          <td className="lbl">POST/GRAD</td>
          <td className="lbl">NOME</td>
        </tr>
        {linhas.map((l, i) => (
          <tr key={i}>
            <td className="reforco-ord">{String(i + 1).padStart(2, "0")}</td>
            <td className="val-c"><Editable value={l.postoGrad} placeholder="posto/grad" onChange={(v) => upd(i, { postoGrad: v })} /></td>
            <td className="val-c reforco-nome-cell">
              <Editable value={l.nome} placeholder="nome" onChange={(v) => upd(i, { nome: v })} />
              {linhas.length > 1 && <button className="no-print mini" title="remover" onClick={() => rm(i)}>×</button>}
            </td>
          </tr>
        ))}
      </tbody></table>
      <button className="no-print mini add" onClick={add}>+ adicionar linha</button>
    </div>
  );
}

/* As funcoes que se repetem na escala extraordinaria. Digitar "Patrulheiro"
   dez vezes numa operacao com dez patrulheiros e trabalho a toa — e ainda
   sai "patrulheiro", "Patrulheiro " e "PATRULHEIRO" no mesmo documento. */
const FUNCOES_JOE = ["CMT", "Aux. do CMT", "Patrulheiro", "Motorista"] as const;

/* Funcao de cada linha enquanto ninguem escolheu outra: o 1º e o CMT, o 2º o
   Aux. do CMT, o ultimo o Motorista e os do meio Patrulheiros. Fica VAZIA na
   gravacao e e calculada na hora — assim, ao incluir ou tirar alguem, o
   ultimo continua sendo o motorista. O que foi escolhido a mao fica fixo. */
function funcaoPadraoJoe(i: number, n: number): string {
  if (i === 0) return "CMT";
  if (i === 1) return "Aux. do CMT";
  if (i === n - 1) return "Motorista";
  return "Patrulheiro";
}

/* CMT DA OPERACAO tirado do 1º policial da tabela: "1º TEN QOEM SILAS",
   "3º SGT PM CARLOS". Sem ficha no efetivo (externo), vai o nome da linha. */
function cmtDaOperacao(r: JoeEscalaLinha | undefined, efMap: Record<string, Militar>): string {
  if (!r) return "";
  const m = efMap[semTags(r.id || "")];
  if (!m) return semTags(r.nome || "").toUpperCase();
  let posto = abreviaPosto(m.postoGrad || "");
  const quadro = (m.quadro || "").trim().toUpperCase();
  if (quadro && ehOficialAbbr(posto)) posto = posto.replace(/\bPM\b/, quadro);
  return [posto, (m.nomeGuerra || m.nome || "").trim()].filter(Boolean).join(" ").toUpperCase();
}

/* A escala da JOE como sai no papel: funcoes vazias com a do lugar, LOCAL DE
   EMPREGO vazio com o LOCAL DO EVENTO, CMT da operacao vazio com o 1º da
   tabela e APRESENTACAO vazia com a que foi preenchida no JOE. E esta que vai
   para a tela, a impressao, o Word/PDF e a publicacao; a gravada continua com
   os campos vazios. */
function comPadroesJoe(e: Escala, efMap: Record<string, Militar>, joe?: JoeLite): Escala {
  if (e.tipo !== "joe") return e;
  const rows = e.joeRows || [];
  const cmtAuto = e.extraCmtManual !== true && !semTags(e.extraCmtOperacao || "");
  return {
    ...e,
    joeRows: rows.map((r, i) => ({
      ...r,
      funcao: semTags(r.funcao || "") ? r.funcao : funcaoPadraoJoe(i, rows.length),
      local: semTags(r.local || "") ? r.local : (e.extraLocal || ""),
    })),
    extraCmtOperacao: cmtAuto ? cmtDaOperacao(rows[0], efMap) : e.extraCmtOperacao,
    extraApresentacao: semTags(e.extraApresentacao || "") ? e.extraApresentacao : (joe?.apresentacao || ""),
  };
}

function FuncaoJoe({ valor, padrao, onChange }: { valor: string; padrao: string; onChange: (v: string) => void }) {
  // vazio = a funcao do lugar (padrao); o seletor ja mostra ela escolhida
  const limpo = semTags(valor || "") || padrao;
  const daLista = (FUNCOES_JOE as readonly string[]).includes(limpo);
  /* Valor que nao esta na lista (escrito antes, ou uma funcao fora do comum)
     NAO pode se perder: vira uma opcao propria dentro do seletor. */
  const [digitando, setDigitando] = useState(false);

  if (digitando) {
    return (
      <>
        <Editable value={valor} placeholder="função" onChange={onChange} />
        <button className="no-print mini" title="voltar para a lista" onClick={() => setDigitando(false)}>▾</button>
      </>
    );
  }
  return (
    <select
      className="joe-func-sel"
      value={daLista ? limpo : (limpo ? "__ATUAL__" : "")}
      onChange={(e) => {
        if (e.target.value === "__DIGITAR__") { setDigitando(true); return; }
        if (e.target.value === "__ATUAL__") return;
        onChange(e.target.value);
      }}
    >
      {!limpo && <option value="">função…</option>}
      {FUNCOES_JOE.map((f) => <option key={f} value={f}>{f}</option>)}
      {!daLista && limpo && <option value="__ATUAL__">{limpo}</option>}
      <option value="__DIGITAR__">outra (digitar)…</option>
    </select>
  );
}

/* Tabela paisagem da escala da JOE/RENE (print 4):
   Nº | NOME COMPLETO | ID | CPF | LOCAL DE EMPREGO | HORÁRIO DA JORNADA | FUNÇÃO. */
function JoeEscalaTabela({ rows, localEvento, onChange }: { rows: JoeEscalaLinha[]; localEvento: string; onChange: (r: JoeEscalaLinha[]) => void }) {
  const upd = (i: number, patch: Partial<JoeEscalaLinha>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const rm = (i: number) => onChange(rows.filter((_, j) => j !== i));
  /* A linha nova nasce com LOCAL e HORARIO da linha de cima. Numa operacao
     eles se repetem quase sempre (mesmo local, mesma jornada) — o que muda de
     verdade e nome, ID e CPF. A FUNCAO nasce vazia: vira o Motorista (ultimo
     da tabela), e quem era o ultimo passa a Patrulheiro. */
  const add = () => {
    const ultima = rows[rows.length - 1];
    onChange([...rows, {
      nome: "", id: "", cpf: "",
      local: ultima?.local || "",
      horario: ultima?.horario || "",
      funcao: "",
    }]);
  };
  return (
    <div className="joe-esc">
      <table className="tbl joe-esc-tbl"><tbody>
        <tr>
          <td className="lbl joe-c-ord">Nº</td>
          <td className="lbl">NOME COMPLETO</td>
          <td className="lbl joe-c-id">ID</td>
          <td className="lbl joe-c-cpf">CPF</td>
          <td className="lbl">LOCAL DE EMPREGO</td>
          <td className="lbl">HORÁRIO DA JORNADA</td>
          <td className="lbl">FUNÇÃO DESEMPENHADA</td>
        </tr>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className="joe-c-ord">{String(i + 1).padStart(2, "0")}</td>
            <td className="val-c"><Editable value={r.nome} placeholder="nome completo" onChange={(v) => upd(i, { nome: v })} /></td>
            <td className="val-c"><Editable value={r.id} placeholder="ID" onChange={(v) => upd(i, { id: v })} /></td>
            <td className="val-c"><Editable value={r.cpf} placeholder="CPF" onChange={(v) => upd(i, { cpf: v })} /></td>
            {/* vazio = o LOCAL DO EVENTO, que aparece aqui sozinho */}
            <td className="val-c"><Editable value={semTags(r.local || "") ? r.local : localEvento} placeholder="local" onChange={(v) => upd(i, { local: v })} /></td>
            <td className="val-c"><Editable value={r.horario} placeholder="horário" onChange={(v) => upd(i, { horario: v })} /></td>
            <td className="val-c joe-func-cell">
              <FuncaoJoe valor={r.funcao} padrao={funcaoPadraoJoe(i, rows.length)} onChange={(v) => upd(i, { funcao: v })} />
              {rows.length > 0 && <button className="no-print mini" title="remover" onClick={() => rm(i)}>×</button>}
            </td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr><td colSpan={7} className="joe-esc-vazio">Selecione uma JOE acima para montar a escala.</td></tr>
        )}
      </tbody></table>
      <button className="no-print mini add" onClick={add}>+ adicionar linha</button>
    </div>
  );
}

/* ============================== CONFIGURACAO (nova UX) ============================== */

function BadgeAfast({ a }: { a: Afastamento }) {
  return (
    <span className="chip-af" title={`${a.rotulo || LABEL_AF[a.tipo]} de ${brCurto(a.inicio)} a ${brCurto(a.fim)}`}>
      {a.sigla || LABEL_AF[a.tipo]} até {brCurto(a.fim)}
    </span>
  );
}

// JMS nao risca: o militar esta pronto e entra no rodizio — so leva a marca.
function BadgeJms({ a }: { a: Afastamento }) {
  return <span className="chip-jms" title={textoJms(a)}>JMS · pronto</span>;
}

/* Busca no efetivo real (Prisma) e devolve o ID PMMA escolhido.
   E o que substitui a digitacao: o usuario so seleciona. */
/* =========================================================================
   PERMUTAS DO FORMULÁRIO (planilha do Google) NA ESCALA DO DIA
   O que os policiais pedem no formulário chega aqui esperando aprovação.
   Aprovar lança o substituto na vaga do titular, igual ao "+ permuta" —
   depois dá para editar ou excluir na folha, como sempre. Recusar só tira
   da fila. Cada lado (dia da permuta / dia do retorno) é decidido no dia dele.
   ========================================================================= */
const CAMPOS_SLOT_PERMUTA = [
  "cpuDeDia", "rpAdjunto", "rpMotorista", "rpPatrulheiro", "ftGraduado", "ftMotorista",
  "ftPatrulheiro", "guardaPermanente", "inteligencia", "rotemMilitares",
] as const;

type ItemPF = { p: PermutaFormulario; lado: "permuta" | "retorno"; titularId: string; substitutoId: string; estado: string };

function acharVagaDoTitular(dia: Escala, titularId: string, idDe: (n: string) => string): { campo: string; i: number; slot: Slot } | null {
  if (!titularId) return null;
  for (const campo of CAMPOS_SLOT_PERMUTA) {
    const arr = asSlots((dia as any)[campo]);
    for (let i = 0; i < arr.length; i++) {
      const t = semTags(arr[i]?.titular || "").trim();
      if (t && idDe(t) === titularId) return { campo, i, slot: arr[i] };
    }
  }
  return null;
}

const proximoISO = (iso: string, passo: 1 | -1): string => {
  const d = parseISO(iso); d.setDate(d.getDate() + passo); return toISO(d);
};

function PermutasFormularioPainel({ data, e, editE, efetivo, efMap, idDe, setData, escalas, cad, dispensar, tirarPermuta, pronta }: {
  data: string;
  e: Escala;
  editE: (fn: (d: Escala) => void) => void;
  efetivo: Militar[];
  efMap: Record<string, Militar>;
  idDe: (n: string) => string;
  setData: (d: string) => void;
  escalas: Record<string, Escala>;
  cad: Cadastro;                                            // já com férias/licenças do plano
  dispensar: (militar: string, dia: string, ligar: boolean) => void;
  tirarPermuta: (dia: string, titularId: string, substitutoId: string) => void;
  pronta: boolean;                                          // escala, equipes e efetivo já carregados
}) {
  const [lista, setLista] = useState<PermutaFormulario[]>([]);
  const [lados, setLados] = useState<LadoFuturo[]>([]);        // pendentes e aprovados, de hoje em diante
  const [visivel, setVisivel] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [verDecididas, setVerDecididas] = useState(false);
  const [trocando, setTrocando] = useState(""); // "<id da permuta>:<papel>" com o ✎ aberto
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const r = await fetch(`/api/permutas/formulario?data=${data}`, { cache: "no-store" });
      if (n !== pedido.current) return;
      if (!r.ok) { setVisivel(false); return; }
      const j = await r.json();
      if (n !== pedido.current) return;
      setLista(Array.isArray(j.permutas) ? j.permutas : []);
      setLados(Array.isArray(j.lados) ? j.lados : []);
      setVisivel(true);
    } catch { /* sem rede: tenta de novo no próximo ciclo */ }
  }, [data]);

  useEffect(() => {
    setLista([]);
    carregar();
    const t = setInterval(carregar, 60_000);
    return () => clearInterval(t);
  }, [carregar]);

  const nomeDe = (id: string, texto: string) => (id && efMap[id] ? fmtMilitar(efMap[id]) : texto);

  const itens: ItemPF[] = [];
  for (const p of lista) {
    if (p.dataPermuta === data && p.ladoPermuta)
      itens.push({ p, lado: "permuta", titularId: p.solicitanteId, substitutoId: p.solicitadoId, estado: p.ladoPermuta.estado });
    if (p.dataRetorno === data && p.ladoRetorno)
      itens.push({ p, lado: "retorno", titularId: p.solicitadoId, substitutoId: p.solicitanteId, estado: p.ladoRetorno.estado });
  }
  const pendentes = itens.filter((x) => x.estado === "pendente");
  const decididas = itens.filter((x) => x.estado === "aprovada" || x.estado === "recusada" || x.estado === "cancelada");
  // dispensa aprovada: o nome fica sempre à vista, com o motivo
  const dispensados = decididas.filter((x) => x.estado === "aprovada" && ehDispensa(x.p));
  const retornoSumiu = decididas.filter((x) => x.estado === "aprovada" && x.lado === "retorno" && (x.p.avisos ?? []).some((a) => a.startsWith(AVISO_RETORNO)));
  const outrosDias = (() => {
    const n = new Map<string, number>();
    for (const l of lados) if (l.estado === "pendente" && l.data !== data) n.set(l.data, (n.get(l.data) ?? 0) + 1);
    return Array.from(n, ([d, q]) => ({ data: d, n: q })).sort((a, b) => a.data.localeCompare(b.data));
  })();

  const serveNoDia = (dia: any, id: string): boolean =>
    CAMPOS_SLOT_PERMUTA.some((c) => asSlots(dia?.[c]).some((sl) => { const n = quemServe(sl); return !!n && idDe(n) === id; }));

  /* APROVADA, MAS FORA DA FOLHA: "Gerar escala", o × da vaga ou outra tela
     podem ter tirado a permuta da folha depois de aprovada. */
  const foraDaFolha = (l: LadoFuturo): boolean => {
    if (l.estado !== "aprovada" || l.semAviso || !l.titularId || !efMap[l.titularId]) return false;
    const dia = l.data === data ? e : escalas[l.data];
    if (l.dispensa) return !!dia && serveNoDia(dia, l.titularId) && !dispensadoNoDia(l.titularId, l.data, cad.afastamentos);
    if (!l.substitutoId) return false;
    return !dia || !serveNoDia(dia, l.substitutoId);
  };
  const carregou = pronta && Object.keys(escalas).length > 0;
  const fora = carregou ? lados.filter(foraDaFolha) : [];
  const foraAqui = fora.filter((l) => l.data === data);
  const foraOutros = Array.from(new Set(fora.filter((l) => l.data !== data).map((l) => l.data))).sort();

  /* A DATA MUDOU NA PLANILHA depois de aprovada: a permuta ainda está na folha do dia antigo? */
  const naFolha = (dia: string, titularId: string, substitutoId: string, dispensa: boolean): boolean => {
    if (dispensa) return (cad.afastamentos || []).some((a) => a.militar === titularId && a.origem === ORIGEM_DISPENSA && a.inicio === dia);
    const v = titularId && substitutoId ? acharVagaDoTitular(dia === data ? e : escalas[dia] ?? ({} as Escala), titularId, idDe) : null;
    return !!v && idDe(semTags(v.slot.permuta || "").trim()) === substitutoId;
  };
  /* O SUBSTITUTO ENTROU DE FÉRIAS/LICENÇA depois de a permuta ser aprovada: o nome
     dele continua na vaga, porque quem está com permuta não é tirado sozinho. */
  const afastados = carregou ? lados.filter((l) => l.estado === "aprovada" && !l.dispensa && !l.cienteAfast
    && !!efMap[l.substitutoId] && afastado(l.substitutoId, l.data, cad.afastamentos) && !foraDaFolha(l)) : [];
  const afastadosAqui = afastados.filter((l) => l.data === data);
  const afastadosOutros = Array.from(new Set(afastados.filter((l) => l.data !== data).map((l) => l.data))).sort();
  const textoAfast = (id: string, dia: string): string => {
    if (dispensadoNoDia(id, dia, cad.afastamentos)) return `está com DISPENSA DO SERVIÇO em ${brCurto(dia)}`;
    const af = afastamentoDe(id, dia, cad.afastamentos);
    return af ? `está AFASTADO em ${brCurto(dia)} (${af.rotulo || TIPOS_AFASTAMENTO.find((t) => t.v === af.tipo)?.t || "afastamento"}${af.fim < "2099" ? `, até ${brCurto(af.fim)}` : ""})` : "";
  };

  const mudaram = carregou ? lados.filter((l) => l.estado === "mudou" && naFolha(l.data, l.titularId, l.substitutoId, l.dispensa)) : [];
  const mudaramAqui = mudaram.filter((l) => l.data === data);
  const mudaramOutros = Array.from(new Set(mudaram.filter((l) => l.data !== data).map((l) => l.data))).sort();
  const antesDe = (x: ItemPF) => (x.lado === "permuta" ? x.p.ladoPermuta : x.p.ladoRetorno)?.antes;

  if (!visivel || (itens.length === 0 && outrosDias.length === 0 && fora.length === 0 && mudaram.length === 0 && afastados.length === 0)) return null;

  /* PEDIDO REPETIDO: mesmo dia, mesmo titular e mesmo substituto. */
  const outraData = (x: ItemPF) => (x.lado === "permuta" ? x.p.dataRetorno : x.p.dataPermuta);
  const repetidosDe = (x: ItemPF): ItemPF[] => !x.titularId || (!x.substitutoId && !ehDispensa(x.p)) ? [] : itens.filter((y) =>
    y.p.id !== x.p.id && y.titularId === x.titularId && y.substitutoId === x.substitutoId
    && ehDispensa(y.p) === ehDispensa(x.p) && (y.estado === "pendente" || y.estado === "aprovada"));
  const mesmoRetorno = (x: ItemPF, y: ItemPF) => !outraData(x) || !outraData(y) || outraData(x) === outraData(y);
  /* Dos iguais, fica o aprovado; senão, o que tem mais prova (assinaturas, PDF lido) e o mais novo. */
  const melhorDe = (grupo: ItemPF[]): ItemPF => {
    const nota = (y: ItemPF) => (y.estado === "aprovada" ? 100 : 0) + (y.p.pdfLeitura?.assinaturas?.length ?? 0) * 10
      + (y.p.pdfLeitura?.estado === "lido" ? 5 : 0) + (outraData(y) ? 2 : 0);
    return grupo.slice().sort((a, b) => nota(b) - nota(a) || b.p.recebidoEm.localeCompare(a.p.recebidoEm))[0];
  };

  /* A outra metade da troca (ida ou volta) foi recusada ou cancelada? */
  const outroLadoCaiu = (x: ItemPF): string => {
    const o = x.lado === "permuta" ? x.p.ladoRetorno : x.p.ladoPermuta;
    return o?.estado === "recusada" || o?.estado === "cancelada"
      ? `${x.lado === "permuta" ? "O RETORNO" : "A PERMUTA"} de ${brCurto(outraData(x))} foi ${o.estado.toUpperCase()}${x.lado === "permuta" ? "" : ": este retorno ficou sem a ida"}` : "";
  };

  /* Quem precisava assinar assinou? */
  const assinaturasDe = (p: PermutaFormulario) => {
    const de = (id: string) => (efMap[id] ? [{ nome: efMap[id].nome || "", exibir: fmtMilitar(efMap[id]) }] : []);
    const precisam = ehDispensa(p) ? de(p.solicitanteId) : [...de(p.solicitanteId), ...de(p.solicitadoId)];
    return !ehDispensa(p) && precisam.length < 2 ? null : situacaoAssinaturas(p, precisam);
  };

  /* O que o escalante precisa saber ANTES de aprovar este substituto. */
  const alertasDoSubstituto = (x: ItemPF): string[] => {
    const id = x.substitutoId;
    if (!id || !efMap[id]) return [];
    const out: string[] = [];
    const af = textoAfast(id, data);
    if (af) out.push(af);
    // dias seguidos: o que já está na escala/quadro + os pedidos ainda não decididos
    const antes = antesDe(x);
    const noDia = (iso: string): "" | "sim" | "pedido" => {
      if (iso === antes?.data && naFolha(iso, x.titularId, id, false)) return ""; // esta mesma permuta, na data antiga
      if (Object.values(assignDia(iso, cad as any, escalas, idDe)).some((ids) => ids.includes(id)) && !afastado(id, iso, cad.afastamentos)) return "sim";
      return lados.some((l) => l.estado !== "mudou" && l.data === iso && l.substitutoId === id && !l.dispensa) ? "pedido" : "";
    };
    const seguidos: string[] = [];
    for (const passo of [-1, 1] as const) {
      let iso = proximoISO(data, passo);
      for (let i = 0; i < 6; i++) {
        const v = noDia(iso);
        if (!v) break;
        const txt = brCurto(iso).slice(0, 5) + (v === "pedido" ? " (pedido)" : "");
        if (passo === -1) seguidos.unshift(txt); else seguidos.push(txt);
        iso = proximoISO(iso, passo);
      }
      if (passo === -1) seguidos.push(brCurto(data).slice(0, 5));
    }
    if (seguidos.length > 2) out.push(`ficaria com ${seguidos.length} serviços em DIAS SEGUIDOS: ${seguidos.join(", ")}`);
    return out;
  };

  const patch = async (corpo: any): Promise<boolean> => {
    try {
      const r = await fetch("/api/permutas/formulario", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      if (!r.ok) throw new Error();
      return true;
    } catch {
      avisar("Não foi possível gravar a decisão. Tente de novo.");
      return false;
    }
  };

  /* Põe o substituto na vaga do titular. false = o escalante desistiu. */
  const lancar = async (titularId: string, substitutoId: string, seNaoTemVaga: string): Promise<boolean> => {
    const vaga = acharVagaDoTitular(e, titularId, idDe);
    const nomeSub = nomeDe(substitutoId, "");
    if (!vaga) return confirmar(`${nomeDe(titularId, "O titular")} não está escalado em ${brCurto(data)}.\n\n${seNaoTemVaga}`);
    const atual = semTags(vaga.slot.permuta || "").trim();
    if (atual && idDe(atual) === substitutoId) return true;
    if (atual && !await confirmar(`A vaga de ${nomeDe(titularId, "")} já tem permuta (${atual}).\n\nTrocar por ${nomeSub}?`)) return false;
    editE((d) => {
      const v = acharVagaDoTitular(d, titularId, idDe);
      if (v) { v.slot.permuta = nomeSub; v.slot.status = "aprovada"; }
    });
    return true;
  };

  const juntar = async (x: ItemPF, perguntar = true) => {
    const reps = repetidosDe(x);
    if (!reps.length) return;
    const iguais = reps.every((y) => mesmoRetorno(x, y));
    const aprovado = reps.find((y) => y.estado === "aprovada");
    // com retornos diferentes, quem escolhe é o escalante: fica o do botão que ele tocou
    const fica = aprovado ?? (iguais ? melhorDe([x, ...reps]) : x);
    const dataFica = outraData(fica);
    if (perguntar && !iguais && !await confirmar(
      `Os pedidos são iguais em ${brCurto(data)}, mas a outra data é diferente:\n\n${[x, ...reps].map((y) => `• ${outraData(y) ? brCurto(outraData(y)) : "sem retorno"}${y.p.id === fica.p.id ? "  ← fica este" : ""}`).join("\n")}\n\nFicar só com o de ${dataFica ? brCurto(dataFica) : "sem retorno"}?`)) return;
    if (await patch({ id: fica.p.id, acao: "juntar" })) {
      await carregar();
      if (perguntar) avisar("Pedidos juntados em um só.", "sucesso");
    }
  };

  const aprovar = async (x: ItemPF) => {
    const reps = repetidosDe(x);
    if (reps.some((y) => y.estado === "aprovada")) {
      avisar("Já existe um pedido igual a este, aprovado. Use o botão “Juntar” para tirar o repetido da fila.");
      return;
    }
    const antes = antesDe(x);
    const ass = assinaturasDe(x.p);
    const alertas = ass?.nivel === "alerta" ? [ass.texto] : [];
    if (ehDispensa(x.p)) {
      if (!x.titularId) { avisar("Identifique primeiro o policial dispensado."); return; }
      if (!await confirmar(`Aprovar a DISPENSA de ${nomeDe(x.titularId, "")} em ${brCurto(data)}?\n\nO nome continua na escala, com “(${TEXTO_DISPENSA})” ao lado.${alertas.length ? `\n\n⚠️ ${alertas[0]}` : ""}`)) return;
      dispensar(x.titularId, data, true);
    } else {
      if (!efMap[x.substitutoId] || !x.titularId) { avisar("Identifique primeiro o solicitante e o solicitado."); return; }
      const sub = nomeDe(x.substitutoId, "");
      alertas.push(...alertasDoSubstituto(x).map((t) => `${sub} ${t}`));
      if (jaServeNoDia(x.substitutoId)) {
        const v = acharVagaDoTitular(e, x.titularId, idDe);
        if (idDe(semTags(v?.slot.permuta || "").trim()) !== x.substitutoId) alertas.push(`${sub} já está escalado em ${brCurto(data)}`);
      }
      if (outroLadoCaiu(x)) alertas.unshift(outroLadoCaiu(x));
      if (alertas.length && !await confirmar(`⚠️ Antes de aprovar:\n\n${alertas.map((t) => "• " + t).join("\n")}\n\nAprovar mesmo assim?`)) return;
      if (!await lancar(x.titularId, x.substitutoId, "Aprovar assim mesmo? A permuta NÃO entra sozinha na folha — lance à mão na vaga certa.")) return;
    }
    setOcupado(x.p.id + x.lado);
    if (await patch({ id: x.p.id, acao: "decidir", lado: x.lado, estado: "aprovada", cienteAfast: !!textoAfast(x.substitutoId, data) })) {
      // a data mudou: sai do dia antigo só depois que a aprovação nova foi gravada
      if (antes && naFolha(antes.data, x.titularId, x.substitutoId, ehDispensa(x.p))) {
        if (ehDispensa(x.p)) dispensar(x.titularId, antes.data, false);
        else tirarPermuta(antes.data, x.titularId, x.substitutoId);
        avisar(`Data trocada: saiu de ${brCurto(antes.data)} e entrou em ${brCurto(data)}. Se a escala de ${brCurto(antes.data)} já foi publicada, publique de novo.`, "sucesso");
      }
      // o repetido idêntico sai da fila junto
      if (reps.length && reps.every((y) => mesmoRetorno(x, y))) await patch({ id: x.p.id, acao: "juntar" });
      await carregar();
    }
    setOcupado("");
  };

  const relancar = async (l: LadoFuturo) => {
    if (l.dispensa) { dispensar(l.titularId, l.data, true); return; }
    await lancar(l.titularId, l.substitutoId, "Não há vaga dele para lançar. Lance à mão na vaga certa, ou cancele a permuta.").catch(() => false);
  };
  const cancelar = async (l: LadoFuturo) => {
    if (!await confirmar(`Cancelar a ${l.dispensa ? "dispensa" : "permuta"} de ${nomeDe(l.titularId, "")} em ${brCurto(l.data)}?\n\nOs policiais são avisados no sino.`, { perigo: true, rotuloOk: "Cancelar a permuta" })) return;
    if (!await patch({ id: l.id, acao: "decidir", lado: l.lado, estado: "cancelada" })) return;
    if (l.dispensa) dispensar(l.titularId, l.data, false); else tirarPermuta(l.data, l.titularId, l.substitutoId);
    await carregar();
  };
  const naoAvisar = async (l: LadoFuturo) => {
    if (await patch({ id: l.id, acao: l.estado === "mudou" ? "esquecer-data-antiga" : "ignorar-folha", lado: l.lado })) await carregar();
  };
  const cienteAfastado = async (l: LadoFuturo) => {
    if (await patch({ id: l.id, acao: "ciente-afastado", lado: l.lado })) await carregar();
  };
  const manterRetorno = async (p: PermutaFormulario) => {
    if (await patch({ id: p.id, acao: "manter-retorno" })) await carregar();
  };
  const tirarDaqui = (l: LadoFuturo) => {
    if (l.dispensa) dispensar(l.titularId, l.data, false); else tirarPermuta(l.data, l.titularId, l.substitutoId);
  };

  const decidir = async (x: ItemPF, estado: "recusada" | "pendente") => {
    const antes = antesDe(x);
    if (estado === "recusada" && !await confirmar(antes && naFolha(antes.data, x.titularId, x.substitutoId, ehDispensa(x.p))
      ? `Recusar a data nova (${brCurto(data)})?\n\nA que já estava aprovada continua na folha de ${brCurto(antes.data)}.`
      : repetidosDe(x).length ? "Recusar esta permuta?\n\nExiste outro pedido igual. Se for só repetido, use “Juntar”: recusar avisa os policiais que foi RECUSADA."
      : "Recusar esta permuta? Ela sai da fila e não entra na escala.")) return;
    // recusou a ida: o retorno ainda pendente quase sempre cai junto
    const volta = x.lado === "permuta" && x.p.ladoRetorno?.estado === "pendente" ? x.p.dataRetorno : "";
    const recusarVolta = estado === "recusada" && !!volta && !antes
      && await confirmar(`Recusar também o RETORNO, dia ${brCurto(volta)}?\n\nSem a permuta de ${brCurto(data)}, o retorno perde o sentido.`, { rotuloOk: "Recusar os dois", rotuloCancelar: "Só este dia" });
    setOcupado(x.p.id + x.lado);
    if (recusarVolta) await patch({ id: x.p.id, acao: "decidir", lado: "retorno", estado: "recusada" });
    if (await patch({ id: x.p.id, acao: "decidir", lado: x.lado, estado })) {
      const disp = ehDispensa(x.p);
      if (disp && estado === "pendente" && x.estado === "aprovada") dispensar(x.titularId, data, false);
      await carregar();
      if (disp && estado === "pendente") avisar("Voltou para pendente. A marca de dispensa saiu do nome dele na folha.", "info");
      else if (estado === "pendente") avisar("Voltou para pendente. Se ela já estava na folha, o nome continua lá — tire pelo × da vaga, se for o caso.", "info");
    }
    setOcupado("");
  };

  const identificarMil = async (p: PermutaFormulario, papel: "solicitante" | "solicitado", efetivoId: string) => {
    if (await patch({ id: p.id, acao: "identificar", papel, efetivoId })) await carregar();
  };

  // o substituto já serve em alguma vaga do dia (como titular ou permuta)?
  const jaServeNoDia = (id: string): boolean => serveNoDia(e, id);

  const situacaoVaga = (x: ItemPF): { txt: string; cor: string } => {
    if (ehDispensa(x.p)) return !x.titularId ? { txt: "identifique o policial", cor: "#fbbf24" }
      : jaServeNoDia(x.titularId) ? { txt: "está na folha: aprovar põe DISPENSA ao lado do nome", cor: "#93c5fd" }
      : { txt: "não está escalado neste dia", cor: "#94A3B8" };
    if (!x.titularId || !x.substitutoId) return { txt: "identifique os militares", cor: "#fbbf24" };
    const v = acharVagaDoTitular(e, x.titularId, idDe);
    if (!v) return { txt: "titular não está escalado neste dia", cor: "#fca5a5" };
    const perm = semTags(v.slot.permuta || "").trim();
    if (perm && idDe(perm) === x.substitutoId) return { txt: "já está na folha", cor: "#86efac" };
    if (perm) return { txt: `vaga já tem permuta: ${perm}`, cor: "#fbbf24" };
    if (jaServeNoDia(x.substitutoId)) return { txt: "vaga livre — atenção: o substituto já está escalado neste dia", cor: "#fbbf24" };
    return { txt: "vaga livre — pronta para lançar", cor: "#93c5fd" };
  };

  /* pedido 3 vezes ao script e nada: arquivo grande demais para ser enviado */
  const pdfNaoVem = (p: PermutaFormulario) => !p.pdfLeitura && (p.pdfPedidos?.n ?? 0) >= PDF_TENTATIVAS;

  /* O que a leitura do PDF da solicitação disse */
  const seloPdf = (p: PermutaFormulario) => {
    const l = p.pdfLeitura;
    if (!l) return pdfNaoVem(p)
      ? <span style={{ color: corTexto("#fbbf24") }} title="O script tentou mandar 3 vezes e não chegou. Quase sempre é arquivo pesado (acima de 3 MB)">PDF não chegou (pesado demais?) — abra e confira à mão</span> : null;
    if (l.estado === "lido") {
      if (p.divergencias && p.divergencias.length)
        return <div style={{ color: corTexto("#fbbf24") }}>⚠ O PDF diz diferente da planilha — {p.divergencias.join(" · ")}</div>;
      return <><span style={{ color: corTexto("#86efac") }} title="Nomes e datas conferidos com o PDF">✓ conferido pelo PDF{l.porImagem ? " (escaneado — confira)" : ""}</span></>;
    }
    if (l.estado === "sem_acesso") return <><span style={{ color: corTexto("#fca5a5") }} title="A conta que roda o script na planilha não consegue abrir este arquivo no Drive">PDF sem acesso</span></>;
    return <><span style={{ color: corTexto("#fbbf24") }} title="Não deu para ler o texto do PDF">PDF não lido — confira à mão</span></>;
  };

  const seloAssinatura = (p: PermutaFormulario) => {
    const s = assinaturasDe(p);
    if (!s) return null;
    const dica = "Lido do próprio arquivo. Para a validação oficial: validar.iti.gov.br";
    return s.nivel === "ok"
      ? <><span style={{ color: corTexto("#86efac") }} title={dica}>✍ {s.texto}</span></>
      : <div style={{ color: corTexto(s.nivel === "alerta" ? "#fca5a5" : "#fbbf24") }} title={dica}>✍ {s.texto}</div>;
  };

  const card: React.CSSProperties = { border: corBorda("1px solid #2b3f63"), ...fundo("#0F1B2D"), borderRadius: 10, padding: "10px 12px" };
  const btn = (cor: string): React.CSSProperties => ({ border: corBorda(`1px solid ${cor}`), background: "transparent", color: corTexto(cor), borderRadius: 8, padding: "4px 10px", cursor: "pointer", fontSize: letra(12), whiteSpace: "nowrap" });

  /* funções (não componentes): o buscador "quem é?" não pode ser recriado a
     cada atualização da escala, senão perde o que está sendo digitado */
  const militarPF = (id: string, texto: string, p: PermutaFormulario, papel: "solicitante" | "solicitado") => {
    const chave = `${p.id}:${papel}`;
    if (id && trocando !== chave) return (
      <span>
        <b style={{ color: corTexto("#fff") }}>{nomeDe(id, texto)}</b>
        <button className="no-print" onClick={() => setTrocando(chave)} title="Trocar este policial"
          style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", padding: "0 3px", fontSize: letra(12) }}>✎</button>
      </span>
    );
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {id
          ? <span style={{ color: corTexto("#94A3B8") }}>trocar {nomeDe(id, texto)} por:</span>
          : <span style={{ color: corTexto("#fbbf24") }} title={texto ? "Nome da planilha não reconhecido no cadastro" : "A planilha não informa quem é"}>{texto ? `“${texto}” ⚠` : !p.pdfLeitura && !pdfNaoVem(p) && linkSeguro(p.pdf) ? "⏳ aguardando o PDF" : "⚠ não informado na planilha"}</span>}
        <span style={{ minWidth: 180 }}><SeletorMilitar efetivo={efetivo} exclude={[]} onPick={(mid) => { setTrocando(""); identificarMil(p, papel, mid); }} placeholder="🔎 quem é?" /></span>
        {id && <button className="no-print" onClick={() => setTrocando("")} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", fontSize: letra(12) }}>cancelar</button>}
      </span>
    );
  };

  const linhaPF = (x: ItemPF, decidida?: boolean) => {
    const p = x.p;
    const pdf = linkSeguro(p.pdf);
    const sit = situacaoVaga(x);
    const titularTxt = x.lado === "permuta" ? p.solicitanteTexto : p.solicitadoTexto;
    const subTxt = x.lado === "permuta" ? p.solicitadoTexto : p.solicitanteTexto;
    const dispensa = ehDispensa(p);
    const alertas = decidida || dispensa ? [] : alertasDoSubstituto(x);
    const reps = decidida ? [] : repetidosDe(x);
    const repAprovado = reps.some((y) => y.estado === "aprovada");
    const repDatas = reps.filter((y) => !mesmoRetorno(x, y)).map((y) => brCurto(outraData(y)));
    const antes = decidida ? undefined : antesDe(x);
    return (
      <div key={p.id + x.lado} style={{ ...card, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <div style={{ flex: "1 1 320px", minWidth: 0, fontSize: letra(13), color: corTexto("#cdd9ea"), lineHeight: 1.5 }}>
          <div>
            {dispensa ? <>
              {militarPF(x.titularId, titularTxt, p, "solicitante")}
              {" "}— <b style={{ color: corTexto("#c4b5fd") }}>DISPENSA DO SERVIÇO</b>
            </> : <>
              {militarPF(x.substitutoId, subTxt, p, x.lado === "permuta" ? "solicitado" : "solicitante")}
              {" "}tira o serviço de{" "}
              {militarPF(x.titularId, titularTxt, p, x.lado === "permuta" ? "solicitante" : "solicitado")}
            </>}
          </div>
          <div style={{ fontSize: letra(11.5), color: corTexto("#94A3B8") }}>
            {dispensa ? p.solicitadoTexto.toLowerCase() : p.tipo === "substituicao" ? "Substituição de serviço (sem retorno)" : x.lado === "permuta" ? "Dia da permuta" : "Dia do retorno"}{p.servico ? ` · ${p.servico}` : ""} · {dispensa || p.tipo === "substituicao" ? "dia" : "permuta"} {dataBRCurta(p.dataPermuta)}
            {p.dataRetorno ? ` · retorno ${dataBRCurta(p.dataRetorno)}` : dispensa || p.tipo === "substituicao" ? "" : " · sem retorno informado"}
            {p.motivo && <> · <span title={p.motivo}>motivo: {p.motivo.length > 40 ? p.motivo.slice(0, 40) + "…" : p.motivo}</span></>}
            {dispensa && documentoDaDispensa(p) && <> · documento <b>{documentoDaDispensa(p)}</b></>}
            {pdf && <> · <a href={pdf} target="_blank" rel="noopener noreferrer" style={{ color: corTexto("#D4AF37") }}>abrir PDF</a></>}
            {!decidida && <> · <span style={{ color: corTexto(sit.cor) }}>{sit.txt}</span></>}
            {decidida && <> · <span style={{ color: corTexto(x.estado === "aprovada" ? "#86efac" : "#fca5a5") }}>{x.estado}</span></>}
            {!decidida && outroLadoCaiu(x) && <div style={{ color: corTexto("#fca5a5") }}>⚠ {outroLadoCaiu(x)}.</div>}
            {alertas.map((t) => <div key={t} style={{ color: corTexto("#fca5a5") }}>⚠ {nomeDe(x.substitutoId, "")} {t}</div>)}
            {p.avisos && p.avisos.length > 0 && <div style={{ color: corTexto("#fbbf24") }}>⚠ {p.avisos.join(" · ")}</div>}
            {antes && <div style={{ color: corTexto("#fbbf24") }}>⚠ A DATA MUDOU NA PLANILHA: já estava aprovada para {brCurto(antes.data)}.
              {naFolha(antes.data, x.titularId, x.substitutoId, dispensa) ? ` Ao aprovar, sai da folha de ${brCurto(antes.data)} e entra nesta.` : ""}</div>}
            {reps.length > 0 && <div style={{ color: corTexto("#fbbf24") }}>🔁 PEDIDO REPETIDO: já existe {reps.length > 1 ? `mais ${reps.length} iguais` : "outro igual"}{repAprovado ? ", e já foi APROVADO" : ""}
              {repDatas.length > 0 ? `, mas com a outra data em ${repDatas.join(" e ")}` : ""}.</div>}
            <div style={{ display: "flex", flexWrap: "wrap", columnGap: 12 }}>{seloPdf(p)}{seloAssinatura(p)}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {!decidida ? (
            <>
              {reps.length > 0 && <button style={btn("#D4AF37")} disabled={!pronta} onClick={() => juntar(x)} title="Deixa um pedido só; os policiais não recebem aviso de recusa">{!repAprovado && repDatas.length ? "Ficar só com este" : "Juntar"}</button>}
              <button style={btn("#22c55e")} disabled={!pronta || ocupado === p.id + x.lado} onClick={() => aprovar(x)} title="Aprovar e lançar na vaga do titular">✓ Aprovar</button>
              <button style={btn("#ef4444")} disabled={!pronta || ocupado === p.id + x.lado} onClick={() => decidir(x, "recusada")}>✕ Recusar</button>
            </>
          ) : (
            <button style={btn("#94A3B8")} disabled={!pronta || ocupado === p.id + x.lado} onClick={() => decidir(x, "pendente")} title="Voltar para pendente">↺ Desfazer</button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="no-print" style={{ margin: "0 0 12px", border: corBorda("1px solid #D4AF3766"), ...fundo("#0b1626"), borderRadius: 12, padding: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: itens.length || fora.length || mudaram.length ? 10 : 0 }}>
        <b style={{ color: corTexto("#D4AF37"), fontSize: letra(13), letterSpacing: ".03em" }}>⇄ PERMUTAS DO FORMULÁRIO · {brCurto(data)}</b>
        <span style={{ fontSize: letra(12), color: corTexto(pendentes.length ? "#fbbf24" : "#94A3B8") }}>
          {!pronta ? "carregando a escala…" : pendentes.length ? `${pendentes.length} aguardando aprovação` : "nenhuma pendente neste dia"}
        </span>
        <a href="/permutas/planilha" style={{ fontSize: letra(11.5), color: corTexto("#94A3B8") }} title="Ligar/conferir a planilha do Google">⚙ integração</a>
        <span style={{ flex: 1 }} />
        {outrosDias.length > 0 && (
          <span style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", fontSize: letra(11.5), color: corTexto("#94A3B8") }}>
            Outros dias:
            {outrosDias.slice(0, 8).map((d) => (
              <button key={d.data} onClick={() => setData(d.data)} style={{ ...btn("#D4AF37"), padding: "1px 7px", fontSize: letra(11) }} title="Abrir este dia">
                {brCurto(d.data)} ({d.n})
              </button>
            ))}
          </span>
        )}
      </div>
      {foraOutros.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: letra(12), color: corTexto("#fca5a5"), margin: "0 0 8px" }}>
          ⚠ Aprovadas que não estão na folha em outros dias:
          {foraOutros.map((d) => <button key={d} onClick={() => setData(d)} style={{ ...btn("#ef4444"), padding: "1px 7px", fontSize: letra(11) }}>{brCurto(d)}</button>)}
        </div>
      )}
      {afastadosOutros.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: letra(12), color: corTexto("#fca5a5"), margin: "0 0 8px" }}>
          ⚠ Substituto afastado (férias/licença) com permuta aprovada em:
          {afastadosOutros.map((d) => <button key={d} onClick={() => setData(d)} style={{ ...btn("#ef4444"), padding: "1px 7px", fontSize: letra(11) }}>{brCurto(d)}</button>)}
        </div>
      )}
      {mudaramOutros.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: letra(12), color: corTexto("#fbbf24"), margin: "0 0 8px" }}>
          ⚠ A data mudou na planilha, e a permuta continua na folha de:
          {mudaramOutros.map((d) => <button key={d} onClick={() => setData(d)} style={{ ...btn("#fbbf24"), padding: "1px 7px", fontSize: letra(11) }}>{brCurto(d)}</button>)}
        </div>
      )}
      {mudaramAqui.map((l) => (
        <div key={"mudou" + l.id + l.lado} role="alert" style={{ ...card, borderColor: corBorda("#d97706"), ...fundo("#2a1c08"), display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8, fontSize: letra(13), color: corTexto("#fde68a") }}>
          <span style={{ flex: "1 1 300px" }}>
            ⚠ A data mudou na planilha para <b>{brCurto(l.nova || "")}</b>, mas {l.dispensa
              ? <>a dispensa de <b>{nomeDe(l.titularId, "")}</b> continua</>
              : <><b>{nomeDe(l.substitutoId, "")}</b> no lugar de <b>{nomeDe(l.titularId, "")}</b> continua</>} neste dia.
          </span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button style={btn("#D4AF37")} onClick={() => setData(l.nova || data)} title="Aprovar lá já tira deste dia">Abrir {brCurto(l.nova || "")}</button>
            <button style={btn("#ef4444")} onClick={() => tirarDaqui(l)}>Tirar deste dia</button>
            <button style={btn("#94A3B8")} onClick={() => naoAvisar(l)} title="Fica nesta folha mesmo assim">Não avisar mais</button>
          </span>
        </div>
      ))}
      {foraAqui.map((l) => (
        <div key={"fora" + l.id + l.lado} role="alert" style={{ ...card, borderColor: corBorda("#ef4444"), ...fundo("#2a0f10"), display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8, fontSize: letra(13), color: corTexto("#fecaca") }}>
          <span style={{ flex: "1 1 300px" }}>
            {l.dispensa
              ? <>⚠ Dispensa <b>aprovada</b>, mas <b>{nomeDe(l.titularId, "")}</b> está na folha <b>sem a marca</b>.</>
              : <>⚠ Permuta <b>aprovada</b>, mas <b>fora da folha</b>: {nomeDe(l.substitutoId, "")} no lugar de {nomeDe(l.titularId, "")}.</>}
          </span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button style={btn("#22c55e")} onClick={() => relancar(l)}>↻ Lançar de novo</button>
            <button style={btn("#ef4444")} onClick={() => cancelar(l)} title="A permuta não vale mais; os policiais são avisados">Cancelar {l.dispensa ? "dispensa" : "permuta"}</button>
            <button style={btn("#94A3B8")} onClick={() => naoAvisar(l)} title="Já resolvi à mão">Não avisar mais</button>
          </span>
        </div>
      ))}
      {afastadosAqui.map((l) => (
        <div key={"afast" + l.id + l.lado} role="alert" style={{ ...card, borderColor: corBorda("#ef4444"), ...fundo("#2a0f10"), display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8, fontSize: letra(13), color: corTexto("#fecaca") }}>
          <span style={{ flex: "1 1 300px" }}>
            ⚠ <b>{nomeDe(l.substitutoId, "")}</b> tem permuta aprovada neste dia, no lugar de {nomeDe(l.titularId, "")}, mas {textoAfast(l.substitutoId, l.data)}.
          </span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button style={btn("#ef4444")} onClick={() => cancelar(l)} title="Sai da folha, o titular volta e os policiais são avisados">Cancelar permuta</button>
            <button style={btn("#94A3B8")} onClick={() => cienteAfastado(l)} title="Ele vai tirar o serviço mesmo assim">Manter assim</button>
          </span>
        </div>
      ))}
      {retornoSumiu.map((x) => (
        <div key={"ret" + x.p.id} role="alert" style={{ ...card, borderColor: corBorda("#fbbf24"), display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 8, fontSize: letra(13), color: corTexto("#fde68a") }}>
          <span style={{ flex: "1 1 300px" }}>
            ⚠ O retorno de {nomeDe(x.titularId, x.p.solicitadoTexto)} com {nomeDe(x.substitutoId, x.p.solicitanteTexto)} já foi <b>aprovado</b> para este dia, mas a data dele foi <b>apagada na planilha</b>.
          </span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button style={btn("#ef4444")} onClick={() => cancelar({ id: x.p.id, lado: "retorno", data, estado: "aprovada", titularId: x.titularId, substitutoId: x.substitutoId, dispensa: false, semAviso: false })}>Cancelar o retorno</button>
            <button style={btn("#94A3B8")} onClick={() => manterRetorno(x.p)}>Manter assim</button>
          </span>
        </div>
      ))}
      {dispensados.map((x) => (
        <div key={"disp" + x.p.id} style={{ ...card, borderColor: corBorda("#7c6bd6"), marginBottom: 8, fontSize: letra(13), color: corTexto("#cdd9ea") }}>
          <b style={{ color: corTexto("#fff") }}>{nomeDe(x.titularId, x.p.solicitanteTexto)}</b>
          {" "}— <b style={{ color: corTexto("#c4b5fd") }}>DISPENSA DO SERVIÇO</b> ({x.p.solicitadoTexto.trim().toLowerCase()})
        </div>
      ))}
      <div style={{ display: "grid", gap: 8 }}>
        {pendentes.map((x) => linhaPF(x))}
      </div>
      {decididas.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <button onClick={() => setVerDecididas((v) => !v)} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), fontSize: letra(12), cursor: "pointer", padding: 0 }}>
            {verDecididas ? "▾" : "▸"} {decididas.length} já decidida{decididas.length > 1 ? "s" : ""} neste dia
          </button>
          {verDecididas && <div style={{ display: "grid", gap: 8, marginTop: 6 }}>{decididas.map((x) => linhaPF(x, true))}</div>}
        </div>
      )}
    </div>
  );
}

function SeletorMilitar({
  efetivo, exclude, onPick, placeholder,
}: {
  efetivo: Militar[];
  exclude: string[];
  onPick: (id: string) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [aberto, setAberto] = useState(false);

  const resultados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const ex = new Set(exclude);
    return efetivo
      .filter((m) => !ex.has(m.id))
      .filter((m) => (fmtMilitar(m) + " " + (m.matricula || "")).toLowerCase().includes(t))
      .slice(0, 8);
  }, [q, efetivo, exclude]);

  const escolher = (id: string) => { onPick(id); setQ(""); setAberto(false); };

  return (
    <div className="sel-mil">
      <input
        value={q}
        placeholder={placeholder || "Buscar militar por nome ou matricula..."}
        onChange={(e) => { setQ(e.target.value); setAberto(true); }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && resultados[0]) { e.preventDefault(); escolher(resultados[0].id); } }}
      />
      {aberto && q.trim() !== "" && (
        <div className="sel-mil-list">
          {resultados.length === 0 && <div className="sel-mil-vazio">Nenhum militar encontrado.</div>}
          {resultados.map((m) => (
            <button key={m.id} className="sel-mil-item" onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(m.id)}>
              <span className="sel-mil-nome">{fmtMilitar(m)}</span>
              {m.matricula && <span className="sel-mil-mat">mat {m.matricula}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* Lista de chips ordenaveis: a ordem visual = ordem do rodizio.
   Reordena com setas ou arrastando. Afastados aparecem riscados. */
function PoolChips({
  valor, onChange, afastamentos, dataRef, efetivo, nomeDe, efMap,
}: {
  valor: string[];
  onChange: (v: string[]) => void;
  afastamentos: Afastamento[];
  dataRef: string;
  efetivo: Militar[];
  nomeDe: NomeDe;
  efMap: Record<string, Militar>;
}) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= valor.length) return;
    const a = valor.slice();
    [a[i], a[j]] = [a[j], a[i]];
    onChange(a);
  };
  const rm = (i: number) => onChange(valor.filter((_, j) => j !== i));
  const add = (id: string) => {
    if (!id || valor.includes(id)) return;
    onChange([...valor, id]);
  };
  const onDrop = (i: number) => {
    if (dragIdx === null || dragIdx === i) { setDragIdx(null); return; }
    const a = valor.slice();
    const [mv] = a.splice(dragIdx, 1);
    a.splice(i, 0, mv);
    onChange(a);
    setDragIdx(null);
  };

  return (
    <div className="chips-wrap">
      <div className="chips-add">
        <SeletorMilitar efetivo={efetivo} exclude={valor} onPick={add} />
      </div>

      <div className="chips">
        {valor.map((id, i) => {
          const af = afastamentoDe(id, dataRef, afastamentos);
          const jms = af ? null : jmsDoDia(id, dataRef, afastamentos);
          const fora = !efMap[id]; // token antigo que nao casou com o efetivo
          return (
            <div
              key={id + i}
              className={"chip" + (af ? " off" : "") + (dragIdx === i ? " dragging" : "")}
              draggable
              onDragStart={() => setDragIdx(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(i)}
              onDragEnd={() => setDragIdx(null)}
              title="Arraste para reordenar (ordem = rodizio)"
            >
              <span className="chip-grip">⋮⋮</span>
              <span className="chip-num">{i + 1}</span>
              <span className={"chip-nome" + (af ? " riscado" : "")}>{nomeDe(id)}</span>
              {af && <BadgeAfast a={af} />}
              {jms && <BadgeJms a={jms} />}
              {fora && <span className="chip-fora" title="Nome antigo que nao bate com o Cadastro de Efetivo. Remova e selecione o militar pela busca.">fora do efetivo</span>}
              <span className="chip-btns">
                <button title="subir" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button title="descer" disabled={i === valor.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button className="del" title="remover" onClick={() => rm(i)}>×</button>
              </span>
            </div>
          );
        })}
        {valor.length === 0 && <div className="chips-vazio">Vazio. Busque um militar acima para adicionar.</div>}
      </div>

      <div className="chips-hint">
        A posição do cartão define a ordem do rodízio 24/72. Afastados ficam riscados e são pulados automaticamente pelo motor. Quem está em JMS entra normalmente (pronto, com restrição) e só leva a marca JMS aqui dentro — na escala impressa não aparece.
      </div>
    </div>
  );
}

function PoolCard({
  titulo, total, nAfast, proximo, ativo, onClick,
}: {
  titulo: string;
  total: number;
  nAfast: number;
  proximo: string;
  ativo: boolean;
  onClick: () => void;
}) {
  return (
    <button className={"pcard" + (ativo ? " on" : "")} onClick={onClick}>
      <div className="pcard-top">
        <span className="pcard-titulo">{titulo}</span>
        <span className={"pcard-badge" + (nAfast > 0 ? " warn" : "")}>
          {total}{nAfast > 0 ? ` · ${nAfast} afast.` : ""}
        </span>
      </div>
      <div className="pcard-prox">
        Próximo: <b>{proximo ? sobrenome(proximo) : "-"}</b>
      </div>
      <div className="pcard-edit">{ativo ? "▲ fechar edição" : "✎ editar ordem"}</div>
    </button>
  );
}

/* Horario padrao da ROTEM por dia da semana. E so o ponto de partida: ao
   gerar a escala do dia o horario ja vem preenchido conforme esta tabela, e
   na folha continua editavel linha a linha. */
function HorariosRotemPadrao({
  tabela, onChange,
}: { tabela: string[][]; onChange: (t: string[][]) => void }) {
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const set = (dia: number, i: number, v: string) =>
    onChange(tabela.map((t, d) => (d === dia ? t.map((x, j) => (j === i ? v : x)) : t)));
  const add = (dia: number) =>
    onChange(tabela.map((t, d) => (d === dia ? [...t, ""] : t)));
  const rm = (dia: number, i: number) =>
    onChange(tabela.map((t, d) => (d === dia ? t.filter((_, j) => j !== i) : t)));

  return (
    <div className="rot-pad">
      {DIAS.map((nome, dia) => (
        <div key={dia} className="rot-pad-dia">
          <span className="rot-pad-nome">{nome}</span>
          <div className="rot-pad-turnos">
            {(tabela[dia] || []).map((t, i) => (
              <span key={i} className="rot-pad-turno">
                <input value={t} placeholder="00h às 00h" onChange={(ev) => set(dia, i, ev.target.value)} />
                {(tabela[dia] || []).length > 1 && (
                  <button className="btn danger" title="remover turno" onClick={() => rm(dia, i)}>×</button>
                )}
              </span>
            ))}
            <button className="btn" onClick={() => add(dia)}>+ turno</button>
          </div>
        </div>
      ))}
      <button className="btn" style={{ marginTop: 8 }}
        onClick={() => onChange(ROTEM_HORARIOS_PADRAO.map((t) => t.slice()))}>
        ↺ voltar ao padrão do batalhão
      </button>
    </div>
  );
}

function EquipeRotemCard({
  eq, ativaHoje, onChange, onRemove, efetivo, nomeDe, efMap, afastamentos, dataRef,
}: {
  eq: EquipeRotem;
  ativaHoje: boolean;
  onChange: (patch: Partial<EquipeRotem>) => void;
  onRemove: () => void;
  efetivo: Militar[];
  nomeDe: NomeDe;
  efMap: Record<string, Militar>;
  afastamentos: Afastamento[];
  dataRef: string;
}) {
  return (
    <div className={"eq-card" + (ativaHoje ? " hoje" : "")}>
      <div className="eq-top">
        <input className="eq-nome" value={eq.nome} placeholder="Nome da equipe" onChange={(e) => onChange({ nome: e.target.value })} />
        {ativaHoje && <span className="eq-tag">de serviço na data</span>}
        <button className="btn danger" onClick={onRemove}>remover</button>
      </div>
      <div className="eq-body">
        <div className="eq-col">
          <label>Dias da semana</label>
          <div className="eq-dias">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, idx) => {
              const on = (eq.diasSemana || []).includes(idx);
              return (
                <button key={idx} type="button" className={"eq-dia" + (on ? " on" : "")} title={d}
                  onClick={() => { const cur = new Set(eq.diasSemana || []); if (on) cur.delete(idx); else cur.add(idx); onChange({ diasSemana: [...cur].sort((a, b) => a - b) }); }}>
                  {d}
                </button>
              );
            })}
          </div>
          <span className="eq-dias-hint">Marque os dias que esta equipe cobre (o Cmt pode ajustar). Se nenhuma equipe marcar dias, volta ao rodízio de 3 em 3 dias.</span>
        </div>
        <div className="eq-col grow">
          <label>Militares da equipe</label>
          <PoolChips
            valor={eq.militares}
            onChange={(v) => onChange({ militares: v })}
            afastamentos={afastamentos}
            dataRef={dataRef}
            efetivo={efetivo}
            nomeDe={nomeDe}
            efMap={efMap}
          />
        </div>
      </div>
    </div>
  );
}

function AfastamentosEditor({
  afastamentos, onChange, efetivo, nomeDe, efMap,
}: {
  afastamentos: Afastamento[];
  onChange: (a: Afastamento[]) => void;
  efetivo: Militar[];
  nomeDe: NomeDe;
  efMap: Record<string, Militar>;
}) {
  const setAf = (i: number, patch: Partial<Afastamento>) =>
    onChange(afastamentos.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const rmAf = (i: number) => onChange(afastamentos.filter((_, j) => j !== i));
  const addAf = (id: string) => {
    if (!id || afastamentos.some((a) => a.militar === id)) return;
    onChange([...afastamentos, { militar: id, tipo: "ferias", inicio: "", fim: "" }]);
  };

  return (
    <div className="af-wrap">
      <div className="af-add">
        <SeletorMilitar
          efetivo={efetivo}
          exclude={afastamentos.map((a) => a.militar)}
          onPick={addAf}
          placeholder="Buscar militar para registrar afastamento..."
        />
      </div>
      {afastamentos.length > 0 && (
        <div className="af-head">
          <span className="af-c1">Militar</span>
          <span className="af-c2">Tipo</span>
          <span className="af-c3">Inicio</span>
          <span className="af-c3">Fim</span>
          <span className="af-c4" />
        </div>
      )}
      {afastamentos.map((a, i) => {
        const fora = a.militar.trim() !== "" && !efMap[a.militar];
        return (
          <div key={i} className="af-linha">
            <span className="af-c1 af-nome">
              <span className={fora ? "alerta-txt" : ""}>{nomeDe(a.militar)}</span>
              {fora && <span className="af-alerta" title="Nao bate com o Cadastro de Efetivo. Remova e selecione de novo pela busca.">⚠</span>}
            </span>
            <span className="af-c2">
              <select value={a.tipo} onChange={(e) => setAf(i, { tipo: e.target.value as TipoAfastamento })}>
                {TIPOS_AFASTAMENTO.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
              </select>
            </span>
            <span className="af-c3"><input type="date" value={a.inicio} onChange={(e) => setAf(i, { inicio: e.target.value })} /></span>
            <span className="af-c3"><input type="date" value={a.fim} onChange={(e) => setAf(i, { fim: e.target.value })} /></span>
            <span className="af-c4"><button className="btn danger" onClick={() => rmAf(i)}>×</button></span>
          </div>
        );
      })}
      {afastamentos.length === 0 && <div className="chips-vazio">Nenhum afastamento. Busque um militar acima para registrar.</div>}
      <div className="chips-hint">
        Quem esta afastado e pulado pelo motor em todas as funcoes e aparece riscado dentro dos pools.
        O tipo JMS e diferente: o militar continua sendo escalado (pronto, com restricao); a marca JMS fica so nas telas.
        Se a Junta baixou do servico ativo, use a chave “Nao escalar — baixado” no Mapa (ou outro tipo aqui, ex.: Outro).
      </div>
    </div>
  );
}

function ConfigMotor({
  cad, setCad, data, efetivo, nomeDe, efMap, efErro,
}: {
  cad: Cadastro;
  setCad: (c: Cadastro) => void;
  data: string;
  efetivo: Militar[];
  nomeDe: NomeDe;
  efMap: Record<string, Militar>;
  efErro: string | null;
}) {
  const [poolAberto, setPoolAberto] = useState<PoolKey | null>(null);
  const [avancadoAberto, setAvancadoAberto] = useState(false);
  const up = (patch: Partial<Cadastro>) => setCad({ ...cad, ...patch });

  const eqHoje = equipeRotem(data, cad.rotemEquipes, cad.refRotemISO);

  const setEquipe = (i: number, patch: Partial<EquipeRotem>) =>
    up({ rotemEquipes: cad.rotemEquipes.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const addEquipe = () =>
    up({ rotemEquipes: [...cad.rotemEquipes, { nome: "Nova equipe", turnos: ["07h às 12h"], militares: [] }] });
  const rmEquipe = (i: number) => up({ rotemEquipes: cad.rotemEquipes.filter((_, j) => j !== i) });

  const metaAberta = POOLS_META.find((p) => p.key === poolAberto) || null;

  return (
    <div className="cfg no-print">
      {efErro && (
        <div className="ef-banner erro">
          Nao consegui ler o Cadastro de Efetivo (/api/efetivo): {efErro}. Verifique a rota e os imports de prisma/auth.
        </div>
      )}
      {!efErro && efetivo.length === 0 && (
        <div className="ef-banner info">Carregando efetivo do Cadastro...</div>
      )}
      {!efErro && efetivo.length > 0 && (
        <div className="ef-banner ok">
          {efetivo.length} militares carregados do Cadastro de Efetivo. Busque pelo nome ou matricula \u2014 nao precisa digitar.
        </div>
      )}
      {/* ---- Pools por bloco de servico (MOTOR ANTIGO — recolhido) ----
           Hoje o RP/FT/etc. vem do quadro A/B/C/D (abas de servico) e o CPU do
           calendario. Estes pools sao o motor antigo do rodizio; ficam aqui só
           como configuracao avancada, recolhidos, para nao confundir. */}
      <div className="cfg-sec">
        <button className="cfg-sec-titulo" style={{ cursor: "pointer", background: "none", border: "none", color: "inherit", font: "inherit", padding: 0 }}
          onClick={() => setAvancadoAberto((v) => !v)}>
          {avancadoAberto ? "▾" : "▸"} Configuração avançada · motor antigo do rodízio
        </button>
        <div className="cfg-sec-sub">
          Normalmente não é preciso mexer aqui. O RP, FT e demais forças vêm das abas de serviço (quadro A/B/C/D) e o CPU do calendário. Estes cartões são a fila antiga do rodízio.
        </div>
        {avancadoAberto && GRUPOS_ORDEM.map((g) => {
          const metas = POOLS_META.filter((p) => p.grupo === g);
          const editorAqui = !!poolAberto && !!metaAberta && metaAberta.grupo === g;
          return (
            <div key={g} className="grupo-srv">
              <div className="grupo-srv-titulo">{g}</div>
              <div className="pcards">
                {metas.map((meta) => {
                  const pool = cad[meta.key];
                  const nAfast = pool.filter((n) => afastado(n, data, cad.afastamentos)).length;
                  return (
                    <PoolCard
                      key={meta.key}
                      titulo={meta.cardLabel}
                      total={pool.length}
                      nAfast={nAfast}
                      proximo={nomeDe(proximoDoPool(meta.key, data, cad))}
                      ativo={poolAberto === meta.key}
                      onClick={() => setPoolAberto(poolAberto === meta.key ? null : meta.key)}
                    />
                  );
                })}
              </div>
              {editorAqui && metaAberta && (
                <div className="pool-editor">
                  <div className="pool-editor-top">
                    <span className="pool-editor-titulo">✎ {metaAberta.label}</span>
                    <button className="btn" onClick={() => setPoolAberto(null)}>Fechar</button>
                  </div>
                  <PoolChips
                    valor={cad[poolAberto as PoolKey]}
                    onChange={(v) => up({ [poolAberto as PoolKey]: v } as Partial<Cadastro>)}
                    afastamentos={cad.afastamentos}
                    dataRef={data}
                    efetivo={efetivo}
                    nomeDe={nomeDe}
                    efMap={efMap}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ---- ROTEM: horário padrão por dia da semana ---- */}
      <div className="cfg-sec">
        <div className="cfg-sec-titulo">ROTEM · horário por dia da semana</div>
        <div className="cfg-sec-sub">
          Ao gerar a escala, o horário da ROTEM já entra preenchido conforme este quadro —
          e continua editável na folha do dia, linha a linha.
        </div>
        <HorariosRotemPadrao
          tabela={cad.rotemHorariosPadrao || ROTEM_HORARIOS_PADRAO.map((t) => t.slice())}
          onChange={(t) => up({ rotemHorariosPadrao: t })}
        />
      </div>

      {/* ---- ROTEM ---- */}
      <div className="cfg-sec">
        <div className="cfg-sec-titulo">ROTEM · equipes fixas</div>
        <div className="cfg-sec-sub">
          As equipes giram em blocos de 3 dias, na ordem dos cartões abaixo. A equipe destacada é a que cobre a data selecionada.
        </div>
        {cad.rotemEquipes.map((eq, i) => (
          <EquipeRotemCard
            key={i}
            eq={eq}
            ativaHoje={!!eqHoje && eqHoje.nome === eq.nome}
            onChange={(patch) => setEquipe(i, patch)}
            onRemove={() => rmEquipe(i)}
            efetivo={efetivo}
            nomeDe={nomeDe}
            efMap={efMap}
            afastamentos={cad.afastamentos}
            dataRef={data}
          />
        ))}
        <button className="btn" onClick={addEquipe}>+ adicionar equipe</button>
      </div>

      {/* ---- Afastamentos ---- */}
      <div className="cfg-sec">
        <div className="cfg-sec-titulo">Afastamentos ({cad.afastamentos.length})</div>
        <div className="cfg-sec-sub">Quem é pulado pelo motor no período informado.</div>
        <AfastamentosEditor
          afastamentos={cad.afastamentos}
          onChange={(a) => up({ afastamentos: a })}
          efetivo={efetivo}
          nomeDe={nomeDe}
          efMap={efMap}
        />
      </div>

      {/* ---- Avancado ---- */}
      <div className="cfg-sec">
        <button className="cfg-avancado-toggle" onClick={() => setAvancadoAberto((v) => !v)}>
          {avancadoAberto ? "▾" : "▸"} Configuração avançada · datas de referência
        </button>
        {avancadoAberto && (
          <div className="cfg-avancado">
            <div className="cfg-aviso">
              ⚠ Alterar estas datas reinicia a contagem do rodízio a partir do novo dia.
              Só mexa aqui se souber exatamente o que está fazendo.
            </div>
            <div className="cfg-refs">
              <label>Início rodízio 24/72
                <input type="date" value={cad.refRodizioISO} onChange={(e) => up({ refRodizioISO: e.target.value })} />
              </label>
              <label>Início rodízio CPU
                <input type="date" value={cad.refCpuISO} onChange={(e) => up({ refCpuISO: e.target.value })} />
              </label>
              <label>Início equipes ROTEM
                <input type="date" value={cad.refRotemISO} onChange={(e) => up({ refRotemISO: e.target.value })} />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================== PREVIA DO RODIZIO ============================== */

function PreviaRodizio({ cad, data, nomeDe }: { cad: Cadastro; data: string; nomeDe: NomeDe }) {
  const [aberta, setAberta] = useState(true);
  const dias = [data, somaDias(data, 1), somaDias(data, 2)];
  // Monta a escala de cada dia com a MESMA fonte da folha (quadro A/B/C/D +
  // excecoes), para a previa mostrar TODAS as forcas — nao mais os pools vazios.
  const escDia: Record<string, any> = {};
  for (const iso of dias) escDia[iso] = novaEscala(iso, cad, nomeDe);

  return (
    <div className="previa no-print">
      <button className="previa-toggle" onClick={() => setAberta((v) => !v)}>
        {aberta ? "▾" : "▸"} Prévia do rodízio · quem cobre cada função nos próximos 3 dias
      </button>
      {aberta && (
        <div className="previa-scroll">
          <table className="previa-tab">
            <thead>
              <tr>
                <th className="pv-srv">Serviço</th>
                {dias.map((iso, i) => (
                  <th key={iso} className={i === 0 ? "pv-hoje" : ""}>
                    {brCurto(iso)} <span className="pv-dsem">{DSEM_CURTO[parseISO(iso).getDay()]}</span>
                    {i === 0 && <span className="pv-tag">selecionado</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {POOLS_META.map((meta) => (
                <tr key={meta.key}>
                  <td className="pv-srv">{meta.label}</td>
                  {dias.map((iso, i) => {
                    const nome = tituloDaEscala(escDia[iso], meta.key);
                    return (
                      <td key={iso} className={i === 0 ? "pv-hoje" : ""} title={nome}>
                        {nome ? sobrenome(nome) : "-"}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td className="pv-srv">ROTEM (equipe)</td>
                {dias.map((iso, i) => {
                  const eq = equipeRotem(iso, cad.rotemEquipes, cad.refRotemISO);
                  return (
                    <td key={iso} className={i === 0 ? "pv-hoje" : ""} title={eq ? eq.militares.map(nomeDe).join(", ") : ""}>
                      {eq ? eq.nome : "-"}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ============================== PAGINA ============================== */

/* ===== Barra flutuante de formatacao (aparece ao selecionar texto na folha) =====
   Usa a formatacao nativa do navegador (execCommand). O que aparece e o que
   imprime. Negrito/italico/sublinhado/tamanho/cor ficam salvos no innerHTML
   da slot; o alinhamento e aplicado na celula (efeito imediato, para o PDF). */

const CORES_TEXTO = ["#000000", "#b3261e", "#1d6f3a", "#1456a0", "#7a5a17"];
const CORES_REALCE = ["#fff3a3", "#c8f0d2", "#cfe2ff", "#ffd6d6", "#e7d9ff"];

function BarraFormatacao() {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [paleta, setPaleta] = useState<null | "cor" | "realce">(null);
  const barraRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dentroDaBarra = (n: Node | null) =>
      !!(n && barraRef.current && barraRef.current.contains(n));

    const atualizar = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        if (!paleta) { setPos(null); }
        return;
      }
      const node = sel.anchorNode;
      if (dentroDaBarra(node)) return;
      const host = node && (node.nodeType === 3 ? node.parentElement : (node as HTMLElement));
      if (!host || !host.closest || !host.closest(".editavel")) { setPos(null); setPaleta(null); return; }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      setPos({ top: rect.top - 6, left: rect.left + rect.width / 2 });
    };

    const esconder = () => { setPos(null); setPaleta(null); };
    document.addEventListener("selectionchange", atualizar);
    window.addEventListener("scroll", esconder, true);
    window.addEventListener("resize", esconder);
    return () => {
      document.removeEventListener("selectionchange", atualizar);
      window.removeEventListener("scroll", esconder, true);
      window.removeEventListener("resize", esconder);
    };
  }, [paleta]);

  if (!pos) return null;

  const cmd = (c: string, v?: string) => {
    try { document.execCommand("styleWithCSS", false, "true"); } catch {}
    document.execCommand(c, false, v);
  };

  const alinhar = (al: "left" | "center" | "right" | "justify") => {
    const sel = window.getSelection();
    const node = sel && sel.anchorNode;
    const host = node && (node.nodeType === 3 ? node.parentElement : (node as HTMLElement));
    const td = host && host.closest ? (host.closest("td") as HTMLElement | null) : null;
    if (!td) return;
    td.style.textAlign = al;
    const just = al === "center" ? "center" : al === "right" ? "flex-end" : al === "justify" ? "space-between" : "flex-start";
    const ali = al === "center" ? "center" : al === "right" ? "flex-end" : "flex-start";
    td.querySelectorAll<HTMLElement>(".lista").forEach((l) => { l.style.alignItems = ali; });
    td.querySelectorAll<HTMLElement>(".linha").forEach((l) => { l.style.justifyContent = just; });
  };

  const Btn = ({ on, title, children }: { on: () => void; title: string; children: ReactNode }) => (
    <button className="fmt-btn" title={title} onClick={on}>{children}</button>
  );

  return createPortal(
    <div
      ref={barraRef}
      className="fmt-bar no-print"
      style={{ top: pos.top, left: pos.left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Btn title="Negrito" on={() => cmd("bold")}><b>N</b></Btn>
      <Btn title="Italico" on={() => cmd("italic")}><i>I</i></Btn>
      <Btn title="Sublinhado" on={() => cmd("underline")}><u>S</u></Btn>
      <span className="fmt-sep" />
      <Btn title="Diminuir fonte" on={() => cmd("fontSize", "2")}>A-</Btn>
      <Btn title="Fonte normal" on={() => cmd("fontSize", "3")}>A</Btn>
      <Btn title="Aumentar fonte" on={() => cmd("fontSize", "5")}>A+</Btn>
      <span className="fmt-sep" />
      <Btn title="Alinhar a esquerda" on={() => alinhar("left")}>☰←</Btn>
      <Btn title="Centralizar" on={() => alinhar("center")}>☰</Btn>
      <Btn title="Alinhar a direita" on={() => alinhar("right")}>→☰</Btn>
      <Btn title="Justificar" on={() => alinhar("justify")}>≡</Btn>
      <span className="fmt-sep" />
      <Btn title="Cor do texto" on={() => setPaleta(paleta === "cor" ? null : "cor")}><span className="fmt-cor">A</span></Btn>
      <Btn title="Realce" on={() => setPaleta(paleta === "realce" ? null : "realce")}><span className="fmt-realce">✎</span></Btn>

      {paleta && (
        <div className="fmt-paleta">
          {(paleta === "cor" ? CORES_TEXTO : CORES_REALCE).map((c) => (
            <button
              key={c}
              className="fmt-swatch"
              style={{ ...fundo(c) }}
              title={c}
              onClick={() => { cmd(paleta === "cor" ? "foreColor" : "hiliteColor", c); setPaleta(null); }}
            />
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}

export default function EscalaClient() {
  const [cad, setCad] = useState<Cadastro>(SEED_CADASTRO);
  const [escalas, setEscalas] = useState<Record<string, Escala>>({});
  // Afastamentos do PLANO (férias/LP das equipes) — o motor remove o ausente.
  const [planoAfast, setPlanoAfast] = useState<Afastamento[]>([]);
  const [planoLido, setPlanoLido] = useState(false);   // sem o plano lido, ninguém "volta" das férias
  /* Afastamentos do plano (ferias/LP/JMS/ficha/baixados) para o motor. Tambem
     e chamado de novo depois de ligar/desligar a chave de "baixado". */
  const carregarPlanoAfast = useCallback(async () => {
    try {
      const r = await fetch("/api/escala/afastamentos-plano");
      const d = r.ok ? await r.json() : null;
      if (Array.isArray(d?.afastamentos)) { setPlanoAfast(d.afastamentos as Afastamento[]); if (!d._erro) setPlanoLido(true); }
    } catch { /* fica com o que ja tinha */ }
  }, []);
  // Reducao judicial (idPmma -> percentual/mes) — mesclado no cadEff em memoria.
  const [reducaoJudicial, setReducaoJudicial] = useState<Record<string, number>>({});
  const [reducaoVigencia, setReducaoVigencia] = useState<Record<string, VigenciaTeto>>({});
  const [diasPermitidos, setDiasPermitidos] = useState<Record<string, number[]>>({});
  const [funcaoFixa, setFuncaoFixa] = useState<Record<string, string>>({});
  const [giroSemanal, setGiroSemanal] = useState<Record<string, GiroSemanal>>({});
  const [data, setData] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [aba, setAba] = useState<"dia" | "config" | "chefe">("dia");
  // Folha da escala: medida para avisar quando o conteúdo passa de 1 página.
  const folhaRef = useRef<HTMLDivElement>(null);
  // Brasoes: arquivos fixos do sistema (public/brasoes) \u2014 aparecem em todos os PCs.
  const [brasoes, setBrasoes] = useState<Brasoes>({
    pmma: "/brasoes/pmma-190.jpg",
    ma: "/brasao-estado-ma.png", // centro = Governo do Estado (armas do MA)
    bpm: "/brasoes/brasao-18bpm.png",
    vistoCmt: "/brasoes/assinatura-cmt.png",
    assinaturaChefe: "",
  });
  // Chefe do P/1: carregado do servidor (aba "Chefe do P1"), igual em todo PC.
  // Estes valores sao apenas o padrao inicial antes do carregamento \u2014 o valor
  // real vem da config "escala_chefe_p1" (campo unico, editavel na aba).
  const [chefe, setChefe] = useState<Chefe>({ nome: "1\u00ba TEN QOEM PAULO SILAS BARROS DE BRITO JUNIOR", funcao: "CHEFE DO P/1 DO 18\u00ba BPM", assinatura: "", assinarGov: false, cmtAssinatura: "/brasoes/assinatura-cmt.png", cmtModo: "sigep", comandante: "TEN CEL QOEM FL\u00c1VIO DE CARVALHO RAMOS" });
  // Assinatura AVAN\u00c7ADA SIGEP da escala do dia (Chefe do P/1 e Cmt), por data.
  type AssRec = { id: string; token: string; nome: string; cargo: string; em: string };
  const [assEscala, setAssEscala] = useState<{ chefe_p1?: AssRec; cmt?: AssRec }>({});
  const [assinarPapel, setAssinarPapel] = useState<null | "chefe_p1" | "cmt">(null);
  const [senhaAssEsc, setSenhaAssEsc] = useState("");
  const [assinandoEsc, setAssinandoEsc] = useState(false);
  const [assEscMsg, setAssEscMsg] = useState("");
  const [chefeSalvando, setChefeSalvando] = useState(false);
  const [chefeMsg, setChefeMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  /* Trava de segurança: a tela só GRAVA aquilo que conseguiu LER antes.
     Sem isso, uma leitura que falhou (banco fora do ar, sessão sem permissão)
     deixava a tela vazia/com o exemplo, e a primeira edição gravava esse vazio
     por cima da escala boa de todo mundo. */
  const [avisoCarga, setAvisoCarga] = useState<string | null>(null);
  const [efetivo, setEfetivo] = useState<Militar[]>([]);
  const [efErro, setEfErro] = useState<string | null>(null);
  const [migrado, setMigrado] = useState(false);
  const [diasProntos, setDiasProntos] = useState(false);   // a escala já chegou do servidor
  const [joeLista, setJoeLista] = useState<JoeLite[]>([]);

  /* Salva sozinho (com backup local), junta com o que outro computador gravou
     e insiste quando falha — ver lib/gravacaoEscala. Só grava depois de uma
     leitura que deu certo: quem libera é o definir(), na carga. */
  const avisoGravacao = useRef(false);           // o aviso na tela é de gravação? some quando gravar
  const falhouGravar = (texto: string) => { avisoGravacao.current = true; setAvisoCarga(texto); };
  const gravou = (chaveLocal: string) => (v: unknown) => {
    if (avisoGravacao.current) { avisoGravacao.current = false; setAvisoCarga(null); }
    try { localStorage.setItem(chaveLocal, JSON.stringify(v)); } catch {}
    avisarMudanca("escala");                     // as outras abas atualizam na hora
  };
  const gravDias = useGravacao<Record<string, Escala>>({
    url: "/api/escala-dias", campo: "escalas", valor: ready ? escalas : null, setValor: setEscalas, atraso: 900,
    falha: "Não consegui salvar a escala no servidor.", aoGravar: gravou("sigep_escalas"), aoFalhar: falhouGravar,
  });
  const gravCad = useGravacao<Cadastro>({
    url: "/api/escala-config", campo: "cad", valor: ready ? cad : null, setValor: setCad, atraso: 800,
    falha: "Não consegui salvar as equipes no servidor.", aoGravar: gravou("sigep_cadastro"), aoFalhar: falhouGravar,
  });

  // Lembra a ultima data mexida, para reabrir nela na proxima vez.
  // Pula a 1a execucao para nao sobrescrever a data salva antes de le-la.
  const primeiraData = useRef(true);
  useEffect(() => {
    if (primeiraData.current) { primeiraData.current = false; return; }
    try { localStorage.setItem("sigep_escala_ultima_data", data); } catch {}
  }, [data]);

  useEffect(() => {
    try {
      const qd = new URLSearchParams(window.location.search).get("data");
      if (qd && /^\d{4}-\d{2}-\d{2}$/.test(qd)) {
        setData(qd);
      } else {
        // sem data na URL: abre na ultima data que o usuario mexeu (este navegador)
        const ld = localStorage.getItem("sigep_escala_ultima_data");
        if (ld && /^\d{4}-\d{2}-\d{2}$/.test(ld)) setData(ld);
      }
    } catch {}
    // Afastamentos do plano (férias/LP) para o motor pular o ausente.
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
    /* Dias salvos vem do servidor (migra o localStorage antigo se preciso).

       A regra que faltava aqui: só liberamos a GRAVAÇÃO depois de uma leitura
       que deu certo. Enquanto a leitura falha, a tela nunca escreve — porque
       o que ela tem na mão não é a escala, é a falta dela. */
    (async () => {
      try {
        const r = await fetch("/api/escala-dias");
        if (r.ok) {
          const d = await r.json();
          if (d && d.escalas && typeof d.escalas === "object") {
            setEscalas(d.escalas);
            gravDias.definir(d.escalas, String(d.versao || ""));
            setDiasProntos(true);
            if (Object.keys(d.escalas).length > 0) return;
          }
        } else {
          setAvisoCarga("Não consegui ler a escala salva no servidor. O que está na tela pode estar incompleto — recarregue a página antes de editar.");
          return;   // sem leitura boa: não mexe no localStorage nem grava nada
        }
      } catch {
        setAvisoCarga("Não consegui falar com o servidor. O que está na tela pode estar incompleto — recarregue a página antes de editar.");
        return;
      }
      // Servidor respondeu certo e está vazio: aí sim vale migrar o backup local.
      try {
        const eLS = localStorage.getItem("sigep_escalas");
        if (eLS) {
          const parsed = JSON.parse(eLS);
          if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
            setEscalas(parsed);                  // difere do servidor (vazio): é gravado sozinho
          }
        }
      } catch {}
    })();
    // Equipes/afastamentos vem do servidor (migra o localStorage antigo se preciso).
    (async () => {
      let versaoVazia = "";
      try {
        const r = await fetch("/api/escala-config");
        if (r.ok) {
          const d = await r.json();
          versaoVazia = String(d?.versao || "");
          if (d && d.cad) {
            setCad(d.cad);
            gravCad.definir(d.cad, versaoVazia);
            setReady(true);
            return;
          }
        } else {
          /* Sem as equipes de verdade a folha sai com os nomes de EXEMPLO, que
             foi o que assustou o P/1: "sumiu o nome de todos os escalados".
             Avisa e trava a gravação em vez de deixar o exemplo virar verdade. */
          setAvisoCarga("Não consegui ler as equipes salvas no servidor. Os nomes na tela NÃO são a escala real — recarregue a página.");
          setReady(true);
          return;
        }
      } catch {
        setAvisoCarga("Não consegui falar com o servidor. Os nomes na tela NÃO são a escala real — recarregue a página.");
        setReady(true);
        return;
      }
      // Instalação nova de verdade: o servidor respondeu e não tem nada.
      gravCad.definir(SEED_CADASTRO, versaoVazia);
      try {
        const cLS = localStorage.getItem("sigep_cadastro");
        if (cLS) setCad(JSON.parse(cLS));        // difere do exemplo: é gravado sozinho
      } catch {}
      setReady(true);
    })();
  }, [carregarPlanoAfast]); // estável (useCallback sem dependências): roda uma vez

  /* Atualização ao vivo a cada 3s. O que outro computador gravou entra na tela
     mesmo no meio de uma edição: as duas são juntadas (lib/gravacaoEscala).

     Rápido sem ser pesado: quem pergunta é o pulso do sistema (lib/sincronia),
     que traz apenas as ASSINATURAS da escala — uns 70 bytes. A escala inteira
     só é baixada quando a assinatura difere da que a tela tem na mão. E quem
     pergunta é uma aba só: as demais recebem dela, no mesmo instante. */
  const puxando = useRef(false);
  usePulso(async (p) => {
    if (!p.escala || puxando.current) return;   // não empilha se a rede estiver lenta
    puxando.current = true;
    try {
      if (gravDias.pronto() && p.escala.dias !== gravDias.versao()) await gravDias.atualizar();
      if (gravCad.pronto() && p.escala.cad !== gravCad.versao()) await gravCad.atualizar();
    } catch { /* rede caiu: o próximo pulso tenta de novo */ }
    finally { puxando.current = false; }
  }, { escala: true });

  // Chefe do P/1: vem do servidor (aba "Chefe do P1"), igual em todos os PCs.
  useEffect(() => {
    fetch("/api/escala-chefe")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && (d.nome || d.funcao)) {
          setChefe({
            nome: d.nome || "",
            funcao: d.funcao || "",
            assinatura: d.assinatura || "",
            assinarGov: d.assinarGov === true,
            cmtAssinatura: d.cmtAssinatura || "/brasoes/assinatura-cmt.png",
            cmtModo: (["imagem", "sigep", "gov"].includes(d.cmtModo) ? d.cmtModo : "sigep") as CmtModo,
            comandante: d.comandante || "TEN CEL QOEM FLÁVIO DE CARVALHO RAMOS",
          });
        }
      })
      .catch(() => {});
  }, []);

  // Brasoes da escala: vem do servidor (igual em todos os PCs). Se alguem
  // trocar um brasao, e salvo no banco e reflete em todos os computadores.
  useEffect(() => {
    fetch("/api/escala-brasoes")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.brasoes) {
          setBrasoes((b) => ({ ...b, pmma: d.brasoes.pmma || b.pmma, ma: d.brasoes.ma || b.ma, bpm: d.brasoes.bpm || b.bpm }));
        }
      })
      .catch(() => {});
  }, []);

  // sobe a imagem da assinatura do chefe (guardada como data URL, salva no servidor)
  const pickAssinaturaChefe = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => setChefe((c) => ({ ...c, assinatura: String(r.result) }));
      r.readAsDataURL(f);
    };
    inp.click();
  };

  // sobe a assinatura do Cmt (VISTO), guardada no servidor junto com o chefe.
  const pickCmtAssinatura = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => setChefe((c) => ({ ...c, cmtAssinatura: String(r.result) }));
      r.readAsDataURL(f);
    };
    inp.click();
  };

  const salvarChefe = async () => {
    setChefeSalvando(true);
    setChefeMsg(null);
    try {
      const r = await fetch("/api/escala-chefe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(chefe),
      });
      const d = await r.json().catch(() => ({}));
      setChefeMsg(r.ok ? "Chefe salvo. Aparece em todos os computadores." : (d.error || "Falha ao salvar."));
    } catch {
      setChefeMsg("Falha ao salvar.");
    } finally {
      setChefeSalvando(false);
      setTimeout(() => setChefeMsg(null), 4000);
    }
  };

  // Carrega o efetivo real do Cadastro (Prisma) via API.
  useEffect(() => {
    let vivo = true;
    fetch("/api/efetivo")
      .then((r) => (r.ok ? r.json() : Promise.reject("HTTP " + r.status)))
      .then((d) => { if (vivo) setEfetivo((d.efetivo || d || []) as Militar[]); })
      .catch((err) => { if (vivo) setEfErro(String(err)); });
    return () => { vivo = false; };
  }, []);

  // Carrega os JOE (para a escala da JOE/RENE). Admin ve os candidatos.
  useEffect(() => {
    let vivo = true;
    fetch("/api/joe")
      .then((r) => (r.ok ? r.json() : Promise.reject("HTTP " + r.status)))
      .then((d) => { if (vivo) setJoeLista((d.joe || []) as JoeLite[]); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  // Ferias em datas soltas (avulsas): entram como AFASTAMENTO de "ferias" na
  // escala, para o rodizio pular e o expediente herdado nao carregar quem esta
  // de ferias. Nao alteram o cad salvo (sao derivadas em memoria).
  const [feriasAvulsas, setFeriasAvulsas] = useState<{ idPmma: string; inicio: string; fim: string }[]>([]);
  useEffect(() => {
    let vivo = true;
    fetch("/api/ferias/avulsas")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && Array.isArray(d?.avulsas)) setFeriasAvulsas(d.avulsas); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  const efMap = useMemo(() => {
    const m: Record<string, Militar> = {};
    for (const x of efetivo) m[x.id] = x;
    return m;
  }, [efetivo]);

  // ID -> nome formatado. Se o token nao for um ID conhecido, devolve ele
  // mesmo (compatibilidade com dados antigos baseados em texto).
  const nomeDe = useMemo<NomeDe>(() => {
    return (token: string) => {
      if (!token) return "";
      if (token.startsWith("__FOLGA")) return "Folga";
      const m = efMap[token];
      return m ? fmtMilitar(m) : token;
    };
  }, [efMap]);

  // Converte um token antigo (nome em texto) para o ID PMMA correspondente.
  const migraToken = useMemo(() => {
    return (token: string): string => {
      if (!token || efMap[token]) return token; // ja e ID
      const t = token.trim();
      const barra = t.match(/\d{1,4}\/\d{2}/);
      if (barra) {
        const hit = efetivo.find((m) => (m.numeroBarra || "").trim() === barra[0]);
        if (hit) return hit.id;
      }
      const exato = efetivo.find((m) => fmtMilitar(m) === t);
      if (exato) return exato.id;
      const porMat = efetivo.find((m) => (m.matricula || "").trim() && t.includes((m.matricula || "").trim()));
      if (porMat) return porMat.id;
      return token; // mantem como esta (aparece marcado "fora do efetivo")
    };
  }, [efetivo, efMap]);

  // Migra UMA vez, quando o efetivo chega: nomes antigos -> IDs.
  useEffect(() => {
    if (!ready || migrado || efetivo.length === 0) return;
    setCad((prev) => {
      const conv = (arr: string[]) => arr.map(migraToken);
      return {
        ...prev,
        cpu: conv(prev.cpu),
        ftGraduado: conv(prev.ftGraduado),
        ftMotorista: conv(prev.ftMotorista),
        ftPatrulheiro: conv(prev.ftPatrulheiro),
        rpAdjunto: conv(prev.rpAdjunto),
        rpMotorista: conv(prev.rpMotorista),
        rpPatrulheiro: conv(prev.rpPatrulheiro),
        guardaPermanente: conv(prev.guardaPermanente),
        inteligencia: conv(prev.inteligencia),
        rotemEquipes: prev.rotemEquipes.map((eq) => ({ ...eq, militares: conv(eq.militares) })),
        afastamentos: prev.afastamentos.map((a) => ({ ...a, militar: migraToken(a.militar) })),
      };
    });
    setMigrado(true);
  }, [ready, migrado, efetivo, migraToken]);

  // nome formatado -> ID, para detectar conflito a partir do texto da folha.
  const nameToId = useMemo(() => {
    const m: Record<string, string> = {};
    for (const x of efetivo) m[fmtMilitar(x)] = x.id;
    return m;
  }, [efetivo]);

  /* Quem é o militar escrito num campo da folha. O nome exato do cadastro
     resolve direto; o texto digitado à mão ("2º Sgt. PM nº 122/07- Júlio",
     "Asp Of QOEM Macedo") é lido pelo Nº/barra ou pelo nome de guerra
     (lib/escalaTextoMilitar). Sem resposta única, devolve o próprio texto. */
  const idDe = useMemo(() => {
    const cache: Record<string, string> = {};
    return (n: string): string => {
      if (!n) return "";
      if (nameToId[n]) return nameToId[n];
      if (!(n in cache)) cache[n] = idDoTextoEscala(n, efetivo) || n;
      return cache[n];
    };
  }, [nameToId, efetivo]);

  // Cadastro EFETIVO para os calculos: o cad salvo + as ferias avulsas como
  // afastamentos "ferias" (derivadas em memoria, nunca salvas de volta). Assim o
  // rodizio pula quem esta de ferias e o expediente herdado nao carrega ausentes.
  const cadEff: Cadastro = useMemo(() => {
    const extra: Afastamento[] = feriasAvulsas
      .filter((a) => a.idPmma && a.inicio && a.fim)
      .map((a) => ({ militar: a.idPmma, tipo: "ferias", inicio: a.inicio, fim: a.fim }));
    const todos = [...extra, ...planoAfast];
    const temRj = Object.keys(reducaoJudicial).length > 0;
    const temDp = Object.keys(diasPermitidos).length > 0;
    const temFf = Object.keys(funcaoFixa).length > 0;
    const temGs = Object.keys(giroSemanal).length > 0;
    if (todos.length === 0 && !temRj && !temFf && !temGs) return cad;
    return {
      ...cad,
      afastamentos: [...(cad.afastamentos || []), ...todos],
      ...(temRj ? { reducaoJudicial, reducaoVigencia } : {}),
      ...(temDp ? { diasPermitidos } : {}),
      ...(temFf ? { funcaoFixa } : {}),
      ...(temGs ? { giroSemanal } : {}),
    };
  }, [cad, feriasAvulsas, planoAfast, reducaoJudicial, reducaoVigencia, diasPermitidos, funcaoFixa, giroSemanal]);

  /* EXPEDIENTE do dia (CMT, SUBCMT, FT, ADM, P1, P3, P4, Ronda Escolar,
     Patrulha Maria da Penha) — texto herdado do dia anterior. Para cada nome
     reconhecido no cadastro:
       · de FÉRIAS/afastado no dia → sai (com permuta ativa, fica: quem cobre
         é o permutado) e fica guardado em `fora`: voltou ou adiou as férias,
         o nome retorna sozinho ao mesmo lugar (lib/expedienteRetorno);
       · posto desatualizado (promoção: Asp → 2º Ten) → vira o nome atual do
         cadastro.
     `cpuNome`: o oficial de CPU do dia folga o expediente (só no dia novo). */
  const ajustaExpediente = (expIn: Expediente, iso: string, cpuNome = ""): { exp: Expediente; mudou: boolean } => {
    const exp = JSON.parse(JSON.stringify(expIn || {})) as Expediente;
    let mudou = false;
    const fora: ForaDoExpediente[] = [...(exp.fora || [])];
    const saiu = (f: ForaDoExpediente) => { const i = fora.findIndex((x) => x.id === f.id); if (i >= 0) fora.splice(i, 1); fora.push(f); mudou = true; };
    const real = (n: string) => { const id = idDe(n); return efMap[id] ? id : ""; };
    /* O posto escrito ficou para trás (promoção: "Asp Of QOEM Macedo" e o
       cadastro já diz 2º Tenente)? Devolve o nome atual. Mesmo posto, o texto
       fica como o P/1 escreveu ("Major" não vira "Maj"). */
    const promovido = (n: string, id: string): string => {
      const naFolha = classificarPatente(n).ordem;
      const noCadastro = classificarPatente(efMap[id]?.postoGrad || "").ordem;
      return naFolha !== 99 && noCadastro !== 99 && naFolha !== noCadastro ? nomeDe(id) : "";
    };
    // o SUBCMT da FT saiu da folha: de hoje em diante não herda nem guarda nome
    if (asSlots(exp.subcmtFt).some((sl) => semTags(sl?.titular || "").trim())) { exp.subcmtFt = []; mudou = true; }
    const LISTAS: (keyof Expediente)[] = ["cmtFt", "adm", "p1", "p3", "p4", "rondaEscolar", "patrulha"];
    const COM_CPU = new Set<keyof Expediente>(["p1", "p3", "p4", "rondaEscolar", "patrulha"]);
    for (const k of LISTAS) {
      const cur = asSlots((exp as any)[k]);
      const out: Slot[] = [];
      for (const [pos, sl] of cur.entries()) {
        const n = semTags(sl?.titular || "").trim();
        if (!n) { out.push(sl); continue; }                       // linha em branco fica
        const id = real(n);
        if (cpuNome && COM_CPU.has(k) && n === cpuNome) { mudou = true; if (id) saiu({ campo: k, id, nome: n, pos, folga: iso }); continue; }
        if (!id) { out.push(sl); continue; }                      // não reconhecido: fica como está
        const permutado = !!(sl?.permuta && semTags(String(sl.permuta)).trim());
        if (!permutado && afastado(id, iso, cadEff.afastamentos)) { saiu({ campo: k, id, nome: n, pos }); continue; }
        const atual = promovido(n, id);
        if (atual) { out.push({ ...sl, titular: atual }); mudou = true; }
        else out.push(sl);
      }
      if (!Array.isArray((exp as any)[k])) mudou = true;
      // FT/ADM podem ficar vazios; as seções da folha guardam uma linha em branco
      (exp as any)[k] = out.length ? out : (COM_CPU.has(k) ? [s()] : []);
    }
    for (const k of ["cmt", "subcmt"] as const) {
      const n = semTags(String(exp[k] || "")).trim();
      const id = n ? real(n) : "";
      if (!id) continue;
      if (afastado(id, iso, cadEff.afastamentos)) { exp[k] = ""; saiu({ campo: k, id, nome: n, pos: 0 }); continue; }
      const atual = promovido(n, id);
      if (atual) { exp[k] = atual; mudou = true; }
    }
    // quem voltou (ou adiou as férias) retorna ao lugar
    exp.fora = planoLido ? devolverAoExpediente(exp, fora, {
      iso, cpuNome, idDe, afastado: (id) => afastado(id, iso, cadEff.afastamentos),
      nomeAtual: (n, id) => promovido(n, id) || n,
    }) : fora;
    if (JSON.stringify(exp.fora) !== JSON.stringify(expIn?.fora || [])) mudou = true;
    return { exp, mudou };
  };

  // Auto-preenche na FOLHA os campos vindos do QUADRO (FT, RP, Guarda,
  // Inteligência) que estão VAZIOS, para os dias de HOJE em diante já salvos.
  // Assim, ao INSERIR um novo componente no quadro (ex.: FT-Armeiro/Patrulheiro
  // de amanhã), ele entra sozinho na escala diária — sem sobrescrever o que já
  // está preenchido nem o que você editou à mão. Usa o MESMO motor da prévia
  // (novaEscala), então não há divergência de equipe do dia.
  useEffect(() => {
    if (!ready) return;
    const hj = toISO(new Date());
    const vazioSlot = (sl: any) => !semTags(sl?.titular || "").trim();
    const vaziaLista = (arr: any) =>
      !Array.isArray(arr) || arr.length === 0 || arr.every((x: any) => !semTags(x?.titular || "").trim());
    const CAMPOS_UM: (keyof Escala)[] = ["ftGraduado", "ftMotorista", "rpAdjunto", "rpMotorista"];
    // ftPatrulheiro agora é lista (permite acrescentar patrulheiros na folha).
    const CAMPOS_LISTA: (keyof Escala)[] = ["ftPatrulheiro", "rpPatrulheiro", "guardaPermanente", "inteligencia"];
    setEscalas((prev) => {
      let mudou = false;
      const next: Record<string, Escala> = { ...prev };
      let expAnterior: Expediente | null = null;   // o do último dia salvo antes deste
      for (const iso of Object.keys(prev).sort()) {
        if (iso < hj) { expAnterior = prev[iso]?.expediente || expAnterior; continue; }
        const base = novaEscala(iso, cadEff, nomeDe);
        let dia = prev[iso];
        let diaMud = false;
        const clonar = () => { if (!diaMud) { dia = JSON.parse(JSON.stringify(dia)); diaMud = true; } };
        // O titular do slot entrou de FÉRIAS/afastamento depois de o dia ser salvo?
        // (se há permuta ativa, quem cobre é o permutado — mantém o slot).
        const afastNoDia = (sl: any) => {
          const n = semTags(sl?.titular || "").trim();
          if (!n) return false;
          if (sl?.permuta && semTags(String(sl.permuta)).trim()) return false;
          return afastado(idDe(n), iso, cadEff.afastamentos);
        };
        for (const k of CAMPOS_UM) {
          if (vazioNaMao(dia, k)) continue;      // o escalante deixou vazio de propósito
          const cur = (dia as any)[k];
          if (vazioSlot(cur) && !vazioSlot((base as any)[k])) {
            clonar(); (dia as any)[k] = (base as any)[k];
          } else if (afastNoDia(cur)) {
            // saiu de férias/LP: substitui pelo do quadro (que já exclui ausentes).
            clonar(); (dia as any)[k] = (base as any)[k];
          }
        }
        for (const k of CAMPOS_LISTA) {
          if (vazioNaMao(dia, k)) continue;
          const cur = asSlots((dia as any)[k]);
          if (vaziaLista(cur) && !vaziaLista((base as any)[k])) {
            clonar(); (dia as any)[k] = (base as any)[k];
          } else {
            const semAf = cur.filter((sl) => !afastNoDia(sl));
            if (semAf.length !== cur.length) {
              clonar(); (dia as any)[k] = semAf.length ? semAf : (base as any)[k];
            } else if (!Array.isArray((dia as any)[k])) {
              clonar(); (dia as any)[k] = cur; // normaliza Slot antigo -> lista
            }
          }
          // Turno fixo: chegou o dia permitido de alguem com essa funcao como
          // extra — garante que ele entra, somando (sem tirar quem ja esta).
          const atual = asSlots((dia as any)[k]);
          const idsAtuais = new Set(
            atual.map((sl) => { const n = semTags(sl?.titular || "").trim(); return n ? idDe(n) : ""; }).filter(Boolean)
          );
          const faltando = extrasDoDia(k, iso, cadEff).filter((id) => !idsAtuais.has(id));
          if (faltando.length) {
            clonar();
            const preenchidos = asSlots((dia as any)[k]).filter((sl) => semTags(sl?.titular || "").trim());
            (dia as any)[k] = [...preenchidos, ...faltando.map((id) => s(nomeDe(id)))];
          }
        }
        // Expediente: sai quem entrou de férias (CMT, SUBCMT, FT, P1, P3, P4,
        // Ronda, Patrulha) e o nome desatualizado (promoção) é corrigido.
        if (dia.expediente) {
          let exp = dia.expediente;
          // folha futura de antes do `fora`: acha, uma vez, quem sumiu dela
          const conserta = planoLido && iso > hj && !exp.fora && !!expAnterior && Object.keys(efMap).length > 0;
          if (conserta) exp = { ...exp, fora: acharPerdidos(exp, expAnterior, {
            iso, idDe, cpuId: idDe(semTags(dia.cpuDeDia?.titular || "").trim()), conhecido: (id) => !!efMap[id],
            afastado: (id) => afastado(id, iso, cadEff.afastamentos),
          }) };
          const aj = ajustaExpediente(exp, iso);
          if (aj.mudou || conserta) { clonar(); dia.expediente = aj.exp; }
          expAnterior = dia.expediente;
        }
        const marcado = marcarDispensas(dia, (n) => dispensadoNoDia(idDe(n), iso, cadEff.afastamentos));
        if (marcado !== dia) { dia = marcado; diaMud = true; }
        if (diaMud) { next[iso] = dia; mudou = true; }
      }
      return mudou ? next : prev;
    });
  }, [ready, cadEff, nomeDe, nameToId, idDe, efMap, planoLido]);

  // Semente de um dia AINDA NAO salvo: gera o dia pelo motor (rodizio 24/72,
  // CPU, RP, FT, ROTEM avançam sozinhos) e HERDA o EXPEDIENTE (P1/P3/P4/Ronda/
  // Patrulha + Cmt/Subcmt) do ULTIMO dia salvo — assim o admin nao refaz todo
  // dia a mesma parte manual, so ajusta. O oficial de CPU do novo dia folga o
  // expediente e quem esta de FÉRIAS/afastado no dia sai automaticamente.
  const escalaSeed = (iso: string): Escala => {
    const base = novaEscala(iso, cadEff, nomeDe);
    const chaves = Object.keys(escalas).filter((k) => k < iso).sort();
    const prev = chaves.length ? escalas[chaves[chaves.length - 1]] : null;
    // remove o oficial de CPU e quem esta afastado (ferias/etc.) neste dia e
    // atualiza o nome de quem foi promovido
    const cpuNome = semTags(base.cpuDeDia?.titular || "").trim();
    base.expediente = ajustaExpediente(prev?.expediente || base.expediente, iso, cpuNome).exp;
    return base;
  };

  /* Um dia gravado pelo MAPA (editor de dia / arraste) traz so as funcoes que
     o mapa conhece — nao traz expediente, ROTEM, reforco, JOE. Usado como
     esta, a folha quebrava inteira ao procurar esses campos.

     Aqui o dia salvo e completado com a semente do rodizio: o que o mapa
     gravou manda, e o resto vem do automatico. Isso tambem CONSERTA os dias
     que ja foram gravados pela metade — eles voltam a abrir sozinhos. */
  const diaSalvo = escalas[data];
  const eBaseRaw: Escala = !diaSalvo
    ? escalaSeed(data)
    : (diaSalvo.expediente ? diaSalvo : { ...escalaSeed(data), ...diaSalvo });
  // Normaliza o ftPatrulheiro para lista (dias salvos antigos guardam Slot único).
  const eBase: Escala = Array.isArray(eBaseRaw.ftPatrulheiro)
    ? eBaseRaw
    : { ...eBaseRaw, ftPatrulheiro: asSlots(eBaseRaw.ftPatrulheiro) };
  // Excecao do CPU editada na linha do Mapa vale tambem para dias ja salvos,
  // mantendo Mapa e escala diaria consistentes.
  const ovrCpuDia = cad.cpuOverrides?.[data];
  const eSalva: Escala = ovrCpuDia === undefined
    ? eBase
    : { ...eBase, cpuDeDia: { ...eBase.cpuDeDia, titular: ovrCpuDia ? (ovrCpuDia.startsWith("__FOLGA") ? "Folga" : nomeDe(ovrCpuDia)) : "" } };
  // JOE: funcoes e CMT da operacao preenchidos pela posicao, quando vazios
  const e: Escala = comPadroesJoe(eSalva, efMap, joeLista.find((j) => j.id === eSalva.joeId));

  /* Antes de a escala chegar do servidor não se edita: o que fosse feito agora
     seria trocado pelo que está vindo, e se perderia sem ninguém notar. */
  const podeEditar = (): boolean => {
    if (gravDias.pronto()) return true;
    avisar("A escala ainda está carregando. Espere um instante e tente de novo; se demorar, recarregue a página.", "atencao");
    return false;
  };
  const editE = (fn: (d: Escala) => void) => {
    if (!podeEditar()) return;
    setEscalas((prev) => {
      const base: Escala = prev[data] != null
        ? (JSON.parse(JSON.stringify(prev[data])) as Escala)
        : escalaSeed(data);
      fn(base);
      return { ...prev, [data]: base };
    });
  };

  const gerarAutomatica = async () => {
    if (!podeEditar()) return;
    const permutas = CAMPOS_SLOT_PERMUTA.flatMap((c) => asSlots((e as any)[c]))
      .filter((sl) => semTags(sl?.permuta || "").trim())
      .map((sl) => `${semTags(sl.permuta || "").trim()} no lugar de ${semTags(sl.titular || "").trim()}`);
    if (escalas[data] && permutas.length && !await confirmar(
      `Esta folha tem ${permutas.length} permuta${permutas.length > 1 ? "s" : ""}:\n\n${permutas.map((t) => "• " + t).join("\n")}\n\nGerar a escala de novo tira ${permutas.length > 1 ? "essas permutas" : "essa permuta"} da folha. Gerar mesmo assim?`,
      { rotuloOk: "Gerar de novo", perigo: true })) return;
    setEscalas((prev) => {
      const nova = novaEscala(data, cadEff, nomeDe);
      nova.expediente = ajustaExpediente(nova.expediente, data).exp;
      return { ...prev, [data]: nova };
    });
  };

  /* DISPENSA aprovada (apreensão de arma): registro de UM dia. O militar
     continua na folha, com a marca ao lado do nome (lib/escalaMotor). */
  const dispensarNoDia = (militar: string, dia: string, ligar: boolean) => setCad((c) => {
    const resto = (c.afastamentos || []).filter((a) => !(a.militar === militar && a.origem === ORIGEM_DISPENSA && a.inicio === dia));
    return { ...c, afastamentos: ligar ? [...resto, { militar, tipo: "outro", inicio: dia, fim: dia, rotulo: "Dispensa do serviço", sigla: "DISP", origem: ORIGEM_DISPENSA }] : resto };
  });

  /* Tira uma permuta da folha de OUTRO dia (a data dela mudou na planilha). O titular volta. */
  const tirarPermutaDoDia = (dia: string, titularId: string, substitutoId: string) => setEscalas((prev) => {
    if (!prev[dia]) return prev;
    const d = JSON.parse(JSON.stringify(prev[dia])) as Escala;
    const v = acharVagaDoTitular(d, titularId, idDe);
    if (!v || idDe(semTags(v.slot.permuta || "").trim()) !== substitutoId) return prev;
    v.slot.permuta = null; v.slot.status = null;
    return { ...prev, [dia]: d };
  });

  /* A FOLHA MUDOU DEPOIS DE PUBLICADA? A tropa vê a versão publicada; permuta
     aprovada depois só aparece para ela quando a escala é publicada de novo. */
  const [publicada, setPublicada] = useState<{ data: string; em: string; escala: any } | null>(null);
  const verPublicada = useCallback(async (dia: string) => {
    if (dia < toISO(new Date())) { setPublicada(null); return; }
    try {
      const r = await fetch(`/api/publicacoes?vigente=${dia}`, { cache: "no-store" });
      const v = r.ok ? (await r.json()).vigente : null;
      setPublicada(v?.escala ? { data: dia, em: v.publicadoEm || "", escala: v.escala } : null);
    } catch { setPublicada(null); }
  }, []);
  useEffect(() => { verPublicada(data); }, [data, verPublicada]);
  const mudouDepoisDePublicar = useMemo(() => {
    if (!publicada || publicada.data !== data || !efetivo.length || !escalas[data]) return [] as string[];
    const de = (dia: any) => CAMPOS_SLOT_PERMUTA.flatMap((c) => asSlots(dia?.[c]).map(quemServe).filter(Boolean).map((n) => `${c}|${idDe(n)}`));
    const antes = de(publicada.escala), agora = de(e);
    const nome = (k: string) => { const id = k.slice(k.indexOf("|") + 1); return efMap[id] ? fmtMilitar(efMap[id]) : id; };
    return [
      ...agora.filter((k) => !antes.includes(k)).map((k) => `entrou ${nome(k)}`),
      ...antes.filter((k) => !agora.includes(k)).map((k) => `saiu ${nome(k)}`),
    ];
  }, [publicada, data, e, escalas, idDe, efMap, efetivo.length]);

  // Monta a escala da JOE (print 4) a partir dos aprovados do JOE selecionado.
  const montarDaJoe = (joeId: string) => {
    const joe = joeLista.find((j) => j.id === joeId);
    if (!joe) return;
    const aprovados = (joe.candidatos || []).filter((c) => c.status === "aprovado");
    const rows: JoeEscalaLinha[] = aprovados.map((c) => {
      const m = c.efetivoId ? efMap[c.efetivoId] : null;
      return {
        nome: m?.nome || c.ficha?.nome || c.extNome || "",
        id: c.efetivoId || c.extMatricula || "",
        cpf: m ? formatCpf(m.cpf || "") : "",
        local: "",   // vazio = segue o LOCAL DO EVENTO
        horario: joe.horario || "",
        funcao: "",
      };
    });
    editE((d) => {
      d.joeId = joeId;
      d.joeRows = rows;
      // remontar volta o CMT da operacao para o automatico (1º da tabela)
      d.extraCmtOperacao = "";
      d.extraCmtManual = false;
      d.extraOperacao = joe.evento || "";
      d.extraLocal = joe.local || "";
      d.extraHorario = joe.horario || "";
      // o JOE tem apresentacao? a escala passa a mostrar a dele (continua editavel)
      if (joe.apresentacao) d.extraApresentacao = "";
      if (!d.extraUniforme) d.extraUniforme = "4ªA (ARMADO E EQUIPADO)";
    });
  };

  const pickBrasao = (key: keyof Brasoes) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async () => {
        // padroniza o tamanho do brasao (mesmo molde da sede) antes de salvar
        const valor = await padronizarBrasao(String(key), String(r.result));
        setBrasoes((b) => {
          const novo = { ...b, [key]: valor };
          // pmma/ma/bpm sao os brasoes do cabecalho: salva no banco para
          // refletir em todos os computadores.
          if (key === "pmma" || key === "ma" || key === "bpm") {
            fetch("/api/escala-brasoes", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ brasoes: { pmma: novo.pmma, ma: novo.ma, bpm: novo.bpm } }),
            }).catch(() => {});
          }
          return novo;
        });
      };
      r.readAsDataURL(f);
    };
    inp.click();
  };

  /* Chave "NAO ESCALAR — BAIXADO DO SERVICO ATIVO": o JMS nao tira mais da
     escala; para quem a Junta baixou do servico, o escalante liga esta chave e
     o policial sai da escala em todas as telas (os dias ja salvos de hoje em
     diante perdem o nome dele sozinhos). Pergunta antes. */
  const alternarBaixado = async (id: string, ligar: boolean, nome?: string) => {
    const quem = nome || nomeDe(id);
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

  // Conflitos do dia: alguem escalado na folha enquanto afastado.
  const conflitosDoDia = useMemo(() => {
    const nomes: string[] = [];
    const checa = (sl?: Slot) => {
      if (!sl) return;
      const n = quemServe(sl);   // com permuta, quem importa é o substituto
      if (!n) return;
      const id = idDe(n); // resolve o nome da folha para ID, se possivel
      if (afastado(id, data, cadEff.afastamentos) && !nomes.includes(n)) nomes.push(n);
    };
    checa(e.cpuDeDia); checa(e.rpAdjunto); checa(e.rpMotorista);
    checa(e.ftGraduado); checa(e.ftMotorista);
    asSlots(e.ftPatrulheiro).forEach(checa);
    e.guardaPermanente.forEach(checa); e.rpPatrulheiro.forEach(checa);
    e.inteligencia.forEach(checa); e.rotemMilitares.forEach(checa);
    // tambem confere as seções do expediente (P1/P3/P4/Ronda/Patrulha)
    e.expediente.p1.forEach(checa); e.expediente.p3.forEach(checa); e.expediente.p4.forEach(checa);
    e.expediente.rondaEscolar.forEach(checa); e.expediente.patrulha.forEach(checa);
    return nomes;
  }, [e, data, cadEff.afastamentos, nameToId]);

  /* QUEM FALTA NA FOLHA: o quadro por equipes (equipe do dia) põe o militar
     neste dia, mas a folha SALVA não tem o nome dele em lugar nenhum. Acontece
     quando o dia foi salvo ANTES de o militar entrar no quadro (ex.: ao aprovar
     uma permuta, ao mexer no mapa) — o preenchimento automático só completa
     vagas VAZIAS, para não desfazer o que o escalante editou. O mapa mensal
     mostra o quadro; a folha mostra o que foi salvo; aqui as duas são
     conferidas e a diferença aparece, com o botão para incluir. */
  const faltandoQuadro = useMemo(() => {
    const salvo = escalas[data];
    // só de hoje em diante: dia que já passou é registro, não se mexe nele
    if (!salvo || data < toISO(new Date()) || e.tipo === "extraordinaria" || e.tipo === "joe") return [] as { id: string; nome: string; campo: string; ocupante: string }[];
    const base = novaEscala(data, cadEff, nomeDe);
    const naFolha = new Set<string>();
    const marca = (sl?: Slot | null) => {
      for (const v of [sl?.titular, sl?.permuta]) {
        const n = semTags(String(v || "")).trim();
        if (n) naFolha.add(idDe(n));
      }
    };
    marca(e.cpuDeDia); marca(e.rpAdjunto); marca(e.rpMotorista); marca(e.ftGraduado); marca(e.ftMotorista);
    for (const lista of [e.ftPatrulheiro, e.guardaPermanente, e.rpPatrulheiro, e.inteligencia, e.rotemMilitares]) asSlots(lista).forEach(marca);
    const x = e.expediente;
    if (x) {
      marca(s2(x.cmt)); marca(s2(x.subcmt));
      for (const lista of [x.cmtFt, x.subcmtFt, x.adm, x.p1, x.p3, x.p4, x.rondaEscolar, x.patrulha]) asSlots(lista).forEach(marca);
    }
    const ign = new Set(e.quadroIgnorados || []);
    const out: { id: string; nome: string; campo: string; ocupante: string }[] = [];
    const CAMPOS: (keyof Escala)[] = ["ftGraduado", "ftMotorista", "ftPatrulheiro", "rpAdjunto", "rpMotorista", "rpPatrulheiro", "guardaPermanente", "inteligencia", "rotemMilitares"];
    for (const k of CAMPOS) {
      for (const sl of asSlots((base as any)[k])) {
        const nome = semTags(sl?.titular || "").trim();
        if (!nome) continue;
        const id = idDe(nome);
        if (naFolha.has(id) || ign.has(id) || out.some((o) => o.id === id)) continue;
        const vaga = (e as any)[k];
        const ocupante = Array.isArray(vaga) ? "" : semTags(vaga?.titular || "").trim();
        out.push({ id, nome, campo: String(k), ocupante });
      }
    }
    return out;
  }, [escalas, data, e, cadEff, nomeDe, idDe]);
  const ROTULO_CAMPO: Record<string, string> = {
    ftGraduado: "FT · Graduado", ftMotorista: "FT · Motorista", ftPatrulheiro: "FT · Patrulheiro",
    rpAdjunto: "RP · Adjunto", rpMotorista: "RP · Motorista", rpPatrulheiro: "RP · Patrulheiro",
    guardaPermanente: "Permanência", inteligencia: "Inteligência", rotemMilitares: "ROTEM",
  };
  const incluirDoQuadro = (f: { nome: string; campo: string }) => editE((d) => {
    const k = f.campo as keyof Escala;
    const v = (d as any)[k];
    if (Array.isArray(v) || k === "ftPatrulheiro") {
      const preenchidos = asSlots(v).filter((sl) => semTags(sl?.titular || "").trim());
      (d as any)[k] = [...preenchidos, s(f.nome)];
    } else if (!semTags(v?.titular || "").trim()) {
      (d as any)[k] = s(f.nome);
    }
  });
  const ignorarDoQuadro = (id: string) => editE((d) => {
    d.quadroIgnorados = Array.from(new Set([...(d.quadroIgnorados || []), id]));
  });

  const fimDeSemana = ehFimDeSemana(data);
  const ehExtra = e.tipo === "extraordinaria";
  const ehJoe = e.tipo === "joe";
  const mostraExpediente = !fimDeSemana && !ehExtra && !ehJoe;

  /* Quem está em JMS entre os que SERVEM na folha do dia (as mesmas vagas que
     a folha mostra): aviso SÓ NA TELA, para quem monta a escala. A folha
     impressa, o Word/PDF e a publicada saem normais. */
  const dispensadoHoje = (nome: string) => dispensadoNoDia(idDe(nome), data, cadEff.afastamentos);
  const jmsPorNome = (nome: string) => jmsDoDia(idDe(nome), data, cadEff.afastamentos);
  const jmsNaFolha = useMemo<string[]>(() => {
    if (ehExtra || ehJoe) return [];
    const nomes: string[] = [];
    const checa = (sl?: Slot | null) => {
      const n = quemServe(sl);
      if (n && !nomes.includes(n) && jmsDoDia(idDe(n), data, cadEff.afastamentos)) nomes.push(n);
    };
    checa(e.cpuDeDia); checa(e.rpAdjunto); checa(e.rpMotorista);
    checa(e.ftGraduado); checa(e.ftMotorista);
    asSlots(e.ftPatrulheiro).forEach(checa);
    e.guardaPermanente.forEach(checa); e.rpPatrulheiro.forEach(checa);
    e.inteligencia.forEach(checa); e.rotemMilitares.forEach(checa);
    if (mostraExpediente) {
      const x = e.expediente;
      checa(s2(x.cmt)); checa(s2(x.subcmt));
      for (const lista of [x.cmtFt, x.subcmtFt, x.adm, x.p1, x.p3, x.p4, x.rondaEscolar, x.patrulha]) asSlots(lista).forEach(checa);
    }
    return nomes;
  }, [e, data, cadEff.afastamentos, nameToId, ehExtra, ehJoe, mostraExpediente]);
  const feriadoTexto =
    e.tipo === "facultativo"
      ? `PONTO FACULTATIVO${e.feriadoLabel ? " (" + e.feriadoLabel + ")" : ""}`
      : `FERIADO${e.feriadoLabel ? " (" + e.feriadoLabel + ")" : ""}`;
  const expedienteFeriado = e.tipo !== "normal";

  const escalaSalva = !!escalas[data];

  const baixarEscala = async (fmt: "docx" | "pdf") => {
    try {
      const r = await fetch(`/api/escala/${fmt}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escala: marcarDispensas(e, dispensadoHoje), brasoes, chefe }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `escala-${data}.${fmt}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      avisar("Não foi possível gerar o arquivo. Tente novamente.");
    }
  };

  const publicar = async () => {
    // Se houver conflito (alguém escalado enquanto afastado), avisa e pergunta
    // se publica mesmo assim.
    if (conflitosDoDia.length) {
      const quem = conflitosDoDia.join(", ");
      if (!await confirmar(`⚠️ ATENÇÃO — CONFLITO nesta escala de ${brCurto(data)}:\n\n${quem} está${conflitosDoDia.length > 1 ? "ão" : ""} escalado${conflitosDoDia.length > 1 ? "s" : ""} enquanto afastado${conflitosDoDia.length > 1 ? "s" : ""} (férias/curso/missão/licença).\n\nDeseja PUBLICAR mesmo assim?`)) return;
    } else {
      if (!await confirmar(`Publicar a escala de ${brCurto(data)} no arquivo de Publicações?`)) return;
    }
    // quem tira o serviço nesse dia recebe o aviso no celular
    const nomes = e.tipo === "joe" ? (e.joeRows || []).map((l) => l.nome)
      : e.tipo === "extraordinaria" ? (e.extraReforco || []).map((l) => l.nome)
      : CAMPOS_SLOT_PERMUTA.flatMap((c) => asSlots((e as any)[c]).map(quemServe));
    const servico = Array.from(new Set(nomes.map((n) => (n ? idDe(n) : "")).filter((id) => efMap[id] && !dispensadoNoDia(id, data, cadEff.afastamentos))));
    try {
      const r = await fetch("/api/publicacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escala: marcarDispensas({ ...e, expediente: e.expediente && { ...e.expediente, fora: undefined } }, dispensadoHoje), brasoes, chefe, servico }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      avisar("Escala publicada no arquivo. ✅  Veja em Escalas → Publicações.");
      verPublicada(data);
    } catch {
      avisar("Não foi possível publicar a escala.");
    }
  };

  // Busca as assinaturas avançadas desta escala (por data).
  const carregarAssEscala = (dt: string) => {
    fetch(`/api/assinatura-sigep?tipo=escala&ref=${encodeURIComponent(dt)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { const m: { chefe_p1?: AssRec; cmt?: AssRec } = {}; for (const a of (d?.assinaturas || [])) (m as any)[a.papel] = a; setAssEscala(m); })
      .catch(() => setAssEscala({}));
  };
  useEffect(() => { carregarAssEscala(data); /* eslint-disable-next-line */ }, [data]);

  const assinarEscala = async () => {
    if (!assinarPapel) return;
    setAssinandoEsc(true); setAssEscMsg("");
    try {
      const conteudo = JSON.stringify({ data, tipo: e.tipo, e });
      const resumo = `Escala de Serviço · ${brCurto(data)}${e.tipo && e.tipo !== "normal" ? ` (${e.tipo})` : ""}`;
      const r = await fetch("/api/assinatura-sigep", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ papel: assinarPapel, senha: senhaAssEsc, itens: [{ tipo: "escala", ref: data, conteudo, resumo }] }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setAssEscMsg(d?.error || "Falha ao assinar."); setAssinandoEsc(false); return; }
      setAssEscMsg("✅ Escala assinada pela avançada SIGEP.");
      setSenhaAssEsc(""); setAssinarPapel(null);
      carregarAssEscala(data);
    } catch { setAssEscMsg("Falha ao assinar."); }
    finally { setAssinandoEsc(false); }
  };

  return (
    <EfetivoCtx.Provider value={efetivo}>
    <ReducaoCtx.Provider value={{ pct: reducaoJudicial, vig: reducaoVigencia, dias: diasPermitidos, data, jmsNome: jmsPorNome, dispensado: dispensadoHoje, baixarNome: (n: string) => alternarBaixado(idDe(n), true, n) }}>
    <div className="app-shell">
      <style dangerouslySetInnerHTML={{ __html: comTema(CSS) }} />
      <BarraFormatacao />

      {assinarPapel && (
        <div className="no-print" style={{ position: "fixed", inset: 0, zIndex: 90, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={() => !assinandoEsc && setAssinarPapel(null)}>
          <div style={{ width: "100%", maxWidth: 420, ...fundo("#0F1B2D"), border: corBorda("1px solid #2b3f63"), borderRadius: 14, padding: 18 }} onClick={(ev) => ev.stopPropagation()}>
            <h3 style={{ color: corTexto("#fff"), fontWeight: 700, margin: "0 0 4px" }}>🔏 Assinar {assinarPapel === "chefe_p1" ? "como Chefe do P/1" : "o VISTO do Comandante"}</h3>
            <p style={{ color: corTexto("#94A3B8"), fontSize: letra(12), margin: "0 0 12px" }}>Assinatura <b>avançada SIGEP</b> da escala de <b>{brCurto(data)}</b>. Confirme com a sua senha — sai um carimbo com QR verificável.</p>
            <input type="password" value={senhaAssEsc} onChange={(ev) => setSenhaAssEsc(ev.target.value)} placeholder="Sua senha"
              style={{ width: "100%", boxSizing: "border-box", ...fundo("#0a1626"), color: corTexto("#E8EEF6"), border: corBorda("1px solid #28395a"), borderRadius: 8, padding: "9px 11px", fontSize: letra(14) }} />
            {assEscMsg && <div style={{ color: corTexto(assEscMsg.startsWith("✅") ? "#9fe6bd" : "#ffb3b3"), fontSize: letra(12), marginTop: 8 }}>{assEscMsg}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button className="btn" onClick={() => setAssinarPapel(null)} disabled={assinandoEsc}>Cancelar</button>
              <button className="btn primary" onClick={assinarEscala} disabled={assinandoEsc || !senhaAssEsc}>{assinandoEsc ? "Assinando…" : "Assinar"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Barra principal: o fluxo diario ---- */}
      <div className="toolbar no-print">
        <div className="tb-row">
          <span className="tb-title">SIGEP · Escala de Serviço</span>
          <label className="tb-field">Data<input type="date" value={data} onChange={(ev) => setData(ev.target.value)} /></label>
          <label className="tb-field">Tipo
            <select value={e.tipo} onChange={(ev) => editE((d) => { d.tipo = ev.target.value as Tipo; })}>
              <option value="normal">Normal</option>
              <option value="feriado">Feriado</option>
              <option value="facultativo">Ponto facultativo</option>
              <option value="extraordinaria">Extraordinária</option>
              <option value="joe">Escala da JOE (RENE)</option>
            </select>
          </label>
          {e.tipo !== "normal" && (
            <label className="tb-field">Motivo<input type="text" value={e.feriadoLabel} placeholder="ex: CORPUS CHRISTI" onChange={(ev) => editE((d) => { d.feriadoLabel = ev.target.value; })} /></label>
          )}
          <span className="tb-spacer" />
          <button className="btn gen" onClick={gerarAutomatica} title="Preenche a folha com o resultado do motor para esta data">⚡ Gerar escala</button>
          <button className="btn primary" onClick={() => window.print()}>🖨 Imprimir</button>
          <button className="btn" onClick={() => baixarEscala("docx")} title="Baixar a escala do dia em Word (.docx)">📝 Word</button>
          <button className="btn" onClick={() => baixarEscala("pdf")} title="Baixar a escala do dia em PDF">📄 PDF</button>
          <button className="btn gen" onClick={publicar} title="Arquivar esta escala nas Publicações (histórico oficial)">📢 Publicar</button>
          <button className="btn" onClick={() => { setAssinarPapel("chefe_p1"); setSenhaAssEsc(""); setAssEscMsg(""); }} title="Assinar a escala como Chefe do P/1 (avançada SIGEP)">🔏 Assinar P/1{assEscala.chefe_p1 ? " ✅" : ""}</button>
          <button className="btn" onClick={() => { setAssinarPapel("cmt"); setSenhaAssEsc(""); setAssEscMsg(""); }} title="Assinar o VISTO como Comandante (avançada SIGEP)">🔏 Visto Cmt{assEscala.cmt ? " ✅" : ""}</button>
        </div>
        <div className="tb-row tb-sub">
          <span className="tb-status">
            {escalaSalva
              ? <span className="st-chip ok" title="Esta data já foi gerada/editada e está salva">● Escala salva para {brCurto(data)}</span>
              : <span className="st-chip auto" title="Mostrando o resultado automático do motor; clique em Gerar escala para fixar">○ Prévia automática (não salva)</span>}
          </span>
          <span className="tb-cpu">CPU do dia: <b>{nomeDe(proximoDoPool("cpu", data, cadEff)) || "-"}</b></span>
          {fimDeSemana && <span className="tb-hint">Fim de semana · expediente não entra</span>}
          {conflitosDoDia.length > 0 && (
            <span className="st-chip conf" title={"Escalado durante afastamento: " + conflitosDoDia.join(", ")}>
              ⚠ {conflitosDoDia.length} conflito{conflitosDoDia.length > 1 ? "s" : ""} na folha
            </span>
          )}
          {faltandoQuadro.length > 0 && (
            <span className="st-chip falta" title="O quadro por equipes põe estes militares neste dia, mas a folha salva não tem o nome deles. Veja a lista abaixo.">
              ⚠ {faltandoQuadro.length} do quadro fora da folha
            </span>
          )}
          {jmsNaFolha.length > 0 && (
            <span className="st-chip jms"
              title={jmsNaFolha.map((n) => `${n}: ${textoJms(jmsPorNome(n))}`).join("\n") + "\n\nSó aparece aqui: a escala impressa sai normal."}>
              JMS: {jmsNaFolha.length} na folha (pronto, com restrição)
            </span>
          )}
        </div>
      </div>

      {faltandoQuadro.length > 0 && (
        <div className="no-print falta-quadro" role="status">
          <b>⚠ No quadro por equipes, a equipe deste dia tem {faltandoQuadro.length === 1 ? "um militar que não está" : `${faltandoQuadro.length} militares que não estão`} nesta folha:</b>
          <span className="fq-ajuda">
            O dia foi salvo antes de o militar entrar no quadro, e o SIGEP não muda sozinho uma folha que já tem nomes. Inclua, ou marque que ele saiu de propósito.
          </span>
          {faltandoQuadro.map((f) => (
            <div key={f.id + f.campo} className="fq-linha">
              <span><b>{f.nome}</b> · {ROTULO_CAMPO[f.campo] || f.campo}{f.ocupante ? <> — vaga ocupada por {f.ocupante}</> : null}</span>
              <span className="fq-btns">
                {!f.ocupante && <button onClick={() => incluirDoQuadro(f)}>+ Incluir na folha</button>}
                <button className="sec" onClick={() => ignorarDoQuadro(f.id)} title="Não avisar mais deste militar neste dia">Saiu de propósito</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {mudouDepoisDePublicar.length > 0 && (
        <div className="no-print falta-quadro" role="status">
          <b>⚠ A folha mudou depois de publicada{publicada?.em ? ` (${new Date(publicada.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})` : ""}. A tropa ainda vê a versão antiga.</b>
          <span className="fq-ajuda">Mudou: {mudouDepoisDePublicar.join(" · ")}</span>
          <div className="fq-linha"><span className="fq-btns"><button onClick={publicar}>📢 Publicar de novo</button></span></div>
        </div>
      )}

      {/* Aviso de carga/gravação. Fica no topo, em vermelho e sem sumir
          sozinho: se a tela não é a escala de verdade, o P/1 precisa saber
          ANTES de imprimir ou de editar em cima. */}
      {avisoCarga && (
        <div
          className="no-print"
          role="alert"
          style={{
            display: "flex", alignItems: "flex-start", gap: 8, margin: "0 0 10px",
            padding: "10px 12px", borderRadius: 10,
            border: corBorda("1px solid #ef4444"), ...fundo("#2a0f10"), color: corTexto("#fecaca"), fontSize: letra(13),
          }}
        >
          <span aria-hidden style={{ fontSize: letra(16), lineHeight: 1.2 }}>⚠</span>
          <span style={{ flex: 1 }}>{avisoCarga}</span>
          <button
            onClick={() => location.reload()}
            style={{ border: corBorda("1px solid #ef4444"), background: "transparent", color: corTexto("#fecaca"), borderRadius: 8, padding: "3px 10px", cursor: "pointer", whiteSpace: "nowrap" }}
          >
            Recarregar
          </button>
          <button
            onClick={() => setAvisoCarga(null)}
            title="Fechar o aviso"
            style={{ border: "none", background: "transparent", color: corTexto("#fecaca"), cursor: "pointer", fontSize: letra(16), lineHeight: 1 }}
          >
            ×
          </button>
        </div>
      )}

      {aba === "dia" && (
        <PermutasFormularioPainel data={data} e={e} editE={editE} efetivo={efetivo} efMap={efMap} idDe={idDe} setData={setData}
          escalas={escalas} cad={cadEff} dispensar={dispensarNoDia} tirarPermuta={tirarPermutaDoDia} pronta={diasProntos && ready && efetivo.length > 0} />
      )}

      {/* ---- Abas ---- */}
      <div className="abas no-print">
        <button className={"aba-btn" + (aba === "dia" ? " on" : "")} onClick={() => setAba("dia")}>
          📄 Escala do dia
        </button>
        <button className={"aba-btn" + (aba === "config" ? " on" : "")} onClick={() => setAba("config")}>
          ⚙ Efetivo e equipes
        </button>
        <button className={"aba-btn" + (aba === "chefe" ? " on" : "")} onClick={() => setAba("chefe")}>
          👤 Chefe do P1
        </button>
        <a className="aba-btn link" href="/escalas/mapa">🗓 Mapa de Escala →</a>
      </div>

      {aba === "config" && <ConfigMotor cad={cad} setCad={setCad} data={data} efetivo={efetivo} nomeDe={nomeDe} efMap={efMap} efErro={efErro} />}

      {aba === "chefe" && (
        <div className="cfg no-print">
          <div className="cfg-sec">
            <div className="cfg-sec-titulo">Chefe do P/1 · quem assina a escala</div>
            <div className="cfg-sec-sub">
              Preencha uma vez: fica salvo no sistema e aparece na assinatura da escala em <b>todos os computadores</b>.
              Quando trocar o chefe, é só alterar aqui e salvar — sem mexer em banco de dados.
            </div>
            <div className="chefe-grid">
              <div className="chefe-form">
                <label>Nome (posto + nome)
                  <input
                    value={chefe.nome}
                    placeholder="ex: 1º TEN QOEM PAULO SILAS BARROS DE BRITO JUNIOR"
                    onChange={(e) => setChefe((c) => ({ ...c, nome: e.target.value }))}
                  />
                </label>
                <label>Função / cargo
                  <input
                    value={chefe.funcao}
                    placeholder="ex: CHEFE DO P/1 DO 18º BPM"
                    onChange={(e) => setChefe((c) => ({ ...c, funcao: e.target.value }))}
                  />
                </label>
                <label>Comandante do 18º BPM (assina o disciplinar)
                  <input
                    value={chefe.comandante || ""}
                    placeholder="ex: TEN CEL QOEM FLÁVIO DE CARVALHO RAMOS"
                    onChange={(e) => setChefe((c) => ({ ...c, comandante: e.target.value }))}
                  />
                </label>
                <div className="cfg-sec-sub" style={{ marginTop: 0 }}>
                  O Comandante entra como autoridade nas peças disciplinares (FATD, Portaria e Solução) e o Chefe do P/1 acima é o participante do FATD.
                </div>
                <div className="chefe-acoes">
                  <button className="btn primary" disabled={chefeSalvando} onClick={salvarChefe}>
                    {chefeSalvando ? "Salvando..." : "💾 Salvar chefe"}
                  </button>
                  {chefeMsg && <span className="chefe-msg">{chefeMsg}</span>}
                </div>
              </div>

              <div className="chefe-ass">
                <div className="chefe-ass-tit">Assinatura do chefe</div>
                <label className="chefe-gov">
                  <input
                    type="checkbox"
                    checked={!!chefe.assinarGov}
                    onChange={(e) => setChefe((c) => ({ ...c, assinarGov: e.target.checked }))}
                  />
                  Assinar pelo Gov.br (sai em branco na escala)
                </label>

                {chefe.assinarGov ? (
                  <div className="chefe-gov-nota">
                    A assinatura sairá <b>em branco</b> na escala; o chefe assina digitalmente pelo Gov.br.
                  </div>
                ) : (
                  <>
                    <div className="chefe-ass-box">
                      {chefe.assinatura
                        ? <img src={chefe.assinatura} alt="assinatura" />
                        : <span className="chefe-ass-ph">sem assinatura (em branco)</span>}
                    </div>
                    <div className="chefe-ass-btns">
                      <button className="btn" onClick={pickAssinaturaChefe}>📤 Subir do PC</button>
                      {chefe.assinatura && (
                        <button className="btn danger" onClick={() => setChefe((c) => ({ ...c, assinatura: "" }))}>🗑 Remover</button>
                      )}
                    </div>
                    <div className="chefe-ass-dica">Salve o chefe para guardar a assinatura no sistema (todos os PCs).</div>
                  </>
                )}

                <div className="chefe-preview">
                  <span className="chefe-preview-lbl">Prévia na escala:</span>
                  {!chefe.assinarGov && chefe.assinatura && (
                    <img className="chefe-preview-img" src={chefe.assinatura} alt="assinatura" />
                  )}
                  <div className="chefe-preview-nome">{chefe.nome || "—"}</div>
                  <div className="chefe-preview-func">{chefe.funcao || "—"}</div>
                </div>
              </div>
            </div>

            <div className="chefe-cmt">
              <div className="chefe-ass-tit">Assinatura do Comandante (VISTO)</div>
              {/* 3 modos: imagem da rubrica · carimbo eletrônico do SIGEP · em branco (Gov.br) */}
              <div className="cmt-modo-row" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0 10px" }}>
                {([["imagem", "🖼️ Imagem"], ["sigep", "🔏 Assinatura SIGEP"], ["gov", "🏛️ Via Gov.br (em branco)"]] as [CmtModo, string][]).map(([m, lbl]) => (
                  <button key={m} type="button" className={"btn" + ((chefe.cmtModo || "sigep") === m ? " primary" : "")}
                    onClick={() => setChefe((c) => ({ ...c, cmtModo: m }))}>{lbl}</button>
                ))}
              </div>
              {(chefe.cmtModo || "sigep") === "imagem" && (
                <div className="chefe-cmt-row">
                  <div className="chefe-ass-box" style={{ maxWidth: 240 }}>
                    {chefe.cmtAssinatura
                      ? <img src={chefe.cmtAssinatura} alt="assinatura do Cmt" />
                      : <span className="chefe-ass-ph">sem assinatura (em branco)</span>}
                  </div>
                  <div className="chefe-cmt-acoes">
                    <button className="btn" onClick={pickCmtAssinatura}>📤 Trocar assinatura do Cmt</button>
                    {chefe.cmtAssinatura && (
                      <button className="btn danger" onClick={() => setChefe((c) => ({ ...c, cmtAssinatura: "" }))}>🗑 Remover</button>
                    )}
                    <span className="chefe-ass-dica">Sai no “VISTO” da escala e da escala semanal do CPU. Troque quando mudar o comando; salve para valer em todos os PCs.</span>
                  </div>
                </div>
              )}
              {(chefe.cmtModo || "sigep") === "sigep" && (
                <div style={{ maxWidth: 280 }}>
                  <CarimboSigep nome={chefe.comandante || ""} cargo="Cmt. do 18º BPM" data={data} largura="70mm" />
                  <span className="chefe-ass-dica">Carimbo eletrônico gerado pelo SIGEP com o nome do Cmt, cargo, data e código de autenticação.</span>
                </div>
              )}
              {(chefe.cmtModo || "sigep") === "gov" && (
                <div className="chefe-gov-nota">O VISTO sairá <b>em branco</b>; o Cmt assina digitalmente pelo Gov.br.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {aba === "dia" && (
        <>
          <PreviaRodizio cad={cadEff} data={data} nomeDe={nomeDe} />

          <AvisoFolha alvo={folhaRef} landscape={ehJoe} />

          <div className="paper-wrap">
            {ehJoe && <style dangerouslySetInnerHTML={{ __html: "@media print{@page{size:A4 landscape;margin:6mm}}" }} />}
            <div data-papel ref={folhaRef} className={"doc-paper" + (ehJoe ? " landscape" : "")}>
              {/* Cabecalho */}
              <div className="hdr">
                <div className="hdr-left">
                  <BrasaoSlot src={brasoes.pmma} alt="190 anos PMMA" onPick={() => pickBrasao("pmma")} w={92} h={72} />
                </div>
                <div className="hdr-center">
                  <BrasaoSlot src={brasoes.ma} alt="Armas do MA" onPick={() => pickBrasao("ma")} w={72} h={78} />
                  <div className="orgtext">
                    {ORG_TEXTO.map((l, i) => <div key={i} className={i === 4 ? "org-strong" : ""}>{l}</div>)}
                  </div>
                </div>
                <div className="hdr-right">
                  <BrasaoSlot src={brasoes.bpm} alt="18º BPM" onPick={() => pickBrasao("bpm")} w={74} h={80} />
                </div>
              </div>

              <div className="titulo-wrap">
                <div className={"visto-side" + ((ehExtra || ehJoe) ? " visto-side-extra" : "")}>
                  <div className="visto">VISTO</div>
                  {assEscala.cmt
                    ? <CarimboSigep nome={assEscala.cmt.nome} cargo="Cmt. do 18º BPM" data={data} largura="46mm" escala={0.8} assinatura={{ id: assEscala.cmt.id, token: assEscala.cmt.token }} />
                    : (chefe.cmtModo || "sigep") === "sigep"
                    ? <CarimboSigep nome={chefe.comandante || ""} cargo="Cmt. do 18º BPM" data={data} largura="46mm" escala={0.8} />
                    : (chefe.cmtModo || "sigep") === "gov"
                    ? <div className="visto-esp" />
                    : (chefe.cmtAssinatura
                        ? <img className="visto-img" src={chefe.cmtAssinatura} alt="assinatura Cmt" />
                        : <div className="visto-esp" />)}
                  <div className="hdr-left-cargo">Cmt. do 18º BPM</div>
                </div>
                <div className={"titulo" + ((ehExtra || ehJoe) ? " titulo-extra" : "")}>{(ehExtra || ehJoe) ? "ESCALA DE SERVIÇO EXTRAORDINÁRIA" : "ESCALA DE SERVIÇO"}</div>
              </div>
              <div className={"subt" + ((ehExtra || ehJoe) ? " subt-extra" : "")}>PARA O DIA {extensoUpper(data)} ({diaSemana(data)})</div>

              {/* ---------- EXTRAORDINARIA (print 3) / JOE-RENE (print 4) ---------- */}
              {(ehExtra || ehJoe) && (
                <div className="extra">
                  {ehJoe && (
                    <div className="joe-picker no-print">
                      <label>Montar a partir da JOE:
                        <select value={e.joeId || ""} onChange={(ev) => montarDaJoe(ev.target.value)}>
                          <option value="">— selecione uma JOE —</option>
                          {joeLista.map((j) => (
                            <option key={j.id} value={j.id}>{j.evento} · {brCurto(j.data)}</option>
                          ))}
                        </select>
                      </label>
                      {e.joeId && <button className="btn" onClick={() => montarDaJoe(e.joeId!)}>↻ Remontar</button>}
                    </div>
                  )}

                  <div className="extra-campos">
                    {linhasExtra(e).map((l) => {
                      const chave = l.tipo === "fixo" ? l.chave : l.id;
                      const setValor = (v: string) => editE((d) => {
                        if (l.tipo === "livre") { d.extraCamposLivres = (d.extraCamposLivres || []).map((c) => (c.id === l.id ? { ...c, valor: v } : c)); return; }
                        if (l.chave === "extraCmtOperacao") { d.extraCmtOperacao = v; d.extraCmtManual = true; return; }
                        if (l.chave === "extraLocal") {
                          /* Linha com o mesmo local do evento (escalas montadas antes,
                             que gravavam o local em cada linha) passa a seguir o campo. */
                          const antigo = semTags(d.extraLocal || "");
                          if (d.joeRows && antigo) d.joeRows = d.joeRows.map((r) => (semTags(r.local || "") === antigo ? { ...r, local: "" } : r));
                          d.extraLocal = v;
                          return;
                        }
                        d[l.chave] = v;
                      });
                      // o rótulo é gravado como foi digitado; a folha e o Word/PDF o limpam
                      const setRotulo = (v: string) => editE((d) => {
                        if (l.tipo === "livre") { d.extraCamposLivres = (d.extraCamposLivres || []).map((c) => (c.id === l.id ? { ...c, rotulo: v } : c)); return; }
                        d.extraRotulos = { ...(d.extraRotulos || {}), [l.chave]: v };
                      });
                      const apagar = () => editE((d) => {
                        if (l.tipo === "livre") d.extraCamposLivres = (d.extraCamposLivres || []).filter((c) => c.id !== l.id);
                        else d.extraOcultos = Array.from(new Set([...(d.extraOcultos || []), l.chave]));
                      });
                      return (
                        <div key={chave} className="extra-linha">
                          <Editable className="extra-lbl extra-lbl-ed" value={l.rotuloBruto} placeholder={l.rotuloPadrao} onChange={setRotulo} />
                          <span className="extra-lbl">:</span>{" "}
                          <Editable value={l.valor} placeholder={l.dica} onChange={setValor} />
                          <button type="button" className="no-print extra-x" title={`Apagar a linha "${l.rotulo || l.rotuloPadrao}"`} onClick={apagar}>×</button>
                        </div>
                      );
                    })}
                    <div className="no-print extra-acoes">
                      <button type="button" className="extra-mais" onClick={() => editE((d) => { d.extraCamposLivres = [...(d.extraCamposLivres || []), novoCampoLivre()]; })}>+ campo</button>
                      {camposExtraApagados(e).map((c) => (
                        <button key={c.chave} type="button" className="extra-volta" title="Trazer esta linha de volta"
                          onClick={() => editE((d) => { d.extraOcultos = (d.extraOcultos || []).filter((k) => k !== c.chave); })}>
                          ↺ {limparRotuloTela(e.extraRotulos?.[c.chave]) || c.rotulo}
                        </button>
                      ))}
                      <span className="extra-dica">Clique no nome do campo para trocar · × apaga a linha</span>
                    </div>
                  </div>

                  {ehExtra && (
                    <ReforcoTabela linhas={e.extraReforco || []} onChange={(rows) => editE((d) => { d.extraReforco = rows; })} efetivo={efetivo} />
                  )}
                  {ehJoe && (
                    <JoeEscalaTabela rows={eSalva.joeRows || []} localEvento={e.extraLocal || ""} onChange={(rows) => editE((d) => { d.joeRows = rows; })} />
                  )}
                </div>
              )}

              {/* EXPEDIENTE */}
              {mostraExpediente && (
                <table className="tbl tbl-exp">
                  {/* Larguras fixas por COLGROUP, e não pela primeira linha: a
                      primeira linha da tabela é o título "EXPEDIENTE" com
                      colSpan=4, então o navegador não teria de onde tirar a
                      largura de cada coluna. O rótulo (CMT/FT/P1/P3) fica
                      estreito de propósito — é só uma palavra curta — para
                      sobrar espaço pros nomes, do jeito que sai no documento
                      oficial. */}
                  <colgroup>
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "39%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "37%" }} />
                  </colgroup>
                  <tbody>
                  <tr><td className="hd" colSpan={4}>EXPEDIENTE <Editable value={e.expediente.horario} onChange={(v) => editE((d) => { d.expediente.horario = v; })} /></td></tr>
                  {expedienteFeriado ? (
                    <>
                      <tr><td className="lbl">CMT</td><td className="val feriado" rowSpan={4}>{feriadoTexto}</td><td className="lbl">SUBCMT</td><td className="val feriado" rowSpan={4}>{feriadoTexto}</td></tr>
                      <tr><td className="lbl">FT</td><td className="lbl">P4</td></tr>
                      <tr><td className="lbl">P1</td><td className="lbl">RONDA ESCOLAR</td></tr>
                      <tr><td className="lbl">P3</td><td className="lbl">PATRULHA MARIA DA PENHA</td></tr>
                    </>
                  ) : (
                    <>
                      <tr>
                        <td className="lbl">CMT</td>
                        <td className="val val-c"><SlotInline efetivo={efetivo} semPermuta slot={s2(e.expediente.cmt)} onChange={(ns) => editE((d) => { d.expediente.cmt = ns.titular; })} /></td>
                        <td className="lbl">SUBCMT</td>
                        <td className="val val-c"><SlotInline efetivo={efetivo} semPermuta slot={s2(e.expediente.subcmt)} onChange={(ns) => editE((d) => { d.expediente.subcmt = ns.titular; })} /></td>
                      </tr>
                      <tr>
                        <td className="lbl">FT</td>
                        <td className="val">
                          <div className="ft-bloco">
                            <div className="ft-grupo">
                              <span className="ft-rotulo">CMT</span>
                              <SlotList efetivo={efetivo} semPermuta centro slots={asSlots(e.expediente.cmtFt)} onChange={(arr) => editE((d) => { d.expediente.cmtFt = arr; })} />
                            </div>
                            {/* As linhas SUBCMT e ADM saíram da FT. Só reaparecem numa
                                escala ANTIGA que ainda tem alguém nelas — para dar para
                                tirar o nome; vazias, não existem mais. */}
                            {asSlots(e.expediente.subcmtFt).some((x) => semTags(x?.titular || "").trim()) && (
                              <div className="ft-grupo">
                                <span className="ft-rotulo">SUBCMT</span>
                                <SlotList efetivo={efetivo} semPermuta centro slots={asSlots(e.expediente.subcmtFt)} onChange={(arr) => editE((d) => { d.expediente.subcmtFt = arr; })} />
                              </div>
                            )}
                            {asSlots(e.expediente.adm).some((x) => String(x?.titular || "").replace(/<[^>]*>/g, "").trim()) && (
                              <div className="ft-grupo">
                                <span className="ft-rotulo">ADM</span>
                                <SlotList efetivo={efetivo} semPermuta centro slots={asSlots(e.expediente.adm)} onChange={(arr) => editE((d) => { d.expediente.adm = arr; })} />
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="lbl">P4</td>
                        <td className="val"><SlotList efetivo={efetivo} semPermuta centro slots={e.expediente.p4} ordenar onChange={(arr) => editE((d) => { d.expediente.p4 = arr; })} /></td>
                      </tr>
                      <tr>
                        <td className="lbl">P1</td>
                        <td className="val"><SlotList efetivo={efetivo} semPermuta centro slots={e.expediente.p1} ordenar onChange={(arr) => editE((d) => { d.expediente.p1 = arr; })} /></td>
                        <td className="lbl">RONDA ESCOLAR</td>
                        <td className="val"><SlotList efetivo={efetivo} semPermuta centro slots={e.expediente.rondaEscolar} ordenar onChange={(arr) => editE((d) => { d.expediente.rondaEscolar = arr; })} /></td>
                      </tr>
                      <tr>
                        <td className="lbl">P3</td>
                        <td className="val"><SlotList efetivo={efetivo} semPermuta centro slots={e.expediente.p3} ordenar onChange={(arr) => editE((d) => { d.expediente.p3 = arr; })} /></td>
                        <td className="lbl">PATRULHA MARIA DA PENHA</td>
                        <td className="val"><SlotList efetivo={efetivo} semPermuta centro slots={e.expediente.patrulha} ordenar onChange={(arr) => editE((d) => { d.expediente.patrulha = arr; })} /></td>
                      </tr>
                    </>
                  )}
                  <ObsSecao valor={e.obsExpediente} onChange={(v) => editE((d) => { d.obsExpediente = v; })} />
                </tbody></table>
              )}

              {!ehExtra && !ehJoe && (<>
              {/* SERVICO 24H */}
              <table className="tbl mt"><tbody>
                <tr><td className="lbl w-cpu">CPU DE DIA</td><td className="val"><SlotInline slot={e.cpuDeDia} onChange={(ns) => editE((d) => { d.cpuDeDia = ns; })} /></td></tr>
                <ObsSecao valor={e.obsCpu} onChange={(v) => editE((d) => { d.obsCpu = v; })} />

                <tr><td className="hd" colSpan={2}>GUARDA DO QUARTEL</td></tr>
                <tr><td className="lbl w-cpu">PERMANENTE</td><td className="val"><SlotList efetivo={efetivo} slots={e.guardaPermanente} onChange={(arr) => editE((d) => { d.guardaPermanente = arr; })} /></td></tr>
                <ObsSecao valor={e.obsGuarda} onChange={(v) => editE((d) => { d.obsGuarda = v; })} />

                <tr><td className="hd" colSpan={2}>RÁDIO PATRULHA</td></tr>
                <tr><td className="lbl w-cpu">ADJUNTO DE DIA</td><td className="val"><SlotInline slot={e.rpAdjunto} onChange={(ns) => editE((d) => { d.rpAdjunto = ns; })} /></td></tr>
                <tr><td className="lbl w-cpu">MOTORISTA</td><td className="val"><SlotInline slot={e.rpMotorista} onChange={(ns) => editE((d) => { d.rpMotorista = ns; })} /></td></tr>
                <tr><td className="lbl w-cpu">PATRULHEIRO</td><td className="val"><SlotList efetivo={efetivo} slots={e.rpPatrulheiro} onChange={(arr) => editE((d) => { d.rpPatrulheiro = arr; })} /></td></tr>
                <ObsSecao valor={e.obsRp} onChange={(v) => editE((d) => { d.obsRp = v; })} />

                <tr><td className="hd" colSpan={2}>SERVIÇO DE INTELIGÊNCIA 24 HRS</td></tr>
                <tr><td className="val" colSpan={2}><SlotList efetivo={efetivo} centro slots={e.inteligencia} onChange={(arr) => editE((d) => { d.inteligencia = arr; })} /></td></tr>
                <ObsSecao valor={e.obsInteligencia} onChange={(v) => editE((d) => { d.obsInteligencia = v; })} />

                <tr><td className="hd" colSpan={2}>FORÇA TÁTICA</td></tr>
                <tr><td className="lbl w-cpu">GRADUADO</td><td className="val"><SlotInline slot={e.ftGraduado} onChange={(ns) => editE((d) => { d.ftGraduado = ns; })} /></td></tr>
                <tr><td className="lbl w-cpu">MOTORISTA</td><td className="val"><SlotInline slot={e.ftMotorista} onChange={(ns) => editE((d) => { d.ftMotorista = ns; })} /></td></tr>
                <tr><td className="lbl w-cpu">PATRULHEIRO</td><td className="val"><SlotList efetivo={efetivo} slots={e.ftPatrulheiro} onChange={(arr) => editE((d) => { d.ftPatrulheiro = arr; })} /></td></tr>
                <ObsSecao valor={e.obsFt} onChange={(v) => editE((d) => { d.obsFt = v; })} />

                <tr><td className="hd" colSpan={2}>ROTEM</td></tr>
                <tr>
                  <td className="lbl w-cpu rotem-h"><HorarioList horarios={e.rotemHorarios} onChange={(arr) => editE((d) => { d.rotemHorarios = arr; })} /></td>
                  <td className="val"><SlotList efetivo={efetivo} slots={e.rotemMilitares} onChange={(arr) => editE((d) => { d.rotemMilitares = arr; })} /></td>
                </tr>
                <ObsSecao valor={e.obsRotem} onChange={(v) => editE((d) => { d.obsRotem = v; })} />
              </tbody></table>

              {/* OBSERVAÇÃO logo após a ROTEM/escala; "Quartel + data" abaixo dela.
                  Na tela sempre dá para digitar; na impressão/Word/PDF só sai se preenchida. */}
              <div className={"obs-rodape" + (semTags(e.observacao || "").trim() ? "" : " vazio-noprint")}>
                <span className="obs-lbl">OBSERVAÇÃO:</span>{" "}
                <Editable value={e.observacao || ""} placeholder="opcional — ex.: a ROTEM deverá operar em São Domingos das 19h até o término do evento" onChange={(v) => editE((d) => { d.observacao = v; })} />
              </div>

              <div className="rodape-local">Quartel do 18º BPM, em Presidente Dutra-MA, {extensoLow(e.dataConfeccao)}.</div>
              </>)}

              {/* "Quartel ... + data" faltava na extraordinaria, embora o Word
                  e o PDF ja a imprimissem: a folha da tela saia sem o local e
                  a data de confeccao, que e o que situa o documento. */}
              {(ehExtra || ehJoe) && (
                <div className="rodape-local">Quartel do 18º BPM, em Presidente Dutra-MA, {extensoLow(e.dataConfeccao || data)}.</div>
              )}

              <div className="assinatura">
                {assEscala.chefe_p1 ? (
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 2 }}>
                    <CarimboSigep nome={assEscala.chefe_p1.nome} cargo={assEscala.chefe_p1.cargo} data={data} largura="80mm" assinatura={{ id: assEscala.chefe_p1.id, token: assEscala.chefe_p1.token }} />
                  </div>
                ) : chefe.assinarGov ? (
                  <div className="ass-gov-espaco" />
                ) : (
                  chefe.assinatura ? (
                    <img className="ass-img" src={chefe.assinatura} alt="assinatura" />
                  ) : <div className="ass-gov-espaco" />
                )}
                <div className="ass-nome">{chefe.nome}</div>
                <div className="ass-funcao">{chefe.funcao}</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
    </ReducaoCtx.Provider>
    </EfetivoCtx.Provider>
  );
}

/* ============================== CSS ============================== */

const CSS = `
.app-shell{ color:#E8EEF6; font-family: ui-sans-serif, system-ui, Segoe UI, Roboto, Arial, sans-serif; }

.toolbar{ background:#0F1B2D; border:1px solid #1d2c44;
  border-radius:12px; padding:12px 14px; margin-bottom:12px; box-shadow:0 6px 24px rgba(0,0,0,.35); }
.tb-row{ display:flex; flex-wrap:wrap; align-items:flex-end; gap:12px; }
.tb-sub{ margin-top:10px; padding-top:10px; border-top:1px solid #1d2c44; align-items:center; }
.tb-title{ font-weight:700; color:#D4AF37; letter-spacing:.3px; margin-right:6px; align-self:center; }
.tb-spacer{ flex:1; }
.tb-field{ display:flex; flex-direction:column; font-size:11px; color:#9fb0c7; gap:4px; }
.tb-field input, .tb-field select{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 9px; font-size:13px; }
.tb-cpu{ font-size:13px; color:#cdd9ea; } .tb-cpu b{ color:#D4AF37; }
.tb-hint{ font-size:12px; color:#f0c674; }
.tb-status{ display:flex; align-items:center; }
.st-chip{ font-size:12px; border-radius:999px; padding:3px 10px; border:1px solid transparent; }
.st-chip.ok{ background:#10301f; color:#9fe6bd; border-color:#235b3c; }
.st-chip.auto{ background:#16243a; color:#9fb0c7; border-color:#2b3f63; }
.st-chip.conf{ background:#3a1414; color:#ffb3b3; border-color:#7a1f1f; font-weight:600; cursor:help; }
.st-chip.falta{ background:#3a2a0c; color:#fcd34d; border-color:#92400e; font-weight:600; cursor:help; }
.falta-quadro{ display:flex; flex-direction:column; gap:6px; margin:0 0 10px; padding:10px 12px; border-radius:10px; border:1px solid #b45309; background:#2a1d08; color:#fde68a; font-size:13px; }
.falta-quadro .fq-ajuda{ color:#e7c98a; font-size:12px; }
.falta-quadro .fq-linha{ display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:6px 8px; border-radius:8px; background:#1f1606; }
.falta-quadro .fq-btns{ display:flex; gap:6px; }
.falta-quadro button{ background:#D4AF37; color:#1a1200; border:none; border-radius:6px; padding:5px 10px; font-size:12px; font-weight:700; cursor:pointer; }
.falta-quadro button.sec{ background:transparent; color:#fcd34d; border:1px solid #92400e; font-weight:600; }
.st-chip.jms{ background:#3b1230; color:#f9a8d4; border-color:#9d174d; font-weight:600; cursor:help; }

.btn{ background:#16243a; color:#E8EEF6; border:1px solid #2b3f63; border-radius:8px; padding:8px 12px; font-size:13px; cursor:pointer; }
.btn:hover{ border-color:#D4AF37; }
.btn.primary{ background:#D4AF37; color:#0a1020; border-color:#D4AF37; font-weight:700; }
.btn.gen{ background:#1b3a2a; border-color:#2e6b48; color:#bff0d0; font-weight:700; }
.btn.gen:hover{ border-color:#46c47e; }
.btn.danger:hover{ border-color:#e06464; color:#ffb3b3; }

/* Abas */
.abas{ display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap; }
.aba-btn{ background:#0F1B2D; color:#9fb0c7; border:1px solid #1d2c44; border-radius:10px 10px 0 0;
  padding:9px 16px; font-size:13.5px; cursor:pointer; border-bottom:2px solid transparent; text-decoration:none; }
.aba-btn:hover{ color:#E8EEF6; border-color:#2b3f63; }
.aba-btn.on{ color:#D4AF37; font-weight:700; border-bottom-color:#D4AF37; background:#13223a; }
.aba-btn.link{ margin-left:auto; border-radius:10px; }

/* Previa do rodizio */
.previa{ background:#0F1B2D; border:1px solid #1d2c44; border-radius:16px; padding:10px 12px; margin-bottom:14px; }
.previa-toggle{ background:none; border:none; color:#D4AF37; font-size:13px; font-weight:700; cursor:pointer; padding:2px 0; }
.previa-scroll{ overflow:auto; margin-top:8px; }
.previa-tab{ border-collapse:collapse; font-size:12.5px; width:100%; }
.previa-tab th, .previa-tab td{ border:1px solid #1d2c44; padding:5px 9px; text-align:center; white-space:nowrap; }
.previa-tab th{ background:#13223a; color:#9fb0c7; font-weight:600; }
.previa-tab td{ background:#0a1424; color:#cdd9ea; }
.previa-tab .pv-srv{ text-align:left; background:#0F1B2D; color:#E8EEF6; font-weight:600; min-width:170px; }
.previa-tab .pv-hoje{ background:#1d1a0a !important; color:#f3df9d; }
.previa-tab th.pv-hoje{ color:#D4AF37; }
.pv-dsem{ font-size:10px; color:#6f82a0; margin-left:3px; }
.pv-tag{ display:block; font-size:9px; color:#D4AF37; font-weight:400; }

/* Configuracao */
.cfg{ display:flex; flex-direction:column; gap:14px; margin-bottom:14px; }
.cfg-sec{ background:#0F1B2D; border:1px solid #1d2c44; border-radius:16px; padding:14px; }
.cfg-sec-titulo{ color:#D4AF37; font-weight:700; font-size:14px; }
.cfg-sec-sub{ color:#9fb0c7; font-size:12px; margin:4px 0 12px; }

.pcards{ display:grid; grid-template-columns:repeat(auto-fill,minmax(215px,1fr)); gap:10px; }
.grupo-srv{ margin-bottom:16px; }
.grupo-srv:last-child{ margin-bottom:0; }
.grupo-srv-titulo{ font-size:12px; color:#D4AF37; font-weight:700; letter-spacing:.4px; margin:0 0 8px; padding-bottom:5px; border-bottom:1px solid #1d2c44; }
.pcard{ text-align:left; background:#13223a; border:1px solid #28395a; border-radius:10px; padding:11px 12px;
  cursor:pointer; color:#E8EEF6; display:flex; flex-direction:column; gap:6px; transition:border-color .12s; }
.pcard:hover{ border-color:#D4AF37; }
.pcard.on{ border-color:#D4AF37; background:#1a2a45; box-shadow:0 0 0 1px #D4AF37 inset; }
.pcard-top{ display:flex; justify-content:space-between; align-items:center; gap:8px; }
.pcard-titulo{ font-weight:700; font-size:13px; }
.pcard-badge{ font-size:11px; background:#10301f; color:#9fe6bd; border:1px solid #235b3c; border-radius:999px; padding:2px 8px; white-space:nowrap; }
.pcard-badge.warn{ background:#3a2c10; color:#f3df9d; border-color:#6b5320; }
.pcard-prox{ font-size:12px; color:#9fb0c7; } .pcard-prox b{ color:#E8EEF6; }
.pcard-edit{ font-size:11px; color:#6f82a0; }
.pcard.on .pcard-edit{ color:#D4AF37; }

.pool-editor{ margin-top:12px; border:1px solid #D4AF37; border-radius:10px; padding:12px; background:#0d1830; }
.pool-editor-top{ display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
.pool-editor-titulo{ color:#D4AF37; font-weight:700; font-size:13.5px; }

.chips-wrap{ display:flex; flex-direction:column; gap:8px; }
.chips-add{ display:flex; gap:8px; }
.sel-mil{ position:relative; flex:1; }
.sel-mil input{ width:100%; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:8px 10px; font-size:13px; }
.sel-mil input:focus{ outline:none; border-color:#D4AF37; }
/* Busca DENTRO da folha branca (seções P1/P3/P4/Ronda/Patrulha): sem a barra
   preta — fica transparente e discreta, sem poluir a folha. */
.slotlist-busca{ margin-top:2px; }
/* Buscador dentro de um campo de UM nome so (CMT, SUBCMT, CMT FT): o .slot e
   inline, entao o buscador precisa cair na linha de baixo. */
.slot-busca{ display:block; }
.slotlist-busca .sel-mil input{ background:transparent; color:#1a1a1a; border:1px dashed #cfcfcf; }
.slotlist-busca .sel-mil input::placeholder{ color:#9aa0a6; }
.slotlist-busca .sel-mil input:focus{ background:#fff; border-style:solid; border-color:#D4AF37; }
.sel-mil-list{ position:absolute; z-index:30; left:0; right:0; top:calc(100% + 4px); background:#0d1830; border:1px solid #2b3f63; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,.5); max-height:280px; overflow:auto; }
.sel-mil-item{ display:flex; justify-content:space-between; align-items:center; gap:10px; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid #18263d; color:#E8EEF6; padding:8px 11px; font-size:13px; cursor:pointer; }
.sel-mil-item:last-child{ border-bottom:0; }
.sel-mil-item:hover{ background:#16243a; }
/* Autocomplete do substituto da permuta */
.perm-busca{ position:relative; display:inline-block; vertical-align:baseline; }
.perm-ed{ position:relative; display:inline-block; }
.perm-ed input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:6px; padding:2px 7px; font-size:12px; min-width:110px; field-sizing:content; }
.perm-ed input:focus{ outline:none; border-color:#D4AF37; }
.perm-list{ left:0; right:auto; min-width:230px; white-space:normal; }
@media screen{ .perm-junto{ white-space:nowrap; } .lista .linha{ flex-wrap:nowrap; } .lista .linha > .slot{ min-width:0; } .lista .linha > .mini{ flex-shrink:0; } }
@media print{ .perm-busca{ display:inline; } }
.only-print{ display:none; }
@media print{ .only-print{ display:inline; } }
.sel-mil-nome{ flex:1; }
.sel-mil-mat{ font-size:11px; color:#6f82a0; white-space:nowrap; }
.sel-mil-vazio{ padding:9px 11px; font-size:12.5px; color:#6f82a0; }
.chip-fora{ font-size:10.5px; background:#3a1414; color:#ffb3b3; border:1px solid #7a1f1f; border-radius:999px; padding:2px 8px; white-space:nowrap; cursor:help; }
.ef-banner{ font-size:12.5px; border-radius:8px; padding:9px 12px; margin-bottom:12px; line-height:1.45; }
.ef-banner.ok{ background:#10301f; color:#9fe6bd; border:1px solid #235b3c; }
.ef-banner.info{ background:#16243a; color:#9fb0c7; border:1px solid #2b3f63; }
.ef-banner.erro{ background:#3a1414; color:#ffb3b3; border:1px solid #7a1f1f; }
.af-add{ margin-bottom:10px; display:flex; }
.af-nome{ display:flex; align-items:center; gap:6px; font-size:13px; color:#E8EEF6; }
.af-nome .alerta-txt{ color:#ffb3b3; }
.chips-add input{ flex:1; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:8px 10px; font-size:13px; }
.chips{ display:flex; flex-direction:column; gap:5px; }
.chip{ display:flex; align-items:center; gap:9px; background:#13223a; border:1px solid #28395a; border-radius:8px; padding:6px 9px; }
.chip:hover{ border-color:#3d5580; }
.chip.dragging{ opacity:.5; border-style:dashed; }
.chip.off{ background:#10182a; }
.chip-grip{ color:#3d5580; cursor:grab; font-size:12px; letter-spacing:-2px; user-select:none; }
.chip-num{ width:21px; height:21px; min-width:21px; border-radius:50%; background:#2a2410; color:#D4AF37;
  font-size:11px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; }
.chip-nome{ flex:1; font-size:13px; }
.chip-nome.riscado{ text-decoration:line-through; color:#6f82a0; }
.chip-af{ font-size:10.5px; background:#3a2c10; color:#f3df9d; border:1px solid #6b5320; border-radius:999px; padding:2px 8px; white-space:nowrap; cursor:help; }
.chip-jms{ font-size:10.5px; background:#3b1230; color:#f9a8d4; border:1px solid #9d174d; border-radius:999px; padding:2px 8px; white-space:nowrap; cursor:help; }
.chip-btns{ display:flex; gap:4px; }
.chip-btns button{ background:#0a1626; color:#9fb0c7; border:1px solid #28395a; border-radius:6px;
  width:24px; height:24px; font-size:12px; cursor:pointer; line-height:1; }
.chip-btns button:hover:not(:disabled){ border-color:#D4AF37; color:#E8EEF6; }
.chip-btns button:disabled{ opacity:.3; cursor:default; }
.chip-btns button.del:hover{ border-color:#e06464; color:#ffb3b3; }
.chips-vazio{ font-size:12.5px; color:#6f82a0; padding:8px 2px; }
.chips-hint{ font-size:11.5px; color:#6f82a0; line-height:1.45; }

.eq-card{ border:1px solid #28395a; border-radius:10px; padding:12px; margin-bottom:10px; background:#13223a; }
.eq-card.hoje{ border-color:#2e6b48; box-shadow:0 0 0 1px #2e6b48 inset; }
.eq-top{ display:flex; gap:10px; align-items:center; margin-bottom:10px; }
.eq-nome{ flex:1; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:8px 10px; font-size:13.5px; font-weight:600; }
.eq-tag{ font-size:11px; background:#10301f; color:#9fe6bd; border:1px solid #235b3c; border-radius:999px; padding:3px 10px; white-space:nowrap; }
.eq-body{ display:flex; gap:14px; flex-wrap:wrap; }
.eq-col{ display:flex; flex-direction:column; gap:6px; min-width:200px; }
.eq-col.grow{ flex:1; min-width:280px; }
.eq-col label{ font-size:11px; color:#9fb0c7; }
.eq-dias{ display:flex; flex-wrap:wrap; gap:4px; }
.eq-dia{ background:#0a1626; color:#9fb0c7; border:1px solid #28395a; border-radius:7px; padding:5px 7px; font-size:11px; cursor:pointer; }
.eq-dia.on{ background:#D4AF37; color:#1a1205; border-color:#D4AF37; font-weight:700; }
.eq-dia:hover:not(.on){ border-color:#D4AF37; }
.eq-dias-hint{ font-size:10px; color:#6b7f9c; }
.eq-turno{ display:flex; gap:6px; }
.eq-turno input{ flex:1; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 9px; font-size:12.5px; }

/* ROTEM: horario padrao por dia da semana */
.rot-pad{ display:flex; flex-direction:column; gap:6px; }
.rot-pad-dia{ display:flex; align-items:center; gap:10px; flex-wrap:wrap;
  background:#0d1830; border:1px solid #1d2c44; border-radius:9px; padding:7px 10px; }
.rot-pad-nome{ width:78px; flex-shrink:0; font-size:12px; font-weight:700; color:#D4AF37; }
.rot-pad-turnos{ display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; }
.rot-pad-turno{ display:inline-flex; align-items:center; gap:4px; }
.rot-pad-turno input{ width:150px; background:#0a1626; color:#E8EEF6; border:1px solid #28395a;
  border-radius:8px; padding:6px 9px; font-size:12.5px; }
.rot-pad-turno input:focus{ outline:none; border-color:#D4AF37; }

.af-wrap{ display:flex; flex-direction:column; gap:6px; }
.af-head{ display:flex; gap:8px; font-size:11px; color:#6f82a0; padding:0 2px; }
.af-linha{ display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.af-c1{ flex:1; min-width:230px; display:flex; align-items:center; gap:6px; }
.af-c1 input{ flex:1; }
.af-c2{ width:160px; } .af-c2 select{ width:100%; }
.af-c3{ width:140px; } .af-c3 input{ width:100%; }
.af-c4{ width:38px; }
.af-linha input, .af-linha select{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 9px; font-size:12.5px; }
.af-linha input.alerta{ border-color:#a3672d; }
.af-alerta{ color:#f0c674; cursor:help; font-size:14px; }

.cfg-avancado-toggle{ background:none; border:none; color:#9fb0c7; font-size:13px; font-weight:600; cursor:pointer; padding:0; }
.cfg-avancado-toggle:hover{ color:#E8EEF6; }
.cfg-avancado{ margin-top:10px; }
.cfg-aviso{ font-size:12.5px; color:#f3df9d; background:#2a2410; border:1px solid #6b5320; border-radius:8px; padding:9px 12px; margin-bottom:10px; line-height:1.5; }
.cfg-refs{ display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; }
.cfg-refs label{ display:flex; flex-direction:column; gap:4px; font-size:11px; color:#9fb0c7; }
.cfg-refs input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 9px; font-size:12.5px; }

/* Aba Chefe do P1 */
.chefe-grid{ display:grid; grid-template-columns:1fr 1fr; gap:18px; align-items:start; }
@media (max-width: 760px){ .chefe-grid{ grid-template-columns:1fr; } }
.chefe-form{ display:flex; flex-direction:column; gap:12px; }
.chefe-form label{ display:flex; flex-direction:column; gap:5px; font-size:12px; color:#9fb0c7; }
.chefe-form input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:9px 11px; font-size:14px; }
.chefe-form input:focus{ outline:none; border-color:#D4AF37; }
.chefe-acoes{ display:flex; align-items:center; gap:12px; }
.chefe-msg{ font-size:12.5px; color:#9fe6bd; }
.chefe-ass{ display:flex; flex-direction:column; gap:10px; border:1px solid #1d2c44; border-radius:10px; padding:14px; background:#0d1830; }
.chefe-ass-tit{ font-size:12.5px; font-weight:700; color:#D4AF37; }
.chefe-gov{ display:flex; align-items:center; gap:8px; font-size:12.5px; color:#cdd9ea; cursor:pointer; }
.chefe-gov input{ width:16px; height:16px; accent-color:#D4AF37; }
.chefe-gov-nota{ font-size:12px; color:#f3df9d; background:#2a2410; border:1px solid #6b5320; border-radius:8px; padding:9px 11px; }
.chefe-ass-box{ background:#fff; border:1px solid #28395a; border-radius:8px; height:70px; display:flex; align-items:center; justify-content:center; overflow:hidden; }
.chefe-ass-box img{ max-width:100%; max-height:100%; object-fit:contain; }
.chefe-ass-ph{ font-size:12px; color:#9a9a9a; }
.chefe-ass-btns{ display:flex; gap:8px; }
.chefe-ass-dica{ font-size:11px; color:#6f82a0; }
.chefe-preview{ background:#0a1626; border:1px solid #28395a; border-radius:10px; padding:14px; text-align:center; }
.chefe-preview-lbl{ display:block; font-size:11px; color:#6f82a0; margin-bottom:8px; }
.chefe-preview-img{ max-height:46px; max-width:220px; object-fit:contain; display:block; margin:0 auto 4px; background:#fff; border-radius:4px; padding:2px; }
.chefe-preview-nome{ font-weight:700; color:#E8EEF6; font-size:14px; }
.chefe-preview-func{ color:#cdd9ea; font-size:13px; }
.chefe-cmt{ margin-top:16px; border-top:1px solid #1d2c44; padding-top:14px; }
.chefe-cmt-row{ display:flex; gap:14px; align-items:center; flex-wrap:wrap; margin-top:8px; }
.chefe-cmt-acoes{ display:flex; flex-direction:column; gap:6px; align-items:flex-start; }

/* Folha */
.paper-wrap{ display:flex; justify-content:center; }
@media screen and (max-width: 760px){ .paper-wrap{ justify-content:flex-start; overflow-x:auto; } }
.doc-paper{ background:#fff; color:#000; width:210mm; max-width:100%; padding:8mm 14mm;
  box-shadow:0 10px 40px rgba(0,0,0,.5); font-family:"Times New Roman", Georgia, serif; line-height:1.1; }

.hdr{ display:flex; gap:6px; align-items:flex-start; }
.hdr-left{ width:122px; text-align:center; font-size:11px; display:flex; flex-direction:column; align-items:center; }
.hdr-right{ width:92px; display:flex; justify-content:center; align-items:flex-start; }
.visto{ font-weight:700; }
.visto-img{ max-width:118px; max-height:44px; object-fit:contain; display:block; margin:0 auto; }
.visto-esp{ height:44px; }
.hdr-left-cargo{ font-weight:700; margin-top:2px; }
.titulo-wrap{ position:relative; }
.visto-side{ position:absolute; left:0; bottom:0; width:122px; text-align:center; font-size:11px; line-height:1.15; }
.hdr-center{ flex:1; text-align:center; display:flex; flex-direction:column; align-items:center; }
.orgtext{ font-size:13.5px; margin-top:4px; } .orgtext .org-strong{ font-weight:700; }
.brasao{ border:1px dashed #b9b9b9; display:flex; align-items:center; justify-content:center; overflow:hidden; cursor:pointer; background:#fafafa; margin:0 auto; }
.brasao img{ max-width:100%; max-height:100%; object-fit:contain; }
.brasao-ph{ font-size:8px; color:#9a9a9a; text-align:center; padding:2px; }

.titulo{ text-align:center; font-weight:700; font-size:27px; text-decoration:underline; margin-top:6px; }
.subt{ text-align:center; font-weight:700; font-size:17px; text-decoration:underline; margin-top:4px; }
.subt2{ text-align:center; font-weight:700; font-size:15px; text-decoration:underline; margin:2px 0 8px; }

.tbl{ width:100%; border-collapse:collapse; table-layout:fixed; }
.tbl.mt{ margin-top:2px; }
.tbl td{ border:1px solid #000; padding:2px 6px; font-size:15px; vertical-align:top; }
.tbl .hd{ text-align:center; font-weight:700; }
.tbl .lbl{ font-weight:700; text-align:center; vertical-align:middle; }
.tbl .val{ font-style:italic; }
.tbl .val-c{ font-style:italic; text-align:center; vertical-align:middle; }
.tbl .feriado{ text-align:center; font-style:italic; font-weight:700; vertical-align:middle; }
.w-cpu{ width:22%; }
.rotem-h{ font-style:italic; font-weight:700; vertical-align:middle; }

/* Observação por seção: linha fina logo abaixo do bloco a que se refere.
   Preenchida, sai no papel; vazia, some da impressão e fica discreta na tela,
   só marcando o lugar para a auxiliar clicar. */
.tbl td.obs-sec{ font-size:12.5px; font-style:italic; padding:1px 6px; line-height:1.2; }
.obs-sec-lbl{ font-weight:700; font-style:normal; font-size:11.5px; }
@media screen{
  .obs-sec-tr.vazio-noprint td.obs-sec{ opacity:.3; font-size:10.5px; padding:0 6px; }
  .obs-sec-tr.vazio-noprint:hover td.obs-sec{ opacity:.75; }
}

/* Escala extraordinaria (print 3) */
/* O RESPIRO DO CABECALHO, so na extraordinaria.

   Na escala normal nao se mexe: aquela folha e densa, tem expediente, guarda,
   ROTEM e observacao, e alguns milimetros a mais empurrariam o documento para
   a segunda pagina. A extraordinaria e curta e sobrava espaco embaixo — era so
   ali que o titulo ficava espremido contra o "PARA O DIA..." e contra o
   "OPERACAO:". */
.titulo-extra{ margin-top:36px; }
.subt-extra{ margin-top:10px; margin-bottom:12px; }
/* O VISTO sobe ate a ALTURA DA LINHA DO TELEFONE da Permanencia, no
   cabecalho. Este numero e a margem do titulo, acima, andam JUNTOS e por isso
   sao iguais: o bloco e ancorado pelo rodape do titulo, entao empurrar o
   titulo para baixo desceria a assinatura na mesma medida se este valor nao
   subisse junto.

   E a margem precisa crescer: com a assinatura la em cima, o "Cmt. do 18º
   BPM" — que vem abaixo dela — cairia em cima do titulo em negrito, que era
   a queixa original. Com 36px o meio da assinatura fica na linha do telefone
   e ainda sobram 6px entre o cargo e o titulo. Medido no navegador. */
.visto-side-extra{ bottom:36px; }
/* ALTURA FIXA da caixa da assinatura, e SO aqui dentro.

   O bloco do VISTO e ancorado pelo rodape, e com max-height uma rubrica mais
   baixa que 44px encolhe a caixa e empurra a assinatura para baixo (medido:
   uma imagem de 18px cai 13px abaixo de uma de 44px). Sem altura fixa nao ha
   como prender a assinatura na linha do telefone.

   Na escala NORMAL a regra continua sendo max-height, de proposito: aquela
   folha ja esta do jeito que o P/1 quer, e altura fixa subiria a rubrica dele
   alguns pixels sem ninguem ter pedido. La o escorregao existe mas nao
   incomoda, porque nada precisa se alinhar com ele. */
.visto-side-extra .visto-img{ height:44px; }

.extra{ margin-top:8px; }
.extra-campos{ margin:8px 0 10px; }
.extra-linha{ font-size:15px; margin:4px 0; }
.extra-lbl{ font-weight:700; }
.extra-linha .editavel{ display:inline-block; min-width:260px; }
.extra-linha .extra-lbl-ed.editavel{ min-width:0; }
@media screen{
  .extra-linha .extra-lbl-ed.editavel{ border-bottom:none !important; padding-bottom:0; border-radius:3px; }
  .extra-linha .extra-lbl-ed.editavel:hover{ background:#fff6d6; outline:1px dashed #d4af37; cursor:text; }
}
.extra-linha .extra-x{ margin-left:6px; border:none; background:transparent; color:#b91c1c; font-size:15px; line-height:1; cursor:pointer; opacity:.35; }
.extra-linha:hover .extra-x{ opacity:1; }
.extra-acoes{ display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:6px; font-family:system-ui,sans-serif; }
.extra-acoes .extra-mais,.extra-acoes .extra-volta{ font-size:11px; border:1px solid #cbd5e1; background:#f8fafc; color:#334155; border-radius:999px; padding:1px 9px; cursor:pointer; }
.extra-acoes .extra-volta{ border-color:#fcd34d; background:#fffbeb; color:#92400e; }
.extra-acoes .extra-dica{ font-size:10.5px; color:#94a3b8; }
@media screen{ .extra-linha .editavel{ border-bottom:1px dotted #a9a9a9; padding-bottom:1px; } }
.reforco-add{ margin-bottom:8px; max-width:440px; }
.reforco-tbl{ margin-top:2px; }
.reforco-ord{ width:12%; text-align:center; font-weight:700; vertical-align:middle; font-style:normal; }
.reforco-nome-cell{ position:relative; }

/* Escala da JOE/RENE (print 4, paisagem) */
.doc-paper.landscape{ width:297mm; }
.joe-picker{ display:flex; align-items:center; gap:10px; margin-bottom:10px; }
.joe-picker label{ display:flex; align-items:center; gap:8px; font-size:12px; color:#334; }
.joe-picker select{ background:#fff; color:#111; border:1px solid #99a; border-radius:8px; padding:7px 9px; font-size:13px; }
.joe-esc{ margin-top:6px; }
.joe-esc-tbl td{ font-size:12.5px; }
.joe-c-ord{ width:5%; text-align:center; font-weight:700; vertical-align:middle; font-style:normal; }
.joe-c-id{ width:9%; }
.joe-c-cpf{ width:13%; }
.joe-esc-vazio{ text-align:center; font-style:normal; color:#666; padding:10px; }

.lista{ display:flex; flex-direction:column; gap:1px; }
.lista.center{ align-items:flex-start; text-align:left; }
.lista.centro{ align-items:center; text-align:center; }
.lista.centro .linha{ justify-content:center; }
.lista.bold-italic{ font-weight:700; font-style:italic; }
.linha{ display:flex; align-items:center; gap:4px; flex-wrap:wrap; justify-content:flex-start; }
.slot{ display:inline; } .perm{ font-weight:700; }
/* Rotulo (CMT/SUBCMT/ADM) dentro da linha da FT: negrito e reto, para
   contrastar com o nome em italico que vem do .val. */
.ft-bloco{ display:flex; flex-direction:column; gap:4px; }
.ft-grupo{ display:flex; align-items:flex-start; justify-content:center; gap:4px; }
.ft-grupo:not(:last-child){ padding-bottom:3px; border-bottom:1px dotted #0000001f; }
.ft-rotulo{ flex-shrink:0; }

.rodape-local{ text-align:center; font-size:15px; margin-top:10px; }
.obs-rodape{ margin-top:8px; font-size:14px; text-align:left; line-height:1.3; }
.obs-rodape .obs-lbl{ font-weight:bold; }
/* marca "JMS" ao lado do nome: so na tela (no-print), nunca na impressa */
.jms-tag{ font:italic 700 10px/1.2 Arial, sans-serif; color:#f3df9d; background:#3a2f12; border:1px dashed #b08a2e; border-radius:4px; padding:0 4px; margin-left:4px; vertical-align:middle; cursor:pointer; }
.jms-tag:hover{ background:#5a4416; }
.obs-rodape.vazio-noprint{ opacity:.6; }
.assinatura{ text-align:center; margin-top:14px; }
.ass-img{ max-height:50px; max-width:240px; object-fit:contain; display:block; margin:0 auto 2px; }
.ass-gov-espaco{ height:50px; }
.ass-nome{ font-weight:700; font-size:15px; } .ass-funcao{ font-size:15px; }
.data-confec{ margin-top:18px; font-size:12px; color:#444; }
.data-confec input{ border:1px solid #bbb; border-radius:6px; padding:4px 6px; }

.editavel{ outline:none; min-width:8px; display:inline; }
.editavel:empty:before{ content:attr(data-ph); color:#b9b9b9; }
.mini{ font-size:10px; line-height:1; padding:1px 5px; margin-left:3px; border:1px solid #cfcfcf; background:#f3f3f3; color:#555; border-radius:5px; cursor:pointer; font-style:normal; font-weight:400; font-family: ui-sans-serif, system-ui, sans-serif; }
.mini:hover{ border-color:#888; }
.mini.add{ color:#1d6f3a; border-color:#bfe0c8; background:#eef8f1; }

.fmt-bar{ position:fixed; transform:translate(-50%, -100%); z-index:9999;
  display:flex; align-items:center; gap:2px; background:#0F1B2D; border:1px solid #2b3f63;
  border-radius:9px; padding:4px 6px; box-shadow:0 8px 28px rgba(0,0,0,.55); }
.fmt-bar::after{ content:""; position:absolute; top:100%; left:50%; transform:translateX(-50%);
  border:6px solid transparent; border-top-color:#0F1B2D; }
.fmt-btn{ background:#16243a; color:#E8EEF6; border:1px solid #2b3f63; border-radius:6px;
  min-width:26px; height:26px; padding:0 6px; font-size:13px; cursor:pointer; line-height:1;
  display:inline-flex; align-items:center; justify-content:center; font-family: ui-sans-serif, system-ui, sans-serif; }
.fmt-btn:hover{ border-color:#D4AF37; }
.fmt-sep{ width:1px; height:18px; background:#2b3f63; margin:0 3px; }
.fmt-cor{ font-weight:700; border-bottom:3px solid #b3261e; padding-bottom:1px; }
.fmt-realce{ background:#fff3a3; color:#222; border-radius:3px; padding:0 3px; }
.fmt-paleta{ position:absolute; top:calc(100% + 8px); left:50%; transform:translateX(-50%);
  display:flex; gap:5px; background:#0F1B2D; border:1px solid #2b3f63; border-radius:8px; padding:6px; }
.fmt-swatch{ width:22px; height:22px; border-radius:5px; border:1px solid #00000040; cursor:pointer; }
.fmt-swatch:hover{ outline:2px solid #D4AF37; }
@media screen{
  .editavel:hover{ background:rgba(212,175,55,.10); }
  .editavel:focus{ background:rgba(212,175,55,.18); }
}
/* Seletor de funcao: na TELA precisa parecer clicavel (e o ganho de
   velocidade); no PAPEL precisa parecer texto, como todo o resto da folha —
   caixinha de formulario impressa denuncia que o documento saiu de um sistema
   e fica feia no meio da tabela. */
.joe-func-sel{ font:inherit; color:inherit; text-align:center; text-align-last:center;
  border:none; background:transparent; padding:0 2px; max-width:100%; cursor:pointer; }
@media screen{
  .joe-func-sel{ border-bottom:1px dotted #a9a9a9; border-radius:3px; }
  .joe-func-sel:hover{ background:rgba(212,175,55,.12); }
  .joe-func-sel:focus{ background:rgba(212,175,55,.20); outline:none; }
  .joe-func-sel:invalid, .joe-func-sel option[value=""]{ color:#b9b9b9; }
}
@media print{
  .joe-func-sel{ appearance:none; -webkit-appearance:none; border:none !important;
    background:transparent !important; color:#000 !important; }
}
@media print{
  @page{ size:A4; margin:6mm; }
  .tbl tr, .tbl td{ page-break-inside:avoid; }
  body{ background:#fff !important; }
  body *{ visibility:hidden !important; }
  .doc-paper, .doc-paper *{ visibility:visible !important; }
  .doc-paper{ position:absolute; left:0; top:0; width:100% !important; max-width:none !important; box-shadow:none !important; padding:0 !important; }
  .obs-rodape.vazio-noprint{ display:none !important; }
  .obs-sec-tr.vazio-noprint{ display:none !important; }
  .no-print{ display:none !important; }
  .editavel:empty:before{ content:"" !important; }
  .editavel:hover, .editavel:focus{ background:transparent !important; }
  .brasao{ border:none !important; background:transparent !important; }
}
`;
