"use client";

import { useEffect, useMemo, useRef } from "react";
import { igual, mesclar3 } from "@/lib/escalaMescla";

/* =========================================================================
   GRAVAR A ESCALA (dias e equipes) SEM APAGAR O TRABALHO DO OUTRO

   Toda gravação diz ao servidor de qual versão partiu. Se alguém gravou no
   meio, o servidor não aceita por cima: aqui se busca a versão dele, junta-se
   as duas (lib/escalaMescla) e grava-se o resultado.

   Se a gravação falha (rede, banco), a edição continua PENDENTE: tenta de novo
   sozinha e o navegador avisa antes de fechar a página.
   ========================================================================= */

export type ResultadoGravacao<T> =
  | { ok: true; valor: T; mesclou: boolean }
  | { ok: false; erro: string; tentarDeNovo: boolean };

export type Gravador<T> = {
  definir: (valor: T, versao: string) => void;
  pronto: () => boolean;
  ocupado: () => boolean;
  versao: () => string | null;
  base: () => T | null;
  igualABase: (valor: T) => boolean;
  gravar: (meu: T) => Promise<ResultadoGravacao<T>>;
  /* baixa a versão do servidor; null = nada a aplicar (falhou, ou há gravação em curso) */
  baixar: () => Promise<{ valor: T; antes: T } | null>;
};

/* Resposta do servidor sem NADA, quando a tela tem conteúdo, é falha disfarçada
   (sessão trocada, escopo errado): aplicar seria apagar a escala da tela. */
const esvaziaria = (novo: object, atual: object) => Object.keys(novo).length === 0 && Object.keys(atual).length > 0;

/* Dados a mais no corpo da gravação (o histórico do Mapa). `antes` é o que está
   no servidor e vai ser trocado; `pedido` é o objeto que a tela mandou gravar. */
export type Extra<T> = (antes: T, depois: T, pedido: T) => object | null;

export function criarGravador<T extends object>(url: string, campo: "escalas" | "cad", falha: string, extra?: Extra<T>): Gravador<T> {
  let atual: { valor: T; json: string; versao: string } | null = null;
  let fila: Promise<unknown> = Promise.resolve();
  let emCurso = 0, serie = 0;
  const definir = (valor: T, versao: string) => { atual = { valor, json: JSON.stringify(valor), versao }; serie++; };

  const ler = async (): Promise<{ valor: T; versao: string } | null> => {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.[campo] && typeof d.versao === "string" ? { valor: d[campo], versao: d.versao } : null;
  };

  const umaVez = async (meuPedido: T): Promise<ResultadoGravacao<T>> => {
    if (!atual) return { ok: false, erro: "A escala ainda não terminou de carregar.", tentarDeNovo: false };
    let meu = meuPedido, mesclou = false;
    for (let i = 0; i < 6; i++) {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...extra?.(atual.valor, meu, meuPedido), [campo]: meu, versao: atual.versao }),
      });
      const d = await r.json().catch(() => ({} as any));
      if (r.ok) { definir(meu, String(d.versao || "")); return { ok: true, valor: meu, mesclou }; }
      if (r.status !== 409 || !d?.conflito)
        return { ok: false, erro: d?.error || falha, tentarDeNovo: r.status >= 500 || r.status === 401 };
      // alguém gravou antes: junta as duas edições e grava o resultado
      const deles = await ler();
      if (!deles || esvaziaria(deles.valor, meu)) return { ok: false, erro: falha, tentarDeNovo: true };
      const junto = mesclar3(atual.valor, meu, deles.valor);
      definir(deles.valor, deles.versao);
      mesclou = true;
      if (igual(junto, deles.valor)) return { ok: true, valor: deles.valor, mesclou };
      meu = junto;
    }
    return { ok: false, erro: falha, tentarDeNovo: true };
  };

  return {
    definir,
    pronto: () => !!atual,
    ocupado: () => emCurso > 0,
    versao: () => atual?.versao ?? null,
    base: () => atual?.valor ?? null,
    igualABase: (v) => !!atual && JSON.stringify(v) === atual.json,
    gravar: (meu) => {
      emCurso++;
      const p = fila.then(() => umaVez(meu))
        .catch((): ResultadoGravacao<T> => ({ ok: false, erro: falha, tentarDeNovo: true }))
        .finally(() => { emCurso--; });
      fila = p;
      return p;
    },
    baixar: async () => {
      if (!atual || emCurso) return null;
      const s = serie, antes = atual.valor;
      const d = await ler().catch(() => null);
      // gravou enquanto a resposta vinha? ela pode ser velha: a próxima batida confere
      if (!d || emCurso || s !== serie || esvaziaria(d.valor, antes)) return null;
      definir(d.valor, d.versao);
      return { valor: d.valor, antes };
    },
  };
}

