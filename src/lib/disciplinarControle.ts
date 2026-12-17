import PizZip from "pizzip";
import { prisma } from "@/lib/prisma";
import { listar, type Registro } from "@/lib/disciplinarDb";
import { guerraDoTexto, idDoTextoEscala, type MilitarDoTexto } from "@/lib/escalaTextoMilitar";
import { abrevPosto } from "@/lib/permutaPedidos";

/* =========================================================================
   CONTROLE DE PROCEDIMENTOS — o mapa do P/1

   · RODÍZIO dos encarregados: quem presidiu IPM/Sindicância em cada mês do
     ano (a tabela "CONTROLE DE IPM E SIND - OFICIAIS ENCARREGADOS" que o P/1
     mantinha no Word). Sai sozinha dos procedimentos cadastrados; os anos
     antigos entram pela importação do próprio Word (só os "X" por mês).
   · PARTICIPAÇÕES de uma pessoa: em que procedimentos ela foi encarregado,
     escrivão, investigado/envolvido, testemunha ou ofendido.
   A pessoa é reconhecida pelo cadastro (nº/barra ou nome de guerra); sem
   cadastro, pelo nome de guerra escrito.
   ========================================================================= */

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS disciplinar_rodizio_hist (
        ano INTEGER NOT NULL,
        mes INTEGER NOT NULL,
        chave TEXT NOT NULL,
        pessoa TEXT NOT NULL DEFAULT '',
        qtd INTEGER NOT NULL DEFAULT 1,
        origem TEXT NOT NULL DEFAULT '',
        criado_em TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (ano, mes, chave)
      )`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

/* ---------------- quem é a pessoa ---------------- */

type Efetivo = MilitarDoTexto & { nomeGuerra?: string | null; postoGrad?: string | null };

function capitaliza(t: string): string {
  return t.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
}

export type Pessoa = { chave: string; rotulo: string };

export function pessoaDoTexto(texto: string, efetivo: Efetivo[]): Pessoa | null {
  const t = String(texto || "").replace(/<[^>]*>/g, " ").trim();
  if (!t) return null;
  const id = idDoTextoEscala(t, efetivo);
  if (id) {
    const m = efetivo.find((e) => e.id === id);
    const rotulo = [abrevPosto(m?.postoGrad || ""), capitaliza(m?.nomeGuerra || m?.nome || "")].filter(Boolean).join(" ");
    return { chave: `id:${id}`, rotulo: rotulo || t };
  }
  const g = guerraDoTexto(t);
  return g ? { chave: `nome:${g}`, rotulo: t } : null;
}

async function carregarEfetivo(): Promise<Efetivo[]> {
  return prisma.efetivo.findMany({ select: { id: true, postoGrad: true, numeroBarra: true, nomeGuerra: true, nome: true } });
}

/* ---------------- importação do Word antigo ---------------- */

function textoXml(s: string): string {
  return s.replace(/<w:tab\/>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export async function importarControleDocx(buf: Buffer): Promise<{ anos: number[]; marcas: number; pessoas: number }> {
  await garantir();
  const xml = new PizZip(buf).file("word/document.xml")?.asText() || "";
  const efetivo = await carregarEfetivo();
  const partes = xml.split(/(<w:tbl>[\s\S]*?<\/w:tbl>)/);
  let ano = 0;
  const anos = new Set<number>(), pessoas = new Set<string>();
  let marcas = 0;
  for (const parte of partes) {
    if (!parte.startsWith("<w:tbl>")) {
      // o ano vem no texto antes de cada tabela ("2022", "2023")
      const anosTexto = textoXml(parte).match(/\b(20\d\d)\b/g);
      if (anosTexto) ano = Number(anosTexto[anosTexto.length - 1]);
      continue;
    }
    if (!ano) continue;
    const linhas = parte.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || [];
    const cab = (linhas[0]?.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map((c) => textoXml(c).toUpperCase());
    const colMes = new Map<number, number>();
    cab.forEach((c, i) => { const m = MESES.indexOf(c.slice(0, 3)); if (m >= 0) colMes.set(i, m + 1); });
    if (!colMes.size) continue;
    for (const l of linhas.slice(1)) {
      const cel = (l.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(textoXml);
      const p = pessoaDoTexto(cel[0] || "", efetivo);
      if (!p) continue;
      for (const [i, mes] of colMes) {
        const v = (cel[i] || "").toUpperCase();
        const qtd = /^\d+$/.test(v) ? Number(v) : (v.match(/X/g) || []).length;
        if (!qtd) continue;
        await prisma.$executeRawUnsafe(
          `INSERT INTO disciplinar_rodizio_hist (ano, mes, chave, pessoa, qtd, origem, criado_em)
           VALUES ($1,$2,$3,$4,$5,'controle_word',$6)
           ON CONFLICT (ano, mes, chave) DO UPDATE SET qtd = $5, pessoa = $4`,
          ano, mes, p.chave, p.rotulo, qtd, new Date().toISOString());
        marcas += qtd; anos.add(ano); pessoas.add(p.chave);
      }
    }
  }
  return { anos: Array.from(anos).sort(), marcas, pessoas: pessoas.size };
}

/* ---------------- o mapa ---------------- */

export type ItemMes = { id: string; tipo: string; numero: string; objeto: string; envolvido: string };
export type LinhaRodizio = {
  chave: string; rotulo: string; total: number;
  meses: { qtd: number; itens: ItemMes[] }[];   // 12 meses
  ultimo: string;                                // "2026-09" — última vez que presidiu
};

function mesDe(iso: string): { ano: number; mes: number } | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso || "");
  return m ? { ano: Number(m[1]), mes: Number(m[2]) } : null;
}

export async function mapaDoAno(ano: number, tipos: string[]) {
  await garantir();
  const [registros, efetivo, hist] = await Promise.all([
    listar(), carregarEfetivo(),
    prisma.$queryRawUnsafe(`SELECT ano, mes, chave, pessoa, qtd FROM disciplinar_rodizio_hist`) as Promise<any[]>,
  ]);

  const anosSet = new Set<number>([new Date().getFullYear()]);
  for (const r of registros) { const d = mesDe(r.dataInstauracao); if (d) anosSet.add(d.ano); }
  for (const h of hist) anosSet.add(Number(h.ano));

  const linhas = new Map<string, LinhaRodizio>();
  const linhaDe = (p: Pessoa) => {
    let l = linhas.get(p.chave);
    if (!l) { l = { chave: p.chave, rotulo: p.rotulo, total: 0, meses: Array.from({ length: 12 }, () => ({ qtd: 0, itens: [] })), ultimo: "" }; linhas.set(p.chave, l); }
    return l;
  };
  const ultimoGeral = new Map<string, string>(); // chave -> "aaaa-mm" (todos os anos)

  for (const r of registros) {
    if (!tipos.includes(r.tipo)) continue;
    const d = mesDe(r.dataInstauracao);
    const p = pessoaDoTexto(r.encarregado, efetivo);
    if (!d || !p) continue;
    const marca = `${d.ano}-${String(d.mes).padStart(2, "0")}`;
    if ((ultimoGeral.get(p.chave) || "") < marca) ultimoGeral.set(p.chave, marca);
    if (d.ano !== ano) continue;
    const l = linhaDe(p);
    l.meses[d.mes - 1].qtd++;
    l.meses[d.mes - 1].itens.push({ id: r.id, tipo: r.tipo, numero: r.numero, objeto: r.objeto, envolvido: r.envolvido });
    l.total++;
  }
  for (const h of hist) {
    const marca = `${h.ano}-${String(h.mes).padStart(2, "0")}`;
    if ((ultimoGeral.get(h.chave) || "") < marca) ultimoGeral.set(h.chave, marca);
    if (Number(h.ano) !== ano) continue;
    const l = linhaDe({ chave: h.chave, rotulo: h.pessoa });
    l.meses[Number(h.mes) - 1].qtd += Number(h.qtd) || 0;
    l.total += Number(h.qtd) || 0;
  }
  // quem presidiu nos últimos anos também aparece (com zero), para o rodízio ser justo
  for (const h of hist) {
    if (Number(h.ano) >= ano - 1 && Number(h.ano) <= ano && !linhas.has(h.chave)) linhaDe({ chave: h.chave, rotulo: h.pessoa });
  }
  for (const l of linhas.values()) l.ultimo = ultimoGeral.get(l.chave) || "";

  const rodizio = Array.from(linhas.values()).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  const totalMes = Array.from({ length: 12 }, (_, i) => rodizio.reduce((s, l) => s + l.meses[i].qtd, 0));
  // sugestão: quem tem menos no ano e está há mais tempo sem presidir
  const sugestao = [...rodizio].sort((a, b) => a.total - b.total || a.ultimo.localeCompare(b.ultimo)).slice(0, 5)
    .map((l) => ({ rotulo: l.rotulo, total: l.total, ultimo: l.ultimo }));

  const procedimentos = registros
    .map((r) => ({ r, d: mesDe(r.dataInstauracao) }))
    .filter((x) => x.d?.ano === ano)
    .sort((a, b) => (a.r.dataInstauracao || "").localeCompare(b.r.dataInstauracao || ""))
    .map((x) => x.r);

  return { anos: Array.from(anosSet).sort((a, b) => b - a), rodizio, totalMes, sugestao, procedimentos };
}

/* ---------------- participações de uma pessoa ---------------- */

export type Participacao = { papel: string; registro: Registro };

export async function participacoes(texto: string): Promise<{ pessoa: Pessoa | null; itens: Participacao[]; rodizioHist: { ano: number; mes: number; qtd: number }[] }> {
  await garantir();
  const [registros, efetivo] = await Promise.all([listar(), carregarEfetivo()]);
  const alvo = pessoaDoTexto(texto, efetivo);
  if (!alvo) return { pessoa: null, itens: [], rodizioHist: [] };
  const bate = (t: string) => { const p = pessoaDoTexto(t, efetivo); return !!p && p.chave === alvo.chave; };
  const itens: Participacao[] = [];
  for (const r of registros) {
    if (bate(r.encarregado)) itens.push({ papel: r.tipo === "fatd" ? "Autoridade / P/1" : "Encarregado / presidente", registro: r });
    if (r.escrivao && bate(r.escrivao)) itens.push({ papel: "Escrivão", registro: r });
    if (r.envolvido && r.envolvido.split(/[;,\n]| e /).some(bate)) itens.push({ papel: "Investigado / envolvido", registro: r });
    if (r.testemunhas && r.testemunhas.split("\n").some(bate)) itens.push({ papel: "Testemunha / ouvido", registro: r });
    if (r.ofendido && bate(r.ofendido)) itens.push({ papel: "Ofendido / denunciante", registro: r });
  }
  itens.sort((a, b) => (b.registro.dataInstauracao || "").localeCompare(a.registro.dataInstauracao || ""));
  const rh: any[] = await prisma.$queryRawUnsafe(
    `SELECT ano, mes, qtd FROM disciplinar_rodizio_hist WHERE chave = $1 ORDER BY ano DESC, mes DESC`, alvo.chave);
  return { pessoa: alvo, itens, rodizioHist: rh.map((h) => ({ ano: Number(h.ano), mes: Number(h.mes), qtd: Number(h.qtd) })) };
}
