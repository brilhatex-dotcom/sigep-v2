import type { CSSProperties } from "react";
import cores from "./cores";

/* As cores escritas dentro das telas (style={{ ... }} e <style>) passam por
   aqui para também existirem no tema claro. A explicação está em cores.js.
   NÃO usar em documento/folha: papel é igual em qualquer tema. */

const valor = (prop: string) => <T,>(v: T): T => (typeof v === "string" ? (cores.declaracao(prop, v).valor as unknown as T) : v);

export const corTexto = valor("color");
/** Fundo em style={{ ...fundo("#2563eb") }}. Além da cor, avisa os filhos se o
    fundo é forte (a letra branca continua branca) ou se clareou. */
export function fundo(v: string | undefined | null | false, prop: "background" | "backgroundColor" = "background"): CSSProperties {
  if (typeof v !== "string") return {};
  const { valor: cor, extra } = cores.declaracao("background", v);
  const o: Record<string, string> = { [prop]: cor };
  for (const e of extra ? extra.split(";") : []) { const i = e.indexOf(":"); o[e.slice(0, i)] = e.slice(i + 1); }
  return o as CSSProperties;
}
export const corBorda = valor("border");
export const corSombra = valor("box-shadow");
/** Tamanho de letra em px que acompanha a escolha do usuário. */
export const letra = (px: number): string => `calc(${px}px*var(--fs,1))`;
/** Um <style> inteiro da tela. */
export const comTema = (css: string): string => cores.css(css);
