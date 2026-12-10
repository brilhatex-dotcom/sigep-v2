import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import IntegracaoPlanilhaPermutas from "@/components/IntegracaoPlanilhaPermutas";

export const dynamic = "force-dynamic";

/* Integração com a planilha "Solicitação de Permuta - 18ºBPM" (Google). Só admin. */
export default async function PlanilhaPermutasPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if ((session.user.perfil ?? "").toLowerCase() !== "admin") redirect("/permutas");

  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-1 text-2xl font-bold text-white">Permutas da planilha do Google</h1>
        <p className="mb-5 text-sm text-[#94A3B8]">
          As permutas que os policiais pedem no formulário chegam sozinhas na escala do dia, esperando a sua aprovação.
        </p>
        <IntegracaoPlanilhaPermutas />
      </div>
    </AppShell>
  );
}
