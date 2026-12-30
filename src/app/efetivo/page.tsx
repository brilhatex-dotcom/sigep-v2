import { AvisoFichas1969 } from "@/components/AvisoData1969";
import { quantasFichas1969 } from "@/lib/inclusao1969";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { exigirAdmin } from "@/lib/guard";
import AppShell from "@/components/AppShell";
import EfetivoLista from "@/components/EfetivoLista";
import LimparFuncoes from "@/components/LimparFuncoes";
import { hojeLocal, situacaoCalculada } from "@/lib/situacao";
import { afastadosHoje } from "@/lib/afastadosHoje";
import { idsInativos, semInativos } from "@/lib/inativos";
import { compararAntiguidade } from "@/lib/antiguidade";

export const dynamic = "force-dynamic";

export default async function EfetivoPage({
  searchParams,
}: {
  searchParams: { q?: string; situacao?: string };
}) {
  // >>> SEGURANCA: bloqueia policial por URL e empurra 1o acesso p/ trocar senha. <<<
  const session = await exigirAdmin();

  const hoje = hojeLocal();

  // RAPIDEZ: consultas independentes vão ao banco juntas, não em fila
  const [fichasBrutas, inativos, comFuncao, afastados, em1969] = await Promise.all([
    prisma.efetivo.findMany({
      select: {
        id: true, postoGrad: true, numeroBarra: true, dataPromocao: true, nome: true, nomeGuerra: true,
        matricula: true, situacao: true, lotacao: true, telefone: true,
        jmsDataInicio: true, jmsDataRetorno: true,
      },
    }),
    idsInativos(),
    // fichas com FUNÇÃO preenchida (o P/1 pediu o campo em branco em todas)
    prisma.efetivo.count({ where: { AND: [{ funcao: { not: null } }, { NOT: { funcao: "" } }] } }),
    // férias (plano + avulsas, menos quem adiou) e licença-prêmio de hoje
    afastadosHoje(hoje),
    quantasFichas1969(),
  ]);
  const militares = semInativos(fichasBrutas, inativos);
  const idsFerias = afastados.ferias;
  const idsLicencaPremio = afastados.licencaPremio;

  // aplica situacao calculada e remove os campos extra — em ordem de
  // HIERARQUIA (pedido do P/1: tudo no sistema por hierarquia; antes era
  // alfabética). A busca da tela continua achando pelo nome.
  const lista = [...militares]
    .sort(compararAntiguidade)
    .map((m) => ({
      id: m.id,
      postoGrad: m.postoGrad,
      nome: m.nome,
      nomeGuerra: m.nomeGuerra,
      matricula: m.matricula,
      situacao: situacaoCalculada(m, idsFerias, hoje, idsLicencaPremio),
      lotacao: m.lotacao,
      telefone: m.telefone,
    }));

  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-bold text-white">Cadastro de Efetivo</h1>
        <p className="mb-5 flex flex-wrap items-center gap-x-3 text-sm text-[#94A3B8]">
          {lista.length} militares cadastrados.
          <Link href="/efetivo/inclusao" className="text-[#D4AF37] hover:underline">Conferir datas de inclusão →</Link>
        </p>
        <AvisoFichas1969 quantos={em1969} />
        <LimparFuncoes total={comFuncao} />
        <EfetivoLista militares={lista} buscaInicial={searchParams.q ?? ""} situacaoInicial={searchParams.situacao ?? ""} />
      </div>
    </AppShell>
  );
}
