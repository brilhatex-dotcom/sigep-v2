import { NextResponse } from "next/server";
import { usuarioDisciplinar } from "@/lib/disciplinarAcesso";
import { obter } from "@/lib/disciplinarDb";
import { gerarOficio } from "@/lib/termoDocx";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function atender(req: Request) {
  const usuario = await usuarioDisciplinar();
  if (!usuario) return new Response(null, {status:403});
  const sp = new URL(req.url).searchParams;
  const id = sp.get("id") || "";
  const modelo = sp.get("modelo");
  if (!id || (modelo !== "solicitacao" && modelo !== "apresentacao"))
    return new Response(null, {status:400});
  const reg = await obter(id);
  if (reg?.tipo !== "sindicancia") return new Response(null, {status:404});
  const dados = req.method === "POST" ? await req.json().catch(() => null) : null;
  const texto = dados?.texto;
  if (req.method === "POST") {
    if (typeof texto !== "string" || !texto.trim() || texto.length > 16000 || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(texto))
      return new Response(null, {status:400});
    if (dados.acao === "word") {
      return new NextResponse(new Uint8Array(await gerarOficio(texto)), {headers:{
        "Content-Type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Cache-Control":"private, no-store"
      }});
    }
    if (dados.acao !== "salvar") return new Response(null, {status:400});
  }
  await prisma.$executeRaw`CREATE TABLE IF NOT EXISTS disciplinar_oficios (
    versao serial PRIMARY KEY, procedimento text NOT NULL REFERENCES disciplinar_procedimento(id) ON DELETE CASCADE,
    modelo text NOT NULL, texto text NOT NULL, autor text NOT NULL, salvo timestamptz NOT NULL DEFAULT now())`;
  if (req.method === "POST") {
    const autor = usuario.nome;
    await prisma.$executeRaw`INSERT INTO disciplinar_oficios (procedimento, modelo, texto, autor)
      VALUES (${id}, ${modelo}, ${texto}, ${autor})`;
  }
  const rows = await prisma.$queryRaw`SELECT versao, texto, salvo FROM disciplinar_oficios
    WHERE procedimento=${id} AND modelo=${modelo} ORDER BY versao DESC LIMIT 50`;
  return NextResponse.json(rows, {headers:{"Cache-Control":"private, no-store"}});
}

export async function GET(req: Request) { return atender(req); }
export async function POST(req: Request) { return atender(req); }
