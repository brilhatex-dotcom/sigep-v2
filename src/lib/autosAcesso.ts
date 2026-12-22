import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { temAcessoDisciplinar } from "@/lib/disciplinarAcesso";
import { listarPossiveis, obter, type Registro } from "@/lib/disciplinarDb";
import { barraDe, casaMilitar } from "@/lib/casaMilitar";
import { encerrado, pecasDe, type Peca } from "@/lib/pecas";

/* =========================================================================
   QUEM VÊ OS AUTOS DE UM PROCEDIMENTO

   · comando: os encargos do Disciplinar (lib/disciplinarAcesso). Vê e edita tudo.
   · encarregado (sindicante / oficial da IPS) e escrivão: SÓ o procedimento
     em que estão cadastrados. Trocou o nome no cadastro, o acesso troca junto.
     Não mexem nas peças do comandante, e só as veem quando ficam prontas.
     Com o procedimento Concluído ou Arquivado, só leem.
   · FATD: só o comando. O militar arrolado e quem participou recebem em mãos.
   ========================================================================= */

export type PapelAutos = "comando" | "encarregado" | "escrivao";
export type Eu = { nome: string; login: string; efetivoId: string };

const SELECT = { id: true, postoGrad: true, nome: true, nomeGuerra: true, numeroBarra: true, quadro: true, matricula: true, rg: true } as const;
export type Militar = {
  id: string; postoGrad: string | null; nome: string | null; nomeGuerra: string | null;
  numeroBarra: string | null; quadro: string | null; matricula: string | null; rg: string | null;
};

export async function euDaSessao(): Promise<{ eu: Eu; comando: boolean; precisaTrocar: boolean } | null> {
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (!u) return null;
  return {
    eu: { nome: String(u.name || u.login || "usuário"), login: String(u.login || ""), efetivoId: String(u.refEfetivo || "") },
    comando: await temAcessoDisciplinar(u),
    precisaTrocar: !!u.precisaTrocar,
  };
}

/* O militar do efetivo que o texto aponta (as duas validações). Dois com o
   mesmo nome e sem nº/barra: ninguém — não dá para saber qual é. */
export function acharMilitar(texto: string, efetivo: Militar[]): Militar | null {
  if (!texto.trim()) return null;
  const achados = efetivo.filter((m) => casaMilitar(texto, m));
  return achados.length === 1 ? achados[0] : null;
}

/* Quem pode ser um destes textos: pela barra ou pelo nome, sem trazer o efetivo inteiro. */
export async function candidatos(textos: string[]): Promise<Militar[]> {
  const ou: any[] = [];
  for (const t of textos.filter((x) => x.trim())) {
    const barra = barraDe(t);
    if (barra) ou.push({ numeroBarra: { contains: barra } });
    // qualquer palavra do nome serve (uma pode estar sem acento num dos lados); quem decide é a conferência
    else for (const w of t.trim().split(/\s+/)) if (w.length > 3 && !/\d/.test(w)) ou.push({ nome: { contains: w, mode: "insensitive" } });
  }
  return ou.length ? prisma.efetivo.findMany({ where: { OR: ou }, select: SELECT }) : [];
}

async function papelDe(reg: Registro, efetivoId: string): Promise<PapelAutos | null> {
  if (!efetivoId || reg.tipo === "fatd" || !pecasDe(reg.tipo).length) return null;
  const lista = await candidatos([reg.encarregado, reg.escrivao]);
  if (acharMilitar(reg.encarregado, lista)?.id === efetivoId) return "encarregado";
  if (acharMilitar(reg.escrivao, lista)?.id === efetivoId) return "escrivao";
  return null;
}

export type Acesso = { eu: Eu; papel: PapelAutos; reg: Registro; soLeitura: boolean };

/* null = não existe ou não é dele (quem chama responde igual nos dois casos). */
export async function acessoAutos(id: string): Promise<Acesso | null> {
  const s = await euDaSessao();
  if (!s || s.precisaTrocar) return null;
  const reg = await obter(id);
  if (!reg || !pecasDe(reg.tipo).length) return null;
  const papel: PapelAutos | null = s.comando ? "comando" : await papelDe(reg, s.eu.efetivoId);
  if (!papel) return null;
  return { eu: s.eu, papel, reg, soLeitura: papel !== "comando" && encerrado(reg.status) };
}

export const podeEditar = (a: Acesso, p: Peca) => a.papel === "comando" || (!a.soLeitura && p.quem !== "autoridade");

/* Os procedimentos em que a pessoa é encarregada ou escrivã (os já encerrados
   ficam só para leitura). Um filtro largo no banco e a conferência dupla aqui. */
export async function meusProcedimentos(efetivoId: string): Promise<(Registro & { papel: PapelAutos })[]> {
  if (!efetivoId) return [];
  const eu = await prisma.efetivo.findUnique({ where: { id: efetivoId }, select: SELECT });
  if (!eu) return [];
  const todos = (await listarPossiveis(barraDe(eu.numeroBarra || ""), eu.nome || "")).filter((r) => pecasDe(r.tipo).length
    && (casaMilitar(r.encarregado, eu) || casaMilitar(r.escrivao, eu)));
  /* Os antigos já encerrados só aparecem se tiverem peças feitas aqui (o histórico
     importado não tem nada para a pessoa abrir). */
  const fim = todos.filter((r) => encerrado(r.status)).map((r) => r.id);
  const comPecas = new Set<string>(!fim.length ? [] : (await prisma.$queryRawUnsafe<{ procedimento: string }[]>(
    `SELECT DISTINCT procedimento FROM disciplinar_peca WHERE procedimento = ANY($1::text[])`, fim).catch(() => [])).map((x) => x.procedimento));
  const out: (Registro & { papel: PapelAutos })[] = [];
  for (const r of todos) {
    if (encerrado(r.status) && !comPecas.has(r.id)) continue;
    const papel = await papelDe(r, efetivoId);
    if (papel) out.push({ ...r, papel });
  }
  return out.sort((a, b) => Number(encerrado(a.status)) - Number(encerrado(b.status)));
}
