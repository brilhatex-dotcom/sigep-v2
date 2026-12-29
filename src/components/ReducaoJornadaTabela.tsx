"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3, History, Loader2, Pencil, Plus, RefreshCw, Search } from "lucide-react";
import SlideOver from "@/components/SlideOver";
import BotoesExport from "@/components/BotoesExport";
import TabelaCartao from "@/components/TabelaCartao";
import { avisar, confirmar } from "@/components/Avisos";
import type { ReducaoAnterior, SituacaoReducao } from "@/lib/reducaoJornada";

export type LinhaReducao = {
  idPmma: string; nome: string; postoGrad: string;
  percentual: number;   // máximo de serviços no mês (o que a escala usa)
  processo: string; portaria: string; motivo: string; inicio: string; validade: string;
  situacao: SituacaoReducao; dias: number | null; ativa: boolean; anteriores: ReducaoAnterior[];
};
type Militar = { id: string; postoGrad?: string | null; numeroBarra?: string | null; nome?: string | null; nomeGuerra?: string | null; matricula?: string | null };

const SIT: Record<SituacaoReducao, { rotulo: string; classe: string; ordem: number }> = {
  vencida: { rotulo: "🔴 Vencida", classe: "bg-red-500/15 text-red-300", ordem: 0 },
  vencendo: { rotulo: "🟡 A vencer", classe: "bg-amber-500/15 text-amber-300", ordem: 1 },
  sem: { rotulo: "⚠ Falta a validade", classe: "bg-amber-500/15 text-amber-300", ordem: 2 },
  vigente: { rotulo: "🟢 Em vigor", classe: "bg-emerald-500/15 text-emerald-300", ordem: 3 },
  futura: { rotulo: "🔵 Ainda vai começar", classe: "bg-sky-500/15 text-sky-300", ordem: 4 },
};
const br = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
const faltam = (d: number | null) => (d === null ? "" : d < 0 ? `há ${-d} dia${d === -1 ? "" : "s"}` : d === 0 ? "vence hoje" : `faltam ${d} dia${d === 1 ? "" : "s"}`);
const reducaoDe = (pct: number) => (pct > 0 && pct < 100 ? `${100 - pct}%` : "—");
const somaDia = (iso: string) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

const campo = "w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50";
const rotulo = "mb-1 block text-sm font-medium text-white";
const VAZIO = { reducao: "", processo: "", portaria: "", inicio: "", validade: "", motivo: "" };

