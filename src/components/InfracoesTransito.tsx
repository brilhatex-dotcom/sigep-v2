"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, CreditCard, ExternalLink, FilePen, Info, ListChecks, Loader2, PenLine, RotateCw, Search, ShieldAlert, Star, Wine, X,
} from "lucide-react";
import ComoPreencherAit, { Exemplos, noAuto } from "@/components/ComoPreencherAit";
import ConsultaRapida, { ABORDAGEM_VAZIA, CONSULTAS, ehConsulta, type Consulta } from "@/components/ConsultaRapida";
import RascunhoAit from "@/components/RascunhoAit";
import { guardarRascunhos, lerRascunhos, mesmaAbordagem, novoRascunho, type Rascunho } from "@/lib/rascunhoAit";
import { buscar, CONFERIDO, indexar, reais, type Infracao } from "@/lib/infracoesTransito";

/* =========================================================================
   INFRAÇÕES DE TRÂNSITO — consulta na rua, pelo celular.
   Uma caixa de busca grande; tocou na infração, abre a ficha com o que fazer.
   A tela aberta fica no endereço (?c=501-00): o botão voltar do celular
   funciona. São: c = ficha, ait = guia, v = consulta rápida, r = rascunho
   (com ver = conferência); de = rascunho de onde a ficha foi aberta.
   ========================================================================= */

const MANUAL = "https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-Senatran/resolucoes-contran";

// botões da tela inicial: o que mais aparece na rua
const ATALHOS: [string, string][] = [
  ["Sem capacete", "sem capacete"], ["Sem habilitação", "sem habilitação"], ["CNH vencida", "carteira vencida"], ["Pneu careca", "pneu careca"],
  ["Licenciamento atrasado", "licenciamento atrasado"], ["Placa", "placa"], ["Celular", "celular"], ["Cinto", "cinto"],
  ["Escapamento", "escapamento"], ["Empinar moto", "empinar"], ["Fuga da blitz", "fuga"], ["Som alto", "som alto"],
  ["Criança", "criança"], ["Insulfilm", "insulfilm"], ["Farol apagado", "farol apagado"], ["Estacionamento", "estacionar"],
];

const COR: Record<string, string> = {
  "Gravíssima": "bg-red-500/15 text-red-300", "Grave": "bg-orange-500/15 text-orange-300",
  "Média": "bg-amber-500/15 text-amber-300", "Leve": "bg-emerald-500/15 text-emerald-300",
};
// o convênio do batalhão é com o Detran-MA: o que é só do Município fica de fora
const QUEM: Record<Infracao["q"], [string, string]> = {
  C: ["PM pode autuar", "Pelo convênio com o Detran. O Município também pode."],
  E: ["PM pode autuar", "Pelo convênio com o Detran."],
  M: ["Só o Município", "O convênio com o Detran não cobre esta. A PM só autua se o Município também tiver convênio com ela."],
};
const PARAR: Record<Infracao["k"], string> = {
  S: "Não. Pode autuar sem parar o veículo", A: "Sim. Só com o veículo parado", V: "Depende. Veja “Como proceder”, abaixo",
};
const ICONE = { bafometro: Wine, cnh: CreditCard, equipamentos: ListChecks };
const PASSO = 30;
const GUARDADO = "sigep-infracoes-favoritas"; // só neste aparelho

type Onde = { c?: string; ait?: string; v?: string; r?: string; ver?: string; de?: string };

