"use client";

import { useEffect } from "react";

/* COPIAR SEM A COR DA TELA.
   O SIGEP tem fundo escuro e letra branca. Ao selecionar um dado (ID, nome,
   matrícula...) e copiar, o navegador levava junto a formatação da tela — e
   no Excel/Word o texto colava BRANCO, invisível no fundo branco.
   Aqui toda cópia de texto selecionado vai como texto simples: cola preto,
   no formato da planilha/documento de destino.
   Campos de digitação (input/textarea) já copiam texto simples e ficam como
   estão; editores com formatação própria (contentEditable) também. */
export default function CopiaTextoSimples() {
  useEffect(() => {
    function aoCopiar(e: ClipboardEvent) {
      if (!e.clipboardData) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest?.("input, textarea, [contenteditable=''], [contenteditable='true']")) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const texto = sel.toString();
      if (!texto) return;
      e.clipboardData.setData("text/plain", texto);
      e.preventDefault();
    }
    document.addEventListener("copy", aoCopiar);
    return () => document.removeEventListener("copy", aoCopiar);
  }, []);
  return null;
}
