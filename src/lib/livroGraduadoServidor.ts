import { prisma } from "@/lib/prisma";
import { idDoTextoEscala, type MilitarDoTexto } from "@/lib/escalaTextoMilitar";
import { nomeNaParte } from "@/lib/livroGraduado";

/* =========================================================================
   LIVRO DO GRADUADO — regras do servidor (acesso, visto, escala)
   ========================================================================= */

/* QUEM ACESSA. Fase de testes (dez/2026): só o login do Cb Danilo (P/1).
   Para liberar mais gente, grave no Config "livro_graduado_acesso" a lista de
   logins/ID PMMA (JSON) — ela substitui esta lista. */
export const CHAVE_ACESSO = "livro_graduado_acesso";
const ACESSO_PADRAO = ["849988"];

/* QUEM DÁ O VISTO (o SubCmt): Config "livro_graduado_visto" com os ID PMMA.
   Vazio = o admin com acesso dá o visto (fase de testes). */
export const CHAVE_VISTO = "livro_graduado_visto";

type UsuarioSessao = { login?: string | null; refEfetivo?: string | null; perfil?: string | null };

async function lerLista(chave: string, padrao: string[]): Promise<string[]> {
  try {
    const row = await prisma.config.findUnique({ where: { chave } });
    if (!row?.valor) return padrao;
    const a = JSON.parse(row.valor);
    return Array.isArray(a) ? a.map((x) => String(x).trim()).filter(Boolean) : padrao;
  } catch { return padrao; }
}

export function ehAdminSessao(u: UsuarioSessao | null | undefined): boolean {
  return String(u?.perfil || "").toLowerCase() === "admin";
}

export async function temAcessoLivro(u: UsuarioSessao | null | undefined): Promise<boolean> {
  if (!u) return false;
  const lista = await lerLista(CHAVE_ACESSO, ACESSO_PADRAO);
  const meus = [u.login, u.refEfetivo].map((x) => String(x || "").trim()).filter(Boolean);
  return meus.some((m) => lista.includes(m));
}

export async function podeDarVisto(u: UsuarioSessao | null | undefined): Promise<boolean> {
  if (!(await temAcessoLivro(u))) return false;
  const lista = await lerLista(CHAVE_VISTO, []);
  if (!lista.length) return ehAdminSessao(u);
  return !!u?.refEfetivo && lista.includes(String(u.refEfetivo));
}

// ---------------------------------------------------------------- escala

function semTags(t: unknown): string {
  return String(t ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
}

// quem cobre o serviço: com permuta, o permutado
function quemServe(slot: any): string {
  return semTags(slot?.permuta) || semTags(slot?.titular);
}

async function lerConfigJson(chave: string): Promise<any> {
  try {
    const row = await prisma.config.findUnique({ where: { chave } });
    return row?.valor ? JSON.parse(row.valor) : null;
  } catch { return null; }
}

/* O texto do ADJUNTO DE DIA da escala da sede naquele dia: a escala de
   trabalho (escala_dias) e, se o dia não estiver lá, a última publicação. */
async function textoAdjuntoDoDia(data: string, cache: { dias?: any; pubs?: any }): Promise<string> {
  if (cache.dias === undefined) cache.dias = (await lerConfigJson("escala_dias")) || {};
  const doDia = quemServe(cache.dias?.[data]?.rpAdjunto);
  if (doDia) return doDia;
  if (cache.pubs === undefined) cache.pubs = (await lerConfigJson("publicacoes")) || [];
  const pubs = (Array.isArray(cache.pubs) ? cache.pubs : [])
    .filter((p: any) => p?.dataEscala === data && p?.escala?.rpAdjunto)
    .sort((a: any, b: any) => (b.versao || 1) - (a.versao || 1));
  return pubs.length ? quemServe(pubs[0].escala.rpAdjunto) : "";
}

export type MilitarDaParte = { id: string; nome: string };

let efetivoCache: { em: number; lista: (MilitarDoTexto & { quadro?: string | null })[] } | null = null;
async function efetivoMin() {
  if (efetivoCache && Date.now() - efetivoCache.em < 60_000) return efetivoCache.lista;
  const lista = await prisma.efetivo.findMany({
    select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true, quadro: true },
  });
  efetivoCache = { em: Date.now(), lista };
  return lista;
}

/* Adjunto do dia e o substituto legal (o adjunto do dia seguinte), já no
   formato da parte. Sem reconhecer no cadastro, devolve o texto da escala. */
export async function adjuntosDaEscala(data: string, seguinte: string): Promise<{ adjunto: MilitarDaParte; substituto: MilitarDaParte }> {
  const cache: { dias?: any; pubs?: any } = {};
  const [tAdj, tSub] = [await textoAdjuntoDoDia(data, cache), await textoAdjuntoDoDia(seguinte, cache)];
  const efetivo = tAdj || tSub ? await efetivoMin() : [];
  const resolve = (t: string): MilitarDaParte => {
    if (!t) return { id: "", nome: "" };
    const id = idDoTextoEscala(t, efetivo);
    const m = id ? efetivo.find((x) => x.id === id) : null;
    return m ? { id: m.id, nome: nomeNaParte(m) } : { id: "", nome: t };
  };
  return { adjunto: resolve(tAdj), substituto: resolve(tSub) };
}

// nome de quem está logado, para o visto e os registros ("Cb Danilo")
export async function nomeDoUsuario(u: UsuarioSessao & { name?: string | null }): Promise<string> {
  if (u?.refEfetivo) {
    try {
      const m = await prisma.efetivo.findUnique({
        where: { id: String(u.refEfetivo) },
        select: { postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true, quadro: true },
      });
      if (m) return nomeNaParte(m);
    } catch { /* cai no nome da sessão */ }
  }
  return String(u?.name || u?.login || "");
}

export async function militarPorId(id: string): Promise<MilitarDaParte | null> {
  if (!id) return null;
  try {
    const m = await prisma.efetivo.findUnique({
      where: { id },
      select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true, quadro: true },
    });
    return m ? { id: m.id, nome: nomeNaParte(m) } : null;
  } catch { return null; }
}
