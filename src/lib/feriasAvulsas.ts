import { prisma } from "@/lib/prisma";

/* Ferias em datas soltas (Config "ferias_avulsas"). Retorna o conjunto de
   ID_PMMA que estao de ferias avulsa HOJE, para somar em montarIdsEmFerias e
   refletir "Férias" na situacao (dashboard, lotacao, efetivo, organograma...). */
export async function idsFeriasAvulsasHoje(hoje: Date): Promise<Set<string>> {
  return new Set((await feriasAvulsasHoje(hoje)).map((a) => a.idPmma));
}

/* As férias avulsas em gozo HOJE, com as datas de cada uma (o painel do
   Dashboard faz a contagem regressiva de cada militar pelo seu período). */
export type AvulsaHoje = { id: string; idPmma: string; inicio: string; fim: string };
export async function feriasAvulsasHoje(hoje: Date): Promise<AvulsaHoje[]> {
  const saida: AvulsaHoje[] = [];
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  try {
    const row = await prisma.config.findUnique({ where: { chave: "ferias_avulsas" } });
    const lista = row?.valor ? JSON.parse(row.valor) : [];
    if (!Array.isArray(lista)) return saida;
    for (const a of lista) {
      const ini = String(a?.inicio || ""), fim = String(a?.fim || ""), id = String(a?.idPmma || "");
      if (id && ini && fim && ini <= hojeISO && hojeISO <= fim) {
        saida.push({ id: String(a?.id || `${id}:${ini}`), idPmma: id, inicio: ini, fim });
      }
    }
  } catch { /* ignora */ }
  return saida;
}
