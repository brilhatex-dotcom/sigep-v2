import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import AppShell from "@/components/AppShell";
import RequerimentosClient from "@/components/RequerimentosClient";
import { itensPremiacao } from "@/lib/premiacaoItens";
import { ehTerco } from "@/lib/tercoFerias";
import { estadosDosEnvios } from "@/lib/tercoFeriasDb";
import PremiacaoEsperando from "@/components/PremiacaoEsperando";

export const dynamic = "force-dynamic";

export default async function RequerimentosPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const ehAdmin = (session.user.perfil ?? "").toLowerCase() === "admin";
  const meuEfetivo = (session.user as any).refEfetivo as string | null;

  // admin ve todos os enviados; policial ve so os seus
  const where = ehAdmin ? {} : { efetivoId: meuEfetivo ?? "__sem__" };
  // RAPIDEZ: requerimentos e premiação pecuniária vão ao banco juntos
  const [lista, pecunia] = await Promise.all([
    prisma.requerimento.findMany({
      where,
      orderBy: { criadoEm: "desc" },
      select: {
        id: true, modalidade: true, modalidadeOutros: true, modelo: true,
        status: true, criadoEm: true, efetivoId: true,
        nomeCompleto: true, postoGrad: true,
      },
    }),
    itensPremiacao(String((session.user as any).login || ""), meuEfetivo ?? "", ehAdmin),
  ]);

  // nomes dos requerentes (para o admin ver de quem e)
  const ids = Array.from(new Set(lista.map((r) => r.efetivoId)));
  const fichas = ids.length
    ? await prisma.efetivo.findMany({
        where: { id: { in: ids } },
        select: { id: true, postoGrad: true, nome: true, nomeGuerra: true },
      })
    : [];
  const mapaNome = new Map(
    fichas.map((f) => [
      f.id,
      [f.postoGrad || "", (f.nomeGuerra || f.nome || "")].filter(Boolean).join(" ").trim(),
    ])
  );

  /* 1/3 de férias: onde estão os documentos. Rascunho sem nenhum documento
     também conta como "falta enviar"; os antigos, entregues por fora, ficam
     com o selo de sempre. */
  const estados = await estadosDosEnvios(lista.filter((r) => ehTerco(r.modalidade)).map((r) => r.id)).catch(() => new Map<string, string>());
  const etapaDe = (r: { id: string; modalidade: string; status: string }) =>
    !ehTerco(r.modalidade) || r.status === "deferido" || r.status === "indeferido" ? undefined
      : estados.has(r.id) ? `terco_${estados.get(r.id)}` : r.status === "rascunho" ? "terco_montando" : undefined;
  const andando = lista.find((r) => r.efetivoId === meuEfetivo && etapaDe(r) && etapaDe(r) !== "terco_no_sei");
  const meuTerco = andando ? { id: andando.id, etapa: etapaDe(andando)! } : null;

  const comuns = lista.map((r) => ({
    etapa: etapaDe(r),
    id: r.id,
    modalidade: r.modalidade === "OUTROS" && r.modalidadeOutros ? r.modalidadeOutros : r.modalidade,
    modelo: r.modelo,
    status: r.status,
    criadoEm: r.criadoEm.toISOString(),
    requerente: mapaNome.get(r.efetivoId) || r.nomeCompleto || r.efetivoId,
  }));

  /* A premiação pecuniária entra NA MESMA LISTA, e não num bloco à parte em
     cima da tela: ela também tem data, e quem procura um requerimento procura
     pelo mês. A própria lista agrupa, recolhe e filtra — não precisa de uma
     segunda tela para crescer junto. */
  const itens = [...comuns, ...pecunia];

  /* Uma linha no alto com o que espera por VOCÊ — só a contagem, porque o selo
     da linha não ajuda se ela estiver num mês recolhido. Com um só, leva
     direto ao documento; com vários, à tela deles. */
  const meus = pecunia.filter((p) => p.status === "pecunia_falta_voce");

  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-5xl">
        <PremiacaoEsperando
          quantos={meus.length}
          href={meus.length === 1 ? meus[0].href : "/requerimentos/premiacao"}
        />
        <RequerimentosClient itens={itens} ehAdmin={ehAdmin} temFicha={!!meuEfetivo} meuTerco={meuTerco} />
      </div>
    </AppShell>
  );
}