export default function ReducaoJornadaTabela({ linhas }: { linhas: LinhaReducao[] }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [modo, setModo] = useState<"novo" | "editar" | "renovar" | null>(null);
  const [alvo, setAlvo] = useState<{ id: string; nome: string } | null>(null);
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [efetivo, setEfetivo] = useState<Militar[] | null>(null);
  const [q, setQ] = useState("");

  const ativas = linhas.filter((l) => l.ativa);
  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return linhas.filter((l) => l.ativa)
      .filter((l) => !t || `${l.nome} ${l.postoGrad} ${l.processo} ${l.portaria}`.toLowerCase().includes(t))
      .sort((a, b) => SIT[a.situacao].ordem - SIT[b.situacao].ordem || (a.dias ?? 0) - (b.dias ?? 0));
  }, [linhas, busca]);
  const historico = useMemo(
    () => linhas.flatMap((l) => l.anteriores.map((a) => ({ ...a, quem: `${l.postoGrad} ${l.nome}` }))).sort((a, b) => b.encerradaEm.localeCompare(a.encerradaEm)),
    [linhas],
  );

  // o efetivo só é buscado quando vai cadastrar alguém
  useEffect(() => {
    if (modo !== "novo" || efetivo) return;
    fetch("/api/efetivo").then((r) => (r.ok ? r.json() : null)).then((d) => setEfetivo(Array.isArray(d?.efetivo) ? d.efetivo : [])).catch(() => setEfetivo([]));
  }, [modo, efetivo]);
  const achados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || !efetivo) return [];
    const ja = new Set(linhas.filter((l) => l.ativa).map((l) => l.idPmma));
    return efetivo.filter((m) => !ja.has(m.id) && `${m.postoGrad || ""} ${m.numeroBarra || ""} ${m.nomeGuerra || ""} ${m.nome || ""} ${m.matricula || ""}`.toLowerCase().includes(t)).slice(0, 8);
  }, [q, efetivo, linhas]);

  const nomeMil = (m: Militar) => [m.postoGrad, m.numeroBarra, m.nomeGuerra || m.nome].filter(Boolean).join(" ");
  function abrirNovo() { setAlvo(null); setF(VAZIO); setQ(""); setModo("novo"); }
  function abrir(l: LinhaReducao, m: "editar" | "renovar") {
    setAlvo({ id: l.idPmma, nome: `${l.postoGrad} ${l.nome}` });
    const reducao = l.percentual ? String(100 - l.percentual) : "";
    setF(m === "editar"
      ? { reducao, processo: l.processo, portaria: l.portaria, inicio: l.inicio, validade: l.validade, motivo: l.motivo }
      : { reducao, processo: "", portaria: "", inicio: l.validade ? somaDia(l.validade) : "", validade: "", motivo: l.motivo });
    setModo(m);
  }

  async function enviar(corpo: Record<string, unknown>, feito: string) {
    if (!alvo) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/escala/reducao-judicial", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma: alvo.id, nome: alvo.nome, jornada: true, ...corpo }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { avisar(d?.error || "Não foi possível salvar.", "erro"); return; }
      avisar(feito, "sucesso");
      setModo(null);
      router.refresh();
    } catch { avisar("Não foi possível salvar. Confira a internet.", "erro"); }
    finally { setSalvando(false); }
  }
  function salvar() {
    if (!alvo) { avisar("Escolha o militar.", "atencao"); return; }
    if (!f.processo.trim()) { avisar("Informe o número do processo SEI.", "atencao"); return; }
    if (!f.validade) { avisar("Informe até quando a redução vale.", "atencao"); return; }
    if (f.inicio && f.validade < f.inicio) { avisar("A validade não pode ser antes do início.", "atencao"); return; }
    const red = f.reducao.trim() ? Number(f.reducao.replace(",", ".")) : 0;
    if (!Number.isFinite(red) || red < 0 || red > 99) { avisar("A redução vai de 1% a 99%.", "atencao"); return; }
    const { reducao, ...resto } = f;
    enviar({ ...resto, percentual: red > 0 ? 100 - Math.round(red) : 0, renovar: modo === "renovar" }, modo === "renovar" ? "Redução renovada." : "Redução de jornada salva.");
  }
  async function encerrar() {
    if (!alvo) return;
    if (!await confirmar(`Encerrar a redução de jornada de ${alvo.nome}?\n\nEle volta à jornada normal na escala. O processo fica guardado no histórico.`)) return;
    enviar({ encerrar: true }, "Redução encerrada.");
  }

  const redNum = Number(f.reducao.replace(",", ".")) || 0;
  const colunas = ["#", "Militar", "Graduação", "Redução", "Processo SEI", "Portaria", "Início", "Validade", "Situação"];
  const dadosExport = filtradas.map((l, i) => [i + 1, l.nome, l.postoGrad, reducaoDe(l.percentual), l.processo || "—", l.portaria || "—", br(l.inicio), br(l.validade), SIT[l.situacao].rotulo]);
  const botao = "inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] transition hover:border-[#D4AF37]/40 hover:text-white";

  return (
    <section className="ui-card p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <Clock3 className="h-4 w-4 text-[#D4AF37]" />
          Redução de jornada ({ativas.length})
        </h2>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou processo..." aria-label="Buscar redução de jornada"
              className="w-40 rounded-lg border border-white/10 bg-[#0b1626] py-1.5 pl-8 pr-2 text-xs text-white outline-none focus:border-[#D4AF37]/50 print:hidden" />
          </div>
          <button onClick={abrirNovo} className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#1a1205] transition hover:brightness-110 print:hidden">
            <Plus className="h-3.5 w-3.5" /> Adicionar
          </button>
          <BotoesExport nomeArquivo="reducao-jornada-18bpm" colunas={colunas} linhas={dadosExport} />
        </div>
      </div>

      {filtradas.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#94A3B8]">{ativas.length ? "Nenhum resultado para a busca." : "Nenhum militar com redução de jornada cadastrada."}</p>
      ) : (
        <TabelaCartao titulo={1} className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-wider text-[#94A3B8]">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-3">Militar</th>
                <th className="py-2 pr-3">Redução</th>
                <th className="py-2 pr-3">Processo SEI</th>
                <th className="py-2 pr-3">Validade</th>
                <th className="py-2 pr-3">Situação</th>
                <th className="py-2 print:hidden">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtradas.map((l, i) => (
                <tr key={l.idPmma}>
                  <td className="py-2 pr-2 text-[#94A3B8]">{i + 1}</td>
                  <td className="py-2 pr-3">
                    <span className="font-medium text-white">{l.nome}</span>
                    <span className="block text-[11px] text-[#94A3B8]">{l.postoGrad}</span>
                  </td>
                  <td className="py-2 pr-3 font-semibold text-white">{reducaoDe(l.percentual)}</td>
                  <td className="py-2 pr-3 text-[#94A3B8]">
                    {l.processo || <span className="text-amber-300">falta o processo</span>}
                    {l.portaria && <span className="block text-[11px]">{l.portaria}</span>}
                  </td>
                  <td className="py-2 pr-3 text-white">
                    {br(l.validade)}
                    {l.dias !== null && <span className="block text-[11px] text-[#94A3B8]">{faltam(l.dias)}</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${SIT[l.situacao].classe}`}>{SIT[l.situacao].rotulo}</span>
                  </td>
                  <td className="py-2 print:hidden">
                    <span className="flex flex-wrap gap-1.5">
                      <button onClick={() => abrir(l, "editar")} className={botao}><Pencil className="h-3 w-3" /> {l.processo && l.validade ? "Editar" : "Completar"}</button>
                      {(l.situacao === "vencida" || l.situacao === "vencendo") && <button onClick={() => abrir(l, "renovar")} className={botao}><RefreshCw className="h-3 w-3" /> Renovar</button>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaCartao>
      )}

      {historico.length > 0 && (
        <details className="mt-4 border-t border-white/10 pt-3 text-xs text-[#94A3B8] print:hidden">
          <summary className="flex cursor-pointer items-center gap-1.5 font-semibold hover:text-white"><History className="h-3.5 w-3.5" /> Histórico: processos anteriores ({historico.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {historico.map((h, i) => (
              <li key={i}><b className="text-white">{h.quem}</b> · {h.processo || "sem processo"}{h.portaria ? ` · ${h.portaria}` : ""} · redução {reducaoDe(h.percentual)} · {br(h.inicio)} a {br(h.validade)} · encerrada em {br(h.encerradaEm)}</li>
            ))}
          </ul>
        </details>
      )}

      <SlideOver aberto={!!modo} titulo={modo === "novo" ? "Nova redução de jornada" : `${modo === "renovar" ? "Renovar" : "Redução"} · ${alvo?.nome ?? ""}`} onFechar={() => setModo(null)}>
        {modo === "novo" && (
          <div className="mb-4">
            <label className={rotulo} htmlFor="rj-militar">Militar</label>
            {alvo ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-sm text-white">
                <span className="flex-1">{alvo.nome}</span>
                <button onClick={() => { setAlvo(null); setQ(""); }} className="text-xs font-semibold text-[#D4AF37]">trocar</button>
              </div>
            ) : (<>
              <input id="rj-militar" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, número/barra ou matrícula" autoComplete="off" className={campo} />
              {q.trim() && (
                <div className="mt-1 overflow-hidden rounded-lg border border-white/10">
                  {!efetivo ? <p className="px-3 py-2 text-xs text-[#94A3B8]">Buscando…</p>
                    : achados.length === 0 ? <p className="px-3 py-2 text-xs text-[#94A3B8]">Nenhum militar encontrado (ou já está na lista).</p>
                    : achados.map((m) => <button key={m.id} onClick={() => setAlvo({ id: m.id, nome: nomeMil(m) })} className="block w-full border-b border-white/5 px-3 py-2 text-left text-sm text-white last:border-0 hover:bg-white/5">{nomeMil(m)}</button>)}
                </div>
              )}
            </>)}
          </div>
        )}
        {modo === "renovar" && <p className="mb-4 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-[#94A3B8]">Informe o novo processo e a nova validade. O processo atual vai para o histórico.</p>}

        <label className={rotulo} htmlFor="rj-processo">Nº do processo SEI</label>
        <input id="rj-processo" value={f.processo} maxLength={60} onChange={(e) => setF({ ...f, processo: e.target.value })} className={`${campo} mb-4`} />

        <label className={rotulo} htmlFor="rj-portaria">Portaria / BG <span className="font-normal text-[#94A3B8]">(opcional)</span></label>
        <input id="rj-portaria" value={f.portaria} maxLength={120} onChange={(e) => setF({ ...f, portaria: e.target.value })} className={`${campo} mb-4`} />

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="rj-inicio">Início</label><input id="rj-inicio" type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} className={campo} /></div>
          <div><label className={rotulo} htmlFor="rj-validade">Válida até</label><input id="rj-validade" type="date" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} className={campo} /></div>
        </div>

        <label className={rotulo} htmlFor="rj-reducao">Redução da jornada (%)</label>
        <div className="flex items-center gap-2">
          <input id="rj-reducao" inputMode="numeric" value={f.reducao} onChange={(e) => setF({ ...f, reducao: e.target.value.replace(/[^\d,.]/g, "") })} placeholder="Ex.: 50" className={campo} />
          {[25, 30, 50].map((n) => <button key={n} type="button" onClick={() => setF({ ...f, reducao: String(n) })} className={`shrink-0 rounded-lg border px-2.5 py-2 text-xs font-semibold ${f.reducao === String(n) ? "border-[#D4AF37] text-[#D4AF37]" : "border-white/10 text-[#94A3B8] hover:text-white"}`}>{n}%</button>)}
        </div>
        <p className="mb-4 mt-1.5 text-xs text-[#94A3B8]">
          {redNum > 0 && redNum < 100 ? `Na escala, entra em no máximo ${100 - Math.round(redNum)}% dos serviços da equipe dele no mês, até a validade.` : "Em branco, fica só o registro e o aviso; a escala não muda."}
        </p>

        <label className={rotulo} htmlFor="rj-obs">Observação <span className="font-normal text-[#94A3B8]">(opcional, não escreva dado de saúde)</span></label>
        <input id="rj-obs" value={f.motivo} maxLength={200} onChange={(e) => setF({ ...f, motivo: e.target.value })} className={`${campo} mb-5`} />

        <button onClick={salvar} disabled={salvando} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] py-2.5 font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-60">
          {salvando && <Loader2 className="h-4 w-4 animate-spin" />}{modo === "renovar" ? "Renovar" : "Salvar"}
        </button>
        {modo === "editar" && <button onClick={encerrar} disabled={salvando} className="mt-3 w-full rounded-lg border border-red-500/40 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/10 disabled:opacity-60">Encerrar a redução</button>}
      </SlideOver>
    </section>
  );
}