export default function InfracoesTransito({ arquivo, login }: { arquivo: string; login: string }) {
  const [lista, setLista] = useState<Infracao[] | null>(null);
  const [erro, setErro] = useState(false);
  const [q, setQ] = useState("");
  const [onde, setOnde] = useState<Onde>({});
  const [mostrar, setMostrar] = useState(PASSO);
  const [abordagem, setAbordagem] = useState(ABORDAGEM_VAZIA); // fica ao abrir uma ficha e voltar
  const [favoritas, setFavoritas] = useState<string[]>([]);
  const [guardado, setGuardado] = useState<{ lista: Rascunho[]; matricula?: string }>({ lista: [] });
  const [semGuardar, setSemGuardar] = useState(false);
  const topo = useRef<HTMLDivElement>(null);

  const carregar = useCallback(() => {
    setErro(false);
    fetch(arquivo).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(setLista).catch(() => setErro(true));
  }, [arquivo]);
  useEffect(carregar, [carregar]);

  // o endereço manda: abrir, voltar e avançar passam por aqui
  useEffect(() => {
    const ler = () => {
      const { q: busca, ...o } = Object.fromEntries(new URLSearchParams(location.search));
      setOnde(o); if (busca !== undefined) setQ(busca);
    };
    ler();
    window.addEventListener("popstate", ler);
    return () => window.removeEventListener("popstate", ler);
  }, []);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(GUARDADO) || "[]"); if (Array.isArray(v)) setFavoritas(v.filter((c) => typeof c === "string")); } catch { /* sem guardado */ }
  }, []);
  useEffect(() => setGuardado(lerRascunhos(login)), [login]);

  const ir = (o: Onde) => {
    const p = new URLSearchParams(o as Record<string, string>).toString();
    window.history.pushState(null, "", `/infracoes${p ? `?${p}` : ""}`);
    setOnde(o);
    if (p) topo.current?.scrollIntoView({ block: "start" });
  };
  const inicio = () => ir({});
  const consultar = (v: Consulta) => { setAbordagem(ABORDAGEM_VAZIA); ir({ v }); }; // abordagem nova começa em branco
  const abrir = (c: string) => ir(onde.de ? { c, de: onde.de } : { c });
  const favoritar = (c: string) => {
    const nova = favoritas.includes(c) ? favoritas.filter((x) => x !== c) : [c, ...favoritas];
    setFavoritas(nova);
    try { localStorage.setItem(GUARDADO, JSON.stringify(nova)); } catch { /* aparelho sem espaço */ }
  };

  const indice = useMemo(() => indexar(lista || []), [lista]);
  const achadas = useMemo(() => buscar(indice, q), [indice, q]);
  const porCodigo = useMemo(() => new Map((lista || []).map((f) => [f.c, f])), [lista]);
  const procurar = (t: string) => { setQ(t); setMostrar(PASSO); };
  const ficha = porCodigo.get(onde.c || "");
  const consulta = ehConsulta(onde.v || null) ? (onde.v as Consulta) : null;

  // rascunhos: cada letra já fica guardada no aparelho
  const guardar = (lista: Rascunho[], matricula = guardado.matricula) => {
    const g = { lista, matricula };
    setGuardado(g); setSemGuardar(!guardarRascunhos(login, g));
  };
  const rascunho = guardado.lista.find((x) => x.id === onde.r);
  const mudarRascunho = (m: Partial<Rascunho>) => guardar(guardado.lista.map((x) => (x.id === onde.r ? { ...x, ...m, em: Date.now() } : x)), m.matricula ?? guardado.matricula);
  const criarRascunho = (f?: Infracao, m: Partial<Rascunho> = {}) => {
    const n = { ...novoRascunho(guardado.matricula || ""), ...(f ? { c: f.c, desc: f.e || f.r } : {}), ...m };
    // o que foi aberto e largado em branco não fica acumulando
    guardar([n, ...guardado.lista.filter((x) => x.c || x.placa || x.marca || x.nome || x.local || x.obs)]); ir({ r: n.id });
  };

  return (
    <div ref={topo} className="mx-auto max-w-3xl scroll-mt-24">
      {rascunho && lista ? (
        <>
          {semGuardar && <p className="mb-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-[15px] text-white">Este aparelho não está deixando guardar. Se você sair desta tela, o rascunho se perde.</p>}
          <RascunhoAit key={rascunho.id} conferindo={!!onde.ver} r={rascunho} f={porCodigo.get(rascunho.c)} outros={guardado.lista} mudar={mudarRascunho} buscar={(t) => buscar(indice, t)}
            verFicha={() => ir({ c: rascunho.c, de: rascunho.id })} voltar={inicio} irConferir={() => ir({ r: rascunho.id, ver: "1" })} irEscrever={() => ir({ r: rascunho.id })}
            outroAuto={() => { const n = mesmaAbordagem(rascunho); guardar([n, ...guardado.lista]); ir({ r: n.id }); }}
            apagar={() => { guardar(guardado.lista.filter((x) => x.id !== rascunho.id)); inicio(); }} />
        </>
      ) : onde.ait && (!onde.c || ficha) ? (
        <ComoPreencherAit key={onde.c} f={ficha} voltar={() => ir(ficha ? { c: ficha.c, ...(onde.de && { de: onde.de }) } : {})} />
      ) : ficha ? (
        <Ficha key={ficha.c} f={ficha} existe={(c) => porCodigo.has(c)} abrir={abrir} 
          doRascunho={guardado.lista.some((x) => x.id === onde.de)} voltar={() => ir(guardado.lista.some((x) => x.id === onde.de) ? { r: onde.de } : {})}
          preencher={() => ir({ ...onde, ait: "1" })} rascunhar={() => criarRascunho(ficha)}
          favorita={favoritas.includes(ficha.c)} favoritar={() => favoritar(ficha.c)} />
      ) : consulta && lista ? (
        <ConsultaRapida key={consulta} qual={consulta} voltar={inicio} rascunhar={(c, m) => criarRascunho(porCodigo.get(c), m)} abordagem={abordagem} mudar={setAbordagem} porCodigo={porCodigo} abrir={abrir} />
      ) : (
        <>
          <h1 className="text-2xl font-bold text-white">Infrações de Trânsito</h1>
          <p className="mt-1 text-[15px] text-[#94A3B8]">Escreva o que você viu e toque na infração.</p>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-[#D4AF37]" />
            <input
              value={q} onChange={(e) => procurar(e.target.value)} type="text" enterKeyHint="search" autoComplete="off" autoCorrect="off"
              aria-label="Buscar infração" placeholder="capacete, 244 ou 501-00"
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              className="h-14 w-full rounded-2xl border border-[#D4AF37]/40 bg-[#0F1B2D] pl-14 pr-14 text-lg text-white outline-none placeholder:text-[#64748B] focus:border-[#D4AF37]"
            />
            {q && (
              <button type="button" onClick={() => procurar("")} aria-label="Limpar a busca" className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#94A3B8]">
                <X className="h-6 w-6" />
              </button>
            )}
          </div>

          {erro ? (
            <div className="mt-6 rounded-2xl border border-white/10 bg-[#0F1B2D] p-6 text-center">
              <p className="text-[15px] text-[#CBD5E1]">Não consegui baixar as infrações. Veja a internet e tente de novo.</p>
              <button type="button" onClick={carregar} className="mt-4 inline-flex h-12 items-center gap-2 rounded-xl bg-[#D4AF37] px-5 font-semibold text-[#0B1220]"><RotateCw className="h-5 w-5" /> Tentar de novo</button>
            </div>
          ) : !lista ? (
            <p className="mt-10 flex items-center justify-center gap-2 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" /> Abrindo as fichas...</p>
          ) : !q.trim() ? (
            <>
              <button type="button" onClick={() => ir({ ait: "1" })} className="mt-3 flex min-h-[3.5rem] w-full items-center gap-3 rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-left">
                <PenLine className="h-6 w-6 shrink-0 text-[#D4AF37]" />
                <span className="flex-1 text-[15px] font-semibold text-white">Como preencher o auto (AIT)</span>
                <ChevronRight className="h-6 w-6 shrink-0 text-[#D4AF37]" />
              </button>
              <button type="button" onClick={() => criarRascunho()} className="mt-2 flex min-h-[3.5rem] w-full items-center gap-3 rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-left">
                <FilePen className="h-6 w-6 shrink-0 text-[#D4AF37]" />
                <span className="flex-1 text-[15px] font-semibold text-white">Fazer um rascunho do auto</span>
                <ChevronRight className="h-6 w-6 shrink-0 text-[#D4AF37]" />
              </button>
              {guardado.lista.length > 0 && (
                <ul aria-label="Seus rascunhos" className="mt-2 space-y-2">
                  {guardado.lista.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => ir({ r: x.id })} className="flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl border border-white/10 bg-[#0F1B2D] px-3 py-2.5 text-left">
                        <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-white">{x.placa || (x.semPlaca ? "Sem placa" : "Rascunho sem placa ainda")}</span><span className="block text-sm text-[#94A3B8]">{x.c || "Infração não escolhida"}, às {x.hora || "--:--"}</span></span>
                        <span className="text-sm font-medium text-[#D4AF37]">Continuar</span><ChevronRight className="h-5 w-5 shrink-0 text-[#D4AF37]" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <h2 className="mt-6 text-sm font-semibold text-[#CBD5E1]">Consulta rápida na abordagem</h2>
              <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
                {CONSULTAS.map(([v, rotulo]) => {
                  const Icone = ICONE[v];
                  return (
                    <button key={v} type="button" onClick={() => consultar(v)} className="flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-2xl border border-[#D4AF37]/40 bg-[#0F1B2D] px-1 py-3 text-center text-sm font-semibold leading-tight text-white">
                      <Icone className="h-7 w-7 shrink-0 text-[#D4AF37]" /><span className="max-w-full break-words">{rotulo}</span>
                    </button>
                  );
                })}
              </div>
              {favoritas.some((c) => porCodigo.has(c)) && (
                <>
                  <h2 className="mt-6 flex items-center gap-2 text-sm font-semibold text-[#CBD5E1]"><Star className="h-4 w-4 fill-[#D4AF37] text-[#D4AF37]" /> Suas favoritas</h2>
                  <ul aria-label="Suas favoritas" className="mt-2 space-y-2">
                    {favoritas.map((c) => porCodigo.get(c)).filter((f): f is Infracao => !!f).map((f) => (
                      <li key={f.c}>
                        <button type="button" onClick={() => abrir(f.c)} className="flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl border border-white/10 bg-[#0F1B2D] px-3 py-2.5 text-left">
                          <span className="shrink-0 font-bold tabular-nums text-[#D4AF37]">{f.c}</span>
                          <span className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug text-[#E2E8F0]">{f.e || f.r}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h2 className="mt-6 text-sm font-semibold text-[#CBD5E1]">Mais procuradas</h2>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ATALHOS.map(([rotulo, busca]) => (
                  <button key={busca} type="button" onClick={() => procurar(busca)} className="min-h-[3.25rem] rounded-xl border border-white/10 bg-[#0F1B2D] px-3 py-2 text-left text-[15px] font-medium text-[#E2E8F0] transition hover:border-[#D4AF37]/50">
                    {rotulo}
                  </button>
                ))}
              </div>
              <Fonte total={lista.length} />
            </>
          ) : achadas.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-white/10 bg-[#0F1B2D] p-6 text-center text-[15px] text-[#CBD5E1]">
              Nada encontrado para “{q.trim()}”. Tente uma palavra só, o artigo ou o código.
            </div>
          ) : (
            <>
              <p className="mt-4 text-sm text-[#94A3B8]" aria-live="polite">{achadas.length === 1 ? "1 infração" : `${achadas.length} infrações`}</p>
              <ul aria-label="Infrações encontradas" className="mt-2 space-y-2">
                {achadas.slice(0, mostrar).map((f) => (
                  <li key={f.c}>
                    <button type="button" onClick={() => abrir(f.c)} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-4 text-left transition hover:border-[#D4AF37]/50">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-lg font-bold tabular-nums text-[#D4AF37]">{f.c}</span>
                          <span className="text-sm text-[#94A3B8]">{f.a}</span>
                        </span>
                        <span className="mt-1 block text-[15px] leading-snug text-white">{f.e || f.r}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          <span className={`rounded-md px-2 py-0.5 font-medium ${COR[f.g] || "bg-white/10 text-[#CBD5E1]"}`}>{f.g}</span>
                          {f.v ? <span className="text-[#CBD5E1]">{f.va ? "a partir de " : ""}{reais(f.v)}</span> : null}
                          {f.x && <span className="rounded-md bg-red-500/15 px-2 py-0.5 font-medium text-red-300">Pode ser crime</span>}
                          {f.q === "M" && <span className="rounded-md bg-white/10 px-2 py-0.5 font-medium text-[#CBD5E1]">Só o Município</span>}
                        </span>
                      </span>
                      <ChevronRight className="h-6 w-6 shrink-0 text-[#64748B]" />
                    </button>
                  </li>
                ))}
              </ul>
              {achadas.length > mostrar && (
                <button type="button" onClick={() => setMostrar((n) => n + PASSO)} className="mt-3 h-12 w-full rounded-xl border border-white/10 font-medium text-[#E2E8F0]">
                  Mostrar mais ({achadas.length - mostrar})
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Ficha({ f, existe, abrir, voltar, preencher, favorita, favoritar, doRascunho, rascunhar }: {
  f: Infracao; existe: (c: string) => boolean; abrir: (c: string) => void; voltar: () => void; preencher: () => void; doRascunho: boolean; rascunhar: () => void; favorita: boolean; favoritar: () => void;
}) {
  const [quem, quemTexto] = QUEM[f.q];
  const [cod, desd] = noAuto(f.c);
  const lista = (itens: string[]) => <Itens itens={itens} atual={f.c} existe={existe} abrir={abrir} />;
  return (
    <article>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <button type="button" onClick={voltar} className="-ml-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]">
          <ArrowLeft className="h-5 w-5" /> {doRascunho ? "Voltar para o rascunho" : "Voltar para a busca"}
        </button>
        <button type="button" onClick={favoritar} aria-pressed={favorita} className="-mr-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]">
          <Star className={`h-5 w-5 ${favorita ? "fill-[#D4AF37]" : ""}`} /> {favorita ? "Favorita" : "Favoritar"}
        </button>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#0F1B2D] p-4 sm:p-6">
        <p className="text-sm text-[#94A3B8]">Código para o auto (AIT)</p>
        <p className="text-4xl font-bold tabular-nums text-[#D4AF37]">{f.c}</p>
        <p className="mt-1 text-sm text-[#CBD5E1]">No auto: código <b className="font-semibold text-white">{cod}</b>, desdobramento <b className="font-semibold text-white">{desd}</b></p>
        <h1 className="mt-2 text-lg font-semibold leading-snug text-white">{f.e || f.r}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[#CBD5E1]"><b className="font-semibold text-white">{f.a} do CTB:</b> {f.t}</p>
        {f.e && <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">Resumo oficial: {f.r}</p>}

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/10 pt-4 text-[15px]">
          <Dado r="Gravidade"><span className={`rounded-md px-2 py-0.5 font-semibold ${COR[f.g] || "bg-white/10 text-[#CBD5E1]"}`}>{f.g}</span></Dado>
          <Dado r="Pontos na CNH">{f.n || "Não soma pontos"}</Dado>
          {f.v ? <Dado r="Valor da multa">{f.va ? `${reais(f.v)} mais o acréscimo pelo excesso de peso` : reais(f.v)}</Dado> : null}
          <Dado r="Quem é autuado">{f.i}</Dado>
          <Dado r="Penalidade" largo>{f.p}</Dado>
          <Dado r="Medida administrativa" largo>{f.m || "Não tem"}</Dado>
          <Dado r="Precisa parar o veículo?" largo>{PARAR[f.k]}</Dado>
          <Dado r="Quem pode autuar" largo>{quem}<span className="mt-0.5 block text-sm font-normal text-[#94A3B8]">{quemTexto} Em rodovia, vale o órgão da rodovia.</span></Dado>
        </dl>
        <button type="button" onClick={preencher} className="mt-5 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-base font-semibold text-[#0B1220]">
          <PenLine className="h-5 w-5" /> Como preencher este auto
        </button>
        {!doRascunho && (
          <button type="button" onClick={rascunhar} className="mt-2 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 px-4 py-2 text-base font-semibold text-[#D4AF37]">
            <FilePen className="h-5 w-5" /> Fazer o rascunho deste auto
          </button>
        )}
      </div>

      {f.x && (
        <div className="mt-3 flex gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4">
          <ShieldAlert className="h-6 w-6 shrink-0 text-red-300" />
          <p className="text-[15px] leading-relaxed text-[#E2E8F0]"><b className="text-red-300">Pode ser crime também.</b> {f.x}. Além do auto, veja se é caso de levar à delegacia.</p>
        </div>
      )}
      {f.o && (
        <div className="mt-3 flex gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <AlertTriangle className="h-6 w-6 shrink-0 text-amber-300" />
          <p className="text-[15px] leading-relaxed text-[#E2E8F0]">{f.o}</p>
        </div>
      )}

      <Secao titulo="Quando autuar" cor="text-emerald-300" icone={<Check className="h-5 w-5" />}>{lista(f.au)}</Secao>
      {f.na.length > 0 && <Secao titulo="Quando NÃO autuar" cor="text-red-300" icone={<X className="h-5 w-5" />}>{lista(f.na)}</Secao>}
      {f.ob.length > 0 && <Secao titulo="Exemplos para o campo Observações" cor="text-[#D4AF37]" icone={<PenLine className="h-5 w-5" />}><Exemplos itens={f.ob} /></Secao>}
      {f.de.length > 0 && <Secao titulo="Como proceder" cor="text-sky-300" icone={<BookOpen className="h-5 w-5" />} fechada={f.k !== "V"}>{lista(f.de)}</Secao>}
      {f.in.length > 0 && <Secao titulo="Mais informações" cor="text-sky-300" icone={<Info className="h-5 w-5" />} fechada>{lista(f.in)}</Secao>}

      <p className="mt-4 text-sm leading-relaxed text-[#94A3B8]">
        Ficha oficial do Contran{f.f ? `, texto da ${f.f}` : " (Manual de Fiscalização de 2022)"}. Conferida em {CONFERIDO}.
        {f.d ? " O manual traz desenhos desta infração." : ""}{f.z ? ` Substituiu o código ${f.z.join(" e ")}.` : ""} <LinkManual />
      </p>
    </article>
  );
}

function Dado({ r, largo, children }: { r: string; largo?: boolean; children: React.ReactNode }) {
  return <div className={largo ? "col-span-2" : ""}><dt className="text-sm text-[#94A3B8]">{r}</dt><dd className="mt-1 font-medium leading-snug text-white">{children}</dd></div>;
}

function Secao({ titulo, cor, icone, fechada, children }: { titulo: string; cor: string; icone: React.ReactNode; fechada?: boolean; children: React.ReactNode }) {
  return (
    <details open={!fechada} className="group mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D]">
      <summary className={`flex min-h-[3.25rem] cursor-pointer list-none items-center gap-2.5 px-4 text-base font-semibold [&::-webkit-details-marker]:hidden ${cor}`}>
        {icone}<span className="flex-1">{titulo}</span><ChevronDown className="h-5 w-5 text-[#94A3B8] transition group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

/* "1. texto", "1.1. texto", "a) texto": o número fica na margem; o código de
   outra infração vira link para a ficha dela. */
function Itens({ itens, atual, existe, abrir }: { itens: string[]; atual: string; existe: (c: string) => boolean; abrir: (c: string) => void }) {
  return (
    <ul className="space-y-3 text-[15px] leading-relaxed text-[#E2E8F0]">
      {itens.map((t, i) => {
        const m = t.match(/^(\d{1,2}(?:\.\d{1,2})*\.?|[a-z]\)|[-–•])\s+([\s\S]*)$/);
        const sub = !!m && !/^\d{1,2}\.?$/.test(m[1]);
        return (
          <li key={i} className={`flex gap-2.5 ${sub ? "ml-6" : ""}`}>
            {m && <span className="shrink-0 font-semibold tabular-nums text-[#94A3B8]">{m[1]}</span>}
            <span className="min-w-0 break-words">
              {(m ? m[2] : t).split(/(\b[5-7]\d\d-\d\d\b)/).map((p, j) => j % 2 && p !== atual && existe(p)
                ? <button key={j} type="button" onClick={() => abrir(p)} className="inline-flex items-center rounded-md bg-[#D4AF37]/15 px-2 py-0.5 font-semibold tabular-nums text-[#D4AF37]">{p}</button>
                : <span key={j}>{p}</span>)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const LinkManual = () => <a href={MANUAL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-[#D4AF37] underline underline-offset-2">Ver no site do governo <ExternalLink className="h-3.5 w-3.5" /></a>;

function Fonte({ total }: { total: number }) {
  return (
    <p className="mt-6 text-sm leading-relaxed text-[#94A3B8]">
      {total} fichas oficiais do Contran, conferidas com o CTB em {CONFERIDO}. Serve para consulta: na dúvida, vale o texto oficial.
      Infrações de pedestre e de ciclista (arts. 254 e 255) não têm ficha no manual. <LinkManual />
    </p>
  );
}
