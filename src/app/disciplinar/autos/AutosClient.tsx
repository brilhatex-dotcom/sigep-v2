"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Ban, Check, ChevronDown, Clock, FileText, Lock, Paperclip, Plus, RotateCcw, Trash2, User, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/Avisos";
import FolhaPeca from "@/components/FolhaPeca";
import FatdDoc from "@/components/FatdDoc";
import { dadosDoTexto, type MilitarLite } from "@/lib/refMilitar";
import { NOME_TIPO, obrigatoria, pecaResolvida, pecasDe, PRAZOS, viaValida, type Peca } from "@/lib/pecas";
import { fimDoPrazo, pedirAte, prazoCumprido } from "@/lib/pecas/prazo";
import type { LinhaPeca } from "@/lib/autosDb";

/* =========================================================================
   AUTOS DO PROCEDIMENTO — a sequência das peças, uma por uma.
   As obrigatórias aparecem na ordem; as que só servem em alguns casos ficam
   recolhidas no fim de cada fase, com a explicação de quando usar.
   ========================================================================= */

type Proc = {
  id: string; tipo: string; numero: string; encarregado: string; escrivao: string; envolvido: string;
  objeto: string; prazo: string; status: string; dataInstauracao: string; portaria: string;
};
type Situacao = "ok" | "sem-login" | "nao-achado" | "vazio";
type Dados = {
  proc: Proc; papel: "comando" | "encarregado" | "escrivao"; soLeitura: boolean; pecas: LinhaPeca[];
  acessos: { encarregado: Situacao; escrivao: Situacao } | null;
};

const br = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("/") : iso);
const quando = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza" }); };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
const diasAte = (iso: string) => Math.round((Date.parse(iso) - Date.parse(hoje())) / 86400000);

const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50";
const btnFraco = `${btn} border border-white/15 text-[#CBD5E1] hover:border-[#D4AF37] hover:text-white`;

