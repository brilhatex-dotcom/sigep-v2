/* =========================================================================
   INFRAÇÕES DE TRÂNSITO — dados e busca

   FONTE (só oficial, gov.br e planalto.gov.br):
   - fichas do Manual Brasileiro de Fiscalização de Trânsito (MBFT, 2022), com
     as que foram trocadas ou criadas pelas Resoluções Contran 1.003/2023,
     1.009/2024, 1.012/2024, 1.013/2024, 1.022/2026, 1.023/2026 e 1.031/2026;
   - gravidade, multa e medida conferidas com o CTB em vigor;
   - "quem pode autuar" sai da Lei 14.599/2023 (CTB, arts. 22 §2º, 24 §4º e
     24-A), porque o campo Competência do manual é anterior a ela.

   MUDOU UMA FICHA? Gere outro arquivo em public/dados com a data nova no nome
   e troque ARQUIVO e CONFERIDO: o nome diferente faz o celular baixar de novo.
   ========================================================================= */

/* DESLIGADO a pedido, até segunda ordem: sem a seção "Serviço Externo" no menu e
   sem a página. Para religar: true aqui, '/infracoes' de volta em public/sw.js
   (TELAS e telas) e o nome da aba no texto de UsoSemInternet.tsx. */
export const SERVICO_EXTERNO_LIGADO: boolean = false;

export const ARQUIVO = "/dados/infracoes-20261229b.json";
export const CONFERIDO = "29/12/2026";

export type Infracao = {
  c: string;            // código (501-00)
  a: string;            // artigo do CTB
  r: string;            // tipificação resumida (a que vai no AIT)
  e?: string;           // a mesma, por extenso (o resumo oficial é cheio de abreviação)
  t: string;            // texto inteiro da lei
  g: string;            // gravidade
  p: string;            // penalidade
  m: string;            // medida administrativa ("" = não tem)
  i: string;            // quem é o infrator
  n: string;            // pontos ("" = não soma)
  k: "S" | "A" | "V";   // sem abordagem, só com abordagem, ver procedimentos
  x: string;            // pode ser crime: artigos ("" = não)
  v?: number;           // valor da multa
  va?: 1;               // o valor é só a base (excesso de peso)
  q: "C" | "E" | "M";   // quem autua: Estado ou Município, só Estado, só Município
  au: string[]; na: string[]; de: string[]; ob: string[]; in: string[];
  d?: 1;                // o manual traz desenho
  f?: string;           // resolução que alterou a ficha
  o?: string;           // observação do SIGEP
  z?: string[];         // códigos antigos que ela substituiu
  s?: string[];         // como o povo fala (só para a busca)
};

export const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// palavras que não ajudam a separar uma infração da outra
const VAZIAS = new Set("a o as os e ou de da do das dos em no na nos nas um uma com sem por para que ao se carro veiculo condutor motorista dirigir dirigindo".split(" "));
const TROCA: Record<string, string> = { moto: "motocicl", motoqueiro: "motocicl", cnh: "cnh", pcd: "deficiencia", alcool: "alcool" };

function raiz(p: string): string {
  if (TROCA[p]) return TROCA[p];
  const r = p.replace(/s$/, "");
  const v = r.replace(/(ando|endo|indo|ado|ada|ido|ida|ar|er|ir|ou)$/, "");
  return v.length >= 4 ? v : r;
}

type Indice = { f: Infracao; campos: [string[], number][] };
const palavras = (t: string) => semAcento(t).split(/[^a-z0-9]+/).filter(Boolean);
export function indexar(lista: Infracao[]): Indice[] {
  return lista.map((f) => ({
    f,
    campos: [[palavras((f.s || []).join(" ")), 10], [palavras(`${f.r} ${f.e || ""}`), 8], [palavras(f.t), 5], [palavras(f.au.join(" ")), 2], [palavras(f.ob.join(" ")), 1]],
  }));
}

/** Busca por código (501-00, 5010, 757-90 antigo), artigo (244, art. 244 III, 165-A) ou palavras. */
export function buscar(indice: Indice[], texto: string): Infracao[] {
  const q = semAcento(texto).trim();
  if (!q) return [];
  const todas = indice.map((x) => x.f);

  const dig = q.replace(/[\s.-]/g, "");
  if (/^\d{4,5}$/.test(dig)) {
    const cod = (c: string) => c.replace("-", "").startsWith(dig);
    return todas.filter((f) => cod(f.c) || f.z?.some(cod));
  }
  const art = q.match(/^(?:art(?:igo)?\.?\s*)?(\d{2,3})(?:\s*-\s*([a-d])\b)?\s*,?\s*(?:inc(?:iso)?\.?\s*)?([ivx]+)?\.?$/);
  if (art) {
    const [, num, letra, inciso] = art;
    const re = new RegExp(`^art\\. ${num}${letra ? `-${letra}` : "(?!\\d)(?:-[a-d])?"}${inciso ? `, ${inciso}\\b` : "(?!\\d)"}`);
    const porArtigo = todas.filter((f) => re.test(semAcento(f.a)));
    const porCodigo = letra || inciso || q.startsWith("art") ? [] : todas.filter((f) => f.c.startsWith(num) && !porArtigo.includes(f));
    return [...porArtigo, ...porCodigo];
  }

  const todasPalavras = palavras(q);
  const uteis = todasPalavras.filter((p) => !VAZIAS.has(p));
  const alvo = (uteis.length ? uteis : todasPalavras).map(raiz);
  const notas = indice.map(({ f, campos }) => {
    let nota = 0, achou = 0;
    for (const p of alvo) {
      let melhor = 0;
      for (const [ps, peso] of campos) {
        if (peso <= melhor) continue;
        const v = ps.some((x) => x === p) ? peso : ps.some((x) => x.startsWith(p)) ? peso * 0.8 : 0;
        if (v > melhor) melhor = v;
      }
      if (melhor) { achou++; nota += melhor; }
    }
    // apelido escrito igual ("sem placa") passa na frente
    if (f.s?.some((a) => semAcento(a) === todasPalavras.join(" "))) nota += 20;
    return { f, nota, achou };
  });
  const max = Math.max(0, ...notas.map((x) => x.achou));
  if (!max) return [];
  // quer todas as palavras; se nenhuma ficha tem todas, fica com as que têm mais
  return notas.filter((x) => x.achou === max).sort((a, b) => b.nota - a.nota || a.f.c.localeCompare(b.f.c)).map((x) => x.f);
}

export const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
