import Link from "next/link";
import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AtivarNotificacoes from "@/components/AtivarNotificacoes";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { exigirAdmin } from "@/lib/guard";
import { parabensLimite } from "@/lib/notificacoes";
import { AVISO_PROMOCAO_LIGADO } from "@/lib/avisoPromocao";
import { periodoAtivo } from "@/lib/promocoes";
import AppShell from "@/components/AppShell";
import BarrasPosto from "@/components/BarrasPosto";
import BannerAlertas, { Alerta } from "@/components/BannerAlertas";
import FraseRotativa from "@/components/FraseRotativa";
import JmsTabela, { LinhaJms } from "@/components/JmsTabela";
import ReducaoJornadaTabela from "@/components/ReducaoJornadaTabela";
import { lerReducoesJornada } from "@/lib/reducaoJornadaDb";
import { situacaoReducao, diasParaVencer, marcoAviso } from "@/lib/reducaoJornada";
import { classificarPatente } from "@/lib/patentes";
import { equipesEmFeriasHoje, montarIdsEmFerias, situacaoCalculada, estaEmJmsHoje } from "@/lib/situacao";
import { licencaPremioHoje } from "@/lib/afastadosHoje";
import { idsFeriasAdiadas } from "@/lib/feriasAdiadas";
import { feriasAvulsasHoje } from "@/lib/feriasAvulsas";
import { montarItemFerias, ordenarItensFerias, indicadoresFerias, ItemFerias } from "@/lib/feriasPainel";
import PainelFerias from "@/components/PainelFerias";
import PainelPersonalizavel from "@/components/PainelPersonalizavel";
import { COOKIE_PAINEL, lerPainel } from "@/lib/painelPreferencias";
import { idsInativos, semInativos } from "@/lib/inativos";
import {
  hojeBR, paraData, dataBR, diffDias, idade, diasAteAniversario, tempoServico,
} from "@/lib/datas";
import {
  Users, Cake, HeartPulse, CheckCircle2, Plane, ShieldAlert, Hourglass,
} from "lucide-react";
import { compararAntiguidade } from "@/lib/antiguidade";
import { corTexto, fundo } from "@/lib/tema";

export const dynamic = "force-dynamic";

const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];

