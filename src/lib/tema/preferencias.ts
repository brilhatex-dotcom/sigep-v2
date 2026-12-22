/* Preferências de tela (botão Aa). Ficam SÓ no aparelho: não vão ao banco,
   não gastam a cota do painel e cada um escolhe a sua. */
export type Tema = "escuro" | "claro" | "auto";
export type Letra = "menor" | "normal" | "grande" | "maior";
export type Preferencias = { tema: Tema; letra: Letra; contraste: boolean };

export const PADRAO: Preferencias = { tema: "escuro", letra: "normal", contraste: false };
export const CHAVE = "sigep-tela";
export const EVENTO = "sigep:tela";

export function lerPreferencias(): Preferencias {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) || "{}");
    return {
      tema: ["escuro", "claro", "auto"].includes(p.tema) ? p.tema : PADRAO.tema,
      letra: ["menor", "normal", "grande", "maior"].includes(p.letra) ? p.letra : PADRAO.letra,
      contraste: p.contraste === true,
    };
  } catch { return PADRAO; }
}

export function aplicarPreferencias(p: Preferencias) {
  const h = document.documentElement;
  const claro = p.tema === "claro" || (p.tema === "auto" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
  h.dataset.tema = claro ? "claro" : "escuro";
  h.dataset.letra = p.letra;
  if (p.contraste) h.dataset.contraste = "alto"; else delete h.dataset.contraste;
  // barra do sistema no celular acompanha o fundo
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", claro ? "#eaeff6" : "#08111F");
}

export function guardarPreferencias(p: Preferencias) {
  try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch { /* sem armazenamento: vale só nesta tela */ }
  aplicarPreferencias(p);
  window.dispatchEvent(new Event(EVENTO));
}

/* Roda antes de a tela aparecer, para não piscar no tema errado. É a versão
   curta de lerPreferencias + aplicarPreferencias. */
export const SCRIPT_INICIAL = `try{var p=JSON.parse(localStorage.getItem("${CHAVE}")||"{}"),h=document.documentElement;` +
  `h.dataset.tema=p.tema==="claro"||(p.tema==="auto"&&matchMedia("(prefers-color-scheme: light)").matches)?"claro":"escuro";` +
  `if(/^(menor|grande|maior)$/.test(p.letra))h.dataset.letra=p.letra;if(p.contraste===true)h.dataset.contraste="alto"}catch(e){}`;