export default function AutosClient({ id }: { id: string }) {
  const url = `/api/disciplinar/autos/${encodeURIComponent(id)}`;
  const router = useRouter();
  const [d, setD] = useState<Dados | null>(null);
  const [falha, setFalha] = useState("");
  const [folha, setFolha] = useState<{ peca: Peca; via: number } | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [perguntar, setPerguntar] = useState<{ peca: Peca; nova: boolean; valor: string } | null>(null);
  const [fatd, setFatd] = useState<{ efetivo: MilitarLite[]; chefeP1: string; comandante: string } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const alvo = useRef<{ peca: Peca; via: number } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j); setFalha("");
    } catch (e: any) { setFalha(e?.message || "Não foi possível abrir os autos."); }
  }, [url]);
  useEffect(() => { carregar(); }, [carregar]);

  const lista = useMemo(() => (d ? pecasDe(d.proc.tipo) : []), [d]);
  if (falha && !d) return <div className="p-8 text-center text-sm text-[#CBD5E1]">{falha} <button className="underline" onClick={carregar}>Tentar de novo</button></div>;
  if (!d) return <div className="p-8 text-center text-sm text-[#94A3B8]">Carregando…</div>;

  const { proc, papel, soLeitura } = d;
  const temEsc = !!proc.escrivao.trim();
  const viasDe = (p: Peca) => d.pecas.filter((l) => l.peca === p.id && viaValida(l));
  const resolvida = (p: Peca) => pecaResolvida(proc.tipo, p.id, d.pecas);
  const ehFatd = proc.tipo === "fatd";
  const podeMexer = (p: Peca) => papel === "comando" || (!soLeitura && p.quem !== "autoridade");
  const obrig = lista.filter((p) => obrigatoria(p, temEsc));
  const prontas = obrig.filter(resolvida).length;
  /* O comando adianta as peças dele; quem apura segue pelas suas. */
  const proxima = obrig.find((p) => !resolvida(p) && podeMexer(p));
  const fases = Array.from(new Set(lista.map((p) => p.fase)));

  const agente = ehFatd ? "Participante" : proc.tipo === "sindicancia" ? "Sindicante" : proc.tipo === "ips" ? "Oficial responsável" : "Encarregado";
  const quemFaz = (p: Peca) => p.faz || (p.quem === "autoridade" ? "Comandante" : p.quem === "encarregado" ? agente : temEsc || proc.tipo === "ipm" ? "Escrivão" : agente);

  const regra = PRAZOS[proc.tipo];
  const fim = fimDoPrazo(proc), limitePedido = pedirAte(proc, fim);
  const faltam = fim ? diasAte(fim) : null;
  const terminou = prazoCumprido(proc, d.pecas);

  async function pedir(corpo: Record<string, unknown>): Promise<any | null> {
    setOcupado(String(corpo.peca || "x"));
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Não foi possível fazer isso agora.");
      return j;
    } catch (e: any) { avisar(e?.message || "Sem conexão. Tente de novo."); return null; }
    finally { setOcupado(""); }
  }
  async function abrir(p: Peca, via: number, nova: boolean, pessoa = "") {
    const j = await pedir({ acao: "abrir", peca: p.id, via, nova, pessoa });
    if (!j) return;
    await carregar();
    setFolha({ peca: p, via: j.peca.via });
  }
  function comecar(p: Peca, nova: boolean) {
    if (!p.pessoa) { abrir(p, 1, nova); return; }
    const sugestao = nova || !/sindicado|investigado|indiciado|militar/i.test(p.pessoa) ? "" : proc.envolvido;
    setPerguntar({ peca: p, nova, valor: sugestao });
  }
  /* O formulário oficial, com os dados do efetivo, igual ao botão "FATD" da lista. */
  async function abrirFormulario() {
    setOcupado("formulario");
    try {
      const [e, c] = await Promise.all(["/api/efetivo", "/api/escala-chefe"].map((u) => fetch(u).then((r) => (r.ok ? r.json() : null))));
      if (!e) throw new Error();
      setFatd({ efetivo: Array.isArray(e.efetivo) ? e.efetivo : [], chefeP1: c?.nome || "", comandante: c?.comandante || "" });
    } catch { avisar("Não foi possível abrir o formulário. Tente de novo."); }
    finally { setOcupado(""); }
  }
  async function status(p: Peca, via: number, s: "feita" | "dispensada" | "rascunho") {
    if (s === "dispensada" && !p.quando && !await confirmar(`"${p.titulo}" costuma ser obrigatória. Marcar mesmo assim que não se aplica?`, { rotuloOk: "Não se aplica" })) return;
    if (await pedir({ acao: "status", peca: p.id, via, status: s })) carregar();
  }
  async function apagar(p: Peca, l: LinhaPeca) {
    if (!await confirmar(`Apagar o rascunho de "${p.titulo}"${l.pessoa ? ` (${l.pessoa})` : ""}? O texto se perde.`, { rotuloOk: "Apagar", perigo: true })) return;
    if (await pedir({ acao: "excluir", peca: p.id, via: l.via })) carregar();
  }
  async function desligar(p: Peca, via: number) {
    if (!await confirmar("Retirar o arquivo desta peça? Ele continua guardado no Acervo.", { rotuloOk: "Retirar" })) return;
    if (await pedir({ acao: "arquivo-desligar", peca: p.id, via })) carregar();
  }
  async function enviarArquivo(f: File | undefined) {
    const a = alvo.current;
    if (!f || !a) return;
    const j = await pedir({ acao: "arquivo-preparar", peca: a.peca.id, via: a.via, nome: f.name, tamanho: f.size, tipo: f.type });
    if (!j) return;
    setOcupado(a.peca.id);
    try {
      const put = await fetch(j.url, { method: "PUT", headers: { "Content-Type": j.tipo }, body: f });
      if (!put.ok) throw new Error();
    } catch { setOcupado(""); avisar("O arquivo não subiu. Confira a internet e tente de novo."); return; }
    if (await pedir({ acao: "arquivo-confirmar", peca: a.peca.id, via: a.via })) { avisar("Arquivo anexado. A peça ficou marcada como pronta."); carregar(); }
  }
  const escolherArquivo = (p: Peca, via: number) => { alvo.current = { peca: p, via }; arquivo.current?.click(); };

  const Via = ({ p, l, varias }: { p: Peca; l: LinhaPeca; varias: boolean }) => {
    const mexe = podeMexer(p);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
        <div className="min-w-0 flex-1 basis-52 text-xs text-[#CBD5E1]">
          {(l.pessoa || varias) && <b className="block truncate text-white">{l.pessoa || `Via ${l.via}`}</b>}
          {l.status === "feita" ? <span className="text-emerald-300">✓ Pronta · {l.feitaPor} · {quando(l.feitaEm)}</span>
            : l.status === "dispensada" ? <span className="text-[#94A3B8]">Não se aplica · {l.feitaPor}</span>
            : <span className="text-amber-200">Em rascunho · {l.mexidaPor} · {quando(l.mexidaEm)}</span>}
          {l.numero > 0 && <span className="text-[#94A3B8]"> · Ofício nº {String(l.numero).padStart(3, "0")}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {l.temTexto && l.status !== "dispensada" && <button className={btnFraco} onClick={() => setFolha({ peca: p, via: l.via })}><FileText className="h-3.5 w-3.5" /> {mexe && l.status !== "feita" ? "Continuar" : "Ver"}</button>}
          {l.arquivoId && <a className={btnFraco} href={`${url}?peca=${p.id}&via=${l.via}&arquivo=1`} target="_blank" rel="noreferrer"><Paperclip className="h-3.5 w-3.5" /> Assinada</a>}
          {mexe && l.arquivoId && <button className={btnFraco} title="Retirar o arquivo" aria-label="Retirar o arquivo" onClick={() => desligar(p, l.via)}><X className="h-3.5 w-3.5" /></button>}
          {mexe && !l.arquivoId && l.status !== "dispensada" && <button className={btnFraco} disabled={!!ocupado} onClick={() => escolherArquivo(p, l.via)}><Paperclip className="h-3.5 w-3.5" /> Anexar assinada</button>}
          {mexe && l.status === "rascunho" && <button className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`} disabled={!!ocupado} onClick={() => status(p, l.via, "feita")}><Check className="h-3.5 w-3.5" /> Pronta</button>}
          {mexe && l.status !== "rascunho" && !l.arquivoId && <button className={btnFraco} disabled={!!ocupado} onClick={() => status(p, l.via, "rascunho")}><RotateCcw className="h-3.5 w-3.5" /> Reabrir</button>}
          {mexe && l.status === "rascunho" && !l.arquivoId && <button className={btnFraco} title="Apagar o rascunho" aria-label="Apagar o rascunho" onClick={() => apagar(p, l)}><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>
      </div>
    );
  };

  const cartao = (p: Peca) => {
    const vias = viasDe(p), feita = resolvida(p), mexe = podeMexer(p), eProxima = proxima?.id === p.id;
    return (
      <li key={p.id} id={`peca-${p.id}`} className={`scroll-mt-24 rounded-2xl border p-3 sm:p-4 ${eProxima ? "border-[#D4AF37] bg-[#D4AF37]/[.07]" : "border-white/10 bg-[#0F1B2D]"}`}>
        <div className="flex gap-3">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${feita ? "bg-emerald-600 text-white" : eProxima ? "bg-[#D4AF37] text-[#1a1205]" : "bg-white/10 text-[#CBD5E1]"}`}>
            {feita ? <Check className="h-4 w-4" /> : lista.indexOf(p) + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <b className="text-[15px] text-white">{p.titulo}</b>
              {eProxima && <span className="rounded-full bg-[#D4AF37] px-2 py-0.5 text-[11px] font-bold text-[#1a1205]">Próximo passo</span>}
              {p.prazo && <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-200"><Clock className="h-3 w-3" /> {p.prazo}</span>}
            </div>
            {p.quando && <p className="mt-1 text-xs font-medium text-sky-200">{p.quando}</p>}
            <p className="mt-1 text-[13px] leading-relaxed text-[#CBD5E1]">{p.oque}</p>
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-[#94A3B8]">
              <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> Quem faz: {quemFaz(p)}</span>
              {p.base && <span>Base: {p.base}</span>}
              <span className={p.fonte === "cppm" || p.fonte === "rde" ? "text-amber-200" : "text-[#D4AF37]"}>Modelo: {p.modelo}{p.fonte === "cppm" || p.fonte === "rde" ? " (confira antes de usar)" : ""}</span>
            </p>
            {vias.length > 0 && <div className="mt-2.5 grid gap-1.5">{vias.map((l) => <Via key={l.via} p={p} l={l} varias={vias.length > 1} />)}</div>}
            {mexe ? (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {p.formulario && <button className={`${btn} bg-[#D4AF37] text-[#1a1205] hover:brightness-110`} disabled={!!ocupado} onClick={abrirFormulario}><FileText className="h-3.5 w-3.5" /> {ocupado === p.id ? "Abrindo…" : "Abrir o formulário"}</button>}
                {p.formulario && vias.length === 0 && <button className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`} disabled={!!ocupado} onClick={() => status(p, 1, "feita")}><Check className="h-3.5 w-3.5" /> Ciente colhido</button>}
                {vias.length === 0 && <>
                  {!p.formulario && <button className={`${btn} bg-[#D4AF37] text-[#1a1205] hover:brightness-110`} disabled={!!ocupado} onClick={() => comecar(p, false)}><FileText className="h-3.5 w-3.5" /> {ocupado === p.id ? "Abrindo…" : "Preencher"}</button>}
                  <button className={btnFraco} disabled={!!ocupado} onClick={() => escolherArquivo(p, 1)}><Paperclip className="h-3.5 w-3.5" /> Já tenho assinada</button>
                  {!p.quando && !p.formulario && !p.basta && <button className={btnFraco} disabled={!!ocupado} onClick={() => status(p, 1, "dispensada")}><Ban className="h-3.5 w-3.5" /> Não se aplica</button>}
                </>}
                {vias.length > 0 && p.repete && vias.some((l) => l.status !== "dispensada") && <button className={btnFraco} disabled={!!ocupado} onClick={() => comecar(p, true)}><Plus className="h-3.5 w-3.5" /> Fazer outra</button>}
              </div>
            ) : vias.length === 0 && p.quem === "autoridade" && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#94A3B8]"><Lock className="h-3 w-3" /> Feita pelo comando. Aparece aqui quando estiver pronta.</p>
            )}
          </div>
        </div>
      </li>
    );
  };

  const avisoAcesso = (rotulo: string, nome: string, s: Situacao) => (s === "nao-achado" || s === "sem-login") && (
    <p className="flex gap-2 text-xs text-amber-100">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span><b>{rotulo} ({nome}) ainda não consegue entrar.</b> {s === "sem-login" ? "Falta o login dele no SIGEP." : "O nome ou o número não bate com o efetivo. Edite o procedimento e escolha a pessoa na lista. Se for de outra unidade, o P/1 preenche por ela."}</span>
    </p>
  );

  return (
    <div className="mx-auto max-w-4xl pb-16">
      <button onClick={() => router.push(papel === "comando" ? `/disciplinar/${proc.tipo}` : "/disciplinar/autos")} className="mb-3 inline-flex items-center gap-1.5 text-sm text-[#94A3B8] hover:text-white"><ArrowLeft className="h-4 w-4" /> Voltar</button>
      <header className="rounded-2xl border border-white/10 bg-[#0F1B2D] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-extrabold text-white">{NOME_TIPO[proc.tipo]} {proc.numero || "(sem número)"}</h1>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-[#CBD5E1]">{proc.status}</span>
          {faltam !== null && !terminou && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${faltam < 0 ? "bg-red-600 text-white" : faltam <= 5 ? "bg-amber-400 text-black" : "bg-sky-500/20 text-sky-100"}`}>
              <Clock className="h-3 w-3" /> {faltam < 0 ? `Prazo vencido há ${-faltam} dia(s)` : faltam === 0 ? "Vence hoje" : `Faltam ${faltam} dia(s)`} · {br(fim)}
            </span>
          )}
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-[13px] text-[#CBD5E1] sm:grid-cols-2">
          <div><dt className="inline text-[#94A3B8]">{agente}: </dt><dd className="inline">{proc.encarregado || (ehFatd ? "Chefe do P/1" : "não informado")}</dd></div>
          {!ehFatd && <div><dt className="inline text-[#94A3B8]">Escrivão: </dt><dd className="inline">{proc.escrivao || "não informado"}</dd></div>}
          <div className="sm:col-span-2"><dt className="inline text-[#94A3B8]">{ehFatd ? "Militar arrolado" : proc.tipo === "sindicancia" ? "Sindicado" : "Investigado"}: </dt><dd className="inline">{proc.envolvido || "não informado"}</dd></div>
          {proc.objeto && <div className="sm:col-span-2"><dt className="inline text-[#94A3B8]">Objeto: </dt><dd className="inline">{proc.objeto}</dd></div>}
        </dl>
        {faltam !== null && !terminou && (
          <p className="mt-2 text-[11.5px] text-[#94A3B8]">
            {ehFatd ? `Prazo da defesa: 3 dias úteis do ciente. ${proc.prazo ? "Data do cadastro" : `Contado de ${br(proc.dataInstauracao)}`}; feriado não é descontado, confira.`
              : proc.prazo ? "Prazo informado no cadastro." : `Conta ${regra.dias} dias da data de instauração (${br(proc.dataInstauracao)})${proc.tipo === "ipm" ? ", com o indiciado solto. Preso, são 20 dias da prisão" : ". O certo é contar do recebimento"}. Se for outra data, corrija o prazo no cadastro.`}
            {limitePedido && ` Prorrogação: peça até ${br(limitePedido)}.`}
          </p>
        )}
        {!fim && !terminou && (
          <p className="mt-2 flex gap-1.5 text-xs text-amber-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {/prorrog/i.test(proc.status) ? "Prorrogado, mas sem a nova data de prazo no cadastro." : "Sem data de instauração nem prazo no cadastro."} Sem ela o SIGEP não avisa do vencimento.</p>
        )}
        <div className="mt-4">
          <div className="flex justify-between text-xs text-[#CBD5E1]"><span>Peças obrigatórias prontas</span><b>{prontas} de {obrig.length}</b></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${obrig.length ? (prontas / obrig.length) * 100 : 0}%` }} /></div>
        </div>
        {proxima && !soLeitura && (
          <a href={`#peca-${proxima.id}`} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-sm font-bold text-[#1a1205] hover:brightness-110">Próximo passo: {proxima.titulo}</a>
        )}
        {soLeitura && <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#94A3B8]"><Lock className="h-3 w-3" /> Procedimento encerrado: só leitura.</p>}
      </header>

      {d.acessos && [d.acessos.encarregado, d.acessos.escrivao].some((s) => s === "nao-achado" || s === "sem-login") && (
        <div className="mt-3 grid gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3">
          {avisoAcesso(agente, proc.encarregado, d.acessos.encarregado)}
          {avisoAcesso("Escrivão", proc.escrivao, d.acessos.escrivao)}
        </div>
      )}
      {!temEsc && proc.tipo === "ipm" && <p className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100">O IPM precisa de escrivão. Quando ele for escolhido, a P/1 informa o nome no cadastro: as peças saem preenchidas e ele passa a ter acesso.</p>}

      {fases.map((f) => {
        const daFase = lista.filter((p) => p.fase === f);
        const mostrar = daFase.filter((p) => obrigatoria(p, temEsc) || viasDe(p).length > 0);
        const extras = daFase.filter((p) => !mostrar.includes(p));
        return (
          <section key={f} className="mt-6">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#D4AF37]">{f}</h2>
            <ul className="grid gap-2.5">{mostrar.map(cartao)}</ul>
            {extras.length > 0 && (
              <div className="mt-2.5 rounded-2xl border border-dashed border-white/15">
                <button className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] text-[#CBD5E1]" aria-expanded={!!abertas[f]} onClick={() => setAbertas((x) => ({ ...x, [f]: !x[f] }))}>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition ${abertas[f] ? "rotate-180" : ""}`} />
                  <span>Só se precisar ({extras.length}): <span className="text-[#94A3B8]">{extras.map((p) => p.titulo.toLowerCase()).join(", ")}</span></span>
                </button>
                {abertas[f] && <ul className="grid gap-2.5 p-2.5 pt-0">{extras.map(cartao)}</ul>}
              </div>
            )}
          </section>
        );
      })}

      <input ref={arquivo} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.odt" onChange={(e) => { enviarArquivo(e.target.files?.[0]); e.target.value = ""; }} />

      {perguntar && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onClick={() => setPerguntar(null)}>
          <form className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F1B2D] p-5" onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); const q = perguntar; setPerguntar(null); abrir(q.peca, 1, q.nova, q.valor); }}>
            <b className="text-white">{perguntar.peca.titulo}</b>
            <label className="mt-3 block text-sm text-[#CBD5E1]">{perguntar.peca.pessoa}
              <input autoFocus value={perguntar.valor} maxLength={200} placeholder="Ex.: SD PM 000/00 Nome Completo" onChange={(e) => setPerguntar({ ...perguntar, valor: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B1524] px-3 py-2 text-sm text-white" />
            </label>
            <p className="mt-1.5 text-xs text-[#94A3B8]">O nome já sai escrito na peça. Se deixar vazio, você preenche na folha.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className={btnFraco} onClick={() => setPerguntar(null)}>Cancelar</button>
              <button className={`${btn} bg-[#D4AF37] text-[#1a1205]`}>Abrir a peça</button>
            </div>
          </form>
        </div>
      )}
      {fatd && (
        <FatdDoc reg={{ ...proc, obs: "" }} mil={dadosDoTexto(proc.envolvido, fatd.efetivo)} enc={dadosDoTexto(proc.encarregado || fatd.chefeP1, fatd.efetivo)}
          chefeP1={fatd.chefeP1} comandante={fatd.comandante} onFechar={() => setFatd(null)} />
      )}
      {folha && (
        <FolhaPeca url={url} peca={folha.peca} via={folha.via} numeroProc={proc.numero} editavel={podeMexer(folha.peca)}
          fechar={() => { setFolha(null); carregar(); }} />
      )}
    </div>
  );
}
