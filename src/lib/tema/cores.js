/* =========================================================================
   TEMA CLARO, ALTO CONTRASTE E TAMANHO DA LETRA — a regra de tradução

   O SIGEP foi escrito com as cores do tema ESCURO direto nas telas. Em vez de
   reescrever cada tela, toda cor passa por aqui e vira um PAR:

       #94A3B8  ->  var(--te,#94A3B8) var(--tc,#51607a)

   No escuro, --te não tem valor (vale o #94A3B8 original) e --tc é vazio.
   No claro é o contrário. Quem liga e desliga é o globals.css, pelo
   <html data-tema>. Por isso o tema escuro continua idêntico, cor por cor.

   DOCUMENTOS: o elemento com data-papel volta as chaves para o original, e
   tudo dentro dele sai como sempre saiu, em qualquer tema e tamanho.

   Usado em dois lugares: no postcss-tema.js (Tailwind e arquivos .css, na
   montagem do site) e em src/lib/tema/index.ts (estilos dentro das telas).
   Tem de ser JavaScript simples por causa do primeiro.
   ========================================================================= */
"use strict";

const NOMES = { white: "#ffffff", black: "#000000" };

/* ---------- ler a cor ---------- */
function ler(txt) {
  let t = String(txt).trim().toLowerCase();
  if (NOMES[t]) t = NOMES[t];
  let m = /^#([0-9a-f]{3,8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? String(+(parseInt(h.slice(6), 16) / 255).toFixed(3)) : "1" };
  }
  // rgb(1 2 3 / x)  rgba(1,2,3,x) — o x pode ser var(--tw-...), do Tailwind
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*(.+?)\s*)?\)$/.exec(t);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] || "1" };
  return null;
}
function hsl(c) {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255, x = Math.max(r, g, b), n = Math.min(r, g, b), l = (x + n) / 2, d = x - n;
  if (!d) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - x - n) : d / (x + n);
  let h = x === r ? (g - b) / d + (g < b ? 6 : 0) : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}
