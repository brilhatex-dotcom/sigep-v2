"use client";

import { useEffect, useRef } from "react";

/* No celular, cada linha da tabela vira um cartão: nada de arrastar para o
   lado. No computador e no papel a tabela é a mesma de sempre.
   O nome de cada campo sai do próprio cabeçalho da tabela; "titulo" é a
   coluna que encabeça o cartão (contando do zero). O visual está no
   globals.css (.tabela-cartao). */
export default function TabelaCartao({ titulo = 0, className = "", children }: { titulo?: number; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // sem lista de dependências: roda a cada desenho, porque as linhas mudam com o filtro
  useEffect(() => {
    const t = ref.current?.querySelector("table");
    if (!t) return;
    const nomes = Array.from(t.tHead?.rows[0]?.cells ?? []).map((c) => (c.textContent || "").trim());
    for (const corpo of Array.from(t.tBodies)) for (const linha of Array.from(corpo.rows)) Array.from(linha.cells).forEach((c, i) => {
      if (c.colSpan > 1) { c.dataset.inteira = "1"; return; }
      const txt = (c.textContent || "").trim();
      c.dataset.rotulo = nomes[i] === "#" ? "" : nomes[i] || "";
      c.toggleAttribute("data-titulo", i === titulo);
      // campo vazio e número de ordem só ocupariam espaço no cartão
      c.toggleAttribute("data-vazio", i !== titulo && (nomes[i] === "#" || ((!txt || txt === "—") && !c.querySelector("button,input,select,a"))));
    });
  });
  return <div ref={ref} className={`tabela-cartao ${className}`}>{children}</div>;
}
