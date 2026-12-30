"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Palmtree,
  Plane,
  CalendarDays,
  Users,
  X,
  FileText,
  Pencil,
  Loader2,
  Calendar,
  ShieldCheck,
  Clock,
  ChevronDown,
  ChevronRight,
  UserPlus,
  Trash2,
  Search,
  Maximize2,
  Minimize2,
  FileSpreadsheet,
  Undo2,
} from "lucide-react";
import { FormAtrasada, ListaAtrasadas, type AtrasadaView } from "@/components/FeriasAtrasadas";
import MemorandoFerias, { DadosMemorando } from "@/components/MemorandoFerias";
import { grupoDoMilitar, rotuloDoGrupo } from "@/lib/distribuirEquipes";
import { formatarLotacao } from "@/lib/formatarLotacao";
import { avisar, confirmar } from "@/components/Avisos";
import { compararAntiguidade } from "@/lib/antiguidade";
import TabelaCartao from "@/components/TabelaCartao";

export type MembroEquipe = {
  efetivoId: string;
  ordem: number;
  postoGrad: string | null;
  numeroBarra: string | null;
  nome: string | null;
  nomeGuerra: string | null;
  matricula: string | null;
  quadro: string | null;
  lotacao: string | null;
  ehOficial: boolean;
};

export type EquipeView = {
  numeroEquipe: string;
  periodos: {
    rotulo: string;
    inicioBR: string;
    fimBR: string;
    apres: string | null;
  }[];
  // com 2º período (sustação): o porquê, que sai no memorando
  motivoSustacao?: string;
  status: { chave: string; rotulo: string; detalhe: string; cor: string };
  emFeriasHoje: boolean;
  noMes: boolean;
  membros: MembroEquipe[];
};

type Filtro = "todos" | "oficiais" | "pracas";