function rgb(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return { r: f(0), g: f(8), b: f(4) };
}
function luz(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function contraste(a, b) { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

const num = (a) => { const n = parseFloat(a); return isNaN(n) ? null : /%$/.test(a) ? n / 100 : n; };
function escreve(c, a) {
  if (a === "1" || a === undefined) return "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  return `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)} / ${a})`;
}
const vezes = (a, k, min, max) => { const n = num(a); return n === null ? a : String(+Math.max(min || 0, Math.min(max || 1, n * k)).toFixed(3)); };
const neutra = (h) => h.s < 0.12 || (h.h > 195 && h.h < 235 && h.s < 0.45);

const BRANCO = { r: 255, g: 255, b: 255 }, TINTA = { r: 15, g: 23, b: 42 }, PAGINA = { r: 234, g: 239, b: 246 };

/* fundo que continua igual nos dois temas e pede letra branca em cima
   (botão vermelho, verde, azul...) */
function fundoForte(c) {
  const h = hsl(c), a = num(c.a);
  if (a !== null && a < 0.6) return false;
  return h.l >= 0.28 && h.s >= 0.3 && !neutra(h) && contraste(c, BRANCO) >= 2.4;
}

/* ---------- traduzir, conforme o papel da cor ---------- */
function texto(c) {
  const h = hsl(c);
  if (h.l < 0.42 && contraste(c, PAGINA) >= 4) return null;     // já é letra escura (sobre dourado, sobre branco)
  let n;
  if (neutra(h) || h.l > 0.93) n = h.l > 0.88 ? TINTA : h.l > 0.76 ? { r: 40, g: 53, b: 75 } : h.l > 0.58 ? { r: 71, g: 85, b: 109 } : { r: 84, g: 99, b: 125 };
  else {
    let l = Math.min(h.l, 0.5); const s = Math.min(1, Math.max(h.s, 0.55));
    n = rgb(h.h, s, l);
    while (l > 0.12 && contraste(n, PAGINA) < 4.8) { l -= 0.01; n = rgb(h.h, s, l); }
  }
  return `var(--sobre,${escreve(n, vezes(c.a, 1.35, 0.55))})`;
}
function fundo(c) {
  const h = hsl(c), a = num(c.a);
  if (c.r > 250 && c.g > 250 && c.b > 250) {
    if (a === null || a >= 0.6) return null;                    // folha/botão branco
    return `var(--sobreb,rgb(15 23 42 / ${vezes(c.a, 0.9)}))`;  // véu claro sobre o escuro -> véu escuro sobre o claro
  }
  if (h.l < 0.02) return a !== null && a >= 0.5 ? escreve({ r: 15, g: 23, b: 42 }, vezes(c.a, 0.75)) : a === null ? null : escreve(TINTA, vezes(c.a, 0.2));
  if (h.l > 0.62 || fundoForte(c)) return null;
  if (h.l < 0.28 || neutra(h)) {
    const navy = h.h > 190 && h.h < 240 || h.s < 0.12;
    let n;
    if (navy) n = h.l < 0.082 ? PAGINA : h.l < 0.108 ? { r: 246, g: 249, b: 252 } : h.l < 0.16 ? BRANCO : h.l < 0.21 ? { r: 232, g: 238, b: 247 } : h.l < 0.3 ? { r: 218, g: 227, b: 240 } : h.l < 0.5 ? { r: 203, g: 213, b: 228 } : { r: 176, g: 189, b: 208 };
    else n = rgb(h.h, Math.min(0.85, Math.max(h.s, 0.45)), h.l < 0.08 ? 0.95 : h.l < 0.16 ? 0.92 : 0.87);
    return escreve(n, c.a);
  }
  return null;
}
function borda(c) {
  const h = hsl(c);
  if (c.r > 250 && c.g > 250 && c.b > 250) return `var(--sobreb,rgb(15 23 42 / ${vezes(c.a, 1.5, 0.12)}))`;
  if (h.l < 0.02) return null;
  if (neutra(h) || (h.l < 0.3 && h.h > 190 && h.h < 240)) return h.l < 0.4 ? escreve({ r: 196, g: 207, b: 223 }, c.a) : escreve({ r: 132, g: 148, b: 173 }, vezes(c.a, 1.3));
  if (h.l < 0.28) return escreve(rgb(h.h, Math.max(h.s, 0.4), 0.72), c.a);
  if (h.l > 0.55 || (h.h > 38 && h.h < 56)) return escreve(rgb(h.h, Math.max(h.s, 0.5), 0.42), c.a);
  return null;
}
function sombra(c) {
  const h = hsl(c);
  return h.l < 0.15 ? escreve(TINTA, vezes(c.a, 0.28)) : null;
}

/* alto contraste: só o que hoje é discreto (cinza e transparente) ganha força */
function altoContraste(papel, c, eClaro) {
  const h = hsl(c), a = num(c.a);
  if (papel === "texto") {
    if (!eClaro && h.l < 0.42) return null;
    if (neutra(h) && (h.l < 0.9 || (a !== null && a < 0.95))) return "--hct";
    return null;
  }
  if (papel === "borda" && (neutra(h) || h.l < 0.3)) return "--hcb";
  return null;
}

const PAPEL = {
  "color": "texto", "fill": "texto", "stroke": "texto", "caret-color": "texto", "text-decoration-color": "texto", "-webkit-text-fill-color": "texto", "stop-color": "texto",
  "background": "fundo", "background-color": "fundo", "background-image": "fundo",
  "border": "borda", "outline": "borda", "outline-color": "borda", "column-rule": "borda", "--tw-ring-color": "borda",
  "box-shadow": "sombra", "--tw-shadow": "sombra", "--tw-shadow-colored": null, "filter": "sombra", "text-shadow": "sombra",
};
function papelDe(prop) {
  if (prop in PAPEL) return PAPEL[prop];
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?$/.test(prop)) return "borda";
  if (/^--tw-gradient-(from|to|stops)$/.test(prop)) return "fundo";
  return null;
}
const TRADUZ = { texto, fundo, borda, sombra };
const COR = /#[0-9a-fA-F]{3,8}\b|rgba?\((?:[^()]|\([^()]*\))*\)|\b(?:white|black)\b/g;

const cache = new Map();
function parDaCor(papel, original) {
  const k = papel + "|" + original;
  if (cache.has(k)) return cache.get(k);
  const c = ler(original);
  let r = original;
  if (c) {
    const claro = TRADUZ[papel](c);
    const hc = altoContraste(papel, c, claro !== null);
    const e = hc ? `var(${hc},${original})` : original;
    if (claro !== null) {
      // o alto contraste não passa por cima da letra branca de um botão
      const l = !hc ? claro : claro.startsWith("var(--sobre,") ? `var(--sobre,var(${hc},${claro.slice(12, -1)}))` : `var(${hc},${claro})`;
      r = `var(--te,${e}) var(--tc,${l})`;
    }
    else if (hc) r = e;
  }
  cache.set(k, r);
  return r;
}

/* px e rem viram "vezes o tamanho escolhido". pt (documentos), em e % ficam. */
function tamanho(v) {
  return v.replace(/^(\d*\.?\d+)(px|rem)(\s*!important)?$/, (t, n, u, imp) => (+n === 0 ? t : `calc(${n}${u}*var(--fs,1))${imp || ""}`));
}

/* Traduz UMA declaração. Devolve { valor, extra }: extra são as chaves que
   avisam os filhos se eles estão sobre um fundo forte (letra branca) ou não. */
function declaracao(prop, valor) {
  prop = prop.trim().toLowerCase();
  if (valor.includes("var(--te") || valor.includes("var(--fs") || valor.includes("var(--hc")) return { valor, extra: "" };
  if (prop === "font-size" || (prop === "line-height" && /px|rem/.test(valor))) return { valor: tamanho(valor.trim()), extra: "" };
  if (prop === "font") return { valor: valor.replace(/(^|\s)(\d*\.?\d+)px(?=[\s/])/, (t, e, n) => `${e}calc(${n}px*var(--fs,1))`), extra: "" };
  if (prop === "color-scheme" && /^dark\b/.test(valor.trim())) return { valor: "var(--te,dark) var(--tc,light)", extra: "" };
  const papel = papelDe(prop);
  if (!papel || /url\(/.test(valor)) return { valor, extra: "" };
  let extra = "";
  if (papel === "fundo") {
    const cores = (valor.match(COR) || []).map(ler).filter(Boolean);
    const solidas = cores.filter((c) => { const a = num(c.a); return a === null || a >= 0.6; });
    if (solidas.length && solidas.every((c) => fundoForte(c) || hsl(c).l < 0.02)) { if (solidas.some(fundoForte)) extra = "--sobre:#fff;--sobreb:rgb(255 255 255 / .2)"; }
    else if (solidas.length) extra = "--sobre:initial;--sobreb:initial";
  }
  return { valor: valor.replace(COR, (cor) => parDaCor(papel, cor)), extra };
}

/* Um CSS inteiro escrito como texto (os <style> das telas). */
const feitos = new Map();
function css(txt) {
  if (feitos.has(txt)) return feitos.get(txt);
  const semNota = txt.replace(/\/\*[\s\S]*?\*\//g, "");
  const r = semNota.replace(/\{([^{}]*)\}/g, (_, corpo) => "{" + corpo.split(/;(?![^(]*\))/).map((d) => {
    const i = d.indexOf(":");
    if (i < 0) return d;
    const { valor, extra } = declaracao(d.slice(0, i), d.slice(i + 1));
    return d.slice(0, i + 1) + valor + (extra ? ";" + extra : "");
  }).join(";") + "}");
  feitos.set(txt, r);
  return r;
}

module.exports = { declaracao, css, ler, hsl, contraste, fundoForte, papelDe };
