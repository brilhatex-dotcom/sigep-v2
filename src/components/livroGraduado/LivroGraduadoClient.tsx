"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle, BookOpen, CheckCircle2, Search, ChevronLeft, ChevronRight, ClipboardCheck, Eye, FileDown,
  FileSignature, Loader2, Lock, PenLine, Plus, Printer, RotateCcw, ShieldCheck, Trash2, X,
} from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import { BuscaMilitar, type Militar } from "@/components/docs/Comum";
import FolhaParteDiaria, { ID_FOLHA } from "@/components/livroGraduado/FolhaParteDiaria";
import { imprimirElemento } from "@/lib/imprimir";
import { baixarElementoComoPdf } from "@/lib/elementoParaPdf";
import { nomeDocumento, militarDaLinha } from "@/lib/nomeArquivo";
import { URL_ASSINADOR_GOVBR } from "@/lib/assinaturaMemorandoMilitar";
import {
  ROTULO_STATUS, ROTULO_MODO, TIPOS_OCORRENCIA, descricaoDoTipo, fraseOcorrencia, kmBR, kmRodado,
  nomeNaParte, pendenciasParaEncerrar, servicoAtualISO, servicoPorExtenso, textoPassagemPadrao, viaturaVazia,
  diaAnterior, diaSeguinte, dataBR, normalizarBusca, termosBusca,
  type Alteracao, type DadosParte, type Ocorrencia, type StatusParte, type ModoAssinatura, type Viatura,
} from "@/lib/livroGraduado";

/* =========================================================================
   LIVRO DO GRADUADO — a tela
   Abas: Parte do serviço (preencher/ver) · Livro (todas as partes do mês) ·
   Visto do SubCmt (as encerradas que esperam o visto).
   ========================================================================= */

type Pode = { editar: boolean; assinarSigep: boolean; visto: boolean; reabrir: boolean; trocarAdjunto: boolean };
type ParteApi = {
  data: string; servico: string; nova: boolean; status: StatusParte; dados: DadosParte;
  meta: null | {
    criadoEm: string; criadoPor: string; atualizadoEm: string; atualizadoPor: string;
    encerradoEm: string; encerradoPor: string; assinaturaModo: ModoAssinatura | ""; vistoEm: string; vistoPor: string;
  };
  assinatura: null | { id: string; token: string; nome: string; cargo: string; em: string };
  escala: { adjunto: { id: string; nome: string }; substituto: { id: string; nome: string } };
  prefixos: string[];
  pode: Pode;
};
type Resumo = {
  data: string; status: StatusParte; adjuntoNome: string; adjuntoId: string; alteracoes: number; ocorrencias: number;
  assinaturaModo: ModoAssinatura | ""; encerradoEm: string; vistoEm: string; vistoPor: string;
};
type LivroApi = {
  mes: string; servicoAtual: string; partes: Resumo[]; porMes: Record<string, number>;
  aguardandoVisto: Resumo[]; podeVisto: boolean; admin: boolean;
};
type BuscaApi = { termos: string[]; total: number; resultados: (Resumo & { trecho: string })[] };

