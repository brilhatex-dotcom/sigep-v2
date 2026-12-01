import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import LivroGraduadoClient from "@/components/livroGraduado/LivroGraduadoClient";
import { temAcessoLivro } from "@/lib/livroGraduadoServidor";

export const dynamic = "force-dynamic";

/* LIVRO DO GRADUADO — a parte diária do adjunto de dia (graduado da Rádio
   Patrulha da sede) ao SubCmt. Só para quem tem acesso (fase de testes). */
export default async function LivroGraduadoPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!(await temAcessoLivro(session.user as any))) redirect("/dashboard");

  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-1 text-2xl font-bold text-white">Livro do Graduado</h1>
        <p className="mb-5 text-sm text-[#94A3B8]">
          Parte diária do adjunto de dia ao SubCmt do 18º BPM — preenchida durante o serviço e encerrada na passagem.
        </p>
        <LivroGraduadoClient />
      </div>
    </AppShell>
  );
}
