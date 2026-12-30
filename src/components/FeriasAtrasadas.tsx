"use client";

import { useState } from "react";
import { FileText, Loader2, Trash2 } from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import MemorandoFerias from "@/components/MemorandoFerias";
import { diaSeguinteBR, diasInclusivo, exercicioNoMemorando, isoBR, memorandoDaAvulsa, numeroMemo, periodosDaAvulsa, type FeriasAvulsa } from "@/lib/feriasAtrasadas";

/* Férias ATRASADAS dentro da janela da equipe (ver lib/feriasAtrasadas). */

export type AtrasadaView = FeriasAvulsa & {
  numero?: number;
  postoGrad: string | null; numeroBarra: string | null; nomeGuerra: string | null; quadro: string | null; nomeFicha: string | null;
};
export type PeriodoISO = { inicio: string; fim: string };

const CAMPO = "w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400/50";

export function FormAtrasada({ militar, equipeAtual, equipe, ano, periodos, onSalvo, onCancelar }: {
  militar: { id: string; rotulo: string };
  equipeAtual: string;
  equipe: string;
  ano: string;
  periodos: PeriodoISO[];                   // as datas da equipe
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [exercicio, setExercicio] = useState(String(Number(ano) - 1));
  const temDatas = periodos.length > 0;
  const [outras, setOutras] = useState(!temDatas);
  const [inicio, setInicio] = useState(periodos[0]?.inicio ?? "");
  const [fim, setFim] = useState(periodos[0]?.fim ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const usados = outras ? [{ inicio, fim }] : periodos;
  const dias = usados.reduce((s, p) => s + diasInclusivo(p.inicio, p.fim), 0);

  const salvar = async () => {
    if (!motivo.trim()) { setErro("Escreva o motivo."); return; }
    if (!/^20\d{2}$/.test(exercicio.trim())) { setErro("Informe o ano do plano das férias atrasadas (ex.: 2026)."); return; }
    if (!dias) { setErro("Informe o início e o fim."); return; }
    setSalvando(true); setErro("");
    try {
      const r = await fetch("/api/ferias/avulsas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idPmma: militar.id, nome: militar.rotulo, obs: motivo.trim(), atrasada: true, equipe, anoPlano: ano, exercicio: exercicio.trim(),
          inicio: usados[0].inicio, fim: usados[0].fim, ...(usados[1] ? { inicio2: usados[1].inicio, fim2: usados[1].fim } : {}),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d?.error || "Falha ao salvar."); return; }
      avisar(`${militar.rotulo} vai gozar as férias atrasadas do plano de ${exercicio.trim()} junto com a equipe ${equipe}. As férias de ${ano} continuam na equipe ${equipeAtual}.`, "sucesso");
      onSalvo();
    } catch { setErro("Falha ao salvar. Verifique a internet."); }
    finally { setSalvando(false); }
  };

  return (
    <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-400/5 p-3" role="group" aria-label="Férias atrasadas">
      <p className="text-sm font-semibold text-white">{militar.rotulo}</p>
      <p className="mb-3 text-xs text-amber-200">
        Já está na equipe {equipeAtual} em {ano} e <b>continua nela</b>. Aqui você inclui só as <b>férias atrasadas</b>.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="text-xs text-[#94A3B8]">Motivo (obrigatório)
          <input autoFocus value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} placeholder="ex.: não gozou por necessidade do serviço" className={`mt-1 ${CAMPO}`} />
        </label>
        <label className="text-xs text-[#94A3B8]">Eram do plano de
          <input value={exercicio} inputMode="numeric" maxLength={4} onChange={(e) => setExercicio(e.target.value)} className={`mt-1 ${CAMPO}`} />
        </label>
      </div>
      <div className="mt-3 space-y-1.5 text-sm text-white">
        {temDatas && (
          <label className="flex cursor-pointer items-start gap-2">
            <input type="radio" name="datas-atrasada" checked={!outras} onChange={() => setOutras(false)} className="mt-1" />
            <span>Mesmas datas da equipe {equipe}: {periodos.map((p) => `${isoBR(p.inicio)} a ${isoBR(p.fim)}`).join(" e ")}</span>
          </label>
        )}
        <label className="flex cursor-pointer items-start gap-2">
          <input type="radio" name="datas-atrasada" checked={outras} onChange={() => setOutras(true)} className="mt-1" />
          <span>Outras datas</span>
        </label>
        {outras && (
          <div className="grid grid-cols-2 gap-3 pl-6">
            <label className="text-xs text-[#94A3B8]">Início<input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className={`mt-1 ${CAMPO}`} /></label>
            <label className="text-xs text-[#94A3B8]">Último dia<input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className={`mt-1 ${CAMPO}`} /></label>
          </div>
        )}
      </div>
      {dias > 0 && <p className="mt-2 text-xs text-[#94A3B8]">Total: <b className="text-white">{dias} dias</b> · volta ao serviço em <b className="text-white">{diaSeguinteBR(usados[usados.length - 1].fim)}</b></p>}
      {/^20\d{2}$/.test(exercicio) && <p className="mt-1 text-xs text-[#94A3B8]">No memorando sai: <b className="text-white">exercício de {exercicioNoMemorando(exercicio)}</b></p>}
      {erro && <p role="alert" className="mt-2 text-xs text-red-300">{erro}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={salvar} disabled={salvando} className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] hover:brightness-110 disabled:opacity-60">
          {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Incluir férias atrasadas
        </button>
        <button onClick={onCancelar} disabled={salvando} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] hover:bg-white/5 hover:text-white">Cancelar</button>
      </div>
    </div>
  );
}

