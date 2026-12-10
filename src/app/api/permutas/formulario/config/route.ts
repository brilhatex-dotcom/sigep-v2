import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { contagem, gerarNovaChave, lerChave } from "@/lib/permutaFormulario";

export const dynamic = "force-dynamic";

/* Tela de integração: a chave da planilha e os números da fila. Só admin.
   POST gera uma chave NOVA (a antiga deixa de valer na hora). */

async function ehAdmin(): Promise<boolean> {
  const s = await getServerSession(authOptions);
  return String((s?.user as any)?.perfil ?? "").toLowerCase() === "admin";
}

export async function GET() {
  if (!(await ehAdmin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  try {
    let chave = await lerChave();
    if (!chave) chave = await gerarNovaChave();
    return NextResponse.json({ chave, ...(await contagem()) });
  } catch (e) {
    console.error("[permuta-formulario] config", e);
    return NextResponse.json({ error: "Banco indisponível" }, { status: 503 });
  }
}

export async function POST() {
  if (!(await ehAdmin())) return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  try {
    return NextResponse.json({ chave: await gerarNovaChave() });
  } catch {
    return NextResponse.json({ error: "Falha ao gerar" }, { status: 500 });
  }
}
