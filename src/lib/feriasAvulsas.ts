import { prisma } from "@/lib/prisma";
import { periodosDaAvulsa } from "@/lib/feriasAtrasadas";

/* Ferias em datas soltas (Config "ferias_avulsas"). */

/* As férias avulsas em gozo HOJE, com as datas de cada uma (o painel do
   Dashboard faz a contagem regressiva de cada militar pelo seu período). */
export type AvulsaHoje = { id: string; idPmma: string; inicio: string; fim: string; atrasada: boolean };
export async function feriasAvulsasHoje(hoje: Date): Promise<AvulsaHoje[]> {
  const saida: AvulsaHoje[] = [];
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  try {
    const row = await prisma.config.findUnique({ where: { chave: "ferias_avulsas" } });
    const lista = row?.valor ? JSON.parse(row.valor) : [];
    if (!Array.isArray(lista)) return saida;
    for (const a of lista) {
      const id = String(a?.idPmma || "");
      for (const { inicio: ini, fim } of periodosDaAvulsa(a)) {
        if (!id || ini > hojeISO || hojeISO > fim) continue;
        saida.push({ id: String(a?.id || `${id}:${ini}`), idPmma: id, inicio: ini, fim, atrasada: !!a?.atrasada });
      }
    }
  } catch { /* ignora */ }
  return saida;
}
