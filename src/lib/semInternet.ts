/* =========================================================================
   USO SEM INTERNET — lado da tela. Quem guarda e serve as cópias é o service
   worker (public/sw.js); aqui ficam a opção ligada/desligada deste aparelho,
   os pedidos ao service worker e a trava contra gravar em tela de cópia.

   TRAVA: uma cópia pode ter dias. Se a internet volta e alguém grava a partir
   dela, passa por cima do que mudou nesse meio-tempo. Por isso, tela que
   mostrou cópia não grava nada até ser atualizada.
   ========================================================================= */

export type OpcaoOff = { usuario: string; id: string; admin: boolean; em: string };   // em = última baixa (ISO)
const CHAVE = "sigep-sem-internet";
export const EVENTO_COPIA = "sigep-copia";
const SO_CONSULTA = "Esta tela é uma cópia salva no aparelho (só consulta). Com internet, toque em Atualizar antes de gravar.";

export const temSuporte = () => typeof window !== "undefined" && "serviceWorker" in navigator && "caches" in window;

/* Celular e tablet são de uma pessoa só: neles liga sozinho. Computador, não:
   os do quartel são de todos, e sem internet o SIGEP abre sem senha. */
export function ehCelular(): boolean {
  const n = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  return !!n.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1);
}
const CHAVE_NAO = "sigep-sem-internet-nao";   // quem desligou de propósito neste aparelho
export function recusouOff(usuario: string): boolean { try { return localStorage.getItem(CHAVE_NAO) === usuario; } catch { return false; } }
export function marcarRecusa(usuario: string | null) {
  try { if (usuario) localStorage.setItem(CHAVE_NAO, usuario); else localStorage.removeItem(CHAVE_NAO); } catch { /* aparelho sem espaço */ }
}

export function opcaoOff(): OpcaoOff | null {
  try { return JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch { return null; }
}
function guardarOpcao(o: OpcaoOff | null) {
  try { if (o) localStorage.setItem(CHAVE, JSON.stringify(o)); else localStorage.removeItem(CHAVE); } catch { /* aparelho sem espaço */ }
}

type Resposta = { ok: boolean; telas?: number; de?: number };
async function pedir(msg: Record<string, unknown>, aoAndar?: (feitas: number, total: number) => void): Promise<Resposta> {
  const reg = await navigator.serviceWorker.ready;
  const sw = reg.active;
  if (!sw) return { ok: false };
  return new Promise((ok) => {
    const canal = new MessageChannel();
    let t: ReturnType<typeof setTimeout>;
    const vigia = () => { clearTimeout(t); t = setTimeout(() => ok({ ok: false }), 60_000); };
    vigia();
    canal.port1.onmessage = (e) => {
      if (e.data?.fim) { clearTimeout(t); ok(e.data); } else { vigia(); aoAndar?.(e.data.feitas, e.data.total); }
    };
    sw.postMessage(msg, [canal.port2]);
  });
}

export async function ligarOff(q: Omit<OpcaoOff, "em">, aoAndar?: (feitas: number, total: number) => void): Promise<Resposta> {
  const r = await pedir({ tipo: "off-ligar", id: q.id, admin: q.admin }, aoAndar);
  if (r.ok) {
    guardarOpcao({ ...q, em: new Date().toISOString() });
    // pede ao navegador para não descartar a cópia quando faltar espaço
    navigator.storage?.persist?.().catch(() => {});
  }
  return r;
}
export async function desligarOff() { guardarOpcao(null); await pedir({ tipo: "off-desligar" }); }

/** Sair: apaga as cópias, mas a opção continua. No próximo login baixa de novo. */
export async function apagarCopias(): Promise<void> {
  const o = opcaoOff();
  if (!o || !temSuporte()) return;
  guardarOpcao({ ...o, em: "" });
  try { await Promise.race([pedir({ tipo: "off-apagar" }), new Promise((r) => setTimeout(r, 3000))]); } catch { /* segue para o login */ }
}

/** Data da cópia que esta tela está mostrando, ou null se veio do servidor. */
let copiaEm: string | null = null;
export const copiaDaTela = () => copiaEm;

function marcarCopia(em: string) {
  if (!copiaEm) travarGravacao();
  // várias cópias na mesma tela: vale a mais antiga
  if (!copiaEm || em < copiaEm) copiaEm = em;
  window.dispatchEvent(new Event(EVENTO_COPIA));
}
function travarGravacao() {
  const original = window.fetch;
  window.fetch = (alvo, op) => {
    const metodo = (op?.method || (alvo instanceof Request ? alvo.method : "GET")).toUpperCase();
    const url = new URL(alvo instanceof Request ? alvo.url : String(alvo), location.href);
    if (metodo === "GET" || metodo === "HEAD" || url.origin !== location.origin || url.pathname.startsWith("/api/auth/")) return original(alvo, op);
    return Promise.resolve(new Response(JSON.stringify({ error: SO_CONSULTA, erro: SO_CONSULTA }), { status: 503, headers: { "Content-Type": "application/json" } }));
  };
}

// antes de qualquer efeito das telas: a escala grava sozinha ao abrir
if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  const salvo = document.documentElement.dataset.salvo;
  if (salvo) marcarCopia(salvo);
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.tipo === "off-copia" && e.data.em) marcarCopia(e.data.em); });
}