/* Liga um estado da tela ao servidor: grava sozinho depois de uma pausa na
   edição, junta com a edição alheia e insiste quando falha. */
export function useGravacao<T extends object>({ url, campo, valor, setValor, atraso, falha, aoGravar, aoFalhar, extra }: {
  url: string;
  campo: "escalas" | "cad";
  valor: T | null;
  setValor: (f: (v: T) => T) => void;
  atraso: number;
  falha: string;
  aoGravar?: (valor: T) => void;                // gravou (limpe o aviso aqui)
  aoFalhar?: (texto: string) => void;
  extra?: Extra<T>;
}): Gravador<T> & { atualizar: () => Promise<void> } {
  const extraRef = useRef(extra); extraRef.current = extra;
  const g = useMemo(() => criarGravador<T>(url, campo, falha, (a, d, p) => extraRef.current?.(a, d, p) ?? null), [url, campo, falha]);
  const valorRef = useRef(valor); valorRef.current = valor;
  const cb = useRef({ setValor, aoGravar, aoFalhar }); cb.current = { setValor, aoGravar, aoFalhar };
  const timer = useRef<any>(null);
  const falhas = useRef(0);

  const api = useMemo(() => {
    const pendente = () => g.pronto() && valorRef.current !== null && !g.igualABase(valorRef.current);
    const salvar = async () => {
      timer.current = null;
      if (g.ocupado() || !pendente()) return;    // em curso: ao terminar, confere de novo
      const meu = valorRef.current as T;
      const r = await g.gravar(meu);
      if (r.ok) {
        falhas.current = 0;
        cb.current.aoGravar?.(r.valor);
        // o que foi digitado enquanto gravava continua valendo
        if (r.mesclou) cb.current.setValor((v) => mesclar3(meu, v, r.valor));
        else if (pendente()) agendar(300);
        return;
      }
      // avisa na primeira falha; as novas tentativas seguem em silêncio
      if (falhas.current === 0 || !r.tentarDeNovo) cb.current.aoFalhar?.(r.tentarDeNovo ? `${r.erro} Sua alteração continua na tela e vou tentar gravar de novo sozinho.` : r.erro);
      if (r.tentarDeNovo) agendar(Math.min(60_000, 5_000 * 2 ** falhas.current++));
    };
    const agendar = (ms: number) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(salvar, ms); };
    const atualizar = async () => {
      const d = await g.baixar();
      if (d) cb.current.setValor((v) => mesclar3(d.antes, v, d.valor));
    };
    return { pendente, agendar, salvar, atualizar };
  }, [g]);

  useEffect(() => { if (api.pendente()) api.agendar(atraso); }, [valor, api, atraso]);

  useEffect(() => {
    const sair = (e: BeforeUnloadEvent) => { if (api.pendente() || g.ocupado()) { api.salvar(); e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", sair);
    return () => { window.removeEventListener("beforeunload", sair); if (timer.current) { clearTimeout(timer.current); api.salvar(); } };
  }, [api, g]);

  return useMemo(() => ({ ...g, atualizar: api.atualizar }), [g, api]);
}
