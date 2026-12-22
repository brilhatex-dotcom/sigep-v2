import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { FolderOpen } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { meusProcedimentos } from "@/lib/autosAcesso";
import { encerrado, NOME_TIPO } from "@/lib/pecas";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";

/* "Meus procedimentos": os que têm a pessoa como encarregada ou escrivã. */
export default async function MeusProcedimentosPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if ((session.user as any).precisaTrocar) redirect("/trocar-senha");
  const lista = await meusProcedimentos(String((session.user as any).refEfetivo || ""));
  return (
    <AppShell userName={session.user.name ?? ""} perfil={(session.user as any).perfil}>
      <div className="mx-auto max-w-4xl">
        <h1 className="text-xl font-extrabold text-white">Meus procedimentos</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">As sindicâncias, IPM e IPS em que você é encarregado ou escrivão. Só você, a outra pessoa designada e o comando veem cada um.</p>
        {lista.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[.03] p-8 text-center text-sm text-[#94A3B8]">
            <FolderOpen className="mx-auto mb-2 h-8 w-8 text-[#D4AF37]" />
            Você não está designado em nenhum procedimento. Se acabou de receber um, peça à P/1 para conferir seu nome e número no cadastro dele.
          </div>
        ) : (
          <ul className="mt-5 grid gap-3">
            {lista.map((r) => (
              <li key={r.id}>
                <Link href={`/disciplinar/autos/${r.id}`} className="block rounded-2xl border border-white/10 bg-[#0F1B2D] p-4 transition hover:border-[#D4AF37]">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-white">{NOME_TIPO[r.tipo]} {r.numero || "(sem número)"}</b>
                    <span className="rounded-full bg-[#D4AF37]/15 px-2.5 py-0.5 text-xs font-semibold text-[#D4AF37]">Você é {r.papel === "escrivao" ? "o escrivão" : r.tipo === "sindicancia" ? "o sindicante" : "o encarregado"}</span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-[#CBD5E1]">{r.status}{encerrado(r.status) ? " · só leitura" : ""}</span>
                  </div>
                  {r.objeto && <p className="mt-1.5 line-clamp-2 text-sm text-[#CBD5E1]">{r.objeto}</p>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
