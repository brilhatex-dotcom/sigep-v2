import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { importarControleDocx, mapaDoAno, participacoes } from "@/lib/disciplinarControle";

export const dynamic = "force-dynamic";

/* CONTROLE DE PROCEDIMENTOS — só admin.
   GET ?ano=2026&tipos=ipm,sindicancia → rodízio do ano, sugestão, procedimentos do ano
   GET ?pessoa=<texto>                 → participações da pessoa
   POST (multipart, campo "arquivo")   → importa o CONTROLE antigo (.docx) */

const TIPOS = ["ipm", "sindicancia", "ips", "fatd"];

async function ehAdmin(): Promise<boolean> {
  const s = await getServerSession(authOptions);
  return String((s?.user as any)?.perfil ?? "").toLowerCase() === "admin";
}

export async function GET(req: Request) {
  if (!(await ehAdmin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  try {
    const pessoa = (sp.get("pessoa") || "").trim();
    if (pessoa) return NextResponse.json(await participacoes(pessoa));
    const ano = Number(sp.get("ano")) || new Date().getFullYear();
    const tipos = (sp.get("tipos") || "ipm,sindicancia").split(",").filter((t) => TIPOS.includes(t));
    return NextResponse.json({ ano, ...(await mapaDoAno(ano, tipos.length ? tipos : ["ipm", "sindicancia"])) });
  } catch (e) {
    console.error("[controle] GET", e);
    return NextResponse.json({ error: "Banco indisponível" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  if (!(await ehAdmin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  try {
    const fd = await req.formData();
    const f = fd.get("arquivo");
    if (!f || typeof f === "string") return NextResponse.json({ error: "Envie o arquivo .docx" }, { status: 400 });
    const buf = Buffer.from(await f.arrayBuffer());
    if (buf.subarray(0, 2).toString() !== "PK") return NextResponse.json({ error: "O arquivo precisa ser Word (.docx)" }, { status: 400 });
    return NextResponse.json(await importarControleDocx(buf));
  } catch (e) {
    console.error("[controle] POST", e);
    return NextResponse.json({ error: "Não foi possível ler o arquivo" }, { status: 500 });
  }
}
