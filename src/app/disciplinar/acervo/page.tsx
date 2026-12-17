import { exigirDisciplinar } from "@/lib/disciplinarAcesso";
import AppShell from "@/components/AppShell";
import AcervoDisciplinarClient from "@/components/AcervoDisciplinarClient";

export const dynamic = "force-dynamic";

/* ACERVO DISCIPLINAR — os arquivos de FATD, Sindicância, IPS, IPM e cartas
   precatórias, com as mesmas pastas do computador do P/1. Só quem tem acesso ao Disciplinar. */
export default async function AcervoDisciplinarPage() {
  const session = await exigirDisciplinar();
  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-bold text-white">Acervo Disciplinar</h1>
        <p className="mb-5 text-sm text-[#94A3B8]">
          Arquivos de FATD, Sindicância, IPS, IPM e cartas precatórias — com as mesmas pastas do computador. Busque por tipo e número (ex.: <b>ipm 003</b>), nome ou palavra.
        </p>
        <AcervoDisciplinarClient />
      </div>
    </AppShell>
  );
}
