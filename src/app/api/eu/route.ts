import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lugarDoUsuario } from "@/lib/lugarUsuario";
import { temAcessoLivro } from "@/lib/livroGraduadoServidor";
import { temAcessoDisciplinar } from "@/lib/disciplinarAcesso";
import { meusProcedimentos } from "@/lib/autosAcesso";

export const dynamic = "force-dynamic";

/* =========================================================================
   /api/eu
   GET -> dados leves do usuario logado para o cabecalho:
          { efetivoId, temFoto }
   Usado pelo AppShell para montar o avatar (com foto) sem que cada
   pagina precise passar essas informacoes.
   ========================================================================= */

async function efetivoIdDaSessao(session: any): Promise<string | null> {
  const u = session?.user || {};
  if (u.refEfetivo) return String(u.refEfetivo);
  const chaves = [u.id, u.login, u.email, u.name].filter(Boolean).map(String);
  for (const k of chaves) {
    const usr = await prisma.usuario.findFirst({
      where: { OR: [{ id: k }, { login: k }, { email: k }] },
      select: { refEfetivo: true },
    });
    if (usr?.refEfetivo) return String(usr.refEfetivo);
  }
  return null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ efetivoId: null, temFoto: false });

  try {
    const efetivoId = await efetivoIdDaSessao(session);
    if (!efetivoId) return NextResponse.json({ efetivoId: null, temFoto: false });

    const ficha = await prisma.efetivo.findUnique({
      where: { id: efetivoId },
      select: { fotoURL: true, postoGrad: true, nome: true, nomeGuerra: true },
    });
    const temFoto = !!(ficha?.fotoURL && (ficha.fotoURL.startsWith("config:") || ficha.fotoURL.startsWith("data:") || ficha.fotoURL.startsWith("fotos/")));

    /* Versão da foto (md5 curto): vai no endereço do avatar, e com ela o
       navegador guarda a imagem em vez de baixá-la do banco a cada tela. A
       conta é feita no próprio Postgres — a foto não sai de lá para isso. */
    let fotoH: string | null = null;
    if (temFoto && ficha?.fotoURL) {
      try {
        if (ficha.fotoURL.startsWith("config:")) {
          const r = await prisma.$queryRaw<{ h: string | null }[]>`
            SELECT LEFT(md5(COALESCE("Valor", '')), 10) AS h FROM config WHERE "Chave" = ${ficha.fotoURL.slice("config:".length)}`;
          fotoH = r[0]?.h ?? null;
        } else {
          fotoH = crypto.createHash("md5").update(ficha.fotoURL).digest("hex").slice(0, 10);
        }
      } catch { /* sem versão: a foto vem com o cache curto de antes */ }
    }

    // monta "Posto Nome de guerra" (ex: "Major Frans"); nome de guerra capitalizado
    let nomeExibicao = "";
    if (ficha) {
      const posto = (ficha.postoGrad || "").trim();
      const guerra = (ficha.nomeGuerra || ficha.nome || "").trim();
      const cap = guerra
        ? guerra.toLowerCase().split(/\s+/).map((p: string) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : "")).join(" ")
        : "";
      nomeExibicao = [posto, cap].filter(Boolean).join(" ").trim();
    }

    // Lugar do usuário (Cmt/Sargenteante de CIA/DPM/Pelotão) — para o AppShell
    // mostrar as abas restritas à própria lotação.
    let lugar: { noId: string; rotulo: string } | null = null;
    try {
      const lu = await lugarDoUsuario(efetivoId);
      if (lu) lugar = { noId: lu.noId, rotulo: lu.no.rotulo };
    } catch {}

    // Livro do Graduado: a aba só aparece para quem tem acesso
    let livroGraduado = false;
    try { livroGraduado = await temAcessoLivro(session.user as any); } catch {}

    // Disciplinar: só os encargos de comando e do P/1 (lib/disciplinarAcesso)
    let disciplinar = false;
    try { disciplinar = await temAcessoDisciplinar(session.user as any); } catch {}

    // Encarregado ou escrivão de algum procedimento: vê a aba "Meus procedimentos"
    let meusAutos = false;
    try { meusAutos = (await meusProcedimentos(efetivoId)).length > 0; } catch {}

    return NextResponse.json({ efetivoId, temFoto, fotoH, nomeExibicao, lugar, livroGraduado, disciplinar, meusAutos });
  } catch (err) {
    console.error("[GET /api/eu]", err);
    return NextResponse.json({ efetivoId: null, temFoto: false });
  }
}
