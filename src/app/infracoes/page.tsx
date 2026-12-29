import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import InfracoesTransito from "@/components/InfracoesTransito";
import { ARQUIVO } from "@/lib/infracoesTransito";

export const dynamic = "force-dynamic";

/* Infrações de Trânsito: consulta das fichas oficiais do Contran, para toda a
   tropa. O arquivo vai como propriedade para o endereço ficar escrito na
   página: é por ele que o uso sem internet (public/sw.js) sabe o que baixar. */
export default async function InfracoesPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <InfracoesTransito arquivo={ARQUIVO} login={session.user.login} />
    </AppShell>
  );
}
