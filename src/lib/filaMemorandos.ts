import { classificarPatente } from "@/lib/patentes";
import { paraData } from "@/lib/ferias";
import { compararAntiguidade, type ParaAntiguidade } from "@/lib/antiguidade";

/* FILA UNICA DOS MEMORANDOS DE FERIAS E DE LICENCA-PREMIO (logica pura, sem banco)

   A partir de 2027 (pedido do P/1): UMA listagem para os dois tipos, que
   recomeca do 001 a cada ano e segue a DATA DE INICIO das equipes:

     ferias equipe 1 · LP equipe 1 · ferias equipe 2 · ...

   Quando ferias e LP comecam no mesmo dia, as ferias vem primeiro. Equipe ainda
   sem data vai para o fim da fila ate ganhar data.

   Ate 2026 fica como foi impresso: primeiro todas as ferias do ano e a LP a
   partir do ultimo numero delas.

   A ferias AVULSA nao tem serie propria: entra na fila logo depois da equipe que
   tinha comecado por ultimo na data em que a avulsa foi cadastrada, e as
   seguintes sobem um numero. Como ela sempre cai DEPOIS do que ja comecou, quem
   ja saiu nao muda de numero.

   As ferias ATRASADAS, gozadas junto com uma equipe, vem logo depois dos
   militares dela: a equipe nao muda de numero.

   Nada e gravado: o numero e derivado da posicao na fila. Assim nunca existem
   dois memorandos com o mesmo numero. */

export type EquipeFila = { numeroEquipe: string; periodo1Inicio: string | null };
export type MembroFila = {
  idPmma: string;
  numeroEquipe: string;
  postoGrad: string | null;
  nome: string | null;
  dataPromocao?: string | null;
  numeroBarra?: string | null;
};
// equipe: férias ATRASADAS gozadas junto com ela (lib/feriasAtrasadas)
export type AvulsaFila = { id: string; ancora: string; equipe?: string };
export type EquipeLpFila = { numeroEquipe: string; periodoInicio: string | null };
export type MembroLpFila = MembroFila & { membroId: string };

export type Fila = {
  militares: Record<string, number>; // idPmma -> numero do memorando
  avulsas: Record<string, number>; // id da avulsa -> numero do memorando
  licencas: Record<string, number>; // id do membro da LP -> numero do memorando
};

/* A ORDEM DENTRO DA EQUIPE — e o número do memorando sai dela, por isso a
   tela do plano (e a da licença-prêmio) usa ESTA mesma função.

   A partir do plano de 2027: hierarquia completa (posto, data da promoção,
   barra), o princípio do P/1 para tudo o que o sistema lista. Até 2026 fica
   como foi impresso (posto, depois nome): mudar agora renumeraria memorandos
   já entregues. */
export const ANO_ORDEM_HIERARQUIA = 2027;
export function compararNoPlano(ano: string | number): (a: ParaAntiguidade, b: ParaAntiguidade) => number {
  if (Number(ano) >= ANO_ORDEM_HIERARQUIA) return compararAntiguidade;
  return (a, b) => {
    const pa = classificarPatente(a.postoGrad ?? null).ordem;
    const pb = classificarPatente(b.postoGrad ?? null).ordem;
    if (pa !== pb) return pa - pb;
    return (a.nome ?? "").localeCompare(b.nome ?? "");
  };
}

export const ANO_LISTA_UNICA = 2027;

function ordenar<T extends MembroFila>(lista: T[], ano: string): T[] {
  return [...lista].sort(compararNoPlano(ano));
}

export function montarFila(
  equipes: EquipeFila[],
  membros: MembroFila[],
  avulsas: AvulsaFila[],
  ano = "",
  equipesLp: EquipeLpFila[] = [],
  membrosLp: MembroLpFila[] = [],
): Fila {
  const equipesOrdenadas = [...equipes].sort(
    (a, b) => Number(a.numeroEquipe) - Number(b.numeroEquipe)
  );
  const lpOrdenadas = [...equipesLp].sort((a, b) => Number(a.numeroEquipe) - Number(b.numeroEquipe));
  const listaUnica = Number(ano) >= ANO_LISTA_UNICA;

  // Os blocos da fila, na ordem em que recebem numero.
  type Bloco = { lp: boolean; numeroEquipe: string; inicio: Date | null };
  const blocos: Bloco[] = equipesOrdenadas.map((e) => ({ lp: false, numeroEquipe: e.numeroEquipe, inicio: paraData(e.periodo1Inicio) }));
  if (listaUnica) {
    blocos.push(...lpOrdenadas.map((e) => ({ lp: true, numeroEquipe: e.numeroEquipe, inicio: paraData(e.periodoInicio) })));
    const quando = (b: Bloco) => b.inicio?.getTime() ?? Number.MAX_SAFE_INTEGER;
    blocos.sort((a, b) => quando(a) - quando(b)); // empate mantem a ordem acima: ferias antes
  }

  // Cada avulsa cai no "balde" da ultima equipe que ja tinha comecado
  // na data de ancora. Avulsa anterior a 1a equipe cai no balde -1 e abre a
  // numeracao do ano.
  const baldes = new Map<number, AvulsaFila[]>();
  const ordenadas = [...avulsas].sort(
    (a, b) => a.ancora.localeCompare(b.ancora) || a.id.localeCompare(b.id)
  );
  for (const a of ordenadas) {
    const d = paraData(a.ancora);
    let idx = -1;
    if (d) {
      for (let i = 0; i < blocos.length; i++) {
        const ini = blocos[i].inicio;
        if (ini && ini <= d) idx = i;
      }
    }
    const daEquipe = a.equipe ? blocos.findIndex((b) => !b.lp && b.numeroEquipe === a.equipe) : -1;
    if (daEquipe >= 0) idx = daEquipe;
    const lista = baldes.get(idx) ?? [];
    lista.push(a);
    baldes.set(idx, lista);
  }

  const militares: Record<string, number> = {};
  const numAvulsas: Record<string, number> = {};
  const licencas: Record<string, number> = {};
  let seq = 0;
  const numerarLp = (numeroEquipe: string) => {
    for (const m of ordenar(membrosLp.filter((x) => x.numeroEquipe === numeroEquipe), ano)) licencas[m.membroId] = ++seq;
  };

  for (const a of baldes.get(-1) ?? []) numAvulsas[a.id] = ++seq;
  blocos.forEach((e, i) => {
    if (e.lp) numerarLp(e.numeroEquipe);
    else for (const m of ordenar(membros.filter((x) => x.numeroEquipe === e.numeroEquipe), ano)) {
      militares[m.idPmma] = ++seq;
    }
    for (const a of baldes.get(i) ?? []) numAvulsas[a.id] = ++seq;
  });

  // Rede de seguranca: membro cuja equipe nao existe mais na tabela de equipes
  // continua na contagem do ano, como contava antes.
  for (const m of ordenar(membros.filter((x) => militares[x.idPmma] === undefined), ano)) {
    militares[m.idPmma] = ++seq;
  }

  if (!listaUnica) for (const e of lpOrdenadas) numerarLp(e.numeroEquipe);

  return { militares, avulsas: numAvulsas, licencas };
}
