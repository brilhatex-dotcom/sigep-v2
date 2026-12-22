import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { marcarDecisaoVista } from "@/lib/permutaFormulario";

export const dynamic = "force-dynamic";

/* POST { avisos: ["pfd:<estado>:<id>:<lado>:<em>", ...] } — o policial viu no sino a
   decisão da permuta DELE: não aparece mais. Só marca pedido em que ele está. */
export async function POST(req: Request) {
  const s = await getServerSession(authOptions);
  const eu = String((s?.user as any)?.refEfetivo || "");
  if (!eu) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const b = await req.json().catch(() => null);
  const avisos: unknown[] = Array.isArray(b?.avisos) ? b.avisos.slice(0, 20) : [];
  try {
    for (const a of avisos) {
      const m = /^pfd:[a-z]+:(pf_[a-f0-9]+):(permuta|retorno):/.exec(String(a));
      if (m) await marcarDecisaoVista(m[1], m[2] as "permuta" | "retorno", eu);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[permuta-formulario] visto", e);
    return NextResponse.json({ error: "Falha ao gravar" }, { status: 500 });
  }
}