function isoDe(valor: string | null): string {
  const d = paraData(valor);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

export default async function DashboardPage() {
  /* O login de todos cai aqui. O policial que está no Limite Quantitativo e
     ainda não mandou as certidões ao P/1 entra direto na tela delas (pedido
     do P/1: simplificar ao máximo o envio); os demais policiais seguem para
     a ficha, pelo exigirAdmin. */
  const s = await getServerSession(authOptions);
  const u = s?.user as any;
  if (AVISO_PROMOCAO_LIGADO && u?.refEfetivo && !u.precisaTrocar && String(u.perfil ?? "").toLowerCase() !== "admin") {
    const vaiParaCertidoes = await (async () => {
      try { return !!(await periodoAtivo()) && !!(await parabensLimite({ refEfetivo: u.refEfetivo })); }
      catch { return false; }
    })();
    if (vaiParaCertidoes) redirect("/promocoes/minhas-certidoes");
  }

  const session = await exigirAdmin();

  const hoje = hojeBR();
  const mesAtual = hoje.getMonth();

  /* Só os campos que o painel usa. Antes vinha a ficha COMPLETA de todo o
     efetivo (51 colunas: endereço, filiação, banco...) — perto de 1 MB do
     Neon a cada visita a esta tela, que é a primeira do admin. */
  /* RAPIDEZ: as consultas que não dependem uma da outra vão ao banco JUNTAS
     (antes eram ~10 idas em fila, cada uma esperando a anterior). */
  const anoStr = String(hoje.getFullYear());
  const [fichasBrutas, inativos, equipes, avulsasHoje, idsAdiados, idsLicencaPremio, dispensados, avisos, reducoes] = await Promise.all([
    prisma.efetivo.findMany({
      select: {
        id: true, postoGrad: true, numeroBarra: true, dataPromocao: true, nome: true, nomeGuerra: true, sexo: true, situacao: true,
        dataNasc: true, jmsDataInicio: true, jmsDataRetorno: true, jmsMotivo: true,
      },
    }),
    idsInativos(),
    /* Férias de hoje (para a situação calculada e o painel por equipe): as
       equipes do ano e só os membros das equipes em gozo hoje. */
    prisma.equipeFerias.findMany({ where: { anoGozo: anoStr } }),
    feriasAvulsasHoje(hoje),    // férias em datas soltas (com as datas de cada uma)
    idsFeriasAdiadas(),         // quem adiou não sai de férias
    licencaPremioHoje(hoje),
    prisma.alertaDispensado.findMany({ select:{ chave:true } }),
    prisma.aviso.findMany({ orderBy:{ criadoEm:"desc" } }),
    lerReducoesJornada(),       // portaria/processo SEI, com validade
  ]);
  const militares = semInativos(fichasBrutas, inativos);
  // quem adiou não sai pela avulsa; pelas ATRASADAS sai (são as que ele adiou)
  const idsAvulsaHoje = new Set(avulsasHoje.filter((a) => a.atrasada || !idsAdiados.has(a.idPmma)).map((a) => a.idPmma));
  const total = militares.length;

  const emGozoHoje = Array.from(equipesEmFeriasHoje(equipes, hoje));
  const membros = emGozoHoje.length
    ? await prisma.membroFerias.findMany({
        where: { anoGozo: anoStr, numeroEquipe: { in: emGozoHoje } },
        select: { idPmma: true, numeroEquipe: true, anoGozo: true },
      })
    : [];

  /* Quem está em JMS hoje NÃO entra de férias: mesmo chegando o período da
     equipe, primeiro sai do JMS e volta a PRONTO — só então goza as férias,
     que ficam a gozar até lá. Tirar esse pessoal aqui, de uma vez, faz o
     cartão "Em férias", o gráfico de situação e o painel nominal contarem
     todos a mesma coisa. */
  const idsJmsHoje = new Set(militares.filter((m) => estaEmJmsHoje(m, hoje)).map((m) => m.id));

  const idsFerias = montarIdsEmFerias(equipes, membros, hoje, idsAdiados);
  // As avulsas também respeitam o adiamento — antes entravam direto e podiam
  // devolver às férias quem o P/1 tinha acabado de adiar.
  for (const id of idsAvulsaHoje) idsFerias.add(id);
  // guarda quem o PLANO manda de férias hoje antes de tirar os de JMS: é essa
  // diferença que vira o aviso de "férias a gozar"
  const idsFeriasPlanoHoje = new Set(idsFerias);
  for (const id of idsJmsHoje) idsFerias.delete(id);

  // licenca-premio de hoje: já veio junto com as demais consultas (lá em cima)

  // ---- situacao + baldes (usando situacao CALCULADA) ----
  const porSituacao = new Map<string, number>();
  let prontos = 0, licencas = 0, jmsCount = 0, reservaCount = 0, feriasCount = 0;
  militares.forEach((m) => {
    const s = situacaoCalculada(m, idsFerias, hoje, idsLicencaPremio);
    porSituacao.set(s, (porSituacao.get(s) ?? 0) + 1);
    const low = s.toLowerCase();
    if (low.includes("pronto")) prontos++;
    else if (low.includes("jms")) jmsCount++;
    else if (low.includes("reserva")) reservaCount++;
    else if (low.includes("féria") || low.includes("feria")) feriasCount++;
    else if (low.includes("licen") || low.includes("lp") || low.includes("ltip")) licencas++;
  });
  const situacoes = Array.from(porSituacao.entries())
    .map(([rotulo, valor]) => ({ rotulo, valor, pct: Math.round((valor/total)*100) }))
    .sort((a,b)=>b.valor-a.valor);

  // ---- por posto ----
  const porPosto = new Map<string, number>();
  militares.forEach((m)=>{ const p=(m.postoGrad??"").trim()||"(s/ posto)"; porPosto.set(p,(porPosto.get(p)??0)+1); });
  const postos = Array.from(porPosto.entries())
    .map(([rotulo,valor])=>({rotulo,valor}))
    .sort((a,b)=>classificarPatente(a.rotulo).ordem - classificarPatente(b.rotulo).ordem);

  // ---- por sexo ----
  let masc=0, fem=0;
  militares.forEach((m)=>{ const s=(m.sexo??"").trim().toUpperCase(); if(s.startsWith("M"))masc++; else if(s.startsWith("F"))fem++; });

  /* ---- JMS (tabela + alertas) ----
     Antes a data de RETORNO nunca era conferida aqui: havia um
     `semRetornoPassado = true` fixo, que só tinha o nome da verificação. Na
     prática, quem um dia teve início de JMS ficava no painel para sempre,
     mesmo depois de voltar. Agora usa a mesma regra do contador
     (estaEmJmsHoje), então painel e cartão falam do mesmo conjunto. */
  const emJms = militares.filter((m)=> estaEmJmsHoje(m, hoje));

  const linhasJms: LinhaJms[] = emJms.map((m)=>{
    const ini=paraData(m.jmsDataInicio);
    const ret=paraData(m.jmsDataRetorno);
    const dias= ini? Math.max(0,diffDias(ini,hoje)) : 0;
    let urgencia: LinhaJms["urgencia"]="sem";
    if(ret){ const d=diffDias(hoje,ret); urgencia = d<0?"vencida": d<=7?"proxima":"normal"; }
    return {
      id:m.id, nome:m.nomeGuerra||m.nome||"—", postoGrad:m.postoGrad||"—",
      inicioBR:dataBR(m.jmsDataInicio), inicioISO:isoDe(m.jmsDataInicio),
      retornoBR:dataBR(m.jmsDataRetorno), retornoISO:isoDe(m.jmsDataRetorno),
      dias, motivo:(m.jmsMotivo&&m.jmsMotivo.trim())?m.jmsMotivo:"—", urgencia,
    };
  });

  // ---- alertas dinamicos (JMS a vencer) + avisos manuais ----
  const setDisp = new Set(dispensados.map((d)=>d.chave));

  const alertasJms: Alerta[] = linhasJms
    .filter((l)=> l.urgencia==="vencida"||l.urgencia==="proxima")
    .map((l)=>({
      chave:`jms:${l.id}:${l.retornoISO}`,
      tipo:"jms_vencendo" as const,
      nivel:(l.urgencia==="vencida"?"critico":"atencao") as "critico"|"atencao",
      texto: l.urgencia==="vencida"
        ? `Reavaliação de JMS vencida: ${l.postoGrad} ${l.nome} (retorno ${l.retornoBR}).`
        : `JMS a vencer: ${l.postoGrad} ${l.nome} retorna em ${l.retornoBR}.`,
    }))
    .filter((a)=> !setDisp.has(a.chave));

  // avisos manuais ativos (validade futura ou sem validade)
  const hojeISO=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,"0")}-${String(hoje.getDate()).padStart(2,"0")}`;
  const alertasAvisos: Alerta[] = avisos
    .filter((a)=> !a.validade || a.validade >= hojeISO)
    .map((a)=>({
      chave:`aviso:${a.id}`,
      tipo:"ferias_vencidas" as const, // o tipo so serve para o "dispensar"; o nivel define a cor
      /* Os tres niveis do aviso manual chegam inteiros ao banner. Antes o
         "info" era rebaixado para "atencao" e todo aviso informativo saia
         amarelo, como se fosse cobranca. */
      nivel:(a.cor==="critico"?"critico":a.cor==="atencao"?"atencao":"info") as "critico"|"atencao"|"info",
      texto:a.texto,
    }));

  /* Militar em JMS bem no período de férias da equipe dele. O sistema já não
     o conta como de férias — mas as férias ficam A GOZAR, e isso só entra no
     relatório de férias vencidas se o P/1 marcar "Adiar" no plano. Sem este
     aviso, o período passava batido e o militar perdia o registro. */
  const alertasJmsFerias: Alerta[] = militares
    .filter((m)=> idsJmsHoje.has(m.id))
    .filter((m)=> idsFeriasPlanoHoje.has(m.id) && !idsAdiados.has(m.id))
    .map((m)=>{
      const nome=[m.postoGrad, m.nomeGuerra||m.nome].filter(Boolean).join(" ").trim()||m.id;
      return {
        chave:`jms_ferias:${m.id}:${hojeISO.slice(0,7)}`,
        tipo:"ferias_vencidas" as const,
        nivel:"atencao" as const,
        texto:`${nome} está em JMS durante o período de férias da equipe dele. Não entra de férias agora — marque "Adiar" no Plano de Férias para as férias ficarem registradas a gozar.`,
      };
    })
    .filter((a)=> !setDisp.has(a.chave));

  /* ---- Redução de jornada (processo SEI com validade) ----
     Quem já saiu da unidade não aparece; o registro fica guardado. */
  const fichaDe = new Map(militares.map((m)=>[m.id, m]));
  const linhasReducao = reducoes.filter((r)=> fichaDe.has(r.idPmma)).map((r)=>{
    const m=fichaDe.get(r.idPmma)!;
    return { ...r, nome:m.nomeGuerra||m.nome||"—", postoGrad:m.postoGrad||"—", situacao:situacaoReducao({ inicio:r.desde, validade:r.validade }, hojeISO), dias: r.validade ? diasParaVencer(r.validade, hojeISO) : null };
  });
  const alertasReducao: Alerta[] = linhasReducao
    .filter((l)=> l.ativa && (l.situacao==="vencida"||l.situacao==="vencendo"))
    .map((l)=>{
      const d=l.dias??0, quem=`${l.postoGrad} ${l.nome}`, ate=dataBR(l.validade);
      return {
        chave:`reducao:${l.idPmma}:${l.validade}:${marcoAviso(d)}`,
        tipo:"reducao_jornada" as const,
        nivel:(d<0?"critico":"atencao") as "critico"|"atencao",
        texto: d<0
          ? `Redução de jornada vencida: ${quem} (validade ${ate}). Renove ou encerre no quadro abaixo${l.percentual?"; na escala ele já conta como jornada normal":""}.`
          : `Redução de jornada a vencer: ${quem} ${d===0?"vence hoje":d===1?"vence amanhã":`vence em ${d} dias`} (${ate}).`,
      };
    })
    .filter((a)=> !setDisp.has(a.chave));

  const alertas=[...alertasJms, ...alertasReducao, ...alertasJmsFerias, ...alertasAvisos];

  // ---- aniversariantes do mes ----
  const aniversariantes = militares
    .map((m)=>({ m, nasc:paraData(m.dataNasc) }))
    /* só de HOJE até o fim do mês: quem já fez aniversário sai da lista */
    .filter((x)=> x.nasc && x.nasc.getMonth()===mesAtual && x.nasc.getDate()>=hoje.getDate())
    .map((x)=>({
      ...x.m,
      dia:x.nasc!.getDate(),
      idadeCompleta: idade(x.nasc!,hoje)+ (diasAteAniversario(x.nasc!,hoje)===0?0:1),
      faltam: diasAteAniversario(x.nasc!,hoje),
    }))
    .sort((a,b)=> a.dia-b.dia);

  // ---- ferias hoje: AGRUPADO POR EQUIPE (do plano do ano corrente) ----
  // (equipes e membros já lidos lá em cima: o painel só mostra as equipes em
  // gozo hoje, e são exatamente os membros delas que vieram)
  const fichasMap=new Map(militares.map((m)=>[m.id,m]));

  // monta a LISTA NOMINAL de cada equipe — quem adiou as férias fica de fora (segue no serviço).
  const nomesPorEquipe=new Map<string,string[]>();
  const fichasPorEquipe=new Map<string,(typeof militares)[number][]>();
  membros.forEach((mb)=>{
    if(idsAdiados.has(mb.idPmma)) return;
    if(idsJmsHoje.has(mb.idPmma)) return;      // em JMS: não está de férias
    if(!fichasMap.has(mb.idPmma)) return;      // já saiu da unidade: não conta
    const f=fichasMap.get(mb.idPmma);
    const nome=[f?.postoGrad, f?.nomeGuerra || f?.nome].filter(Boolean).join(" ").trim();
    if(nome && f){ const arr=fichasPorEquipe.get(mb.numeroEquipe)??[]; arr.push(f); fichasPorEquipe.set(mb.numeroEquipe,arr); }
  });
  // a lista nominal de cada equipe em ordem de HIERARQUIA (antes, alfabética)
  fichasPorEquipe.forEach((arr,eq)=>nomesPorEquipe.set(eq,[...arr].sort(compararAntiguidade)
    .map((f)=>[f.postoGrad, f.nomeGuerra || f.nome].filter(Boolean).join(" ").trim())));

  /* Cartões do painel de férias: um por equipe do plano em gozo hoje e um por
     militar em férias avulsas (cada um com o seu período). Datas só lidas. */
  const idsPorEquipe=new Map<string,string[]>();
  fichasPorEquipe.forEach((arr,eq)=>idsPorEquipe.set(eq,arr.map((f)=>f.id)));
  const itensFerias:ItemFerias[]=[];
  equipes.forEach((e)=>{
    const periodos=[
      { n:1, iRaw:e.periodo1Inicio, fRaw:e.periodo1Fim, aRaw:e.periodo1Apres },
      { n:2, iRaw:e.periodo2Inicio, fRaw:e.periodo2Fim, aRaw:e.periodo2Apres },
    ];
    for(const p of periodos){
      const i=paraData(p.iRaw), f=paraData(p.fRaw);
      if(i&&f&&i<=hoje&&hoje<=f){
        const nomes=nomesPorEquipe.get(e.numeroEquipe) ?? [];
        itensFerias.push(montarItemFerias({
          chave:`eq:${e.numeroEquipe}:${p.n}`,
          tipo:"equipe",
          titulo:`Equipe ${e.numeroEquipe}`,
          modalidade:`Plano de férias · ${p.n}º período`,
          inicio:p.iRaw, fim:p.fRaw, apresentacao:p.aRaw, hoje,
          ids: idsPorEquipe.get(e.numeroEquipe) ?? [],
          nomes,
        }));
      }
    }
  });
  /* férias avulsas: mesma regra do contador "Em férias" — quem adiou ou está
     em JMS não está de férias, e quem já saiu da unidade não conta */
  for(const a of avulsasHoje){
    if(!idsAvulsaHoje.has(a.idPmma) || idsJmsHoje.has(a.idPmma)) continue;
    const f=fichasMap.get(a.idPmma);
    if(!f) continue;
    itensFerias.push(montarItemFerias({
      chave:`av:${a.id}`,
      tipo:"avulsa",
      titulo:[f.postoGrad, f.nomeGuerra || f.nome].filter(Boolean).join(" ").trim() || f.id,
      modalidade:a.atrasada ? "Férias atrasadas" : "Férias avulsas",
      inicio:a.inicio, fim:a.fim, hoje,
      ids:[f.id],
    }));
  }
  const cartoesFerias=ordenarItensFerias(itensFerias);
  const indicFerias=indicadoresFerias(cartoesFerias, hoje);

  // total de militares de ferias hoje = equipe + avulsas (via situacao calculada,
  // ja deduplicado no conjunto idsFerias). Assim o card e o painel batem.
  const totalMilitaresFerias = feriasCount;
  const pctFerias= total? Math.round((totalMilitaresFerias/total)*100):0;

  const maxSit=Math.max(1,...situacoes.map((s)=>s.valor));
  const pctOper= total? Math.round((prontos/total)*100):0;
  const aniversariantesHoje=aniversariantes.filter((a)=>a.faltam===0).length;

  return (
    <AppShell userName={session.user.name ?? ""} perfil={session.user.perfil}>
      <div className="mx-auto max-w-6xl space-y-6">
        <PainelPersonalizavel
          inicial={lerPainel(cookies().get(COOKIE_PAINEL)?.value)}
          cabecalho={(
            <div>
              <h1 className="text-2xl font-bold text-white">Centro de Comando — 18º BPM</h1>
              <p className="text-sm text-[#94A3B8]">Visão estratégica do efetivo.</p>
            </div>
          )}
          antes={<>
            <FraseRotativa />
            {/* alerta não se esconde: é o que não pode passar batido */}
            <BannerAlertas alertas={alertas} />
          </>}
          blocos={[
            { id: "centro", nome: "Números do efetivo", largo: true, conteudo: (
        <section className="ui-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Centro de Comando · P1
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Mini Icone={Users} cor="#D4AF37" valor={total} rotulo="Efetivo total" href="/efetivo" />
            <Mini Icone={CheckCircle2} cor="#22C55E" valor={prontos} rotulo={`Prontos · ${pctOper}%`} href="/efetivo" />
            <Mini Icone={HeartPulse} cor="#F59E0B" valor={jmsCount} rotulo="Em JMS" href="/efetivo?situacao=JMS" />
            <Mini Icone={Plane} cor="#3B82F6" valor={totalMilitaresFerias} rotulo="Em férias" href="/ferias" />
            <Mini Icone={ShieldAlert} cor="#94A3B8" valor={licencas} rotulo="Licenças" href="/licenca-premio" />
            <Mini Icone={Cake} cor="#EC4899" valor={aniversariantesHoje} rotulo="Aniv. hoje" href="/efetivo" />
          </div>
        </section>
            ) },
            { id: "posto", nome: "Efetivo por posto", conteudo: (
          <section className="ui-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Efetivo por posto
            </h2>
            <BarrasPosto dados={postos} />
          </section>
            ) },
            { id: "situacao", nome: "Efetivo por situação", conteudo: (
          <section className="ui-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Efetivo por situação
            </h2>
            <div className="space-y-2.5">
              {situacoes.map((s)=>(
                <Link
                  key={s.rotulo}
                  href={`/efetivo?situacao=${encodeURIComponent(s.rotulo)}`}
                  className="flex items-center gap-3 rounded-md px-1 py-0.5 transition hover:bg-white/5"
                  title={`Ver militares em ${s.rotulo}`}
                >
                  <span className="w-28 shrink-0 truncate text-xs text-[#94A3B8]">{s.rotulo}</span>
                  <div className="h-5 flex-1 overflow-hidden rounded bg-white/5">
                    <div className="h-full rounded bg-gradient-to-r from-sky-500/60 to-sky-400" style={{width:`${(s.valor/maxSit)*100}%`}} />
                  </div>
                  <span className="w-16 shrink-0 text-right text-xs font-semibold text-white">
                    {s.valor} <span className="text-[#94A3B8]">{s.pct}%</span>
                  </span>
                </Link>
              ))}
            </div>
            <div className="mt-4 flex gap-4 border-t border-white/10 pt-3 text-xs text-[#94A3B8]">
              <span>♂ Masculino: <b className="text-white">{masc}</b></span>
              <span>♀ Feminino: <b className="text-white">{fem}</b></span>
            </div>
          </section>
            ) },
            { id: "jms", nome: "Junta Médica de Saúde", largo: true, conteudo: (
          <JmsTabela linhas={linhasJms} />
            ) },
            { id: "reducao", nome: "Redução de jornada", largo: true, conteudo: (
          <ReducaoJornadaTabela linhas={linhasReducao} />
            ) },
            { id: "ferias", nome: "Efetivo em férias", conteudo: (
          <PainelFerias
            cartoes={cartoesFerias}
            indicadores={indicFerias}
            totalMilitares={totalMilitaresFerias}
            pct={pctFerias}
          />
            ) },
            { id: "aniversarios", nome: "Aniversariantes", conteudo: (
          <section className="ui-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <Cake className="h-4 w-4 text-[#D4AF37]" /> Aniversariantes de {MESES[mesAtual]} ({aniversariantes.length})
              <span className="text-[10px] font-semibold normal-case tracking-normal text-[#94A3B8]">· de hoje até o fim do mês</span>
            </h2>
            {aniversariantes.length===0 ? (
              <p className="py-8 text-center text-sm text-[#94A3B8]">Nenhum aniversariante de hoje até o fim do mês.</p>
            ):(
              <ul className="relative space-y-3 before:absolute before:left-[15px] before:top-2 before:h-[calc(100%-1rem)] before:w-px before:bg-white/10">
                {aniversariantes.map((m)=>(
                  <li key={m.id} className="relative flex items-center gap-3">
                    <span className={`z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-4 ring-[#0F1B2D] ${m.faltam===0?"bg-[#D4AF37] text-[#1a1205]":"bg-[#D4AF37]/15 text-[#D4AF37]"}`}>
                      {String(m.dia).padStart(2,"0")}
                    </span>
                    <div>
                      <p className="text-sm text-white/90">
                        <span className="text-[#94A3B8]">{m.postoGrad?`${m.postoGrad} `:""}</span>
                        {m.nomeGuerra||m.nome}
                        {m.faltam===0 && <span className="ml-2 rounded-full bg-[#D4AF37] px-2 py-0.5 text-[9px] font-bold uppercase text-[#1a1205]">🎉 hoje</span>}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        completa {m.idadeCompleta} anos {m.faltam>0?`· faltam ${m.faltam} dia(s)`:""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
            ) },
          ]}
        />

        {/* Notificacoes no celular (movido para o final) */}
        <AtivarNotificacoes />
      </div>
    </AppShell>
  );
}

function Mini({ Icone, cor, valor, rotulo, href }:{
  Icone: React.ComponentType<{className?:string;style?:React.CSSProperties}>;
  cor:string; valor:number; rotulo:string; href?:string;
}) {
  const conteudo = (
    <>
      <div className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-lg" style={{...fundo(`${cor}22`, "backgroundColor")}}>
        <Icone className="h-4 w-4" style={{color:corTexto(cor)}} />
      </div>
      <p className="text-xl font-bold text-white">{valor}</p>
      <p className="text-[11px] text-[#94A3B8]">{rotulo}</p>
    </>
  );
  if (href) {
    return (
      <Link href={href} className="group block rounded-xl border border-white/5 bg-white/5 p-3 transition hover:border-[#D4AF37]/50 hover:bg-white/10" title={`Ver ${rotulo}`}>
        {conteudo}
      </Link>
    );
  }
  return <div className="rounded-xl border border-white/5 bg-white/5 p-3">{conteudo}</div>;
}