// Converte "dd/mm/aaaa" ou "—" para "aaaa-mm-dd" (input date)
function brParaISO(br: string): string {
  if (!br || br === "—") return "";
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// Converte "aaaa-mm-dd" para "dd/mm/aaaa"
function isoParaBR(iso: string): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

// Campo de data — definido FORA do componente para não remontar a cada
// tecla (senão o <input type="date"> perde o foco/valor durante a digitação
// manual e "não aceita salvar").
function InputData({
  label, value, onChange, required,
}: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[#94A3B8]">
        {label}{required && <span className="ml-0.5 text-red-400">*</span>}
        {value && <span className="ml-1 text-[#D4AF37]">({isoParaBR(value)})</span>}
      </label>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50"
      />
    </div>
  );
}

// Calcula data de apresentação (dia seguinte ao fim)
function calcApres(fim: string): string {
  if (!fim) return "";
  const d = new Date(fim + "T00:00:00");
  if (isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

type FormDatas = {
  p1Inicio: string; p1Fim: string; p1Apres: string;
  p2Inicio: string; p2Fim: string; p2Apres: string;
  usarP2: boolean;
  motivo: string;   // motivo da sustação (sai no memorando)
};

export default function PlanoFerias({
  anos,
  anoSelecionado,
  equipes,
  totalMilitares,
  totalOficiais,
  totalPracas,
  isAdmin,
  numerosMemorando,
  onTrocarAno,
  postergadosIniciais = [],
  atrasadas = [],
  reequilibrioEm = null,
}: {
  anos: string[];
  anoSelecionado: string;
  equipes: EquipeView[];
  totalMilitares: number;
  totalOficiais: number;
  totalPracas: number;
  isAdmin: boolean;
  numerosMemorando: Record<string, number>;
  onTrocarAno: (ano: string) => void;
  atrasadas?: AtrasadaView[];
  postergadosIniciais?: { idPmma: string; nome: string; motivo: string; data: string; exercicio?: string }[];
  // quando houve o último reequilíbrio deste plano (há cópia para desfazer)
  reequilibrioEm?: string | null;
}) {
  const router = useRouter();
  // Militares que ADIARAM as férias do plano: NÃO saem de férias e seguem no
  // serviço normal (some da escala como ausente). Guarda o motivo e o
  // EXERCÍCIO (ano de gozo) das férias que ficaram a gozar.
  type Adiado = { motivo: string; exercicio: string; nome: string };
  const [postergados, setPostergados] = useState<Map<string, Adiado>>(
    () => new Map(postergadosIniciais.map((p) => [p.idPmma, { motivo: p.motivo || "", exercicio: p.exercicio || "", nome: p.nome || "" }]))
  );
  const [salvandoPosterg, setSalvandoPosterg] = useState<string | null>(null);
  async function togglePostergar(m: MembroEquipe) {
    const jaTem = postergados.has(m.efetivoId);
    const quem = m.nomeGuerra || m.nome || "este militar";
    let motivo = "";
    let exercicio = anoSelecionado;
    if (!jaTem) {
      if (!window.confirm(`Marcar as férias de ${quem} como ADIADAS?\n\nEle NÃO sai de férias e volta ao serviço normal na escala.`)) return;
      // Exercício = ano de gozo das férias que ficam A GOZAR (alimenta o
      // relatório de férias vencidas). Vem do plano aberto, mas é editável.
      const ex = (window.prompt("Exercício das férias a gozar (ano):", anoSelecionado) || "").trim();
      if (!/^\d{4}$/.test(ex)) { avisar("Informe o exercício com 4 dígitos (ex.: 2026)."); return; }
      exercicio = ex;
      motivo = (window.prompt("Motivo/observação do adiamento (opcional):", "") || "").trim();
    } else if (!window.confirm(`Remover a marca de ADIADO de ${quem}?\n\nEle volta a sair de férias no período da equipe.`)) {
      return;
    }
    setSalvandoPosterg(m.efetivoId);
    try {
      const r = await fetch("/api/ferias/postergados", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma: m.efetivoId, nome: m.nome || m.nomeGuerra || "", motivo, exercicio, postergado: !jaTem }),
      });
      if (!r.ok) { avisar("Falha ao salvar."); return; }
      setPostergados((prev) => {
        const n = new Map(prev);
        if (jaTem) n.delete(m.efetivoId);
        else n.set(m.efetivoId, { motivo, exercicio, nome: m.nome || m.nomeGuerra || "" });
        return n;
      });
    } catch { avisar("Falha ao salvar."); }
    finally { setSalvandoPosterg(null); }
  }
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [aberta, setAberta] = useState<EquipeView | null>(null);
  /* Quem da equipe aberta já assinou o próprio memorando — com o botão de
     DESFAZER, para quem assinou antes da hora (o aviso "aguardando a seção"
     não saía da tela do P/1). */
  const [assinouMemo, setAssinouMemo] = useState<Record<string, { nome: string; em: string }>>({});
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const idsAberta = aberta ? aberta.membros.map((m) => m.efetivoId).join(",") : "";
  useEffect(() => {
    setAssinouMemo({});
    if (!isAdmin || !idsAberta) return;
    let vivo = true;
    fetch(`/api/ferias/memorando-militar?ano=${encodeURIComponent(anoSelecionado)}&ids=${encodeURIComponent(idsAberta)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (vivo && d?.assinados) setAssinouMemo(d.assinados); })
      .catch(() => { /* sem o selo; o resto da tela segue */ });
    return () => { vivo = false; };
  }, [idsAberta, anoSelecionado, isAdmin]);

  async function desfazerAssinatura(m: MembroEquipe) {
    const quem = m.nomeGuerra || m.nome || "este militar";
    if (!await confirmar(
      `Desfazer a assinatura de ${quem} no memorando de férias de ${anoSelecionado}?\n\n` +
      "A assinatura dele sai e o aviso \"aguardando a seção\" some. Ele assina de novo pela tela Minhas Férias quando faltarem 30 dias para as férias.",
      { rotuloOk: "Desfazer assinatura", perigo: true },
    )) return;
    setDesfazendo(m.efetivoId);
    try {
      const r = await fetch("/api/ferias/memorando-militar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ efetivoId: m.efetivoId, ano: anoSelecionado }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.error || "Não foi possível desfazer.", "erro"); return; }
      setAssinouMemo((x) => { const y = { ...x }; delete y[m.efetivoId]; return y; });
      avisar(`Assinatura de ${quem} desfeita.`, "sucesso");
    } catch { avisar("Sem conexão. Tente de novo.", "erro"); }
    finally { setDesfazendo(null); }
  }
  /* Tela cheia da janela da equipe. Uma equipe tem quase 30 militares e a
     janela pequena mostrava meia dúzia por vez. A escolha fica valendo
     enquanto a pessoa estiver na tela, para não ter de maximizar de novo a
     cada equipe que abrir. */
  const [equipeCheia, setEquipeCheia] = useState(false);
  const [permuta, setPermuta] = useState<MembroEquipe | null>(null);
  const [novaEquipe, setNovaEquipe] = useState("");

  // ---- composição da equipe: adicionar / remover militar ----
  // O plano do ano novo já nasce equilibrado, mas o P/1 continua dono da lista.
  const [addAberto, setAddAberto] = useState(false);
  const [addBusca, setAddBusca] = useState("");
  const [addLista, setAddLista] = useState<{ id: string; postoGrad?: string | null; numeroBarra?: string | null; nome?: string | null; nomeGuerra?: string | null; matricula?: string | null }[]>([]);
  const [addSalvando, setAddSalvando] = useState<string | null>(null);
  const [addMsg, setAddMsg] = useState("");
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [reequilibrando, setReequilibrando] = useState(false);
  const [rodiziando, setRodiziando] = useState(false);
  const [unidadesAberto, setUnidadesAberto] = useState(false);
  // Excel do plano: o menu escolhe o recorte (oficiais, praças ou todos)
  const [excelAberto, setExcelAberto] = useState(false);
  const [excelParaEsquerda, setExcelParaEsquerda] = useState(false);
  const [baixandoExcel, setBaixandoExcel] = useState(false);

  // ano anterior que tenha plano — origem natural do rodízio
  const anoAnterior = useMemo(() => {
    const candidatos = anos
      .map(Number)
      .filter((n) => !isNaN(n) && n < Number(anoSelecionado))
      .sort((a, b) => b - a);
    return candidatos.length ? String(candidatos[0]) : null;
  }, [anos, anoSelecionado]);

  /* Refaz a composição do ano ATUAL a partir do rodízio do ano anterior.
     Para planos criados antes desta regra — como o de 2027, que nasceu de uma
     cópia crua. Não mexe nas datas nem cria/apaga equipes. */
  async function aplicarRodizio() {
    if (!anoAnterior) return;
    const ok = window.confirm(
      `Aplicar o rodízio de ${anoAnterior} no plano de ${anoSelecionado}?\n\n` +
      `Cada equipe desce um número e a 2 dá a volta para a 9:\n` +
      `2→9, 3→2, 4→3, 5→4, 6→5, 7→6, 8→7, 9→8.\n` +
      `A EQUIPE 1 fica de fora, com os mesmos militares de ${anoAnterior}.\n\n` +
      `As DATAS de ${anoSelecionado} não mudam. A composição atual de ${anoSelecionado} será substituída.`
    );
    if (!ok) return;
    setRodiziando(true);
    try {
      const r = await fetch("/api/ferias/rodizio", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anoDestino: anoSelecionado, anoOrigem: anoAnterior }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.erro || "Não foi possível aplicar o rodízio."); return; }
      avisar(
        `Rodízio de ${anoAnterior} aplicado em ${anoSelecionado}.\n\n` +
        `${d.resumo}\n\n` +
        `${d.total} militares · ${d.equipe1} mantidos na equipe 1.\n` +
        `Ninguém foi mudado de equipe por fora do rodízio.` +
        (d.semEquipeNoDestino > 0
          ? `\n\n${d.semEquipeNoDestino} militar(es) estavam em equipe que não existe em ${anoSelecionado}: entraram como "fora do plano", na equipe sugerida.`
          : "") +
        (d.novosIncluidos > 0
          ? `\n\n${d.novosIncluidos} militar(es) que não estavam no plano de ${anoAnterior} foram incluídos automaticamente.`
          : "")
      );
      router.refresh();
    } catch { avisar("Falha ao aplicar o rodízio."); }
    finally { setRodiziando(false); }
  }

  /* Quantos militares de cada UNIDADE saem de férias em cada equipe.

     É por aqui que se confere se o plano ficou equilibrado: numa unidade
     pequena (um destacamento, a ROTEM) o ideal é 1 por equipe. Um número alto
     numa linha significa que, quando aquela equipe sair, a unidade fica
     desfalcada — e aí dá para mover alguém de equipe na mão. */
  const distribuicaoPorUnidade = useMemo(() => {
    const numerosEquipe = [...equipes]
      .sort((a, b) => Number(a.numeroEquipe) - Number(b.numeroEquipe))
      .map((e) => e.numeroEquipe);

    const contagem = new Map<string, Map<string, number>>();
    const totalPorUnidade = new Map<string, number>();

    for (const eq of equipes) {
      for (const m of eq.membros) {
        const g = grupoDoMilitar(m.lotacao);
        if (!contagem.has(g)) contagem.set(g, new Map());
        const linha = contagem.get(g)!;
        linha.set(eq.numeroEquipe, (linha.get(eq.numeroEquipe) ?? 0) + 1);
        totalPorUnidade.set(g, (totalPorUnidade.get(g) ?? 0) + 1);
      }
    }

    const linhas = Array.from(contagem.keys())
      .map((g) => {
        const linha = contagem.get(g)!;
        const valores = numerosEquipe.map((n) => linha.get(n) ?? 0);
        return {
          grupo: g,
          rotulo: rotuloDoGrupo(g),
          total: totalPorUnidade.get(g) ?? 0,
          valores,
          pico: Math.max(0, ...valores),
        };
      })
      // as unidades com maior desfalque simultâneo primeiro: é o que o P/1
      // precisa olhar antes
      .sort((a, b) => b.pico - a.pico || b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR"));

    return { numerosEquipe, linhas };
  }, [equipes]);

  /* Refaz a distribuição de um plano JÁ EXISTENTE — para os planos criados
     antes do equilíbrio automático, ou quando o efetivo mudou muito. Não apaga
     nada: equipes e datas ficam, e a equipe 1 é preservada. */
  // Reequilibrar SÓ no plano do próximo exercício: o do ano corrente está em
  // andamento (o servidor também recusa).
  const anoHoje = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));
  const podeReequilibrar = Number(anoSelecionado) > anoHoje;

  async function desfazerReequilibrio() {
    const ok = await confirmar(
      `Desfazer o último reequilíbrio do plano de ${anoSelecionado}? As equipes voltam exatamente como estavam antes dele.`,
      { rotuloOk: "Desfazer", perigo: true },
    );
    if (!ok) return;
    setReequilibrando(true);
    try {
      const r = await fetch("/api/ferias/reequilibrar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anoGozo: anoSelecionado, desfazer: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.erro || "Não foi possível desfazer."); return; }
      avisar(`Reequilíbrio desfeito: o plano de ${anoSelecionado} voltou como estava (${d.total} militares).`);
      router.refresh();
    } catch { avisar("Falha ao desfazer."); }
    finally { setReequilibrando(false); }
  }

  async function reequilibrar() {
    if (!podeReequilibrar) {
      avisar(`O Reequilibrar só vale para o plano do próximo exercício. O plano de ${anoSelecionado} está em andamento e não pode ser reembaralhado.`);
      return;
    }
    const ok = window.confirm(
      `Reequilibrar o plano de ${anoSelecionado}?\n\n` +
      `A EQUIPE 1 continua com os mesmos militares e as DATAS já lançadas não mudam.\n` +
      `As demais equipes são refeitas espalhando cada unidade (ROTEM, Força Tática, ADM\n` +
      `e cada destacamento) entre elas, para não sair muita gente da mesma unidade de uma vez.\n\n` +
      `Ajustes manuais que você tenha feito nas equipes 2 em diante serão refeitos.\n\n` +
      `ATENÇÃO: o Reequilibrar NÃO segue o rodízio (9→8, 2→9…). Se você já aplicou o rodízio\n` +
      `neste plano, ele será desfeito e os militares irão para outras equipes.`
    );
    if (!ok) return;
    setReequilibrando(true);
    try {
      const r = await fetch("/api/ferias/reequilibrar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anoGozo: anoSelecionado }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.erro || "Não foi possível reequilibrar."); return; }
      avisar(
        `Plano de ${anoSelecionado} reequilibrado.\n\n` +
        `${d.total} militares no plano · ${d.mudaram} trocaram de equipe · ` +
        `${d.equipe1Preservada} mantidos na equipe 1.`
      );
      router.refresh();
    } catch { avisar("Falha ao reequilibrar."); }
    finally { setReequilibrando(false); }
  }

  // em que equipe cada um está no plano deste ano
  const equipeDe = useMemo(
    () => new Map(equipes.flatMap((e) => e.membros.map((m) => [m.efetivoId, e.numeroEquipe] as const))),
    [equipes]
  );
  // já está em outra equipe: só entra aqui com as férias ATRASADAS, com motivo
  const [atrasada, setAtrasada] = useState<{ id: string; rotulo: string } | null>(null);

  const abrirAdicionar = () => {
    setAddAberto(true); setAddBusca(""); setAddMsg(""); setAtrasada(null);
    if (addLista.length) return;
    fetch("/api/efetivo").then((r) => (r.ok ? r.json() : null))
      .then((d) => setAddLista((d?.efetivo || d || []) as typeof addLista)).catch(() => {});
  };

  const resultadosAdd = useMemo(() => {
    const t = addBusca.trim().toLowerCase();
    if (!t) return [];
    return addLista
      .filter((m) => equipeDe.get(m.id) !== aberta?.numeroEquipe)
      .filter((m) => `${m.postoGrad ?? ""} ${m.nome ?? ""} ${m.nomeGuerra ?? ""} ${m.matricula ?? ""}`.toLowerCase().includes(t))
      .slice(0, 8);
  }, [addBusca, addLista, equipeDe, aberta?.numeroEquipe]);

  async function adicionarMembro(idPmma: string) {
    if (!aberta) return;
    setAddSalvando(idPmma); setAddMsg("");
    try {
      const r = await fetch("/api/ferias/membros", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma, numeroEquipe: aberta.numeroEquipe, anoGozo: anoSelecionado }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setAddMsg(d?.erro || "Falha ao adicionar."); return; }
      setAddBusca(""); setAddAberto(false); setAberta(null);
      router.refresh();
    } catch { setAddMsg("Falha ao adicionar."); }
    finally { setAddSalvando(null); }
  }

  async function removerMembro(m: MembroEquipe) {
    const nome = [m.postoGrad, m.nomeGuerra || m.nome].filter(Boolean).join(" ");
    if (!await confirmar(`Remover ${nome} do plano de ${anoSelecionado}?\n\nEle sai desta equipe e deixa de contar como "de férias" nas demais telas.`)) return;
    setRemovendo(m.efetivoId);
    try {
      const r = await fetch(`/api/ferias/membros?idPmma=${encodeURIComponent(m.efetivoId)}&anoGozo=${encodeURIComponent(anoSelecionado)}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      setAberta(null);
      router.refresh();
    } catch { avisar("Falha ao remover."); }
    finally { setRemovendo(null); }
  }
  const [salvandoPermuta, setSalvandoPermuta] = useState(false);
  const [memorando, setMemorando] = useState<DadosMemorando | null>(null);
  const [memInfo, setMemInfo] = useState<{ efetivoId: string } | null>(null);
  // Assinatura em lote dos memorandos da equipe (senha única). O papel define
  // quem assina: Chefe do P/1 (emissor) ou Comandante (VISTO).
  const [assinarLote, setAssinarLote] = useState(false);
  const [papelAss, setPapelAss] = useState<"chefe_p1" | "cmt">("chefe_p1");
  const [selAss, setSelAss] = useState<Set<string>>(new Set());
  const [senhaAss, setSenhaAss] = useState("");
  const [assinando, setAssinando] = useState(false);
  const [assMsg, setAssMsg] = useState("");

  // --- edição de datas ---
  const [editando, setEditando] = useState<EquipeView | null>(null);
  const [form, setForm] = useState<FormDatas>({
    p1Inicio: "", p1Fim: "", p1Apres: "",
    p2Inicio: "", p2Fim: "", p2Apres: "",
    usarP2: false,
    motivo: "",
  });
  const [salvandoDatas, setSalvandoDatas] = useState(false);
  const [erroDatas, setErroDatas] = useState<string | null>(null);

  async function novoPlano() {
    const anosNum = anos.map(Number).filter((n) => !isNaN(n));
    const sugestao = String(Math.max(new Date().getFullYear(), ...(anosNum.length ? anosNum : [0])) + 1);
    const ano = window.prompt(
      "Criar plano de férias para qual ano?\n\n" +
      "RODÍZIO: cada equipe desce um número e a 2 dá a volta para a 9\n" +
      "(2→9, 3→2, 4→3, 5→4, 6→5, 7→6, 8→7, 9→8).\n" +
      "Assim todo mundo reveza a época do ano. A EQUIPE 1 fica de fora,\n" +
      "com os mesmos militares.\n\n" +
      "Ninguém sai do rodízio: quem chegou à unidade entra na equipe com menos gente da unidade dele.\n\n" +
      "As datas vêm em branco, e você pode adicionar, remover ou trocar de equipe depois.",
      sugestao
    );
    if (!ano) return;
    const dest = ano.trim();
    if (!/^\d{4}$/.test(dest)) { avisar("Ano inválido. Use o formato AAAA (ex: 2027)."); return; }
    try {
      const r = await fetch("/api/ferias/novo-plano", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anoDestino: dest, anoOrigem: anoSelecionado }),
      });
      const d = await r.json();
      if (!r.ok) { avisar(d.erro || "Não foi possível criar o plano."); return; }
      avisar(
        d.modo === "rodizio"
          ? `Plano de ${dest} criado com ${d.membros || 0} militares.\n\n` +
            `Rodízio aplicado: ${d.resumo}\n` +
            `A equipe 1 manteve os mesmos de ${anoSelecionado}.\n` +
            `Ninguém foi mudado de equipe por fora do rodízio.` +
            (d.novosIncluidos > 0
              ? `\n\n${d.novosIncluidos} militar(es) que não estavam no plano de ${anoSelecionado} (chegaram à unidade) foram incluídos automaticamente.`
              : "") +
            `\n\nAgora é só ajustar as datas de cada equipe.`
          : `Plano de ${dest} criado! ${d.membros || 0} militares copiados do ano ${anoSelecionado}.` +
            (d.novosIncluidos > 0 ? ` ${d.novosIncluidos} que estavam fora do plano foram incluídos automaticamente.` : "") +
            ` Agora é só ajustar as datas de cada equipe.`
      );
      onTrocarAno(dest);
    } catch { avisar("Falha ao criar o plano."); }
  }

  function abrirEditar(e: EquipeView) {
    const p1 = e.periodos[0];
    const p2 = e.periodos[1];
    setForm({
      p1Inicio: brParaISO(p1?.inicioBR ?? ""),
      p1Fim:    brParaISO(p1?.fimBR ?? ""),
      p1Apres:  brParaISO(p1?.apres ?? ""),
      p2Inicio: brParaISO(p2?.inicioBR ?? ""),
      p2Fim:    brParaISO(p2?.fimBR ?? ""),
      p2Apres:  brParaISO(p2?.apres ?? ""),
      usarP2:   !!p2,
      motivo:   e.motivoSustacao || "",
    });
    setErroDatas(null);
    setEditando(e);
  }

  function setF(campo: keyof FormDatas, val: string | boolean) {
    setForm((prev) => {
      const next = { ...prev, [campo]: val };
      // auto-preenche apresentação quando o fim muda
      if (campo === "p1Fim" && typeof val === "string") {
        next.p1Apres = calcApres(val);
      }
      if (campo === "p2Fim" && typeof val === "string") {
        next.p2Apres = calcApres(val);
      }
      return next;
    });
  }

  async function salvarDatas() {
    if (!editando) return;
    setErroDatas(null);
    setSalvandoDatas(true);
    try {
      const body: Record<string, string> = {
        numeroEquipe: editando.numeroEquipe,
        anoGozo: anoSelecionado,
        p1Inicio: form.p1Inicio,
        p1Fim: form.p1Fim,
        p1Apres: form.p1Apres,
      };
      if (form.usarP2 && form.p2Inicio && form.p2Fim) {
        body.p2Inicio = form.p2Inicio;
        body.p2Fim = form.p2Fim;
        body.p2Apres = form.p2Apres;
        body.motivoSustacao = form.motivo;
      }
      const res = await fetch("/api/ferias/editar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroDatas(d.erro || "Falha ao salvar."); return; }
      setEditando(null);
      router.refresh();
    } catch {
      setErroDatas("Erro de conexão.");
    } finally {
      setSalvandoDatas(false);
    }
  }

  async function confirmarPermuta() {
    if (!permuta || !novaEquipe) return;
    setSalvandoPermuta(true);
    try {
      const res = await fetch("/api/ferias/permuta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          efetivoId: permuta.efetivoId,
          anoGozo: anoSelecionado,
          novaEquipe,
        }),
      });
      setSalvandoPermuta(false);
      if (res.ok) {
        setPermuta(null);
        setNovaEquipe("");
        setAberta(null);
        router.refresh();
      }
    } catch {
      setSalvandoPermuta(false);
    }
  }

  function abrirMemorando(m: MembroEquipe, e: EquipeView) {
    const p = e.periodos[0];
    const numeroGlobal = mapaNumeroGlobal.get(m.efetivoId) ?? 1;
    setMemInfo({ efetivoId: m.efetivoId });
    setMemorando({
      numero: String(numeroGlobal).padStart(3, "0"),
      postoGrad: m.postoGrad ?? "",
      numeroBarra: m.numeroBarra ?? "",
      nome: m.nome ?? "",
      quadro: m.quadro ?? "",
      ehOficial: m.ehOficial,
      inicioBR: p?.inicioBR ?? "",
      apresentacaoBR: p?.apres ?? p?.fimBR ?? "",
      diasFerias: 35,
      /* Férias sustadas (equipe com 2º período): o memorando sai no modelo da
         sustação — volta por necessidade do serviço e dias restantes depois. */
      sustacao: e.periodos[1]
        ? {
            motivo: e.motivoSustacao || "",
            inicio2BR: e.periodos[1].inicioBR,
            // sem apresentação gravada: o dia seguinte ao fim
            apres2BR: e.periodos[1].apres && e.periodos[1].apres !== "—"
              ? e.periodos[1].apres
              : calcApres(brParaISO(e.periodos[1].fimBR)).split("-").reverse().join("/"),
          }
        : undefined,
    });
  }

  function abrirAssinarLote(e: EquipeView, papel: "chefe_p1" | "cmt" = "chefe_p1") {
    setPapelAss(papel);
    setSelAss(new Set(filtrarMembros(e.membros).map((m) => m.efetivoId)));
    setSenhaAss(""); setAssMsg(""); setAssinarLote(true);
  }
  async function assinarMemorandos() {
    if (!aberta) return;
    const membros = filtrarMembros(aberta.membros).filter((m) => selAss.has(m.efetivoId));
    if (!membros.length) { setAssMsg("Selecione ao menos um militar."); return; }
    if (!senhaAss) { setAssMsg("Digite sua senha para assinar."); return; }
    setAssinando(true); setAssMsg("");
    try {
      const p = aberta.periodos[0];
      const itens = membros.map((m) => ({
        tipo: "memorando_ferias",
        ref: `${m.efetivoId}:${anoSelecionado}`,
        conteudo: `ferias|${m.efetivoId}|${anoSelecionado}|${p?.inicioBR || ""}|${p?.apres || p?.fimBR || ""}`,
        resumo: `Férias · ${m.postoGrad || ""} ${m.nomeGuerra || m.nome || ""} · ${anoSelecionado} · ${p?.inicioBR || "?"} a ${p?.fimBR || "?"}`,
      }));
      const r = await fetch("/api/assinatura-sigep", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ papel: papelAss, senha: senhaAss, itens }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setAssMsg(d?.error || "Falha ao assinar."); setAssinando(false); return; }
      setAssMsg(`✅ ${d.assinaturas?.length || 0} memorando(s) assinados como ${papelAss === "cmt" ? "Comandante (VISTO)" : "Chefe do P/1"}.`);
      setSenhaAss("");
    } catch { setAssMsg("Falha ao assinar."); }
    finally { setAssinando(false); }
  }

  function filtrarMembros(membros: MembroEquipe[]) {
    if (filtro === "oficiais") return membros.filter((m) => m.ehOficial);
    if (filtro === "pracas") return membros.filter((m) => !m.ehOficial);
    return membros;
  }

  /* ---------- Relatório: férias A GOZAR / VENCIDAS ----------
     Fonte: os militares marcados como ADIADO — são os que ficaram devendo o
     período. VENCIDA = o exercício já passou (ano anterior ao corrente); do
     exercício corrente ainda dá para gozar dentro do ano. */
  const anoCorrente = String(new Date().getFullYear());
  const relatorioVencidas = useMemo(() => {
    // posto/nome vêm do plano (o militar pode estar em qualquer equipe do ano)
    const fichaDe = new Map<string, MembroEquipe>();
    for (const eq of equipes) for (const m of eq.membros) fichaDe.set(m.efetivoId, m);
    const linhas = Array.from(postergados.entries()).map(([id, ad]) => {
      const f = fichaDe.get(id);
      const exercicio = ad.exercicio || "";
      return {
        id,
        postoGrad: f?.postoGrad ?? null,
        numeroBarra: f?.numeroBarra ?? null,
        nome: f?.nome ?? ad.nome ?? null,
        nomeGuerra: f?.nomeGuerra ?? null,
        exercicio,
        motivo: ad.motivo,
        vencida: !!exercicio && exercicio < anoCorrente,
      };
    });
    linhas.sort((a, b) =>
      Number(b.vencida) - Number(a.vencida) ||
      (a.exercicio || "").localeCompare(b.exercicio || "") ||
      compararAntiguidade(a, b));   // dentro do exercício, hierarquia
    return linhas;
  }, [postergados, equipes, anoCorrente]);
  const totalVencidas = relatorioVencidas.filter((l) => l.vencida).length;

  /* Exercícios presentes no relatório, do mais novo para o mais antigo. Quem
     foi marcado antes do campo existir cai em "sem exercício". */
  const exerciciosVencidas = useMemo(() => {
    const anos = new Set<string>();
    let semAno = false;
    for (const l of relatorioVencidas) {
      if (l.exercicio) anos.add(l.exercicio);
      else semAno = true;
    }
    const lista = [...anos].sort((a, b) => b.localeCompare(a));
    return { anos: lista, semAno };
  }, [relatorioVencidas]);

  // Recolhido por padrão: a lista só abre quando o usuário pede.
  const [vencidasAberto, setVencidasAberto] = useState(false);

  /* Pôr quem tem férias a gozar numa equipe DESTE plano, direto do painel.
     Uma férias por ano: se o militar já está numa equipe deste plano, ele é
     MOVIDO (a rota de membros troca de equipe, não duplica). */
  const equipeNoPlano = useMemo(() => {
    const m = new Map<string, string>();
    for (const eq of equipes) for (const mb of eq.membros) m.set(mb.efetivoId, eq.numeroEquipe);
    return m;
  }, [equipes]);
  const [equipeVencida, setEquipeVencida] = useState<Record<string, string>>({});
  const [colocando, setColocando] = useState<string | null>(null);
  async function colocarNaEquipe(id: string, nome: string) {
    const destino = equipeVencida[id];
    if (!destino) { avisar("Escolha a equipe."); return; }
    const atual = equipeNoPlano.get(id);
    if (atual === destino) { avisar(`${nome} já está na equipe ${destino}.`); return; }
    setColocando(id);
    try {
      const r = await fetch("/api/ferias/membros", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idPmma: id, numeroEquipe: destino, anoGozo: anoSelecionado }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { avisar(d?.erro || "Não foi possível pôr na equipe."); return; }
      avisar(atual
        ? `${nome} passou da equipe ${atual} para a equipe ${destino} no plano de ${anoSelecionado}.`
        : `${nome} entrou na equipe ${destino} no plano de ${anoSelecionado}.`);
      setEquipeVencida((s) => { const n = { ...s }; delete n[id]; return n; });
      router.refresh();
    } catch { avisar("Falha de conexão."); }
    finally { setColocando(null); }
  }
  const [exercicioSel, setExercicioSel] = useState<string>("todos");

  const vencidasFiltradas = useMemo(() => {
    if (exercicioSel === "todos") return relatorioVencidas;
    if (exercicioSel === "sem") return relatorioVencidas.filter((l) => !l.exercicio);
    return relatorioVencidas.filter((l) => l.exercicio === exercicioSel);
  }, [relatorioVencidas, exercicioSel]);

  const rotuloExercicio =
    exercicioSel === "todos" ? "todos os exercícios"
    : exercicioSel === "sem" ? "sem exercício informado"
    : `exercício ${exercicioSel}`;

  function imprimirVencidas() {
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const linhas = vencidasFiltradas.map((l, i) => `<tr>
      <td>${i + 1}</td><td>${esc(l.postoGrad)}</td><td>${esc(l.nome)}</td>
      <td style="text-align:center">${esc(l.exercicio || "—")}</td>
      <td style="text-align:center;font-weight:700;color:${l.vencida ? "#b91c1c" : "#b45309"}">${l.vencida ? "VENCIDA" : "A GOZAR"}</td>
      <td>${esc(l.motivo)}</td></tr>`).join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Férias vencidas / a gozar - 18 BPM</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;color:#0b1f3a;padding:20px;}
        .cab{text-align:center;border-bottom:2px solid #0b1f3a;padding-bottom:8px;margin-bottom:14px;}
        .cab h1{font-size:15px;margin:0;text-transform:uppercase;}
        .sub{font-size:11px;color:#555;margin:0 0 14px;}
        table{width:100%;border-collapse:collapse;font-size:11px;}
        th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;}
        th{background:#0b1f3a;color:#fff;}
        .vazio{font-size:11px;color:#666;}
      </style></head><body>
      <div class="cab"><h1>Relatório de férias vencidas / a gozar</h1></div>
      <p class="sub">18º BPM · emitido em ${new Date().toLocaleDateString("pt-BR")} · ${esc(rotuloExercicio)} · ${vencidasFiltradas.length} militar(es), ${vencidasFiltradas.filter((l) => l.vencida).length} com férias vencidas.</p>
      ${vencidasFiltradas.length
        ? `<table><thead><tr><th>#</th><th>Posto/Grad</th><th>Nome</th><th>Exercício</th><th>Situação</th><th>Observação</th></tr></thead><tbody>${linhas}</tbody></table>`
        : `<p class="vazio">Nenhum militar com férias a gozar registradas.</p>`}
      </body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(html); w.document.close(); w.focus(); w.print();
  }

  // Numeracao GLOBAL e continua do memorando, calculada no servidor
  // (lib/numeracaoMemorandos): percorre as equipes em ordem e atribui um numero
  // sequencial a cada militar do plano inteiro, sem reiniciar quando muda de
  // equipe, INTERCALANDO as ferias avulsas na altura em que foram cadastradas.
  // A Licenca-Premio entra na mesma fila (a partir de 2027, por data de inicio).
  const mapaNumeroGlobal = useMemo(
    () => new Map(Object.entries(numerosMemorando)),
    [numerosMemorando]
  );

  const cartoes = useMemo(() => {
    const comMilitares = equipes.filter((e) => e.membros.length > 0).length;
    const emFeriasHoje = equipes
      .filter((e) => e.emFeriasHoje)
      .reduce((acc, e) => acc + e.membros.length, 0);
    const equipesEmFerias = equipes.filter((e) => e.emFeriasHoje).map((e) => e.numeroEquipe);
    const equipesMes = equipes.filter((e) => e.noMes).length;
    return { comMilitares, emFeriasHoje, equipesEmFerias, equipesMes };
  }, [equipes]);

  /* Imprimir / PDF: o MESMO papel do Excel (cabeçalho da escala, tabelas dos
     modelos, VISTO e assinaturas), montado no servidor — e só o recorte da
     aba aberta: Oficiais, Praças ou Todos. A página abre e chama a impressão
     sozinha ("Salvar como PDF" no destino da impressora). */
  function imprimir() {
    const win = window.open(`/api/ferias/impressao?ano=${encodeURIComponent(anoSelecionado)}&quem=${filtro}`, "_blank");
    if (!win) avisar("O navegador bloqueou a janela de impressão. Libere os pop-ups do SIGEP e tente de novo.");
  }

  /* Plano em Excel, no papel da escala (sem o VISTO) e com a assinatura do
     Cmt no fim. Quem monta é o servidor: /api/ferias/xlsx. */
  async function baixarExcel(quem: Filtro) {
    setExcelAberto(false);
    setBaixandoExcel(true);
    try {
      const r = await fetch(`/api/ferias/xlsx?ano=${encodeURIComponent(anoSelecionado)}&quem=${quem}`);
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        avisar(j.error || "Não foi possível gerar o Excel.");
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `Plano_Ferias_${anoSelecionado}_${{ oficiais: "Oficiais", pracas: "Pracas", todos: "Oficiais_e_Pracas" }[quem]}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      avisar("Erro de conexão ao gerar o Excel.");
    } finally {
      setBaixandoExcel(false);
    }
  }

  const Aba = ({ id, rotulo, qtd }: { id: Filtro; rotulo: string; qtd: number }) => (
    <button
      onClick={() => setFiltro(id)}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
        filtro === id
          ? "bg-[#D4AF37] text-[#1a1205]"
          : "bg-[#0F1B2D] text-[#94A3B8] ring-1 ring-white/10 hover:text-white"
      }`}
    >
      {rotulo}
      <span className={`rounded-full px-1.5 text-xs ${filtro === id ? "bg-black/15" : "bg-white/10 text-[#94A3B8]"}`}>
        {qtd}
      </span>
    </button>
  );

  return (
    <div className="space-y-5">
      {/* topo */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-[#94A3B8]">Ano de gozo</label>
        {/* seletor + novo plano abaixo */}
        <select
          value={anoSelecionado}
          onChange={(e) => onTrocarAno(e.target.value)}
          className="rounded-lg border border-white/10 bg-[#0b1626] px-3 py-1.5 text-sm font-medium text-white outline-none focus:border-[#D4AF37]/50"
        >
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {isAdmin && (
          <button
            onClick={novoPlano}
            title="Criar o plano de férias de um novo ano (copia as equipes e militares, com datas em branco)"
            className="rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-sm font-medium text-[#D4AF37] transition hover:bg-[#D4AF37]/10"
          >
            + Novo plano
          </button>
        )}
        {isAdmin && totalMilitares > 0 && anoAnterior && (
          <button
            onClick={aplicarRodizio}
            disabled={rodiziando || !podeReequilibrar}
            title={podeReequilibrar
              ? `Aplica em ${anoSelecionado} o rodízio do plano de ${anoAnterior}: cada equipe desce um número e a 2 vira 9. A equipe 1 e as datas não mudam.`
              : `Só para o plano do próximo exercício — o de ${anoSelecionado} está em andamento e não é refeito.`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 px-3 py-1.5 text-sm font-medium text-sky-300 transition hover:bg-sky-400/10 disabled:opacity-50"
          >
            {rodiziando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
            Rodízio de {anoAnterior}
          </button>
        )}
        {isAdmin && totalMilitares > 0 && (
          <button
            onClick={reequilibrar}
            disabled={reequilibrando || !podeReequilibrar}
            title={podeReequilibrar
              ? `Redistribui os militares de ${anoSelecionado} equilibrando por unidade. As datas já lançadas e a equipe 1 não mudam.`
              : `Só para o plano do próximo exercício — o de ${anoSelecionado} está em andamento e não é reembaralhado.`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 px-3 py-1.5 text-sm font-medium text-emerald-300 transition hover:bg-emerald-400/10 disabled:opacity-50"
          >
            {reequilibrando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
            Reequilibrar
          </button>
        )}
        {isAdmin && reequilibrioEm && (
          <button
            onClick={desfazerReequilibrio}
            disabled={reequilibrando}
            title={`Volta as equipes de ${anoSelecionado} como estavam antes do reequilíbrio de ${new Date(reequilibrioEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 px-3 py-1.5 text-sm font-medium text-red-300 transition hover:bg-red-400/10 disabled:opacity-50"
          >
            Desfazer reequilíbrio/rodízio
          </button>
        )}
        <button
          onClick={imprimir}
          title="Imprimir / PDF do plano — só o que está na aba aberta (Todos, Oficiais ou Praças)"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-sm font-medium text-[#1a1205] transition hover:brightness-110"
        >
          🖨 Imprimir / PDF
        </button>
        {isAdmin && totalMilitares > 0 && (
          <div className="relative">
            <button
              onClick={(ev) => {
                // sem espaço à direita (celular), o menu abre para a esquerda
                const b = ev.currentTarget.getBoundingClientRect();
                setExcelParaEsquerda(b.left + 224 > window.innerWidth - 8);
                setExcelAberto((v) => !v);
              }}
              disabled={baixandoExcel}
              title="Baixar o plano em Excel: cabeçalho da escala (sem o VISTO) e a assinatura do Cmt no fim"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 px-3 py-1.5 text-sm font-medium text-emerald-300 transition hover:bg-emerald-400/10 disabled:opacity-50"
            >
              {baixandoExcel ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              Baixar Excel
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {excelAberto && (
              <>
                {/* clicar fora fecha o menu */}
                <div className="fixed inset-0 z-40" onClick={() => setExcelAberto(false)} />
                <div className={`absolute ${excelParaEsquerda ? "right-0" : "left-0"} top-full z-50 mt-1 w-56 rounded-lg border border-white/10 bg-[#0F1B2D] p-1 shadow-xl`}>
                  {([
                    ["oficiais", "Só os oficiais", totalOficiais],
                    ["pracas", "Só as praças", totalPracas],
                    ["todos", "Oficiais e praças juntos", totalMilitares],
                  ] as [Filtro, string, number][]).map(([id, rotulo, qtd]) => (
                    <button
                      key={id}
                      onClick={() => baixarExcel(id)}
                      disabled={!qtd}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm text-white transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {rotulo}
                      <span className="rounded-full bg-white/10 px-1.5 text-xs text-[#94A3B8]">{qtd}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Aba id="todos" rotulo="Todos" qtd={totalMilitares} />
          <Aba id="oficiais" rotulo="Oficiais" qtd={totalOficiais} />
          <Aba id="pracas" rotulo="Praças" qtd={totalPracas} />
        </div>
      </div>

      {/* cartões de resumo */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="ui-card p-4">
          <Users className="mb-1 h-5 w-5 text-[#D4AF37]" />
          <p className="text-2xl font-bold text-white">{cartoes.comMilitares}</p>
          <p className="text-xs text-[#94A3B8]">Equipes com militares</p>
        </div>
        <div className="ui-card p-4">
          <Plane className="mb-1 h-5 w-5 text-amber-400" />
          <p className="text-2xl font-bold text-white">{cartoes.emFeriasHoje}</p>
          <p className="text-xs text-[#94A3B8]">
            Em férias hoje
            {cartoes.equipesEmFerias.length > 0 && ` · Equipe(s) ${cartoes.equipesEmFerias.join(", ")}`}
          </p>
        </div>
        <div className="ui-card p-4">
          <CalendarDays className="mb-1 h-5 w-5 text-emerald-400" />
          <p className="text-2xl font-bold text-white">{cartoes.equipesMes}</p>
          <p className="text-xs text-[#94A3B8]">Equipes do mês</p>
        </div>
        <div className="ui-card p-4">
          <Palmtree className="mb-1 h-5 w-5 text-[#D4AF37]" />
          <p className="text-2xl font-bold text-white">{totalMilitares}</p>
          <p className="text-xs text-[#94A3B8]">Total no plano</p>
        </div>
      </div>

      {/* Distribuição por unidade: quantos de cada unidade saem de férias em
          cada equipe. É onde se confere se o plano ficou equilibrado. */}
      {distribuicaoPorUnidade.linhas.length > 0 && (
        <div className="ui-card mb-4 p-4">
          <button
            onClick={() => setUnidadesAberto((v) => !v)}
            aria-expanded={unidadesAberto}
            className="flex w-full flex-wrap items-center gap-2 text-left"
          >
            {unidadesAberto
              ? <ChevronDown className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              : <ChevronRight className="h-4 w-4 shrink-0 text-[#D4AF37]" />}
            <Users className="h-5 w-5 shrink-0 text-emerald-400" />
            <span className="text-base font-bold text-white">Distribuição por unidade</span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-[#cdd9ea]">
              {distribuicaoPorUnidade.linhas.length}
            </span>
            <span className="text-xs text-[#94A3B8]">
              · quantos de cada unidade saem de férias por equipe
            </span>
          </button>

          {unidadesAberto && (
            <div className="mt-3">
              <p className="mb-3 text-xs text-[#94A3B8]">
                Cada linha é uma unidade; cada coluna, uma equipe. O número é quanta gente daquela unidade
                sai de férias quando aquela equipe sair. Em unidade pequena (um destacamento, a ROTEM),
                <span className="text-emerald-300"> 1 por equipe</span> é o ideal;
                <span className="text-amber-300"> números altos</span> significam desfalque — dá para
                abrir a equipe e mover alguém.
              </p>
              <div className="overflow-x-auto rounded-lg border border-white/10">
                <table className="min-w-full text-sm">
                  <thead className="bg-white/5">
                    <tr className="text-xs uppercase tracking-wider text-[#94A3B8]">
                      <th className="px-3 py-2 text-left font-semibold">Unidade</th>
                      <th className="px-2 py-2 text-center font-semibold">Total</th>
                      {distribuicaoPorUnidade.numerosEquipe.map((n) => (
                        <th key={n} className="px-2 py-2 text-center font-semibold">{n}</th>
                      ))}
                      <th className="px-2 py-2 text-center font-semibold">Pior</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {distribuicaoPorUnidade.linhas.map((l) => (
                      <tr key={l.grupo} className="hover:bg-white/5">
                        <td className="whitespace-nowrap px-3 py-2 text-white">{l.rotulo}</td>
                        <td className="px-2 py-2 text-center text-[#94A3B8]">{l.total}</td>
                        {l.valores.map((v, i) => (
                          <td
                            key={i}
                            className={
                              "px-2 py-2 text-center " +
                              (v === 0
                                ? "text-[#475569]"
                                : v === l.pico && l.pico > 1
                                ? "font-bold text-amber-300"
                                : "text-white")
                            }
                          >
                            {v || "·"}
                          </td>
                        ))}
                        <td className={"px-2 py-2 text-center font-bold " + (l.pico > 1 ? "text-amber-300" : "text-emerald-300")}>
                          {l.pico}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Relatório: férias vencidas / a gozar (militares marcados como Adiado).
          Fica RECOLHIDO — o cabeçalho é um botão que abre a lista. */}
      <div className="ui-card p-4">
        <button
          onClick={() => setVencidasAberto((v) => !v)}
          aria-expanded={vencidasAberto}
          className="flex w-full flex-wrap items-center gap-2 text-left"
        >
          {vencidasAberto
            ? <ChevronDown className="h-4 w-4 shrink-0 text-[#D4AF37]" />
            : <ChevronRight className="h-4 w-4 shrink-0 text-[#D4AF37]" />}
          <Clock className="h-5 w-5 shrink-0 text-amber-400" />
          <span className="text-base font-bold text-white">Férias vencidas / a gozar</span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-[#cdd9ea]">
            {relatorioVencidas.length}
          </span>
          {totalVencidas > 0 && (
            <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[11px] font-bold uppercase text-red-300">
              {totalVencidas} vencida{totalVencidas > 1 ? "s" : ""}
            </span>
          )}
          <span className="ml-auto text-xs font-medium text-[#D4AF37]">
            {vencidasAberto ? "ocultar lista" : "ver lista"}
          </span>
        </button>

        {vencidasAberto && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#94A3B8]">
                Militares que <b>adiaram</b> as férias — continuam no serviço e ficaram com o período a gozar.
                <b> Vencida</b> = o exercício já passou.
              </p>
              {vencidasFiltradas.length > 0 && (
                <button onClick={imprimirVencidas}
                  className="shrink-0 rounded border border-white/15 px-2.5 py-1 text-xs text-[#94A3B8] hover:border-[#D4AF37] hover:text-white">
                  🖨 Imprimir relatório
                </button>
              )}
            </div>

            {/* filtro por exercício — separa por ano conforme o sistema avança */}
            {(exerciciosVencidas.anos.length > 0 || exerciciosVencidas.semAno) && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wide text-[#94A3B8]">Exercício:</span>
                {[
                  { v: "todos", r: "Todos", n: relatorioVencidas.length },
                  ...exerciciosVencidas.anos.map((a) => ({
                    v: a, r: a, n: relatorioVencidas.filter((l) => l.exercicio === a).length,
                  })),
                  ...(exerciciosVencidas.semAno
                    ? [{ v: "sem", r: "Sem exercício", n: relatorioVencidas.filter((l) => !l.exercicio).length }]
                    : []),
                ].map((op) => (
                  <button
                    key={op.v}
                    onClick={() => setExercicioSel(op.v)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                      exercicioSel === op.v
                        ? "bg-[#D4AF37] text-[#1a1205]"
                        : "bg-white/5 text-[#94A3B8] hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {op.r} <span className="opacity-70">({op.n})</span>
                  </button>
                ))}
              </div>
            )}

            {relatorioVencidas.length === 0 ? (
              <p className="rounded-lg bg-white/5 px-3 py-4 text-center text-sm text-[#94A3B8]">
                Nenhum militar com férias a gozar. Use o botão <b>Adiar</b> dentro da equipe para registrar.
              </p>
            ) : vencidasFiltradas.length === 0 ? (
              <p className="rounded-lg bg-white/5 px-3 py-4 text-center text-sm text-[#94A3B8]">
                Nenhum militar neste exercício.
              </p>
            ) : (
              <TabelaCartao titulo={0} className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b border-white/10 text-xs uppercase text-[#94A3B8]">
                    <tr>
                      <th className="px-2 py-2 font-semibold">Militar</th>
                      <th className="px-2 py-2 font-semibold">Exercício</th>
                      <th className="px-2 py-2 font-semibold">Situação</th>
                      <th className="px-2 py-2 font-semibold">Observação</th>
                      <th className="px-2 py-2 font-semibold">Equipe em {anoSelecionado}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {vencidasFiltradas.map((l) => (
                      <tr key={l.id} className="hover:bg-white/5">
                        <td className="px-2 py-2">
                          <span className="text-[#94A3B8]">{l.postoGrad ?? ""}</span>{" "}
                          <span className="font-medium text-white">{l.nome ?? "—"}</span>
                          {l.nomeGuerra && <span className="ml-1 text-xs text-[#94A3B8]">({l.nomeGuerra})</span>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 font-bold text-[#cdd9ea]">{l.exercicio || "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <span className={
                            "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase " +
                            (l.vencida ? "bg-red-500/20 text-red-300" : "bg-amber-500/20 text-amber-300")
                          }>
                            {l.vencida ? "vencida" : "a gozar"}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-[#94A3B8]">{l.motivo || "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <span className="mr-2 text-xs text-[#94A3B8]">
                            {equipeNoPlano.get(l.id) ? `equipe ${equipeNoPlano.get(l.id)}` : "fora do plano"}
                          </span>
                          {isAdmin && (
                            <>
                              <select
                                value={equipeVencida[l.id] || ""}
                                onChange={(ev) => setEquipeVencida((s) => ({ ...s, [l.id]: ev.target.value }))}
                                className="rounded-md border border-white/10 bg-[#0b1626] px-1.5 py-1 text-xs text-white"
                              >
                                <option value="">equipe…</option>
                                {equipes.map((eq) => (
                                  <option key={eq.numeroEquipe} value={eq.numeroEquipe}>Equipe {eq.numeroEquipe}</option>
                                ))}
                              </select>
                              <button
                                onClick={() => colocarNaEquipe(l.id, `${l.postoGrad ?? ""} ${l.nome ?? ""}`.trim())}
                                disabled={colocando === l.id || !equipeVencida[l.id]}
                                title={equipeNoPlano.get(l.id)
                                  ? "Uma férias por ano: ele sai da equipe atual e vai para a escolhida"
                                  : "Põe o militar na equipe escolhida deste plano"}
                                className="ml-1.5 rounded-md border border-[#D4AF37]/40 px-2 py-1 text-xs font-medium text-[#D4AF37] hover:bg-[#D4AF37]/10 disabled:opacity-40"
                              >
                                {colocando === l.id ? "…" : equipeNoPlano.get(l.id) ? "Mover" : "Adicionar"}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaCartao>
            )}
          </div>
        )}
      </div>

      {/* BUSCA: em que equipe (e quando) está de férias um policial */}
      <BuscaNoPlano equipes={equipes} ano={anoSelecionado} onAbrir={(e) => setAberta(e)} />

      {/* cartões das equipes */}
      <div className="space-y-3">
        {equipes.map((e) => {
          const membrosFiltrados = filtrarMembros(e.membros);
          return (
            <div key={e.numeroEquipe} className="ui-card p-4">
              <div className="flex items-center gap-4">
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-lg font-bold ${
                  e.status.chave === "em_ferias" ? "bg-[#D4AF37] text-[#1a1205]" : "bg-white/10 text-white"
                }`}>
                  {e.numeroEquipe}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="font-bold text-white">EQUIPE {e.numeroEquipe}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.status.cor}`}>
                      {e.status.rotulo}
                    </span>
                  </div>
                  {e.periodos.map((p, idx) => (
                    <p key={idx} className="text-xs text-[#94A3B8]">
                      {e.periodos.length > 1
                        ? <span className="font-semibold text-white/80">{p.rotulo}: </span>
                        : <span className="font-semibold text-white/80">Período: </span>}
                      {p.inicioBR} → {p.fimBR}
                      {p.apres && p.apres.trim() && ` · Apres.: ${p.apres}`}
                    </p>
                  ))}
                  {e.status.detalhe && (
                    <p className="mt-0.5 text-xs text-[#94A3B8]/70">{e.status.detalhe}</p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <p className="text-2xl font-bold text-white">{membrosFiltrados.length}</p>
                  <p className="text-[11px] text-[#94A3B8]">militares</p>
                  <div className="mt-1 flex gap-1.5">
                    {isAdmin && (
                      <button
                        onClick={() => abrirEditar(e)}
                        title="Editar datas"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/30 px-2.5 py-1 text-xs text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-[#1a1205]"
                      >
                        <Calendar className="h-3.5 w-3.5" /> Datas
                      </button>
                    )}
                    <button
                      onClick={() => setAberta(e)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#94A3B8] transition hover:border-[#D4AF37]/40 hover:text-white"
                    >
                      Ver detalhes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ===== MODAL EDITAR DATAS ===== */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0F1B2D] shadow-xl">
            <div className="flex items-center justify-between rounded-t-xl border-b border-white/10 bg-white/5 px-5 py-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#D4AF37]" />
                <h3 className="font-bold text-white">Editar datas — Equipe {editando.numeroEquipe}</h3>
              </div>
              <button onClick={() => setEditando(null)} className="text-[#94A3B8] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Período 1 */}
              <div>
                <p className="mb-3 text-sm font-semibold text-white">1º Período</p>
                <div className="grid grid-cols-3 gap-3">
                  <InputData label="Início" value={form.p1Inicio} onChange={(v) => setF("p1Inicio", v)} required />
                  <InputData label="Fim" value={form.p1Fim} onChange={(v) => setF("p1Fim", v)} required />
                  <InputData label="Apresentação" value={form.p1Apres} onChange={(v) => setF("p1Apres", v)} required />
                </div>
              </div>

              {/* Toggle período 2 */}
              <div>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-[#94A3B8]">
                  <input
                    type="checkbox"
                    checked={form.usarP2}
                    onChange={(e) => setF("usarP2", e.target.checked)}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  Usar 2º período (sustação / São João / etc.)
                </label>
              </div>

              {/* Período 2 */}
              {form.usarP2 && (
                <div>
                  <p className="mb-3 text-sm font-semibold text-white">2º Período</p>
                  <div className="grid grid-cols-3 gap-3">
                    <InputData label="Início" value={form.p2Inicio} onChange={(v) => setF("p2Inicio", v)} />
                    <InputData label="Fim" value={form.p2Fim} onChange={(v) => setF("p2Fim", v)} />
                    <InputData label="Apresentação" value={form.p2Apres} onChange={(v) => setF("p2Apres", v)} />
                  </div>
                  {/* O 1º período é o que foi gozado até a sustação; a
                      apresentação dele é a volta "por necessidade do serviço".
                      O motivo entra no memorando de cada militar da equipe. */}
                  <label className="mt-3 block text-xs text-[#94A3B8]">
                    Motivo da sustação (sai no memorando)
                    <input
                      value={form.motivo}
                      onChange={(e) => setF("motivo", e.target.value)}
                      placeholder="ex: em decorrência do período eleitoral"
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50"
                    />
                  </label>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#6f82a0]">
                    O memorando sai: “…devendo apresentar-se por necessidade do serviço policial militar,{" "}
                    {form.motivo.trim() ? form.motivo.trim() + ", " : ""}no dia [apresentação do 1º período]… Outrossim, informo
                    ainda que os dias restantes serão gozados a partir do dia [início do 2º período]…”
                  </p>
                </div>
              )}

              {erroDatas && (
                <div className="rounded-lg border border-red-800 bg-red-950/50 px-4 py-2 text-sm text-red-300">
                  {erroDatas}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setEditando(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] hover:bg-white/5 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  onClick={salvarDatas}
                  disabled={!form.p1Inicio || !form.p1Fim || !form.p1Apres || salvandoDatas}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] hover:brightness-110 disabled:opacity-60"
                >
                  {salvandoDatas && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar datas
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* modal de detalhes */}
      {aberta && (
        <div className={`fixed inset-0 z-50 flex justify-center bg-black/60 ${
          equipeCheia ? "items-stretch p-0" : "items-start overflow-y-auto p-4"}`}>
          <div className={`w-full border border-white/10 bg-[#0F1B2D] shadow-xl ${
            equipeCheia
              ? "flex max-w-none flex-col"          // ocupa a tela toda
              : "mt-10 max-w-2xl rounded-xl"}`}>
            <div className={`flex shrink-0 items-center justify-between border-b border-white/10 bg-white/5 px-5 py-4 text-white ${
              equipeCheia ? "" : "rounded-t-xl"}`}>
              <div className="flex items-center gap-2">
                <Palmtree className="h-5 w-5 text-[#D4AF37]" />
                <h3 className="font-bold">
                  EQUIPE {aberta.numeroEquipe} · {filtrarMembros(aberta.membros).length} militares
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin && (
                  <button onClick={abrirAdicionar}
                    title={`Adicionar um militar à equipe ${aberta.numeroEquipe} no plano de ${anoSelecionado}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-400/20">
                    <UserPlus className="h-4 w-4" /> Adicionar
                  </button>
                )}
                {isAdmin && filtrarMembros(aberta.membros).length > 0 && (
                  <>
                    <button onClick={() => abrirAssinarLote(aberta, "chefe_p1")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#f3df9d] hover:bg-[#D4AF37]/20">
                      <ShieldCheck className="h-4 w-4" /> Assinar P/1
                    </button>
                    <button onClick={() => abrirAssinarLote(aberta, "cmt")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-400/20">
                      <ShieldCheck className="h-4 w-4" /> Visto Cmt
                    </button>
                  </>
                )}
                <button
                  onClick={() => setEquipeCheia((v) => !v)}
                  aria-label={equipeCheia ? "Voltar ao tamanho normal" : "Ver em tela cheia"}
                  title={equipeCheia ? "Voltar ao tamanho normal" : "Ver em tela cheia"}
                  className="text-[#94A3B8] transition hover:text-white"
                >
                  {equipeCheia ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
                </button>
                <button onClick={() => setAberta(null)} aria-label="Fechar" className="text-[#94A3B8] hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className={`p-5 ${equipeCheia ? "flex min-h-0 flex-1 flex-col" : ""}`}>
              <div className="mb-4 shrink-0 rounded-lg bg-white/5 p-3">
                {aberta.periodos.map((p, i) => (
                  <p key={i} className="text-sm text-white">
                    <span className="font-semibold">
                      {aberta.periodos.length > 1 ? p.rotulo : "Período"}:
                    </span>{" "}
                    {p.inicioBR} → {p.fimBR}
                    {p.apres && p.apres.trim() && (
                      <span className="text-[#94A3B8]"> · Apres.: {p.apres}</span>
                    )}
                  </p>
                ))}
              </div>

              {/* busca para incluir um militar nesta equipe */}
              {isAdmin && addAberto && (
                <div className="mb-4 rounded-lg border border-emerald-400/30 bg-emerald-400/5 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-emerald-200">
                      Adicionar à equipe {aberta.numeroEquipe} · plano de {anoSelecionado}
                    </p>
                    <button onClick={() => setAddAberto(false)} className="text-xs text-[#94A3B8] hover:text-white">fechar</button>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                    <input
                      value={addBusca}
                      onChange={(e) => { setAddBusca(e.target.value); setAtrasada(null); }}
                      placeholder="Buscar militar por nome ou matrícula..."
                      className="w-full rounded-lg border border-white/10 bg-[#0b1626] py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-emerald-400/50"
                    />
                  </div>
                  {atrasada && (
                    <FormAtrasada
                      key={atrasada.id}
                      militar={atrasada}
                      equipeAtual={equipeDe.get(atrasada.id) ?? ""}
                      equipe={aberta.numeroEquipe}
                      ano={anoSelecionado}
                      periodos={aberta.periodos.map((p) => ({ inicio: brParaISO(p.inicioBR), fim: brParaISO(p.fimBR) })).filter((p) => p.inicio && p.fim)}
                      onCancelar={() => setAtrasada(null)}
                      onSalvo={() => { setAtrasada(null); setAddBusca(""); setAddAberto(false); router.refresh(); }}
                    />
                  )}
                  {!atrasada && addBusca.trim() !== "" && (
                    <div className="mt-1 overflow-hidden rounded-lg border border-white/10 bg-[#0b1626]">
                      {resultadosAdd.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-[#94A3B8]">
                          Nenhum militar encontrado (quem já está nesta equipe não aparece aqui).
                        </div>
                      ) : resultadosAdd.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => equipeDe.has(m.id)
                            ? setAtrasada({ id: m.id, rotulo: [m.postoGrad, m.nomeGuerra || m.nome].filter(Boolean).join(" ") })
                            : adicionarMembro(m.id)}
                          disabled={addSalvando === m.id}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-white hover:bg-white/5 disabled:opacity-50"
                        >
                          <span>
                            {[m.postoGrad, m.nomeGuerra || m.nome].filter(Boolean).join(" ")}
                            {m.matricula && <span className="ml-2 text-xs text-[#94A3B8]">mat {m.matricula}</span>}
                            {equipeDe.has(m.id) && <span className="ml-2 text-xs text-amber-300">já está na equipe {equipeDe.get(m.id)} · incluir férias atrasadas</span>}
                          </span>
                          {addSalvando === m.id
                            ? <Loader2 className="h-4 w-4 animate-spin text-[#94A3B8]" />
                            : <UserPlus className="h-4 w-4 text-emerald-300" />}
                        </button>
                      ))}
                    </div>
                  )}
                  {addMsg && <p className="mt-2 text-xs text-red-300">{addMsg}</p>}
                </div>
              )}

              <TabelaCartao titulo={3} className={`overflow-y-auto rounded-lg border border-white/10 ${
                equipeCheia ? "min-h-0 flex-1" : "max-h-[50vh]"}`}>
                <table className="min-w-full text-sm">
                  <thead className="sticky top-0 bg-[#0F1B2D]">
                    <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wider text-[#94A3B8]">
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">Posto/Grad</th>
                      <th className="px-3 py-2 font-semibold">Nº/Barra</th>
                      <th className="px-3 py-2 font-semibold">Nome</th>
                      <th className="px-3 py-2 font-semibold">Matrícula</th>
                      <th className="px-3 py-2 font-semibold">Local</th>
                      {isAdmin && <th className="px-3 py-2 font-semibold">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filtrarMembros(aberta.membros).map((m, i) => (
                      <tr key={m.efetivoId} className="hover:bg-white/5">
                        <td className="px-3 py-2 text-[#94A3B8]">{i + 1}º</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#94A3B8]">{m.postoGrad ?? "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#94A3B8]">{m.numeroBarra ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span className="font-medium text-white">{m.nome ?? "—"}</span>
                          {m.nomeGuerra && <span className="ml-1 text-xs text-[#94A3B8]">({m.nomeGuerra})</span>}
                          {assinouMemo[m.efetivoId] && (
                            <span title={`Assinou o memorando de ${anoSelecionado} em ${new Date(assinouMemo[m.efetivoId].em).toLocaleString("pt-BR")}`}
                              className="ml-2 inline-flex items-center rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                              ✓ assinou o memorando
                            </span>
                          )}
                          {postergados.has(m.efetivoId) && (
                            <span
                              title={`Férias adiadas — não sai de férias, segue no serviço normal.${postergados.get(m.efetivoId)?.exercicio ? ` Exercício ${postergados.get(m.efetivoId)!.exercicio}.` : ""}${postergados.get(m.efetivoId)?.motivo ? ` Motivo: ${postergados.get(m.efetivoId)!.motivo}` : ""}`}
                              className="ml-2 inline-flex items-center rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300"
                            >
                              Adiado{postergados.get(m.efetivoId)?.exercicio ? ` · ${postergados.get(m.efetivoId)!.exercicio}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#94A3B8]">{m.matricula ?? "—"}</td>
                        {/* onde o policial é lotado (a lotação da ficha, sem o "00. " da planilha) */}
                        <td className="whitespace-nowrap px-3 py-2 text-[#cbd5e1]">{formatarLotacao(m.lotacao) || "—"}</td>
                        {isAdmin && (
                          <td className="whitespace-nowrap px-3 py-2">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => abrirMemorando(m, aberta)}
                                className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] hover:border-white/30 hover:text-white"
                              >
                                <FileText className="h-3.5 w-3.5" /> Memorando
                              </button>
                              <button
                                onClick={() => { setPermuta(m); setNovaEquipe(""); }}
                                className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/30 px-2 py-1 text-xs text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#1a1205]"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Editar
                              </button>
                              <button
                                onClick={() => togglePostergar(m)}
                                disabled={salvandoPosterg === m.efetivoId}
                                title="Adia as férias deste militar: ele NÃO sai de férias e continua no serviço normal (escala, organograma e demais telas)"
                                className={
                                  "inline-flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50 " +
                                  (postergados.has(m.efetivoId)
                                    ? "border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                                    : "border-white/10 text-[#94A3B8] hover:border-amber-400/40 hover:text-amber-300")
                                }
                              >
                                {salvandoPosterg === m.efetivoId
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  : <Clock className="h-3.5 w-3.5" />}
                                {postergados.has(m.efetivoId) ? "Adiado" : "Adiar"}
                              </button>
                              {assinouMemo[m.efetivoId] && (
                                <button
                                  onClick={() => desfazerAssinatura(m)}
                                  disabled={desfazendo === m.efetivoId}
                                  title="Tira a assinatura que o militar fez no memorando (ex.: assinou antes da hora)"
                                  className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] hover:border-amber-400/40 hover:text-amber-300 disabled:opacity-50"
                                >
                                  {desfazendo === m.efetivoId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                                  Desfazer assinatura
                                </button>
                              )}
                              <button
                                onClick={() => removerMembro(m)}
                                disabled={removendo === m.efetivoId}
                                title="Tira este militar do plano deste ano (não apaga a ficha dele)"
                                className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-xs text-[#94A3B8] hover:border-red-500/40 hover:text-red-300 disabled:opacity-50"
                              >
                                {removendo === m.efetivoId
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  : <Trash2 className="h-3.5 w-3.5" />}
                                Remover
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filtrarMembros(aberta.membros).length === 0 && (
                      <tr>
                        <td colSpan={isAdmin ? 6 : 5} className="px-3 py-8 text-center text-[#94A3B8]">
                          Nenhum militar nesta equipe com o filtro atual.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </TabelaCartao>

              <ListaAtrasadas itens={atrasadas.filter((a) => a.equipe === aberta.numeroEquipe)} isAdmin={isAdmin} onMudou={() => router.refresh()} />

              <div className="mt-4 flex shrink-0 justify-end">
                <button
                  onClick={() => setAberta(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] transition hover:bg-white/5 hover:text-white"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* modal de permuta */}
      {permuta && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0F1B2D] shadow-xl">
            <div className="flex items-center justify-between rounded-t-xl border-b border-white/10 bg-white/5 px-5 py-4 text-white">
              <h3 className="font-bold">Editar Férias do Militar</h3>
              <button onClick={() => setPermuta(null)} aria-label="Fechar" className="text-[#94A3B8] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5">
              <div className="mb-4 rounded-lg bg-white/5 p-3 text-sm">
                <p className="font-semibold text-white">{permuta.nome}</p>
                <p className="text-[#94A3B8]">Matrícula {permuta.matricula ?? "—"}</p>
              </div>
              <label className="mb-1 block text-sm font-medium text-white">Trocar para a equipe</label>
              <select
                value={novaEquipe}
                onChange={(e) => setNovaEquipe(e.target.value)}
                className="mb-4 w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50"
              >
                <option value="">Selecione a nova equipe</option>
                {equipes.map((eq) => (
                  <option key={eq.numeroEquipe} value={eq.numeroEquipe}>
                    Equipe {eq.numeroEquipe}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setPermuta(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] hover:bg-white/5 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  onClick={confirmarPermuta}
                  disabled={!novaEquipe || salvandoPermuta}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] hover:brightness-110 disabled:opacity-60"
                >
                  {salvandoPermuta && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar alteração
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assinar memorandos da equipe em lote (Chefe do P/1) */}
      {assinarLote && aberta && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/60 p-4" onClick={() => !assinando && setAssinarLote(false)}>
          <div className="mt-10 w-full max-w-lg rounded-2xl border border-[#D4AF37]/30 bg-[#0F1B2D] shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 text-white">
              <h3 className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5 text-[#D4AF37]" /> {papelAss === "cmt" ? "Visto do Comandante" : "Assinar memorandos (P/1)"} — Equipe {aberta.numeroEquipe}</h3>
              <button onClick={() => !assinando && setAssinarLote(false)} className="text-[#94A3B8] hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs text-[#94A3B8]">Assinatura <b>avançada SIGEP</b> (com sua senha) {papelAss === "cmt" ? "do Comandante (VISTO)" : "do Chefe do P/1"}. Marque quem assinar — todos vêm marcados. Cada memorando recebe um carimbo com QR verificável.</p>
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>{selAss.size} de {filtrarMembros(aberta.membros).length} selecionados</span>
                <div className="flex gap-2">
                  <button onClick={() => setSelAss(new Set(filtrarMembros(aberta.membros).map((m) => m.efetivoId)))} className="rounded border border-white/15 px-2 py-0.5 hover:bg-white/5">Todos</button>
                  <button onClick={() => setSelAss(new Set())} className="rounded border border-white/15 px-2 py-0.5 hover:bg-white/5">Nenhum</button>
                </div>
              </div>
              <div className="max-h-[40vh] overflow-y-auto rounded-lg border border-white/10">
                {filtrarMembros(aberta.membros).map((m) => (
                  <label key={m.efetivoId} className="flex cursor-pointer items-center gap-2 border-b border-white/5 px-3 py-2 text-sm text-white hover:bg-white/5">
                    <input type="checkbox" checked={selAss.has(m.efetivoId)}
                      onChange={(e) => setSelAss((s) => { const n = new Set(s); if (e.target.checked) n.add(m.efetivoId); else n.delete(m.efetivoId); return n; })} />
                    <span>{m.postoGrad} {m.numeroBarra ? `nº ${m.numeroBarra}` : ""} {m.nomeGuerra || m.nome}</span>
                  </label>
                ))}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#94A3B8]">Sua senha (para assinar)</label>
                <input type="password" value={senhaAss} onChange={(e) => setSenhaAss(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              </div>
              {assMsg && <div className="text-xs text-emerald-300">{assMsg}</div>}
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={() => setAssinarLote(false)} disabled={assinando} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-[#94A3B8] hover:bg-white/5 hover:text-white">Fechar</button>
                <button onClick={assinarMemorandos} disabled={assinando || !senhaAss || selAss.size === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] hover:brightness-110 disabled:opacity-60">
                  {assinando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Assinar {selAss.size > 0 ? `(${selAss.size})` : ""}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* memorando */}
      {memorando && (
        <MemorandoFerias
          dados={memorando}
          ano={anoSelecionado}
          tipoAssinatura="memorando_ferias"
          refAssinatura={memInfo ? `${memInfo.efetivoId}:${anoSelecionado}` : undefined}
          onFechar={() => setMemorando(null)}
        />
      )}
    </div>
  );
}


/* Busca por nome, nome de guerra, matrícula ou ID: mostra a equipe e o
   período de férias de cada policial encontrado, com atalho para os detalhes
   da equipe. A busca ignora acentos e maiúsculas. */
function BuscaNoPlano({ equipes, ano, onAbrir }: { equipes: EquipeView[]; ano: string; onAbrir: (e: EquipeView) => void }) {
  const [q, setQ] = useState("");
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const achados = useMemo(() => {
    const t = norm(q.trim());
    if (t.length < 2) return [];
    const out: { m: MembroEquipe; e: EquipeView }[] = [];
    for (const e of equipes) for (const m of e.membros) {
      const alvo = norm(`${m.nome || ""} ${m.nomeGuerra || ""} ${m.matricula || ""} ${m.efetivoId} ${m.numeroBarra || ""}`);
      if (alvo.includes(t)) out.push({ m, e });
    }
    return out.slice(0, 30);
  }, [q, equipes]);

  return (
    <div className="mb-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-3">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 shrink-0 text-[#D4AF37]" />
        <input
          value={q}
          onChange={(ev) => setQ(ev.target.value)}
          placeholder={`Procurar policial no plano de ${ano} (nome, nome de guerra, matrícula)…`}
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#6f82a0]"
        />
        {q && <button onClick={() => setQ("")} className="text-xs text-[#94A3B8] hover:text-white">limpar</button>}
      </div>
      {q.trim().length >= 2 && (
        <div className="mt-2 border-t border-white/10 pt-2">
          {achados.length === 0 ? (
            <p className="px-1 py-2 text-sm text-[#94A3B8]">Ninguém com esse nome no plano de {ano}.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {achados.map(({ m, e }) => (
                <li key={`${e.numeroEquipe}-${m.efetivoId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 text-sm">
                  <span className="text-white">
                    <span className="text-[#94A3B8]">{m.postoGrad ?? ""}</span> {m.nome ?? "—"}
                    {m.nomeGuerra && <span className="ml-1 text-xs text-[#94A3B8]">({m.nomeGuerra})</span>}
                  </span>
                  <span className="rounded-full bg-[#D4AF37]/15 px-2 py-0.5 text-xs font-semibold text-[#D4AF37]">Equipe {e.numeroEquipe}</span>
                  <span className="text-xs text-[#cdd9ea]">
                    {e.periodos.map((p) => `${p.inicioBR} → ${p.fimBR}${p.apres && p.apres !== "—" ? ` (apres. ${p.apres})` : ""}`).join(" · ")}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${e.status.cor}`}>{e.status.rotulo}</span>
                  <button onClick={() => onAbrir(e)} className="ml-auto rounded-md border border-white/15 px-2 py-1 text-xs text-[#94A3B8] hover:text-white">
                    Ver equipe
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
