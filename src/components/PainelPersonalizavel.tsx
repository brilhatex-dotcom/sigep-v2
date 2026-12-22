"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, EyeOff, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { COOKIE_PAINEL, arrumarPainel, escreverPainel, type ArrumacaoPainel } from "@/lib/painelPreferencias";

type Bloco = { id: string; nome: string; largo?: boolean; conteudo: React.ReactNode };

/* Dashboard do jeito de cada um: esconder quadros e mudar a ordem. A escolha
   fica num cookie do aparelho (não vai ao banco); o servidor lê o cookie e a
   tela já chega arrumada, sem pular. */
export default function PainelPersonalizavel({ blocos, inicial, cabecalho, antes }: { blocos: Bloco[]; inicial: ArrumacaoPainel; cabecalho: React.ReactNode; antes?: React.ReactNode }) {
  const ids = blocos.map((b) => b.id);
  const [a, setA] = useState<ArrumacaoPainel>(() => arrumarPainel(inicial, ids));
  const [editando, setEditando] = useState(false);
  const guardar = (n: ArrumacaoPainel) => { setA(n); document.cookie = `${COOKIE_PAINEL}=${encodeURIComponent(escreverPainel(n))}; path=/; max-age=31536000; samesite=lax`; };
  const por = new Map(blocos.map((b) => [b.id, b]));
  const visiveis = a.ordem.filter((i) => !a.escondidos.includes(i));
  const mover = (id: string, d: -1 | 1) => {
    const i = visiveis.indexOf(id), troca = visiveis[i + d];
    if (!troca) return;
    guardar({ ...a, ordem: a.ordem.map((x) => (x === id ? troca : x === troca ? id : x)) });
  };
  const bt = "grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-[#94A3B8] transition hover:bg-white/10 hover:text-white disabled:opacity-30";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {cabecalho}
        <button type="button" onClick={() => setEditando((e) => !e)} aria-pressed={editando}
          className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition print:hidden ${editando ? "bg-[#D4AF37] font-semibold text-[#1a1205]" : "border border-white/10 text-[#94A3B8] hover:bg-white/5 hover:text-white"}`}>
          {editando ? <><Check className="h-4 w-4" />Pronto</> : <><SlidersHorizontal className="h-4 w-4" />Personalizar</>}
        </button>
      </div>
      {editando && (
        <div className="ui-card space-y-3 p-4 text-sm print:hidden">
          <p className="text-[#94A3B8]">Use as setas para mudar a ordem e o olho para esconder. Vale só neste aparelho.</p>
          <div className="flex flex-wrap items-center gap-2">
            {a.escondidos.map((id) => por.get(id) && (
              <button key={id} type="button" onClick={() => guardar({ ...a, escondidos: a.escondidos.filter((x) => x !== id) })}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-dashed border-white/20 px-3 py-1.5 text-white hover:bg-white/5"><Plus className="h-4 w-4 text-[#D4AF37]" />{por.get(id)!.nome}</button>
            ))}
            {(a.escondidos.length > 0 || a.ordem.join() !== ids.join()) && (
              <button type="button" onClick={() => guardar({ ordem: ids, escondidos: [] })} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-[#D4AF37] hover:bg-white/5"><RotateCcw className="h-4 w-4" />Voltar ao padrão</button>
            )}
          </div>
        </div>
      )}
      {antes}
      <div className="grid gap-x-4 gap-y-6 lg:grid-cols-2">
        {visiveis.map((id, i) => {
          const b = por.get(id)!;
          return (
            <div key={id} className={`flex min-w-0 flex-col [&>*]:min-w-0 [&>:last-child]:flex-1 ${b.largo ? "lg:col-span-2" : ""} ${editando ? "rounded-2xl p-2 outline-dashed outline-1 outline-[#D4AF37]/50" : ""}`}>
              {editando && (
                <div className="mb-2 flex items-center gap-1.5 !flex-none">
                  <span className="flex-1 truncate px-1 text-sm font-semibold text-white">{b.nome}</span>
                  <button type="button" className={bt} disabled={i === 0} onClick={() => mover(id, -1)} aria-label={`Subir ${b.nome}`}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" className={bt} disabled={i === visiveis.length - 1} onClick={() => mover(id, 1)} aria-label={`Descer ${b.nome}`}><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" className={bt} onClick={() => guardar({ ...a, escondidos: [...a.escondidos, id] })} aria-label={`Esconder ${b.nome}`}><EyeOff className="h-4 w-4" /></button>
                </div>
              )}
              {b.conteudo}
            </div>
          );
        })}
      </div>
      {visiveis.length === 0 && !editando && <p className="ui-card p-8 text-center text-sm text-[#94A3B8]">Todos os quadros estão escondidos. Toque em Personalizar para mostrar.</p>}
    </>
  );
}
