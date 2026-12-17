import { exigirAdmin } from "@/lib/guard";
import AppShell from "@/components/AppShell";
import ControleProcedimentosClient from "@/components/ControleProcedimentosClient";

export const dynamic = "force-dynamic";

/* CONTROLE DE PROCEDIMENTOS — rodízio dos encarregados, procedimentos do ano
   e participações de cada pessoa. Só admin. */
export default async function ControleProcedimentosPage() {
  const session = await exigirAdmin();
  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-bold text-white">Controle de Procedimentos</h1>
        <p className="mb-5 text-sm text-[#94A3B8]">
          Rodízio dos encarregados de IPM e Sindicância, os procedimentos de cada ano e tudo em que uma pessoa participou.
        </p>
        <ControleProcedimentosClient />
      </div>
    </AppShell>
  );
}
