"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CloudDownload, Loader2, ShieldCheck, X } from "lucide-react";
import { avisar } from "@/components/Avisos";
import { copiaDaTela, desligarOff, ehCelular, ligarOff, marcarRecusa, opcaoOff, recusouOff, temSuporte, type OpcaoOff } from "@/lib/semInternet";

let baixando = false;   // a troca de tela remonta o menu: não baixa duas vezes
const RENOVAR_MS = 6 * 60 * 60 * 1000;   // com internet, renova sozinho no máximo de 6 em 6 h
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ");

/* Item "Usar sem internet" do menu (Conta). No celular liga sozinho, sem a
   pessoa fazer nada. No computador, só se ela ligar: guardar dado em PC do
   quartel, que todo mundo usa, seria deixar a escala aberta sem senha. */
export default function UsoSemInternet({ usuario, efetivoId, admin, pronto }: { usuario: string; efetivoId: string | null; admin: boolean; pronto: boolean }) {
  const [tem, setTem] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [op, setOp] = useState<OpcaoOff | null>(null);
  const [anda, setAnda] = useState<{ feitas: number; total: number } | null>(null);

  useEffect(() => { setTem(temSuporte()); setOp(opcaoOff()); }, []);

  /* Ao abrir com internet: outra pessoa entrou neste aparelho -> apaga tudo;
     cópia velha -> renova; celular que ainda não tem -> baixa sozinho. */
  useEffect(() => {
    if (!pronto || !usuario || !temSuporte() || !navigator.onLine || copiaDaTela()) return;
    let vivo = true, t: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      let o = opcaoOff();
      if (o && (o.usuario !== usuario || (o.id && efetivoId && o.id !== efetivoId))) { await desligarOff().catch(() => {}); o = null; if (vivo) setOp(null); }
      if (!vivo) return;
      if (o ? !!o.em && Date.now() - Date.parse(o.em) < RENOVAR_MS : !ehCelular() || recusouOff(usuario)) return;
      const primeira = !o, id = efetivoId || o?.id || "";
      // espera a tela da pessoa carregar antes de baixar o resto
      t = setTimeout(async () => {
        if (baixando) return;
        baixando = true;
        try {
          const r = await ligarOff({ usuario, id, admin });
          setOp(opcaoOff());
          if (primeira && r.ok) avisar("Este celular já consulta o SIGEP sem internet.", "sucesso");
        } catch { /* tenta na próxima tela */ } finally { baixando = false; }
      }, 4000);
    })();
    return () => { vivo = false; if (t) clearTimeout(t); };
  }, [pronto, usuario, efetivoId, admin]);

  if (!tem) return null;

  async function baixar() {
    if (!navigator.onLine) { avisar("Precisa de internet para baixar.", "atencao"); return; }
    marcarRecusa(null);
    setAnda({ feitas: 0, total: 1 });
    const r = await ligarOff({ usuario, id: efetivoId || "", admin }, (feitas, total) => setAnda({ feitas, total })).catch(() => ({ ok: false } as { ok: boolean; telas?: number; de?: number }));
    setAnda(null); setOp(opcaoOff());
    if (!r.ok) avisar("Não foi possível baixar. Confira a internet e tente de novo.", "erro");
    else if (r.telas !== r.de) avisar(`Baixou ${r.telas} de ${r.de} telas. Tente de novo para completar.`, "atencao");
    else avisar("Pronto. Já dá para consultar sem internet.", "sucesso");
  }
  async function desligar() { marcarRecusa(usuario); await desligarOff().catch(() => {}); setOp(null); avisar("Desligado. As cópias foram apagadas deste aparelho.", "sucesso"); }

  return (
    <li>
      <button type="button" onClick={() => setAberto(true)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[#94A3B8] transition hover:bg-white/5 hover:text-white">
        <CloudDownload className={`h-[18px] w-[18px] ${op ? "text-[#22C55E]" : ""}`} />
        Usar sem internet
        {op && <span className="ml-auto rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">ligado</span>}
      </button>
      {aberto && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 print:hidden" onClick={() => !anda && setAberto(false)}>
          <div role="dialog" aria-modal="true" aria-label="Usar sem internet" onClick={(e) => e.stopPropagation()} className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#0F1B2D] p-5 text-white shadow-2xl">
            <div className="mb-3 flex items-center gap-2">
              <CloudDownload className="h-5 w-5 text-[#D4AF37]" />
              <h2 className="flex-1 font-bold">Usar sem internet</h2>
              <button onClick={() => setAberto(false)} disabled={!!anda} aria-label="Fechar" className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <p className="text-sm text-[#cbd5e1]">Guarda uma cópia neste aparelho para <b>consultar</b> quando não houver sinal:</p>
            <p className="mt-2 text-sm text-[#94A3B8]">
              {admin ? "Escalas, Mapa de Escala, escala publicada, Férias, Licença-Prêmio, Permutas, Hierarquia, Lotação, Organograma, Infrações de Trânsito e a sua ficha."
                : "Escala publicada, Meu Mapa de Escala, Minhas Férias, Permutas, Infrações de Trânsito e a sua ficha."}
            </p>
            <p className="mt-3 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              {ehCelular()
                ? <span>No celular isto <b>liga sozinho</b>. Use senha na tela do aparelho: sem internet o SIGEP abre sem pedir login.</span>
                : <span>Ligue só no <b>seu aparelho</b>, com senha na tela. Sem internet ele abre sem pedir login. Não ligue em computador do quartel.</span>}
            </p>
            {op?.em && !anda && <p className="mt-3 text-xs text-[#94A3B8]">Última cópia: {quando(op.em)}. Renova sozinha quando você usa com internet, e vale por 7 dias. Ao tocar em Sair, é apagada.</p>}
            {anda && (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-[#D4AF37] transition-all" style={{ width: `${Math.round((anda.feitas / anda.total) * 100)}%` }} /></div>
                <p className="mt-1.5 text-xs text-[#94A3B8]">Baixando… deixe esta tela aberta.</p>
              </div>
            )}
            <button onClick={baixar} disabled={!!anda} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] py-2.5 font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-60">
              {anda && <Loader2 className="h-4 w-4 animate-spin" />}{op ? "Atualizar agora" : "Este aparelho é meu, ligar"}
            </button>
            {op && !anda && <button onClick={desligar} className="mt-2.5 w-full rounded-lg border border-white/15 py-2 text-sm text-[#cbd5e1] transition hover:bg-white/5">Desligar e apagar as cópias</button>}
          </div>
        </div>, document.body)}
    </li>
  );
}
