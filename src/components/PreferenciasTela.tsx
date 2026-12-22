"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Check, Contrast, Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { CHAVE, EVENTO, PADRAO, aplicarPreferencias, guardarPreferencias, lerPreferencias, type Letra, type Preferencias, type Tema } from "@/lib/tema/preferencias";

/* Mantém a tela conforme o escolhido: troca de aba, tema automático do
   aparelho e o ajuste do iPhone. Fica uma vez só, no layout. */
export function GuardaPreferencias() {
  const caminho = usePathname();
  useEffect(() => {
    const aplicar = () => aplicarPreferencias(lerPreferencias());
    const outraAba = (e: StorageEvent) => { if (e.key === CHAVE) { aplicar(); window.dispatchEvent(new Event(EVENTO)); } };
    const m = window.matchMedia?.("(prefers-color-scheme: light)");
    aplicar();
    m?.addEventListener?.("change", aplicar);
    window.addEventListener("storage", outraAba);
    return () => { m?.removeEventListener?.("change", aplicar); window.removeEventListener("storage", outraAba); };
  }, []);
  /* O zoom com os dedos fica liberado. No iPhone ele já funcionava, e sem o
     "maximum-scale" o Safari dá um salto de zoom sozinho ao tocar num campo:
     por isso só lá o limite continua. */
  useEffect(() => {
    if (!/iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return;
    const v = document.querySelector('meta[name="viewport"]');
    const c = v?.getAttribute("content") || "";
    if (v && !/maximum-scale/.test(c)) v.setAttribute("content", c + ", maximum-scale=1");
  }, [caminho]);
  return null;
}

const LETRAS: { id: Letra; nome: string; px: number }[] = [
  { id: "menor", nome: "Menor", px: 13 }, { id: "normal", nome: "Normal", px: 16 },
  { id: "grande", nome: "Grande", px: 20 }, { id: "maior", nome: "Muito grande", px: 24 },
];
const TEMAS: { id: Tema; nome: string; Icone: typeof Sun }[] = [
  { id: "escuro", nome: "Escuro", Icone: Moon }, { id: "claro", nome: "Claro", Icone: Sun }, { id: "auto", nome: "Automático", Icone: Monitor },
];

/** Botão Aa. No login o tema não aparece: a tela é uma foto escura. */
export default function BotaoAa({ semTema = false, className = "" }: { semTema?: boolean; className?: string }) {
  const [aberto, setAberto] = useState(false);
  const [p, setP] = useState<Preferencias>(PADRAO);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ler = () => setP(lerPreferencias());
    ler();
    window.addEventListener(EVENTO, ler);
    return () => window.removeEventListener(EVENTO, ler);
  }, []);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  const muda = (x: Partial<Preferencias>) => { const n = { ...p, ...x }; setP(n); guardarPreferencias(n); };
  const op = (ligado: boolean) => `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-xs transition ${
    ligado ? "border-[#D4AF37] bg-[#D4AF37]/15 font-semibold text-white" : "border-white/10 text-[#94A3B8] hover:bg-white/5 hover:text-white"}`;
  const mudou = p.letra !== PADRAO.letra || p.contraste || (!semTema && p.tema !== PADRAO.tema);

  return (
    <div ref={caixa} className={`relative ${className}`}>
      <button ref={botao} type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto} aria-label="Tamanho da letra e cores da tela" title="Tamanho da letra e cores da tela"
        className="flex h-9 min-w-[36px] items-center justify-center rounded-lg border border-white/10 px-2 text-[#94A3B8] transition hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/10 hover:text-[#D4AF37]">
        <span aria-hidden className="font-semibold leading-none" style={{ fontSize: 15 }}>A<span style={{ fontSize: 11 }}>a</span></span>
      </button>
      {aberto && (
        <div role="dialog" aria-label="Ajustes da tela" className="dialogo-entra fixed inset-x-3 top-[72px] z-50 rounded-xl border border-white/10 bg-[#0F1B2D] p-4 text-left text-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <p className="mb-2 text-sm font-semibold">Tamanho da letra</p>
          <div className="grid grid-cols-4 gap-1.5">
            {LETRAS.map((l) => (
              <button key={l.id} type="button" aria-pressed={p.letra === l.id} onClick={() => muda({ letra: l.id })} className={op(p.letra === l.id)}>
                <span aria-hidden className="flex h-7 items-center font-semibold leading-none" style={{ fontSize: l.px }}>A</span>
                <span className="text-center leading-tight" style={{ fontSize: 11 }}>{l.nome}</span>
              </button>
            ))}
          </div>
          {!semTema && <>
            <p className="mb-2 mt-4 text-sm font-semibold">Cores</p>
            <div className="grid grid-cols-3 gap-1.5">
              {TEMAS.map((t) => (
                <button key={t.id} type="button" aria-pressed={p.tema === t.id} onClick={() => muda({ tema: t.id })} className={op(p.tema === t.id)}>
                  <t.Icone className="h-5 w-5" /><span style={{ fontSize: 12 }}>{t.nome}</span>
                </button>
              ))}
            </div>
            {p.tema === "auto" && <p className="mt-1.5 text-xs text-[#94A3B8]">Segue o tema do seu aparelho.</p>}
          </>}
          <button type="button" role="switch" aria-checked={p.contraste} onClick={() => muda({ contraste: !p.contraste })}
            className={`mt-4 flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${p.contraste ? "border-[#D4AF37] bg-[#D4AF37]/15 font-semibold" : "border-white/10 hover:bg-white/5"}`}>
            <Contrast className="h-4 w-4 shrink-0" /><span className="flex-1 text-left">Alto contraste</span>
            {p.contraste ? <Check className="h-4 w-4 shrink-0 text-[#D4AF37]" /> : <span className="text-xs text-[#94A3B8]">desligado</span>}
          </button>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <span>Vale só neste aparelho. Os documentos não mudam.</span>
            {mudou && <button type="button" onClick={() => muda(semTema ? { ...PADRAO, tema: p.tema } : PADRAO)} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold text-[#D4AF37] hover:bg-white/5"><RotateCcw className="h-3.5 w-3.5" />Padrão</button>}
          </div>
        </div>
      )}
    </div>
  );
}
