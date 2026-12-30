/* =========================================================================
   EXPEDIENTE: quem sai por férias VOLTA sozinho

   O expediente (CMT, SUBCMT, FT, P1, P3, P4, Ronda, Patrulha) é texto que
   passa de um dia para o outro. Quem entra de férias sai da folha — e antes o
   nome era simplesmente apagado: se as férias fossem adiadas, ou quando
   acabavam, ninguém sabia que ele era dali e a vaga ficava vazia.

   Agora o nome fica guardado em `fora`, junto do expediente do dia, com a
   seção e a posição. No dia em que a pessoa não está mais afastada, ela volta
   para o mesmo lugar. Quem o P/1 tira à mão não entra em `fora`: não volta.
   ========================================================================= */
export type ForaDoExpediente = {
  campo: string; id: string; nome: string; pos: number;
  folga?: string;   // saiu só neste dia, por ser o CPU de dia
};
type Vaga = { titular: string; permuta: string | null };

export const LISTAS_EXPEDIENTE = ["cmtFt", "adm", "p1", "p3", "p4", "rondaEscolar", "patrulha"] as const;
const UNICOS = ["cmt", "subcmt"] as const;

const limpo = (t: unknown) => String(t ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
const nomesDe = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((x: any) => limpo(x && typeof x === "object" ? x.titular : x));
const temNome = (v: unknown) => nomesDe(v).some(Boolean);

function idsNaFolha(exp: any, idDe: (n: string) => string): Set<string> {
  return new Set([...UNICOS, ...LISTAS_EXPEDIENTE].flatMap((c) => nomesDe(exp?.[c]).filter(Boolean).map(idDe)));
}

/* Devolve ao expediente (alterado no lugar) quem já pode voltar; o resultado é
   quem continua fora. */
export function devolverAoExpediente(exp: any, fora: ForaDoExpediente[], c: {
  iso: string; cpuNome?: string;
  idDe: (n: string) => string;
  afastado: (id: string) => boolean;
  nomeAtual: (nome: string, id: string) => string;
}): ForaDoExpediente[] {
  const ficam: ForaDoExpediente[] = [];
  const presentes = idsNaFolha(exp, c.idDe);
  for (const f of [...fora].sort((a, b) => a.pos - b.pos)) {
    if (presentes.has(f.id)) continue;                 // já está na folha (o P/1 pôs, ou mudou de seção)
    if (c.afastado(f.id)) { ficam.push(f); continue; }
    const unico = (UNICOS as readonly string[]).includes(f.campo);
    const nome = c.nomeAtual(f.nome, f.id);
    if (!unico && c.cpuNome && nome === c.cpuNome) { ficam.push({ ...f, folga: c.iso }); continue; }
    if (f.folga === c.iso) { ficam.push(f); continue; }
    if (unico) {
      if (temNome(exp[f.campo])) continue;             // já tem outro no cargo
      exp[f.campo] = nome;
    } else {
      const cheias: Vaga[] = (Array.isArray(exp[f.campo]) ? exp[f.campo] : []).filter((x: any) => limpo(x?.titular));
      cheias.splice(Math.min(f.pos, cheias.length), 0, { titular: nome, permuta: null });
      exp[f.campo] = cheias;
    }
    presentes.add(f.id);
  }
  return ficam;
}

/* CONSERTO (uma vez por dia salvo) das folhas de antes desta regra, que
   perderam os nomes sem guardar quem era. Compara com o dia anterior: entra em
   `fora` quem falta e está afastado neste dia, ou quem falta de uma seção que
   ficou TODA vazia. Falta numa seção que ainda tem gente é escolha do P/1. */
export function acharPerdidos(exp: any, anterior: any, c: {
  iso: string; cpuId: string;
  idDe: (n: string) => string;
  conhecido: (id: string) => boolean;
  afastado: (id: string) => boolean;
}): ForaDoExpediente[] {
  const presentes = idsNaFolha(exp, c.idDe);
  const candidatos: ForaDoExpediente[] = [
    ...[...UNICOS, ...LISTAS_EXPEDIENTE].flatMap((campo) =>
      nomesDe(anterior?.[campo]).map((nome, pos) => ({ campo: campo as string, id: nome ? c.idDe(nome) : "", nome, pos }))),
    ...((anterior?.fora || []) as ForaDoExpediente[]).map(({ folga: _f, ...f }) => f),
  ];
  const out: ForaDoExpediente[] = [];
  for (const f of candidatos) {
    if (!f.id || !c.conhecido(f.id) || presentes.has(f.id) || out.some((o) => o.id === f.id)) continue;
    if (c.afastado(f.id) || !temNome(exp?.[f.campo])) out.push(f.id === c.cpuId ? { ...f, folga: c.iso } : f);
  }
  return out;
}
