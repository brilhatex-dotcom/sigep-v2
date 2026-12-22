import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { acessoAutos } from "@/lib/autosAcesso";
import AppShell from "@/components/AppShell";
import AutosClient from "../AutosClient";

export const dynamic = "force-dynamic";

/* Os autos de um procedimento: o comando e, só no deles, o encarregado e o escrivão. */
export default async function AutosPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if ((session.user as any).precisaTrocar) redirect("/trocar-senha");
  if (!(await acessoAutos(params.id))) redirect("/disciplinar/autos");
  return (
    <AppShell userName={session.user.name ?? ""} perfil={(session.user as any).perfil}>
      <AutosClient id={params.id} />
    </AppShell>
  );
}