export function ListaAtrasadas({ itens, isAdmin, onMudou }: { itens: AtrasadaView[]; isAdmin: boolean; onMudou: () => void }) {
  const [memo, setMemo] = useState<AtrasadaView | null>(null);
  const [saindo, setSaindo] = useState("");
  if (!itens.length) return null;

  const remover = async (a: AtrasadaView) => {
    if (!await confirmar(`Remover as férias atrasadas de ${a.nome}?\n\nAs férias de ${a.anoPlano} dele, na outra equipe, não mudam.`, { rotuloOk: "Remover", perigo: true })) return;
    setSaindo(a.id);
    try {
      const r = await fetch(`/api/ferias/avulsas?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      onMudou();
    } catch { avisar("Falha ao remover."); }
    finally { setSaindo(""); }
  };

  return (
    <div className="mt-4 shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/5 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-200">Férias atrasadas junto com esta equipe · {itens.length}</p>
      <ul className="space-y-2">
        {itens.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                {[a.postoGrad, a.numeroBarra, a.nomeFicha || a.nome].filter(Boolean).join(" ")}
                <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">atrasadas · plano de {a.exercicio}</span>
              </p>
              <p className="text-xs text-[#94A3B8]">
                {periodosDaAvulsa(a).map((p) => `${isoBR(p.inicio)} a ${isoBR(p.fim)}`).join(" e ")}{a.obs ? ` · ${a.obs}` : ""}
              </p>
            </div>
            {isAdmin && (
              <div className="flex gap-1.5">
                <button onClick={() => setMemo(a)} title={`Memorando nº ${numeroMemo(a.numero)}/${a.anoPlano}`} className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] hover:border-white/30 hover:text-white"><FileText className="h-3.5 w-3.5" /> Memorando</button>
                <button onClick={() => remover(a)} disabled={saindo === a.id} className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] hover:border-red-500/40 hover:text-red-300 disabled:opacity-50">
                  {saindo === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Remover
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {memo && <MemorandoFerias dados={memorandoDaAvulsa(memo, { ...memo, nome: memo.nomeFicha })} ano={memo.anoPlano || ""} onFechar={() => setMemo(null)} />}
    </div>
  );
}
