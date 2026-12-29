import { prisma } from "@/lib/prisma";
import { inicioContinuo, lerRegistro, lerAnteriores, temRegistro, type RegistroReducao, type ReducaoAnterior } from "@/lib/reducaoJornada";

/** Hoje no horário do Maranhão, AAAA-MM-DD. */
export const hojeISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());

export type ReducaoJornada = RegistroReducao & {
  idPmma: string; percentual: number; motivo: string; anteriores: ReducaoAnterior[];
  desde: string;    // início contando a renovação emendada
  ativa: boolean;   // false = encerrada, só o histórico
};

/* Quem tem teto na escala entra mesmo sem processo: são os que já estavam
   cadastrados no Mapa e ainda precisam do número e da validade. Quem só tem
   dia da semana ou giro (ex.: estudante) não é redução de jornada. */
export async function lerReducoesJornada(): Promise<ReducaoJornada[]> {
  try {
    const row = await prisma.config.findUnique({ where: { chave: "reducao_judicial" } });
    const a = row?.valor ? JSON.parse(row.valor) : [];
    if (!Array.isArray(a)) return [];
    return a.filter((x) => x?.idPmma).map((x) => {
      const reg = lerRegistro(x), percentual = Number(x.percentual) || 0, anteriores = lerAnteriores(x.anteriores);
      return { ...reg, idPmma: String(x.idPmma), percentual, motivo: String(x.motivo || ""), anteriores, desde: inicioContinuo({ ...reg, anteriores }), ativa: percentual > 0 || temRegistro(reg) };
    }).filter((r) => r.ativa || r.anteriores.length > 0);
  } catch (e) {
    console.error("[reducaoJornada] ler", e);
    return [];
  }
}
