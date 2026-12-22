import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { compactar, gerarBackup, nomeDoBackup, totalDoBackup, ultimoEnvio } from "@/lib/backup";
import { registrar } from "@/lib/auditoria";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/backup -> baixa um backup completo (.json.gz) do sistema.
   GET /api/backup?ultimo=1 -> { ultimo } o último envio automático por e-mail.
   Somente admin. É a cópia EXTERNA: o admin salva no e-mail/Drive/pen-drive. */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const perfil = ((session?.user as any)?.perfil || "").toLowerCase();
  if (!session?.user || (perfil !== "admin" && perfil !== "gestor")) {
    return NextResponse.json({ error: "Apenas o admin" }, { status: 403 });
  }
  if (new URL(req.url).searchParams.get("ultimo")) return NextResponse.json({ ultimo: await ultimoEnvio() });
  try {
    const dump = await gerarBackup();
    try {
      await registrar({
        acao: "backup_baixado",
        alvo: "sistema",
        detalhe: `Backup manual (${totalDoBackup(dump)} registros)`,
      });
    } catch {}
    /* Em pedaços: a Vercel recusa resposta de uma vez só acima de 4,5 MB, e um
       backup cresce sem avisar. */
    const arquivo = compactar(dump);
    const PEDACO = 256 * 1024;
    let pos = 0;
    const corpo = new ReadableStream<Uint8Array>({
      pull(c) {
        if (pos >= arquivo.length) return c.close();
        c.enqueue(new Uint8Array(arquivo.subarray(pos, pos + PEDACO)));
        pos += PEDACO;
      },
    });
    return new NextResponse(corpo, {
      status: 200,
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${nomeDoBackup(dump)}"`,
        "X-Backup-Tabelas": String(Object.keys(dump.contagem).length),
        "X-Backup-Registros": String(totalDoBackup(dump)),
        "X-Backup-Falhas": String(dump.erros.length),
      },
    });
  } catch (err) {
    console.error("[GET /api/backup]", err);
    return NextResponse.json({ error: "Falha ao gerar backup" }, { status: 500 });
  }
}
