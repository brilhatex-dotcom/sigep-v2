/* Traduz as cores e os tamanhos de letra do CSS pronto (Tailwind + arquivos
   .css) para o par escuro/claro. A regra está em src/lib/tema/cores.js. */
const { declaracao } = require("./src/lib/tema/cores.js");

const plugin = () => ({
  postcssPlugin: "sigep-tema",
  OnceExit(raiz, { Declaration }) {
    raiz.walkDecls((d) => {
      // impressão: papel é sempre o original
      for (let p = d.parent; p; p = p.parent) if (p.type === "atrule" && p.name === "media" && /\bprint\b/.test(p.params) && !/not\s+print/.test(p.params)) return;
      const { valor, extra } = declaracao(d.prop, d.value);
      if (valor !== d.value) {
        /* O compactador de CSS da montagem lê "border: 1px solid A B" como uma
           cor a mais e joga A fora: no ar, a borda do escuro ficava branca. Por
           isso o par vai numa variável, e a borda recebe uma cor só. */
        const par = /^(border|outline|column-rule)/.test(d.prop) && !/(color|radius|width|style)$/.test(d.prop) && /var\(--te,.*$/.exec(valor);
        if (par) {
          const nome = `--par-${d.prop}`;
          d.before(new Declaration({ prop: nome, value: par[0], important: d.important }));
          d.value = valor.slice(0, par.index) + `var(${nome})`;
        } else d.value = valor;
      }
      if (extra) for (const e of extra.split(";").reverse()) { const i = e.indexOf(":"); d.after(new Declaration({ prop: e.slice(0, i), value: e.slice(i + 1), important: d.important })); }
    });
  },
});
plugin.postcss = true;
module.exports = plugin;
