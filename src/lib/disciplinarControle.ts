import PizZip from "pizzip";
import { prisma } from "@/lib/prisma";
import { chaveNumero, listar, type Registro } from "@/lib/disciplinarDb";
import { ehOficial, idDoTextoEscala, oficialPeloTexto, type MilitarDoTexto } from "@/lib/escalaTextoMilitar";
import { barraDe, nomeNoTexto } from "@/lib/casaMilitar";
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

/* QUEM É QUEM. A mesma pessoa aparece de jeitos diferentes: "TEN FULANO" no Word
   antigo, "2º Ten QOPM João Fulano de Tal" na portaria. Reconhece, nesta ordem:
   1) nº/barra ou nome de guerra do efetivo; 2) nome completo igual ao do efetivo;
   3) nome curto com posto que só cabe em UMA pessoa conhecida (do efetivo ou dos
   nomes completos que estão nos procedimentos — quem já saiu do batalhão).
   Na dúvida não junta: fica como pessoa separada.
   `textos` = todos os nomes escritos que servem para comparar. */
export function reconhecedor(efetivo: Efetivo[], textos: string[] = []) {
  const limpo = (t: string) => String(t || "").replace(/<[^>]*>/g, " ").trim();
  const doEfetivo = efetivo.map((m) => ({ m, nome: nomeNoTexto(m.nome || ""), guerra: nomeNoTexto(m.nomeGuerra || "") }));
  const cabe = (menor: string[], maior: string[]) => menor.length > 0 && menor.every((w) => maior.includes(w));

  const pessoaDe = (m: Efetivo): Pessoa => ({
    chave: `id:${m.id}`, rotulo: [abrevPosto(m.postoGrad || ""), capitaliza(m.nomeGuerra || m.nome || "")].filter(Boolean).join(" "),
  });
  const direto = (t: string): Pessoa | null => {
    const id = idDoTextoEscala(t, efetivo);
    if (id) return pessoaDe(efetivo.find((e) => e.id === id)!);
    const n = nomeNoTexto(t);
    if (n.length < 2 || barraDe(t)) return null;
    const c = doEfetivo.filter((e) => e.nome.join(" ") === n.join(" "));
    return c.length === 1 ? pessoaDe(c[0].m) : null;
  };

  // nomes completos dos procedimentos que não são de ninguém do efetivo de hoje
  const deFora = new Map<string, { nome: string[]; rotulo: string; oficial: boolean | null }>();
  for (const bruto of textos) {
    const t = limpo(bruto), n = nomeNoTexto(t);
    if (n.length < 2 || barraDe(t) || direto(t)) continue;
    const chave = `nome:${n.join(" ").toLowerCase()}`;
    if (!deFora.has(chave)) deFora.set(chave, { nome: n, rotulo: t, oficial: oficialPeloTexto(t) });
  }

  const memo = new Map<string, Pessoa | null>();
  /* `busca`: texto digitado na busca, que pode vir sem o posto */
  return (bruto: string, busca = false): Pessoa | null => {
    const t = limpo(bruto), k = `${busca ? 1 : 0}${t}`;
    if (memo.has(k)) return memo.get(k)!;
    let p = t ? direto(t) : null;
    const n = nomeNoTexto(t);
    if (!p && n.length) {
      p = { chave: `nome:${n.join(" ").toLowerCase()}`, rotulo: t };
      const of = oficialPeloTexto(t);
      if (!barraDe(t) && (of !== null || busca)) {
        const c: Pessoa[] = [
          ...doEfetivo.filter((e) => (of === null || ehOficial(e.m) === of) && cabe(n, [...e.nome, ...e.guerra])
            && (!e.guerra.length || cabe(e.guerra, n) || cabe(n, e.guerra))).map((e) => pessoaDe(e.m)),
          ...Array.from(deFora).filter(([, x]) => x.nome.length > n.length && (of === null || x.oficial === null || x.oficial === of) && cabe(n, x.nome))
            .map(([chave, x]) => ({ chave, rotulo: x.rotulo })),
        ];
        if (c.length === 1) p = c[0];
      }
    }
    memo.set(k, p);
    return p;
  };
}

