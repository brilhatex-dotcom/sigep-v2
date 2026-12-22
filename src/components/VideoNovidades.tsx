"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Volume2, VolumeX, X } from "lucide-react";

/* =========================================================================
   VÍDEO DE NOVIDADES + FELIZ NATAL — abre sozinho ao entrar.

   · Só nos dias da lista (dia sim, dia não, até 31/12/2026) e UMA vez por
     dia para cada pessoa em cada aparelho. Passou o último dia, não aparece
     mais: dá para apagar este arquivo, a linha no AppShell e
     public/novidades sem mexer em mais nada.
   · Quem já viu fica anotado só no aparelho: não consulta o banco.
   · Fecha a qualquer momento (Fechar, Esc) e fecha sozinho no fim. O aviso
     de pendências (AvisoAoEntrar) espera atrás dele.
   · Para ver fora dos dias: qualquer tela com ?video=natal no endereço.
   ========================================================================= */
const DIAS = ["2026-12-23", "2026-12-25", "2026-12-27", "2026-12-29", "2026-12-31"];
const VIDEO = "/novidades/natal-2026.mp4";
const CAPA = "/novidades/natal-2026.jpg";

const hojeNoMaranhao = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
// no PC da seção entra mais de uma pessoa: cada uma tem a sua marca (sem gravar o nome)
const marcaDe = (nome: string) => { let h = 0; for (const c of nome) h = (h * 31 + c.charCodeAt(0)) | 0; return `sigep-video-natal-${(h >>> 0).toString(36)}`; };

export default function VideoNovidades({ usuario }: { usuario: string }) {
  const [aberto, setAberto] = useState(false);
  const [mudo, setMudo] = useState(false);
  const [parado, setParado] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => setAberto(false), []);

  useEffect(() => {
    const pediu = new URLSearchParams(window.location.search).get("video") === "natal";
    const hoje = hojeNoMaranhao(), marca = marcaDe(usuario);
    if (!pediu) {
      if (!DIAS.includes(hoje) || window.location.pathname.startsWith("/trocar-senha")) return;
      try { if (localStorage.getItem(marca) === hoje) return; } catch { return; }
    }
    // um respiro: a tela que a pessoa abriu carrega primeiro
    const t = setTimeout(() => {
      // sem onde anotar, abriria em toda tela: melhor não abrir
      if (!pediu) try { localStorage.setItem(marca, hoje); } catch { return; }
      setAberto(true);
    }, 700);
    return () => clearTimeout(t);
    // só quando a tela abre, não a cada atualização dela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Tenta com som; o navegador que não deixa toca sem som, e o botão "Ativar
     o som" resolve. Economia de dados ou menos movimento: espera o toque. */
  const tocar = useCallback(async (comSom: boolean) => {
    const v = video.current;
    if (!v) return;
    v.muted = !comSom; setMudo(!comSom);
    try { await v.play(); setParado(false); } catch {
      if (comSom) { v.muted = true; setMudo(true); try { await v.play(); setParado(false); return; } catch { /* fica o botão */ } }
      setParado(true);
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    botaoFechar.current?.focus();
    const economia = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (economia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) setParado(true);
    else void tocar(true);
    // antes dos outros: o Esc fecha só o vídeo, não o aviso que está atrás
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); fechar(); } };
    window.addEventListener("keydown", k, true);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k, true); document.body.style.overflow = rolagem; };
  }, [aberto, fechar, tocar]);

  if (!aberto) return null;
  return createPortal(
    <div data-escuro role="dialog" aria-modal="true" aria-label="Novidades do SIGEP e Feliz Natal"
      className="nao-imprimir fixed inset-0 z-[125] flex items-center justify-center bg-[#04070f] print:hidden">
      {/* relative: os botões ficam sobre o vídeo no celular e no computador */}
      <div className="relative flex h-[100dvh] w-full items-center justify-center sm:h-[min(92dvh,1280px)] sm:w-auto">
        <video ref={video} src={VIDEO} poster={CAPA} playsInline preload="metadata" onEnded={fechar} onError={fechar}
          className="h-full w-full object-contain sm:w-auto sm:rounded-2xl" style={{ aspectRatio: "9 / 16" }} />
        {parado && (
          <button type="button" onClick={() => void tocar(true)} aria-label="Assistir ao vídeo"
            className="absolute left-1/2 top-1/2 grid h-20 w-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#D4AF37] text-[#1a1205] shadow-2xl">
            <Play className="ml-1 h-9 w-9" fill="currentColor" />
          </button>
        )}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
          <button type="button" onClick={() => { const v = video.current; if (!v) return; v.muted = !v.muted; setMudo(v.muted); }}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold ${mudo ? "bg-[#D4AF37] text-[#1a1205]" : "bg-black/60 text-white"}`}>
            {mudo ? <><VolumeX className="h-5 w-5" />Ativar o som</> : <><Volume2 className="h-5 w-5" />Tirar o som</>}
          </button>
          <button ref={botaoFechar} type="button" onClick={fechar}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-black/60 px-4 text-sm font-semibold text-white">
            Fechar<X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
