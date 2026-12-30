import { prisma } from "@/lib/prisma";
import { ehData1969 } from "@/lib/datas";
import { idsInativos, semInativos } from "@/lib/inativos";

/* Quantas fichas da ativa estão com a data de ingresso em 31/12/1969. */
export async function quantasFichas1969(): Promise<number> {
  try {
    const fichas = await prisma.efetivo.findMany({
      where: { OR: [{ dataIncorp: { contains: "1969" } }, { dataIncorp: { contains: "1970" } }] },
      select: { id: true, dataIncorp: true },
    });
    const erradas = fichas.filter((f) => ehData1969(f.dataIncorp));
    return erradas.length ? semInativos(erradas, await idsInativos()).length : 0;
  } catch { return 0; }
}