/* Todos os nomes escritos num procedimento. */
const partes = (t: string) => String(t || "").split(/[;,\n]| e /).map((x) => x.trim()).filter(Boolean);
const nomesDe = (r: Registro) => [r.encarregado, r.escrivao, ...partes(r.envolvido), ...partes(r.testemunhas), ...partes(r.ofendido)];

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
  const quem = reconhecedor(await carregarEfetivo());
  const pedacos = xml.split(/(<w:tbl>[\s\S]*?<\/w:tbl>)/);
  let ano = 0;
  const anos = new Set<number>(), pessoas = new Set<string>();
  let marcas = 0;
  for (const parte of pedacos) {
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
      const p = quem(cel[0] || "");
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

/* ---------------- o mapa ----------------
   Só mostra quem presidiu e quantas vezes: a ESCOLHA do próximo encarregado
   é do P/1 e do Comando — o sistema não sugere ninguém. */

export type ItemMes = { id: string; tipo: string; numero: string; objeto: string; envolvido: string };
export type LinhaRodizio = {
  chave: string; rotulo: string; total: number;
  meses: { qtd: number; itens: ItemMes[] }[];   // 12 meses
  semData: { qtd: number; itens: ItemMes[] };    // do ano (pelo número), sem a data de instauração
  ultimo: string;                                // "2026-09" — última vez que presidiu
};

function mesDe(iso: string): { ano: number; mes: number } | null {
  const m = /^(\d{4})-(\d{2})/.exec(iso || "");
  return m ? { ano: Number(m[1]), mes: Number(m[2]) } : null;
}

type Hist = { ano: number; mes: number; chave: string; pessoa: string; qtd: number };
function juntaHist(linhas: any[], quem: (t: string) => Pessoa | null): Hist[] {
  const m = new Map<string, Hist>();
  for (const h of linhas) {
    const p = (!String(h.chave).startsWith("id:") && quem(h.pessoa)) || { chave: String(h.chave), rotulo: String(h.pessoa) };
    const k = `${h.ano}|${h.mes}|${p.chave}`, x = m.get(k);
    if (x) x.qtd += Number(h.qtd) || 0;
    else m.set(k, { ano: Number(h.ano), mes: Number(h.mes), chave: p.chave, pessoa: p.rotulo, qtd: Number(h.qtd) || 0 });
  }
  return Array.from(m.values());
}

/* O ano do procedimento: pela data; sem data, pelo número ("003/2025"). */
function anoDe(r: Registro): number {
  return mesDe(r.dataInstauracao)?.ano ?? Number(/\/(\d{4})$/.exec(chaveNumero(r.numero))?.[1] || 0);
}

export async function mapaDoAno(ano: number, tipos: string[]) {
  await garantir();
  const [registros, efetivo, histBruto] = await Promise.all([
    listar(), carregarEfetivo(),
    prisma.$queryRawUnsafe(`SELECT ano, mes, chave, pessoa, qtd FROM disciplinar_rodizio_hist`) as Promise<any[]>,
  ]);

  const quem = reconhecedor(efetivo, registros.map((r) => r.encarregado));
  // o Word antigo, com a pessoa reconhecida de novo (o cadastro pode ter mudado) e somada por mês
  const hist = juntaHist(histBruto, quem);
  const anosSet = new Set<number>([new Date().getFullYear()]);
  for (const r of registros) { const a = anoDe(r); if (a) anosSet.add(a); }
  for (const h of hist) anosSet.add(Number(h.ano));

  const linhas = new Map<string, LinhaRodizio>();
  const linhaDe = (p: Pessoa) => {
    let l = linhas.get(p.chave);
    if (!l) { l = { chave: p.chave, rotulo: p.rotulo, total: 0, meses: Array.from({ length: 12 }, () => ({ qtd: 0, itens: [] })), semData: { qtd: 0, itens: [] }, ultimo: "" }; linhas.set(p.chave, l); }
    return l;
  };
  const ultimoGeral = new Map<string, string>(); // chave -> "aaaa-mm" (todos os anos)

  // o que cada pessoa já tem CADASTRADO no ano (qualquer tipo que o Word antigo contava)
  const cadastrados = new Map<string, { total: number; meses: number[] }>();
  for (const r of registros) {
    if (r.tipo === "fatd" && !tipos.includes("fatd")) continue;
    const a = anoDe(r), d = mesDe(r.dataInstauracao);
    const p = a ? quem(r.encarregado) : null;
    if (!p) continue;
    if (d) {
      const marca = `${d.ano}-${String(d.mes).padStart(2, "0")}`;
      if (tipos.includes(r.tipo) && (ultimoGeral.get(p.chave) || "") < marca) ultimoGeral.set(p.chave, marca);
    }
    if (a !== ano) continue;
    if (r.tipo !== "fatd") {
      const c = cadastrados.get(p.chave) || { total: 0, meses: Array(12).fill(0) };
      c.total++; if (d) c.meses[d.mes - 1]++;
      cadastrados.set(p.chave, c);
    }
    if (!tipos.includes(r.tipo)) continue;
    const l = linhaDe(p), alvo = d ? l.meses[d.mes - 1] : l.semData;
    alvo.qtd++;
    alvo.itens.push({ id: r.id, tipo: r.tipo, numero: r.numero, objeto: r.objeto, envolvido: r.envolvido });
    l.total++;
  }
  /* O Word antigo conta os MESMOS procedimentos que hoje estão cadastrados: dele só
     entra o que falta para chegar ao total da pessoa no ano (senão contaria em dobro). */
  const falta = new Map<string, number>();
  for (const h of hist) if (Number(h.ano) === ano) falta.set(h.chave, (falta.get(h.chave) || 0) + (Number(h.qtd) || 0));
  for (const [k, n] of Array.from(falta)) falta.set(k, Math.max(0, n - (cadastrados.get(k)?.total || 0)));
  for (const h of hist) {
    const marca = `${h.ano}-${String(h.mes).padStart(2, "0")}`;
    if ((ultimoGeral.get(h.chave) || "") < marca) ultimoGeral.set(h.chave, marca);
    if (Number(h.ano) !== ano) continue;
    const l = linhaDe({ chave: h.chave, rotulo: h.pessoa });
    const mes = Number(h.mes) - 1;
    const n = Math.min(falta.get(h.chave) || 0, Math.max(0, (Number(h.qtd) || 0) - (cadastrados.get(h.chave)?.meses[mes] || 0)));
    falta.set(h.chave, (falta.get(h.chave) || 0) - n);
    l.meses[mes].qtd += n;
    l.total += n;
  }
  // quem presidiu nos últimos anos também aparece (com zero), para o rodízio ser justo
  for (const h of hist) {
    if (Number(h.ano) >= ano - 1 && Number(h.ano) <= ano && !linhas.has(h.chave)) linhaDe({ chave: h.chave, rotulo: h.pessoa });
  }
  for (const l of linhas.values()) l.ultimo = ultimoGeral.get(l.chave) || "";

  const rodizio = Array.from(linhas.values()).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  const totalMes = Array.from({ length: 12 }, (_, i) => rodizio.reduce((s, l) => s + l.meses[i].qtd, 0));

  const procedimentos = registros.filter((r) => anoDe(r) === ano)
    .sort((x, y) => (x.dataInstauracao || "9").localeCompare(y.dataInstauracao || "9") || x.numero.localeCompare(y.numero));
  const semData = rodizio.reduce((s, l) => s + l.semData.qtd, 0);

  return { anos: Array.from(anosSet).sort((a, b) => b - a), rodizio, totalMes, semData, procedimentos };
}

/* ---------------- participações de uma pessoa ---------------- */

export type Participacao = { papel: string; registro: Registro };

export async function participacoes(texto: string): Promise<{ pessoa: Pessoa | null; itens: Participacao[]; rodizioHist: { ano: number; mes: number; qtd: number }[] }> {
  await garantir();
  const [registros, efetivo, hist] = await Promise.all([
    listar(), carregarEfetivo(),
    prisma.$queryRawUnsafe(`SELECT ano, mes, chave, pessoa, qtd FROM disciplinar_rodizio_hist`) as Promise<any[]>,
  ]);
  const quem = reconhecedor(efetivo, registros.flatMap(nomesDe));
  const alvo = quem(texto, true);
  if (!alvo) return { pessoa: null, itens: [], rodizioHist: [] };
  const bate = (t: string) => { const p = quem(t); return !!p && p.chave === alvo.chave; };
  const itens: Participacao[] = [];
  for (const r of registros) {
    if (bate(r.encarregado)) itens.push({ papel: r.tipo === "fatd" ? "Autoridade / P/1" : "Encarregado / presidente", registro: r });
    if (r.escrivao && bate(r.escrivao)) itens.push({ papel: "Escrivão", registro: r });
    if (partes(r.envolvido).some(bate)) itens.push({ papel: "Investigado / envolvido", registro: r });
    if (partes(r.testemunhas).some(bate)) itens.push({ papel: "Testemunha / ouvido", registro: r });
    if (partes(r.ofendido).some(bate)) itens.push({ papel: "Ofendido / denunciante", registro: r });
  }
  itens.sort((a, b) => (b.registro.dataInstauracao || "").localeCompare(a.registro.dataInstauracao || ""));
  const rodizioHist = juntaHist(hist, quem).filter((h) => h.chave === alvo.chave)
    .sort((a, b) => b.ano - a.ano || b.mes - a.mes).map(({ ano, mes, qtd }) => ({ ano, mes, qtd }));
  return { pessoa: alvo, itens, rodizioHist };
}
