import { prisma } from "@/lib/prisma";
import type { Mud, Reg, TipoLote } from "@/lib/mapaHistorico";

/* =========================================================================
   HISTÓRICO DO MAPA MENSAL — guarda só os lugares que mudaram, por 30 dias.
   Entra junto com a gravação da escala (não é outra ida ao servidor) e só é
   lido quando alguém clica em Desfazer / Voltar no tempo.
   O id é o relógio do banco (e não um contador), para o backup repor a tabela
   sem precisar acertar sequência nenhuma.
   ========================================================================= */

export const DIAS_HISTORICO = 30;
const TIPOS = new Set<string>(["edicao", "desfazer", "refazer", "voltar"]);

let pronto: Promise<void> | null = null;
function garantir(): Promise<void> {
  if (!pronto) {
    pronto = (async () => {
      const r: any[] = await prisma.$queryRawUnsafe(`SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'mapa_historico'`);
      if (r.length) return;
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS mapa_historico (
        id BIGINT PRIMARY KEY DEFAULT (extract(epoch FROM clock_timestamp()) * 1000000)::bigint,
        escopo TEXT NOT NULL DEFAULT '',
        lote TEXT NOT NULL,
        tipo TEXT NOT NULL DEFAULT 'edicao',
        ref TEXT NOT NULL DEFAULT '',
        quando TIMESTAMPTZ NOT NULL DEFAULT now(),
        quem TEXT NOT NULL DEFAULT '',
        muds TEXT NOT NULL
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS mapa_historico_quando ON mapa_historico (escopo, quando)`);
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

/* Falhar aqui nunca derruba a gravação da escala, que já aconteceu. */
export async function guardarHistorico(escopo: string | null, h: any, quem: string): Promise<void> {
  try {
    if (!h || !Array.isArray(h.muds) || !h.muds.length || !TIPOS.has(h.tipo) || typeof h.lote !== "string" || !h.lote) return;
    const muds = JSON.stringify(h.muds);
    if (muds.length > 1_000_000) return;
    await garantir();
    await prisma.$executeRaw`INSERT INTO mapa_historico (escopo, lote, tipo, ref, quem, muds)
      VALUES (${escopo ?? ""}, ${h.lote.slice(0, 40)}, ${h.tipo}, ${String(h.ref ?? "").slice(0, 40)}, ${quem.slice(0, 120)}, ${muds})`;
    await prisma.$executeRaw`DELETE FROM mapa_historico WHERE quando < now() - ${DIAS_HISTORICO} * interval '1 day'`;
  } catch (e) { console.error("[mapa_historico]", e); }
}

export async function lerHistorico(escopo: string | null): Promise<Reg[]> {
  await garantir();
  const r = await prisma.$queryRaw<{ id: bigint; lote: string; tipo: string; ref: string; quando: Date; quem: string; muds: string }[]>`
    SELECT id, lote, tipo, ref, quando, quem, muds FROM mapa_historico
     WHERE escopo = ${escopo ?? ""} AND quando >= now() - ${DIAS_HISTORICO} * interval '1 day'
     ORDER BY id DESC LIMIT 500`;
  return r.reverse().map((x) => ({
    id: Number(x.id), lote: x.lote, tipo: x.tipo as TipoLote, ref: x.ref,
    quando: new Date(x.quando).toISOString(), quem: x.quem, muds: JSON.parse(x.muds) as Mud[],
  }));
}
