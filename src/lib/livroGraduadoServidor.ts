import { vagaDispensada } from "@/lib/escalaMotor";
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

// quem cobre o serviço: com permuta, o permutado (dispensado do serviço não cobre)
function quemServe(slot: any): string {
  if (vagaDispensada(slot)) return "";
  return semTags(slot?.permuta) || semTags(slot?.titular);
}

/* O ADJUNTO DE DIA da escala da sede de cada dia pedido.

   Só o pedaço necessário sai do banco: o próprio Postgres recorta, da escala
   de trabalho (escala_dias), o "rpAdjunto" dos dias pedidos — e, para o dia
   que não estiver lá, da última publicação daquele dia. Antes o sistema
   trazia as duas configurações INTEIRAS (a das publicações guarda centenas
   de escalas, com brasões): em produção essa leitura prendia a conexão e as
   outras consultas da tela esgotavam o tempo ("Falha ao abrir a parte"). */
async function slotsDaEscalaDias(datas: string[]): Promise<Record<string, any>> {
  if (!datas.length) return {};
  try {
    const cols = datas.map((_, i) => `(c."Valor"::jsonb) -> $${i + 1} -> 'rpAdjunto' AS s${i}`).join(", ");
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT ${cols} FROM config c WHERE c."Chave" = 'escala_dias' LIMIT 1`, ...datas);
    const r = rows[0] || {};
    return Object.fromEntries(datas.map((d, i) => [d, r[`s${i}`] ?? null]));
  } catch (e) {
    console.error("[livroGraduado] escala_dias", e);
    return {};
  }
}

// a última publicação de cada dia pedido — uma consulta só para todos os dias
async function slotsDasPublicacoes(datas: string[]): Promise<Record<string, any>> {
  if (!datas.length) return {};
  try {
    const marcas = datas.map((d, i) => `strpos(c."Valor", $${datas.length + i + 1}) > 0`).join(" OR ");
    const lista = datas.map((_, i) => `$${i + 1}`).join(", ");
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT elem ->> 'dataEscala' AS d,
              elem -> 'escala' -> 'rpAdjunto' AS slot,
              CASE WHEN (elem ->> 'versao') ~ '^[0-9]+$' THEN (elem ->> 'versao')::int ELSE 1 END AS v
         FROM config c,
              jsonb_array_elements(CASE WHEN jsonb_typeof(c."Valor"::jsonb) = 'array' THEN c."Valor"::jsonb ELSE '[]'::jsonb END) AS elem
        WHERE c."Chave" = 'publicacoes'
          -- busca rápida no texto antes de abrir o JSON: sem publicação dos dias, nem abre
          AND (${marcas})
          AND elem ->> 'dataEscala' IN (${lista})
          AND elem -> 'escala' -> 'rpAdjunto' IS NOT NULL`,
      ...datas, ...datas.map((d) => `"dataEscala":"${d}"`));
    const melhor: Record<string, { v: number; slot: any }> = {};
    for (const r of rows) {
      const d = String(r.d), v = Number(r.v) || 1;
      if (!melhor[d] || v > melhor[d].v) melhor[d] = { v, slot: r.slot };
    }
    return Object.fromEntries(Object.entries(melhor).map(([d, x]) => [d, x.slot]));
  } catch (e) {
    console.error("[livroGraduado] publicacoes", e);
    return {};
  }
}

async function textosAdjuntos(datas: string[]): Promise<Record<string, string>> {
  const dias = await slotsDaEscalaDias(datas);
  const out: Record<string, string> = {};
  for (const d of datas) out[d] = quemServe(dias[d]);
  const faltam = datas.filter((d) => !out[d]);
  if (faltam.length) {
    const pubs = await slotsDasPublicacoes(faltam);
    for (const d of faltam) out[d] = quemServe(pubs[d]);
  }
  return out;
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
  const textos = await textosAdjuntos([data, seguinte]);
  const [tAdj, tSub] = [textos[data] || "", textos[seguinte] || ""];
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