const inp = "w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#D4AF37]/50 disabled:opacity-60";
const rot = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]";
const btnOuro = "inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-50";
const btnSec = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-[#cbd5e1] transition hover:bg-white/5 hover:text-white disabled:opacity-50";

const COR_STATUS: Record<StatusParte, string> = {
  rascunho: "bg-amber-500/15 text-amber-200",
  encerrada: "bg-sky-500/15 text-sky-200",
  vistada: "bg-emerald-500/15 text-emerald-300",
};

function nomeArquivoParte(data: string, adjuntoNome: string): string {
  return nomeDocumento(`Parte Diária do Adjunto ${dataBR(data).replace(/\//g, "-")}`, militarDaLinha(adjuntoNome));
}

function dataHoraBR(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

// ======================================================================= raiz

export default function LivroGraduadoClient() {
  const [aba, setAba] = useState<"parte" | "livro" | "visto">("parte");
  const [data, setData] = useState<string>(() => servicoAtualISO());
  const [mes, setMes] = useState<string>(() => servicoAtualISO().slice(0, 7));
  const [livro, setLivro] = useState<LivroApi | null>(null);
  const [erroLivro, setErroLivro] = useState("");

  const pedidoLivro = useRef(0);
  const carregarLivro = useCallback(async () => {
    const pedido = ++pedidoLivro.current; // resposta de um mês já trocado é descartada
    try {
      const r = await fetch(`/api/livro-graduado?mes=${mes}`);
      const d = await r.json();
      if (pedido !== pedidoLivro.current) return;
      if (!r.ok) throw new Error([d.error || "Falha ao ler o livro.", d.detalhe && `(detalhe: ${d.detalhe})`].filter(Boolean).join(" "));
      setLivro(d); setErroLivro("");
    } catch (e: any) { if (pedido === pedidoLivro.current) setErroLivro(e.message || "Falha ao ler o livro."); }
  }, [mes]);
  useEffect(() => { carregarLivro(); }, [carregarLivro]);

  const abrirDia = (d: string) => { setData(d); setAba("parte"); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const nVisto = livro?.aguardandoVisto.length || 0;

  const Aba = ({ id, rotulo, Icone, extra }: { id: typeof aba; rotulo: string; Icone: any; extra?: number }) => (
    <button
      type="button"
      onClick={() => setAba(id)}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${aba === id ? "bg-[#D4AF37] text-[#1a1205]" : "border border-white/10 text-[#94A3B8] hover:bg-white/5 hover:text-white"}`}
    >
      <Icone className="h-4 w-4" /> {rotulo}
      {!!extra && <span className={`rounded-full px-1.5 text-[11px] ${aba === id ? "bg-[#1a1205]/20" : "bg-sky-500/20 text-sky-200"}`}>{extra}</span>}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Aba id="parte" rotulo="Parte do serviço" Icone={PenLine} />
        <Aba id="livro" rotulo="Livro" Icone={BookOpen} />
        {livro?.podeVisto && <Aba id="visto" rotulo="Visto do SubCmt" Icone={ClipboardCheck} extra={nVisto} />}
      </div>
      {erroLivro && aba !== "parte" && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{erroLivro}</p>}
      {aba === "parte" && <AbaParte data={data} setData={setData} aoMudar={carregarLivro} />}
      {aba === "livro" && <AbaLivro livro={livro} mes={mes} setMes={setMes} abrir={abrirDia} />}
      {aba === "visto" && <AbaVisto lista={livro?.aguardandoVisto || []} abrir={abrirDia} aoMudar={carregarLivro} />}
    </div>
  );
}

// ======================================================================= parte

function AbaParte({ data, setData, aoMudar }: { data: string; setData: (d: string) => void; aoMudar: () => void }) {
  const [p, setP] = useState<ParteApi | null>(null);
  const [dados, setDados] = useState<DadosParte | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState<"" | "sujo" | "salvando" | "salvo" | "erro">("");
  const [salvoEm, setSalvoEm] = useState("");
  const [verFolha, setVerFolha] = useState(false);
  const [encerrar, setEncerrar] = useState(false);
  const [aposEncerrar, setAposEncerrar] = useState<ModoAssinatura | null>(null);
  const [trabalhando, setTrabalhando] = useState(false);

  const dadosRef = useRef<DadosParte | null>(null);
  const dataRef = useRef(data);           // o dia da parte que está na tela
  const podeRef = useRef(false);
  const sujoRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const salvar = useCallback(async (): Promise<boolean> => {
    const atual = dadosRef.current;
    const dia = dataRef.current;
    if (!atual || !podeRef.current || !sujoRef.current) return true;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setEstado("salvando");
    try {
      const r = await fetch(`/api/livro-graduado/${dia}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dados: atual }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error([d.error || "Não foi possível salvar a parte.", d.detalhe && `(detalhe: ${d.detalhe})`].filter(Boolean).join(" "));
      if (dadosRef.current === atual) { sujoRef.current = false; setEstado("salvo"); } else setEstado("sujo");
      setSalvoEm(d.salvoEm || new Date().toISOString());
      return true;
    } catch (e: any) {
      setEstado("erro"); avisar(e.message || "Não foi possível salvar a parte."); return false;
    }
  }, []);

  /* Cada abertura tem um número: resposta de um pedido antigo (o usuário já
     trocou de dia) é descartada — senão a parte de ontem, que chegou atrasada,
     ocupava a tela com o cabeçalho de hoje. */
  const pedidoRef = useRef(0);
  const carregar = useCallback(async () => {
    const pedido = ++pedidoRef.current;
    setCarregando(true); setErro(""); setAposEncerrar(null);
    try {
      const r = await fetch(`/api/livro-graduado/${data}`);
      const d = await r.json();
      if (pedido !== pedidoRef.current) return;
      if (!r.ok) throw new Error([d.error || "Falha ao abrir a parte.", d.detalhe && `(detalhe: ${d.detalhe})`].filter(Boolean).join(" "));
      dataRef.current = data;
      podeRef.current = !!d.pode?.editar;
      dadosRef.current = d.dados;
      sujoRef.current = false;
      setP(d); setDados(d.dados);
      setEstado(d.nova ? "" : "salvo");
      setSalvoEm(d.meta?.atualizadoEm || "");
    } catch (e: any) {
      if (pedido !== pedidoRef.current) return;
      setErro(e.message || "Falha ao abrir a parte."); setP(null); setDados(null);
    } finally { if (pedido === pedidoRef.current) setCarregando(false); }
  }, [data]);
  useEffect(() => { carregar(); }, [carregar]);

  // sair da tela (ou fechar a aba) com alteração pendente: salva / avisa
  useEffect(() => {
    const antes = (e: BeforeUnloadEvent) => { if (sujoRef.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", antes);
    return () => { window.removeEventListener("beforeunload", antes); if (sujoRef.current) void salvar(); };
  }, [salvar]);

  const irPara = async (d: string) => {
    if (sujoRef.current) await salvar();
    setData(d);
  };

  const mudar = (fn: (d: DadosParte) => DadosParte) => {
    const atual = dadosRef.current;
    if (!atual || !podeRef.current) return;
    const novo = fn(atual);
    dadosRef.current = novo;
    sujoRef.current = true;
    setDados(novo);
    setEstado("sujo");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void salvar(); }, 1500);
  };

  const acao = async (corpo: Record<string, unknown>, ok: string): Promise<boolean> => {
    setTrabalhando(true);
    try {
      const r = await fetch(`/api/livro-graduado/${dataRef.current}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar([d.error || "Não foi possível concluir.", d.detalhe && `(detalhe: ${d.detalhe})`].filter(Boolean).join(" ")); return false; }
      avisar(ok, "sucesso");
      sujoRef.current = false;
      await carregar();
      aoMudar();
      return true;
    } finally { setTrabalhando(false); }
  };

  const imprimir = () => {
    const el = document.getElementById(ID_FOLHA);
    if (el && dados) imprimirElemento(el, { titulo: nomeArquivoParte(data, dados.adjuntoNome) });
  };
  const baixarPdf = async () => {
    const el = document.getElementById(ID_FOLHA);
    if (!el || !dados) return;
    try { await baixarElementoComoPdf(el, nomeArquivoParte(data, dados.adjuntoNome)); }
    catch { avisar("Não foi possível gerar o PDF. Use Imprimir → Salvar como PDF."); }
  };

  const atual = servicoAtualISO();
  // trocando de dia: a parte anterior some até a nova chegar (nunca imprime o dia errado)
  const pronta = !carregando && !!p && !!dados && p.data === data;
  const leitura = !!p && (!p.pode.editar || p.status !== "rascunho");

  return (
    <div className="space-y-4">
      {/* dia do serviço */}
      <section className="ui-card flex flex-wrap items-center gap-3 p-4">
        <button type="button" className={btnSec} onClick={() => irPara(diaAnterior(data))} title="Dia anterior"><ChevronLeft className="h-4 w-4" /></button>
        <input type="date" value={data} onChange={(e) => e.target.value && irPara(e.target.value)} className={`${inp} w-auto`} aria-label="Dia do serviço" />
        <button type="button" className={btnSec} onClick={() => irPara(diaSeguinte(data))} title="Dia seguinte"><ChevronRight className="h-4 w-4" /></button>
        {data !== atual && <button type="button" className={btnSec} onClick={() => irPara(atual)}>Serviço atual</button>}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">Serviço de {servicoPorExtenso(data)}</p>
          {p && (
            <p className="flex flex-wrap items-center gap-2 text-[12px] text-[#94A3B8]">
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${p.nova ? "bg-white/10 text-[#cbd5e1]" : COR_STATUS[p.status]}`}>
                {p.nova ? "Ainda não iniciada" : ROTULO_STATUS[p.status]}
              </span>
              {!leitura && estado === "salvando" && <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> salvando…</span>}
              {!leitura && estado === "sujo" && <span>alterações ainda não salvas</span>}
              {!leitura && estado === "salvo" && salvoEm && <span>salvo {dataHoraBR(salvoEm)}</span>}
              {!leitura && estado === "erro" && <span className="text-red-300">não salvou — tente de novo</span>}
            </p>
          )}
        </div>
      </section>

      {carregando && <p className="flex items-center gap-2 text-sm text-[#94A3B8]"><Loader2 className="h-4 w-4 animate-spin" /> Abrindo a parte…</p>}
      {erro && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{erro}</p>}

      {pronta && p && dados && leitura && (
        <ParteFechada
          p={p} dados={dados} trabalhando={trabalhando} aposEncerrar={aposEncerrar}
          imprimir={imprimir} baixarPdf={baixarPdf}
          darVisto={async () => {
            if (await confirmar(`Dar o visto do SubCmt na parte do serviço de ${servicoPorExtenso(data)}?`, { rotuloOk: "Dar visto" })) {
              await acao({ acao: "visto" }, "Visto registrado na parte diária.");
            }
          }}
          reabrir={async () => {
            if (await confirmar("Reabrir esta parte para preenchimento? O visto e a assinatura saem e ela precisa ser encerrada de novo.", { rotuloOk: "Reabrir", perigo: true })) {
              await acao({ acao: "reabrir" }, "Parte reaberta para preenchimento.");
            }
          }}
        />
      )}

      {pronta && p && dados && !leitura && (
        <>
          <FormularioParte p={p} dados={dados} mudar={mudar} />
          <section className="ui-card sobre-barra sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 p-3">
            <span className="mr-auto text-[12px] text-[#94A3B8]">
              A parte salva sozinha enquanto você preenche. No fim do serviço, encerre e passe o serviço.
            </span>
            <button type="button" className={btnSec} onClick={async () => { await salvar(); setVerFolha(true); }}><Eye className="h-4 w-4" /> Ver folha</button>
            <button type="button" className={btnOuro} disabled={trabalhando} onClick={() => setEncerrar(true)}><Lock className="h-4 w-4" /> Encerrar e passar o serviço</button>
          </section>
        </>
      )}

      {verFolha && p && dados && (
        <JanelaFolha onFechar={() => setVerFolha(false)} imprimir={imprimir} baixarPdf={baixarPdf}>
          <FolhaParteDiaria data={data} dados={dados} />
        </JanelaFolha>
      )}

      {encerrar && p && dados && (
        <JanelaEncerrar
          p={p} dados={dados} trabalhando={trabalhando}
          onFechar={() => setEncerrar(false)}
          onConfirmar={async (modo, senha) => {
            if (timer.current) { clearTimeout(timer.current); timer.current = null; }
            const ok = await acao({ acao: "encerrar", modo, senha, dados: dadosRef.current }, "Parte diária encerrada e serviço passado.");
            if (ok) { setEncerrar(false); setAposEncerrar(modo); }
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------- formulário

function Card({ titulo, dica, children }: { titulo: string; dica?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="ui-card p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
        <span className="h-4 w-1 rounded bg-[#D4AF37]" /> {titulo}
      </h2>
      {dica && <p className="mb-3 text-[12px] text-[#94A3B8]">{dica}</p>}
      <div className={dica ? "" : "mt-3"}>{children}</div>
    </section>
  );
}

function SaCa({ ca, onChange }: { ca: boolean; onChange: (ca: boolean) => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-white/10 text-[12px] font-semibold">
      <button type="button" onClick={() => onChange(false)} className={`px-3 py-1.5 transition ${!ca ? "bg-emerald-500/20 text-emerald-300" : "text-[#94A3B8] hover:bg-white/5"}`}>S/A</button>
      <button type="button" onClick={() => onChange(true)} className={`px-3 py-1.5 transition ${ca ? "bg-amber-500/20 text-amber-200" : "text-[#94A3B8] hover:bg-white/5"}`}>C/A</button>
    </div>
  );
}

function CampoAlteracao({ rotulo, valor, onChange, dica }: { rotulo: string; valor: Alteracao; onChange: (a: Alteracao) => void; dica: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#0b1626]/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-white">{rotulo}</span>
        <SaCa ca={valor.ca} onChange={(ca) => onChange({ ...valor, ca })} />
      </div>
      {valor.ca && (
        <textarea
          value={valor.texto} onChange={(e) => onChange({ ...valor, texto: e.target.value })}
          rows={2} placeholder={dica} className={`${inp} mt-2`}
        />
      )}
    </div>
  );
}

function FormularioParte({ p, dados, mudar }: { p: ParteApi; dados: DadosParte; mudar: (fn: (d: DadosParte) => DadosParte) => void }) {
  const [trocaAdj, setTrocaAdj] = useState(false);
  const [trocaSub, setTrocaSub] = useState(false);

  const setSubstituto = (id: string, nome: string) => mudar((d) => ({
    ...d, substitutoId: id, substitutoNome: nome,
    passagem: d.passagemEditada ? d.passagem : textoPassagemPadrao(nome),
  }));

  return (
    <div className="space-y-4">
      <Card titulo="Identificação" dica="Vem da escala: o adjunto de dia da Rádio Patrulha e, como substituto legal, o adjunto do dia seguinte.">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <span className={rot}>Adjunto de dia</span>
            <p className="text-sm font-semibold text-white">{dados.adjuntoNome || <span className="text-amber-200">Não identificado na escala</span>}</p>
            {p.escala.adjunto.nome && p.escala.adjunto.nome !== dados.adjuntoNome && p.pode.trocarAdjunto && (
              <button type="button" className="mt-1 text-[12px] text-[#D4AF37] underline"
                onClick={() => mudar((d) => ({ ...d, adjuntoId: p.escala.adjunto.id, adjuntoNome: p.escala.adjunto.nome }))}>
                Na escala: {p.escala.adjunto.nome} — usar
              </button>
            )}
            {p.pode.trocarAdjunto && (
              trocaAdj ? (
                <div className="mt-2">
                  <BuscaMilitar sel={null} rotulo="Escolher o adjunto"
                    onEscolher={(m: Militar) => { mudar((d) => ({ ...d, adjuntoId: m.id, adjuntoNome: nomeNaParte(m) })); setTrocaAdj(false); }}
                    onLimpar={() => setTrocaAdj(false)} />
                </div>
              ) : (
                <button type="button" className="mt-1 block text-[12px] text-[#94A3B8] underline" onClick={() => setTrocaAdj(true)}>trocar</button>
              )
            )}
          </div>
          <div>
            <span className={rot}>Substituto legal (quem assume)</span>
            <p className="text-sm font-semibold text-white">{dados.substitutoNome || <span className="text-[#94A3B8]">Não identificado na escala do dia seguinte</span>}</p>
            {p.escala.substituto.nome && p.escala.substituto.nome !== dados.substitutoNome && (
              <button type="button" className="mt-1 text-[12px] text-[#D4AF37] underline"
                onClick={() => setSubstituto(p.escala.substituto.id, p.escala.substituto.nome)}>
                Na escala: {p.escala.substituto.nome} — usar
              </button>
            )}
            {trocaSub ? (
              <div className="mt-2">
                <BuscaMilitar sel={null} rotulo="Escolher o substituto"
                  onEscolher={(m: Militar) => { setSubstituto(m.id, nomeNaParte(m)); setTrocaSub(false); }}
                  onLimpar={() => setTrocaSub(false)} />
              </div>
            ) : (
              <button type="button" className="mt-1 block text-[12px] text-[#94A3B8] underline" onClick={() => setTrocaSub(true)}>trocar</button>
            )}
          </div>
          <div>
            <span className={rot}>Serviço</span>
            <p className="text-sm text-white">{servicoPorExtenso(p.data)}</p>
          </div>
          <div>
            <span className={rot}>Destinatário</span>
            <p className="text-sm text-white">SubCmt do 18º BPM</p>
          </div>
        </div>
      </Card>

      <Card titulo="Parada diária">
        <CampoAlteracao rotulo="Parada diária" valor={dados.parada} onChange={(a) => mudar((d) => ({ ...d, parada: a }))} dica="O que houve na parada diária" />
      </Card>

      <Card titulo="Instalações do quartel">
        <div className="grid gap-3 md:grid-cols-3">
          <CampoAlteracao rotulo="Física" valor={dados.fisica} onChange={(a) => mudar((d) => ({ ...d, fisica: a }))} dica="Ex.: portão da garagem com defeito" />
          <CampoAlteracao rotulo="Elétrica" valor={dados.eletrica} onChange={(a) => mudar((d) => ({ ...d, eletrica: a }))} dica="Ex.: falta de energia das 14h às 16h" />
          <CampoAlteracao rotulo="Hidráulica" valor={dados.hidraulica} onChange={(a) => mudar((d) => ({ ...d, hidraulica: a }))} dica="Ex.: vazamento no alojamento" />
        </div>
      </Card>

      <Card titulo="Viatura operacional" dica="O KM inicial vem do KM final da parte anterior. O KM rodado é calculado.">
        <EditorViaturas viaturas={dados.viaturas} prefixos={p.prefixos} onChange={(v) => mudar((d) => ({ ...d, viaturas: v }))} />
      </Card>

      <Card titulo="Ocorrências policial militar" dica="Ocorrências envolvendo policial militar. Sem nenhuma, fica S/A.">
        <EditorOcorrencias itens={dados.ocorrenciasPm} comTipos={false} onChange={(o) => mudar((d) => ({ ...d, ocorrenciasPm: o }))} />
      </Card>

      <Card titulo="Ocorrências policiais diversas" dica="Escolha o tipo e digite o nº do B.O. — a frase sai pronta e numerada. Sem nenhuma, fica S/A.">
        <EditorOcorrencias itens={dados.ocorrenciasDiversas} comTipos onChange={(o) => mudar((d) => ({ ...d, ocorrenciasDiversas: o }))} />
      </Card>

      <Card titulo="Passagem de serviço" dica="Texto pronto com o substituto legal. Pode ajustar.">
        <textarea value={dados.passagem} rows={3} className={inp}
          onChange={(e) => mudar((d) => ({ ...d, passagem: e.target.value, passagemEditada: true }))} />
        {dados.passagemEditada && (
          <button type="button" className="mt-2 text-[12px] text-[#94A3B8] underline"
            onClick={() => mudar((d) => ({ ...d, passagem: textoPassagemPadrao(d.substitutoNome), passagemEditada: false }))}>
            Voltar ao texto padrão
          </button>
        )}
      </Card>

      <Card titulo="Observações (opcional)" dica="Outras alterações do serviço que não se encaixam acima.">
        <textarea value={dados.observacoes} rows={3} className={inp} placeholder="Opcional"
          onChange={(e) => mudar((d) => ({ ...d, observacoes: e.target.value }))} />
      </Card>
    </div>
  );
}

function EditorViaturas({ viaturas, prefixos, onChange }: { viaturas: Viatura[]; prefixos: string[]; onChange: (v: Viatura[]) => void }) {
  const set = (i: number, k: keyof Viatura, v: string) => onChange(viaturas.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const lista = viaturas.length ? viaturas : [viaturaVazia()];
  return (
    <div className="space-y-3">
      <datalist id="lg-prefixos">{prefixos.map((x) => <option key={x} value={x} />)}</datalist>
      {lista.map((v, i) => {
        const rod = kmRodado(v);
        const invertido = !!v.kmInicial && !!v.kmFinal && Number(v.kmFinal) < Number(v.kmInicial);
        const muito = rod !== null && rod > 800;
        const num = (k: keyof Viatura) => ({
          value: v[k] ? (k === "litros" ? v[k] : kmBR(v[k])) : "",
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(i, k, k === "litros" ? e.target.value.replace(/[^\d.,]/g, "") : e.target.value.replace(/\D/g, "")),
          inputMode: "numeric" as const,
        });
        return (
          <div key={i} className="rounded-lg border border-white/10 bg-[#0b1626]/50 p-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
              <label className="block"><span className={rot}>Prefixo</span>
                <input list="lg-prefixos" value={v.prefixo} onChange={(e) => set(i, "prefixo", e.target.value.toUpperCase())} placeholder="Ex.: 24-471" className={inp} /></label>
              <label className="block"><span className={rot}>KM inicial</span><input {...num("kmInicial")} placeholder="139.826" className={inp} /></label>
              <label className="block"><span className={rot}>KM abastec.</span><input {...num("kmAbastecimento")} placeholder="—" className={inp} /></label>
              <label className="block"><span className={rot}>Litros</span><input {...num("litros")} inputMode="decimal" placeholder="—" className={inp} /></label>
              <label className="block"><span className={rot}>KM final</span><input {...num("kmFinal")} placeholder="139.966" className={inp} /></label>
              <div><span className={rot}>KM rodado</span>
                <p className={`rounded-lg border border-white/5 px-3 py-2 text-sm font-semibold ${invertido ? "text-red-300" : "text-white"}`}>{rod === null ? "—" : kmBR(rod)}</p></div>
            </div>
            {(invertido || muito) && (
              <p className={`mt-2 flex items-center gap-1.5 text-[12px] ${invertido ? "text-red-300" : "text-amber-200"}`}>
                <AlertTriangle className="h-3.5 w-3.5" /> {invertido ? "O KM final está menor que o inicial." : "Mais de 800 km rodados — confira os números."}
              </p>
            )}
            {lista.length > 1 && (
              <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} className="mt-2 inline-flex items-center gap-1 text-[12px] text-red-300 hover:text-red-200">
                <Trash2 className="h-3.5 w-3.5" /> tirar esta viatura
              </button>
            )}
          </div>
        );
      })}
      <button type="button" className={btnSec} onClick={() => onChange([...lista, viaturaVazia()])}><Plus className="h-4 w-4" /> Viatura</button>
    </div>
  );
}

function EditorOcorrencias({ itens, comTipos, onChange }: { itens: Ocorrencia[]; comTipos: boolean; onChange: (o: Ocorrencia[]) => void }) {
  const set = (i: number, o: Partial<Ocorrencia>) => onChange(itens.map((x, j) => (j === i ? { ...x, ...o } : x)));
  const ca = itens.length > 0;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <SaCa ca={ca} onChange={async (novo) => {
          if (novo && !ca) onChange([{ descricao: "", bo: "" }]);
          if (!novo && ca) {
            const temTexto = itens.some((o) => o.descricao.trim() || o.bo.trim());
            if (!temTexto || (await confirmar("Marcar S/A apaga as ocorrências digitadas. Continuar?", { rotuloOk: "Marcar S/A", perigo: true }))) onChange([]);
          }
        }} />
        <span className="text-[12px] text-[#94A3B8]">{ca ? `${itens.length} ocorrência(s)` : "Sem alteração"}</span>
      </div>
      {itens.map((o, i) => (
        <div key={i} className="rounded-lg border border-white/10 bg-[#0b1626]/50 p-3">
          <div className="grid gap-3 md:grid-cols-[1fr_200px]">
            <div className="space-y-2">
              {comTipos && (
                <select value="" onChange={(e) => e.target.value && set(i, { descricao: descricaoDoTipo(e.target.value) })} className={inp}>
                  <option value="">Tipo da ocorrência… (preenche a descrição)</option>
                  {TIPOS_OCORRENCIA.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                </select>
              )}
              <textarea value={o.descricao} rows={2} className={inp}
                placeholder={comTipos ? "Ocorrência de briga com lesão corporal" : "Descreva a ocorrência envolvendo policial militar"}
                onChange={(e) => set(i, { descricao: e.target.value })} />
            </div>
            <label className="block"><span className={rot}>Nº do B.O. (se houver)</span>
              <input value={o.bo} onChange={(e) => set(i, { bo: e.target.value })} placeholder="1153-22112026" className={inp} /></label>
          </div>
          {fraseOcorrencia(o) && <p className="mt-2 text-[12px] text-[#94A3B8]">Sai assim: <span className="text-[#cbd5e1]">{i + 1}. {fraseOcorrencia(o)}</span></p>}
          <button type="button" onClick={() => onChange(itens.filter((_, j) => j !== i))} className="mt-2 inline-flex items-center gap-1 text-[12px] text-red-300 hover:text-red-200">
            <Trash2 className="h-3.5 w-3.5" /> tirar
          </button>
        </div>
      ))}
      {ca && <button type="button" className={btnSec} onClick={() => onChange([...itens, { descricao: "", bo: "" }])}><Plus className="h-4 w-4" /> Ocorrência</button>}
    </div>
  );
}

// ------------------------------------------------------------- parte fechada

function ParteFechada({
  p, dados, trabalhando, aposEncerrar, imprimir, baixarPdf, darVisto, reabrir,
}: {
  p: ParteApi; dados: DadosParte; trabalhando: boolean; aposEncerrar: ModoAssinatura | null;
  imprimir: () => void; baixarPdf: () => void; darVisto: () => void; reabrir: () => void;
}) {
  const modo = p.meta?.assinaturaModo || "";
  return (
    <div className="space-y-4">
      {aposEncerrar === "govbr" && (
        <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">
          <b>Agora assine pelo gov.br:</b> baixe o PDF abaixo e assine no{" "}
          <a href={URL_ASSINADOR_GOVBR} target="_blank" rel="noreferrer" className="font-semibold underline">assinador do gov.br</a>.
        </p>
      )}
      {aposEncerrar === "punho" && (
        <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100"><b>Agora imprima a parte</b> e assine a punho.</p>
      )}
      <section className="ui-card flex flex-wrap items-center gap-2 p-3">
        <div className="mr-auto text-[12px] text-[#94A3B8]">
          {p.status === "rascunho" && !p.pode.editar && <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Só o adjunto de dia escalado preenche esta parte.</span>}
          {p.status !== "rascunho" && (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Encerrada {dataHoraBR(p.meta?.encerradoEm || "")}</span>
              {modo && <span className="inline-flex items-center gap-1"><FileSignature className="h-3.5 w-3.5" /> {ROTULO_MODO[modo]}</span>}
              {p.meta?.vistoEm && <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Visto {dataHoraBR(p.meta.vistoEm)} — {p.meta.vistoPor}</span>}
            </span>
          )}
        </div>
        <button type="button" className={btnSec} onClick={imprimir}><Printer className="h-4 w-4" /> Imprimir</button>
        <button type="button" className={btnSec} onClick={baixarPdf}><FileDown className="h-4 w-4" /> Baixar PDF</button>
        {modo === "govbr" && (
          <a href={URL_ASSINADOR_GOVBR} target="_blank" rel="noreferrer" className={btnSec}><FileSignature className="h-4 w-4" /> Assinador gov.br</a>
        )}
        {p.pode.visto && <button type="button" className={btnOuro} disabled={trabalhando} onClick={darVisto}><ShieldCheck className="h-4 w-4" /> Dar visto</button>}
        {p.pode.reabrir && <button type="button" className={btnSec} disabled={trabalhando} onClick={reabrir}><RotateCcw className="h-4 w-4" /> Reabrir</button>}
      </section>
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#e5e7eb] p-3">
        <div className="mx-auto w-fit shadow-xl">
          <FolhaParteDiaria data={p.data} dados={dados} vistoEm={p.meta?.vistoEm} vistoPor={p.meta?.vistoPor} modo={modo} assinatura={p.assinatura} />
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- janelas

function JanelaFolha({ onFechar, imprimir, baixarPdf, children }: { onFechar: () => void; imprimir: () => void; baixarPdf: () => void; children: React.ReactNode }) {
  const [montado, setMontado] = useState(false);
  useEffect(() => { setMontado(true); }, []);
  if (!montado) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/70">
      <div className="sticky top-0 z-10 flex items-center justify-end gap-2 bg-[#0b1626] px-3 py-2 shadow">
        <span className="mr-auto text-xs text-[#8fa3bf]">Prévia da folha — é assim que ela sai impressa.</span>
        <button type="button" onClick={imprimir} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"><Printer className="h-4 w-4" /> Imprimir</button>
        <button type="button" onClick={baixarPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-white hover:bg-white/10"><FileDown className="h-4 w-4" /> PDF</button>
        <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-white hover:bg-white/10" aria-label="Fechar"><X className="h-5 w-5" /></button>
      </div>
      <div className="overflow-x-auto p-4"><div className="mx-auto w-fit shadow-2xl">{children}</div></div>
    </div>,
    document.body,
  );
}

function JanelaEncerrar({
  p, dados, trabalhando, onFechar, onConfirmar,
}: {
  p: ParteApi; dados: DadosParte; trabalhando: boolean; onFechar: () => void;
  onConfirmar: (modo: ModoAssinatura, senha: string) => void;
}) {
  const falta = useMemo(() => pendenciasParaEncerrar(dados), [dados]);
  const [modo, setModo] = useState<ModoAssinatura | "">(p.pode.assinarSigep ? "sigep" : "");
  const [senha, setSenha] = useState("");
  const [montado, setMontado] = useState(false);
  useEffect(() => { setMontado(true); }, []);
  if (!montado) return null;

  const Opcao = ({ id, titulo, texto, desab }: { id: ModoAssinatura; titulo: string; texto: string; desab?: string }) => (
    <button type="button" disabled={!!desab} onClick={() => setModo(id)}
      className={`w-full rounded-lg border p-3 text-left transition ${modo === id ? "border-[#D4AF37] bg-[#D4AF37]/10" : "border-white/10 hover:bg-white/5"} disabled:cursor-not-allowed disabled:opacity-50`}>
      <span className="block text-sm font-semibold text-white">{titulo}</span>
      <span className="block text-[12px] text-[#94A3B8]">{desab || texto}</span>
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0F1B2D] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-white">Encerrar e passar o serviço</h3>
          <button type="button" onClick={onFechar} className="rounded-lg p-1 text-[#94A3B8] hover:bg-white/10 hover:text-white" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        {falta.length > 0 ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            <p className="mb-1 font-semibold">Antes de encerrar, falta:</p>
            <ul className="list-disc pl-5">{falta.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-[#cbd5e1]">
              Depois de encerrada, a parte não muda mais e vai para o visto do SubCmt. Como ela será assinada?
            </p>
            <div className="space-y-2">
              <Opcao id="sigep" titulo="Assinatura SIGEP (com sua senha)" texto="Assina agora, com carimbo e QR de verificação na folha."
                desab={p.pode.assinarSigep ? undefined : "Só o próprio adjunto de dia assina pelo SIGEP, com a senha dele."} />
              <Opcao id="govbr" titulo="Assinatura gov.br" texto="Encerra; depois você baixa o PDF e assina no assinador do gov.br." />
              <Opcao id="punho" titulo="Assinatura a punho" texto="Encerra; depois você imprime a folha e assina à mão." />
            </div>
            {modo === "sigep" && (
              <label className="mt-3 block"><span className={rot}>Sua senha do SIGEP</span>
                <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} className={inp} autoFocus /></label>
            )}
          </>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btnSec} onClick={onFechar}>Voltar</button>
          <button type="button" className={btnOuro}
            disabled={trabalhando || falta.length > 0 || !modo || (modo === "sigep" && !senha)}
            onClick={() => modo && onConfirmar(modo, senha)}>
            {trabalhando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Encerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ======================================================================= livro

function diasDoMes(mes: string, ate: string): string[] {
  const [a, m] = mes.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = n; d >= 1; d--) {
    const iso = `${mes}-${String(d).padStart(2, "0")}`;
    if (iso <= ate) out.push(iso);
  }
  return out;
}

const MESES_CURTO = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGO = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function AbaLivro({ livro, mes, setMes, abrir }: { livro: LivroApi | null; mes: string; setMes: (m: string) => void; abrir: (d: string) => void }) {
  return (
    <div className="space-y-4">
      <PesquisaLivro abrir={abrir} />
      <ArquivoLivro livro={livro} mes={mes} setMes={setMes} abrir={abrir} />
    </div>
  );
}

// marca no trecho os termos achados (sem diferença de acento/maiúscula)
function Destaque({ texto, termos }: { texto: string; termos: string[] }) {
  const norm = normalizarBusca(texto);
  const marcas: [number, number][] = [];
  for (const t of termos) {
    let i = norm.indexOf(t);
    while (t && i >= 0) { marcas.push([i, i + t.length]); i = norm.indexOf(t, i + t.length); }
  }
  marcas.sort((a, b) => a[0] - b[0]);
  const pedacos: React.ReactNode[] = [];
  let pos = 0;
  marcas.forEach(([a, b], k) => {
    if (a < pos) return;
    if (a > pos) pedacos.push(texto.slice(pos, a));
    pedacos.push(<mark key={k} className="rounded bg-[#D4AF37]/30 px-0.5 text-white">{texto.slice(a, b)}</mark>);
    pos = b;
  });
  if (pos < texto.length) pedacos.push(texto.slice(pos));
  return <>{pedacos}</>;
}

/* PESQUISA no conteúdo de todas as partes: nº do B.O., nome, viatura, tipo da
   ocorrência, alteração... Procura enquanto digita. */
function PesquisaLivro({ abrir }: { abrir: (d: string) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<BuscaApi | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");
  const pedido = useRef(0);

  useEffect(() => {
    const termos = termosBusca(q);
    if (!termos.length) { pedido.current++; setRes(null); setBuscando(false); setErro(""); return; }
    const meu = ++pedido.current;
    setBuscando(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/livro-graduado?q=${encodeURIComponent(q)}`);
        const d = await r.json();
        if (meu !== pedido.current) return;
        if (!r.ok) throw new Error(d.error || "Falha na pesquisa.");
        setRes(d); setErro("");
      } catch (e: any) { if (meu === pedido.current) setErro(e.message || "Falha na pesquisa."); }
      finally { if (meu === pedido.current) setBuscando(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <section className="ui-card p-5">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
        <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Pesquisar no livro
      </h2>
      <p className="mb-3 text-[12px] text-[#94A3B8]">
        Procura em todas as partes: nº do B.O., nome do graduado, prefixo da viatura, tipo da ocorrência, alterações… Com várias palavras, acha as partes que têm todas.
      </p>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder='Ex.: 1153-22112026 · briga · 24-471 · energia'
          className={`${inp} pl-9 pr-9`} aria-label="Pesquisar no livro" />
        {q && (
          <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#94A3B8] hover:text-white" aria-label="Limpar pesquisa">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {buscando && <p className="mt-3 flex items-center gap-2 text-[12px] text-[#94A3B8]"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Procurando…</p>}
      {erro && <p className="mt-3 text-[12px] text-red-300">{erro}</p>}
      {!buscando && res && (
        <div className="mt-3">
          <p className="mb-1 text-[12px] text-[#94A3B8]">
            {res.total === 0 ? "Nada encontrado." : `${res.total} parte(s) encontrada(s)${res.total > res.resultados.length ? ` — mostrando as ${res.resultados.length} mais recentes` : ""}.`}
          </p>
          <div className="divide-y divide-white/5">
            {res.resultados.map((r) => (
              <button key={r.data} type="button" onClick={() => abrir(r.data)} className="block w-full px-2 py-3 text-left transition hover:bg-white/5">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold text-white">{dataBR(r.data)}</span>
                  <span className="text-sm text-[#cbd5e1]">{r.adjuntoNome || "—"}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${COR_STATUS[r.status]}`}>{ROTULO_STATUS[r.status]}</span>
                </span>
                <span className="mt-1 block text-[12px] leading-relaxed text-[#94A3B8]"><Destaque texto={r.trecho} termos={res.termos} /></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ARQUIVO: as partes guardadas por Ano → Mês → Dia. */
function ArquivoLivro({ livro, mes, setMes, abrir }: { livro: LivroApi | null; mes: string; setMes: (m: string) => void; abrir: (d: string) => void }) {
  if (!livro) return <p className="flex items-center gap-2 text-sm text-[#94A3B8]"><Loader2 className="h-4 w-4 animate-spin" /> Carregando o livro…</p>;
  const porMes = livro.porMes || {};
  const atualMes = livro.servicoAtual.slice(0, 7);
  const anoAtual = atualMes.slice(0, 4);
  const anoSel = mes.slice(0, 4);
  const anos = Array.from(new Set([anoAtual, anoSel, ...Object.keys(porMes).map((m) => m.slice(0, 4))])).sort().reverse();
  const totalAno = (a: string) => Object.entries(porMes).filter(([m]) => m.startsWith(a)).reduce((s, [, n]) => s + n, 0);
  const escolherAno = (a: string) => {
    if (a === anoAtual) { setMes(atualMes); return; }
    const comParte = Object.keys(porMes).filter((m) => m.startsWith(a) && porMes[m] > 0).sort();
    setMes(comParte.length ? comParte[comParte.length - 1] : `${a}-12`);
  };

  const porDia = new Map(livro.partes.map((x) => [x.data, x]));
  // os dias até hoje (para ver os que ficaram sem parte) + qualquer dia que tenha parte
  const dias = Array.from(new Set([...diasDoMes(mes, livro.servicoAtual), ...livro.partes.map((x) => x.data)])).sort().reverse();
  const [aSel, mSel] = mes.split("-");

  return (
    <section className="ui-card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
        <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Arquivo — ano, mês e dia
      </h2>

      {/* ANO */}
      <div className="mb-3 flex flex-wrap gap-2">
        {anos.map((a) => (
          <button key={a} type="button" onClick={() => escolherAno(a)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${a === anoSel ? "bg-[#D4AF37] text-[#1a1205]" : "border border-white/10 text-[#cbd5e1] hover:bg-white/5"}`}>
            {a} <span className="text-[11px] font-normal opacity-80">· {totalAno(a)}</span>
          </button>
        ))}
      </div>

      {/* MÊS */}
      <div className="mb-4 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
        {MESES_CURTO.map((nome, i) => {
          const m = `${anoSel}-${String(i + 1).padStart(2, "0")}`;
          const n = porMes[m] || 0;
          const futuro = m > atualMes;
          return (
            <button key={m} type="button" disabled={futuro} onClick={() => setMes(m)}
              className={`rounded-lg border px-2 py-2 text-center text-[12px] transition disabled:cursor-not-allowed disabled:opacity-30 ${m === mes ? "border-[#D4AF37] bg-[#D4AF37]/15 text-white" : "border-white/10 text-[#cbd5e1] hover:bg-white/5"}`}>
              <span className="block font-semibold">{nome}</span>
              <span className={`block text-[11px] ${n ? "text-[#D4AF37]" : "text-[#64748B]"}`}>{n ? `${n} parte${n > 1 ? "s" : ""}` : "—"}</span>
            </button>
          );
        })}
      </div>

      {/* DIA (enquanto o mês escolhido não chega, não mostra o do mês anterior) */}
      <p className="mb-1 text-[12px] text-[#94A3B8]">
        {MESES_LONGO[Number(mSel) - 1]} de {aSel}{livro.mes === mes ? ` · ${livro.partes.length} parte(s)` : ""}
      </p>
      {livro.mes !== mes ? (
        <p className="flex items-center gap-2 py-3 text-sm text-[#94A3B8]"><Loader2 className="h-4 w-4 animate-spin" /> Abrindo o mês…</p>
      ) : dias.length === 0 && livro.partes.length === 0 ? (
        <p className="text-sm text-[#94A3B8]">Nenhuma parte neste mês.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {(dias.length ? dias : livro.partes.map((x) => x.data)).map((d) => {
            const r = porDia.get(d);
            return (
              <button key={d} type="button" onClick={() => abrir(d)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3 text-left transition hover:bg-white/5">
                <span className="w-32 text-sm font-semibold text-white">{d.slice(8, 10)} p/ {diaSeguinte(d).slice(8, 10)}/{diaSeguinte(d).slice(5, 7)}</span>
                <span className="min-w-[160px] flex-1 text-sm text-[#cbd5e1]">{r?.adjuntoNome || <span className="text-[#64748B]">—</span>}</span>
                {r ? (
                  <>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${COR_STATUS[r.status]}`}>{ROTULO_STATUS[r.status]}</span>
                    <span className={`text-[12px] ${r.alteracoes ? "text-amber-200" : "text-emerald-300"}`}>{r.alteracoes ? `C/A · ${r.alteracoes}` : "S/A"}</span>
                    {r.assinaturaModo && <span className="text-[12px] text-[#94A3B8]">{ROTULO_MODO[r.assinaturaModo]}</span>}
                  </>
                ) : (
                  <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300">Sem parte</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ======================================================================= visto

function AbaVisto({ lista, abrir, aoMudar }: { lista: Resumo[]; abrir: (d: string) => void; aoMudar: () => void }) {
  const [fazendo, setFazendo] = useState("");
  const darVisto = async (r: Resumo) => {
    if (!(await confirmar(`Dar o visto do SubCmt na parte do serviço de ${servicoPorExtenso(r.data)} (${r.adjuntoNome})?`, { rotuloOk: "Dar visto" }))) return;
    setFazendo(r.data);
    try {
      const res = await fetch(`/api/livro-graduado/${r.data}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "visto" }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) avisar("Visto registrado na parte diária.", "sucesso");
      else avisar(d.error || "Não foi possível dar o visto.");
      if (res.ok) aoMudar();
    } finally { setFazendo(""); }
  };
  return (
    <section className="ui-card p-5">
      <p className="mb-3 text-[12px] text-[#94A3B8]">Partes encerradas que aguardam o visto do SubCmt. Abra para ler a folha antes de dar o visto.</p>
      {lista.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Nenhuma parte aguardando visto.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {lista.map((r) => (
            <div key={r.data} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
              <span className="w-40 text-sm font-semibold text-white">{servicoPorExtenso(r.data)}</span>
              <span className="min-w-[160px] flex-1 text-sm text-[#cbd5e1]">{r.adjuntoNome}</span>
              <span className={`text-[12px] ${r.alteracoes ? "text-amber-200" : "text-emerald-300"}`}>{r.alteracoes ? `C/A · ${r.alteracoes}` : "S/A"}</span>
              <button type="button" className={btnSec} onClick={() => abrir(r.data)}><Eye className="h-4 w-4" /> Abrir</button>
              <button type="button" className={btnOuro} disabled={fazendo === r.data} onClick={() => darVisto(r)}>
                {fazendo === r.data ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Dar visto
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
