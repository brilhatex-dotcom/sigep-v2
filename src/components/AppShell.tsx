"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import SinoNotificacoes from "@/components/SinoNotificacoes";
import AvisoAoEntrar from "@/components/AvisoAoEntrar";
import VideoNovidades from "@/components/VideoNovidades";
import UsoSemInternet from "@/components/UsoSemInternet";
import { apagarCopias } from "@/lib/semInternet";
import { apagarVencidos } from "@/lib/rascunhoAit";
import RelogioInatividade from "@/components/RelogioInatividade";
import {
  LayoutDashboard,
  Users,
  Network,
  ListOrdered,
  Building2,
  Contact,
  Award,
  Palmtree,
  Gavel,
  ClipboardList,
  Map,
  Car,
  LogOut,
  Menu,
  Bell,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  FileText,
  ListChecks,
  KeyRound,
  BookOpen,
  CreditCard,
  Shield,
  Truck,
  History,
  ArrowLeftRight,
  DoorOpen,
  MessageSquare,
  HeartPulse,
  // Um icone POR ITEM: antes ClipboardList servia 5 itens diferentes e Award,
  // FileText e ShieldCheck serviam 3 cada — itens identicos na tela, sem onde
  // o olho se apoiar.
  CalendarDays,
  CalendarRange,
  GraduationCap,
  Medal,
  Receipt,
  Search,
  Scale,
  Stethoscope,
  Sun,
  BadgeCheck,
  Siren,
  Radio,
  UserCog,
  ScrollText,
  MapPinned,
  Landmark,
  ArrowDownWideNarrow,
  NotebookPen,
  Crosshair,
  Table2,
  Loader2,
  Library,
  TrafficCone,
  FolderOpen,
  LayoutGrid,
} from "lucide-react";
import Relogio from "@/components/Relogio";
import BuscaGlobal from "@/components/BuscaGlobal";
import AcoesRapidas from "@/components/AcoesRapidas";
import AvatarPerfil from "@/components/AvatarPerfil";
import BotaoAa from "@/components/PreferenciasTela";
import BarraCelular from "@/components/BarraCelular";
import Esboco from "@/components/Esboco";
import "@/components/ui-theme.css";
import { euGuardado, guardarEu, type DadosEu } from "@/lib/euCache";
import { corSombra, corTexto, fundo } from "@/lib/tema";

type Item = {
  rotulo: string;
  href?: string;
  // aceita style porque a cor da seção entra no ícone
  Icone: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  disponivel?: boolean;
  adminOnly?: boolean;
  policialOnly?: boolean; // aparece só para o usuário final (não-admin)
  lugarOk?: boolean;      // liberado também para Cmt/Sargenteante de lugar (escopo da lotação)
  soLugar?: boolean;      // aparece SOMENTE para Cmt/Sargenteante de lugar
  soLivro?: boolean;      // aparece SOMENTE para quem tem acesso ao Livro do Graduado
  soAutos?: boolean;      // aparece SOMENTE para quem é encarregado ou escrivão de um procedimento
  soDisc?: boolean;       // aparece SOMENTE para quem tem acesso ao Disciplinar (encargo)
};
/* Cada seção tem um tom próprio. Com 43 itens numa coluna só, tudo no mesmo
   cinza vira uma parede de texto: a cor no ícone dá ao olho um ponto de apoio
   para achar o bloco certo sem ler item por item. O texto continua neutro —
   quem colore é só o ícone, para não virar arco-íris. */
type Secao = { titulo: string; itens: Item[]; cor?: string };

// adminOnly: true  -> SO o admin ve/acessa.
// Sem adminOnly    -> todos (inclusive policial) veem.
// O JOE e so do admin (P/1): para os demais fica oculto do menu.
const NAV: Secao[] = [
  {
    titulo: "Principal",
    cor: "#60A5FA",
    itens: [
      { rotulo: "Dashboard", href: "/dashboard", Icone: LayoutDashboard, disponivel: true, adminOnly: true },
      { rotulo: "Avisos", href: "/avisos", Icone: Bell, disponivel: true, adminOnly: true },
      // Chat interno: todo mundo fala com todo mundo (admin e policial).
      { rotulo: "Chat", href: "/chat", Icone: MessageSquare, disponivel: true },
    ],
  },
  {
    titulo: "Recursos Humanos",
    cor: "#2DD4BF",
    itens: [
      { rotulo: "Cadastro de Efetivo", href: "/efetivo", Icone: Users, disponivel: true, adminOnly: true },
      { rotulo: "Hierarquia", href: "/hierarquia", Icone: ListOrdered, disponivel: true, adminOnly: true },
      { rotulo: "Organograma", href: "/organograma", Icone: Network, disponivel: true, adminOnly: true, lugarOk: true },
      { rotulo: "Efetivo por Antiguidade", href: "/antiguidade", Icone: ArrowDownWideNarrow, disponivel: true, adminOnly: true },
      { rotulo: "Efetivo por Lotação", href: "/lotacao", Icone: Landmark, disponivel: true, adminOnly: true, lugarOk: true },
      { rotulo: "Relatórios", href: "/relatorios", Icone: Table2, disponivel: true, adminOnly: true },
      { rotulo: "Ficha Individual", href: "/ficha", Icone: Contact, disponivel: true },
      { rotulo: "Histórico Policial", href: "/historico", Icone: BookOpen, disponivel: true, adminOnly: true },
      { rotulo: "Promoções / Certidões", href: "/promocoes", Icone: Medal, disponivel: true },
    ],
  },
  {
    titulo: "Operacional",
    cor: "#D4AF37",
    itens: [
      { rotulo: "Plano de Férias", href: "/ferias", Icone: Palmtree, disponivel: true, adminOnly: true },
      { rotulo: "Licença-Prêmio", href: "/licenca-premio", Icone: BadgeCheck, disponivel: true, adminOnly: true },
      // JOE: só o P/1 (admin) — oculta para os demais, por ordem do P/1
      { rotulo: "JOE", href: "/joe", Icone: ClipboardList, disponivel: true, adminOnly: true },
      { rotulo: "Permutas", href: "/permutas", Icone: ArrowLeftRight, disponivel: true },
      { rotulo: "Requerimentos", href: "/requerimentos", Icone: ScrollText, disponivel: true },
      { rotulo: "Cursos", href: "/cursos", Icone: GraduationCap, disponivel: true },
      { rotulo: "Verificar Documento", href: "/verificar", Icone: ShieldCheck, disponivel: true },
      // BGs, portarias e editais: todos consultam, o P/1 põe (o restrito, só ele vê)
      { rotulo: "Documentos Oficiais", href: "/documentos", Icone: Library, disponivel: true },
      { rotulo: "Escala de Serviço", href: "/minha-escala", Icone: CalendarDays, disponivel: true, policialOnly: true },
      { rotulo: "Meu Mapa de Escala", href: "/meu-mapa", Icone: MapPinned, disponivel: true, policialOnly: true },
      { rotulo: "Minhas Férias", href: "/minhas-ferias", Icone: Sun, disponivel: true, policialOnly: true },
      { rotulo: "Diárias", href: "/diarias", Icone: Receipt, disponivel: true, adminOnly: true },
      { rotulo: "Guia JMS e Ofício", href: "/guia-jms", Icone: Stethoscope, disponivel: true, adminOnly: true },
      { rotulo: "Escalas de Serviço", href: "/escalas", Icone: CalendarRange, disponivel: true, adminOnly: true },
      { rotulo: "Mapa de Escala", href: "/escalas/mapa", Icone: Map, disponivel: true, adminOnly: true },
      { rotulo: "Escalas das Unidades", href: "/escalas/unidades", Icone: Building2, disponivel: true, adminOnly: true },
      { rotulo: "Escala da Unidade (RP)", href: "/escalas/servico/rp", Icone: Radio, disponivel: true, soLugar: true },
      { rotulo: "Livro do Graduado", href: "/livro-graduado", Icone: NotebookPen, disponivel: true, soLivro: true },
    ],
  },
  {
    // ferramentas de apoio para quem está na rua: toda a tropa vê
    titulo: "Serviço Externo",
    cor: "#FB923C",
    itens: [
      // fichas do Contran: consulta de toda a tropa, funciona sem internet
      { rotulo: "Infrações de Trânsito", href: "/infracoes", Icone: TrafficCone, disponivel: true },
    ],
  },
  {
    titulo: "Disciplinar",
    cor: "#F87171",
    itens: [
      { rotulo: "Meus procedimentos", href: "/disciplinar/autos", Icone: ListChecks, disponivel: true, soAutos: true },
      { rotulo: "FATD", href: "/disciplinar/fatd", Icone: Gavel, disponivel: true, soDisc: true },
      { rotulo: "Sindicância", href: "/disciplinar/sindicancia", Icone: Search, disponivel: true, soDisc: true },
      { rotulo: "IPS", href: "/disciplinar/ips", Icone: Siren, disponivel: true, soDisc: true },
      { rotulo: "IPM", href: "/disciplinar/ipm", Icone: Scale, disponivel: true, soDisc: true },
      { rotulo: "Controle", href: "/disciplinar/controle", Icone: LayoutGrid, disponivel: true, soDisc: true },
      { rotulo: "Acervo", href: "/disciplinar/acervo", Icone: FolderOpen, disponivel: true, soDisc: true },
    ],
  },
  {
    titulo: "Centro de Comando",
    cor: "#A78BFA",
    itens: [
      { rotulo: "Controle de Entrada e Saída", href: "/centro-comando", Icone: DoorOpen, disponivel: true, adminOnly: true },
    ],
  },
  {
    titulo: "Administração",
    cor: "#FBBF24",
    itens: [
      { rotulo: "Gerenciar Acessos", href: "/admin/gerar-logins", Icone: UserCog, disponivel: true, adminOnly: true },
    ],
  },
  {
    titulo: "Governança",
    cor: "#94A3B8",
    itens: [
      { rotulo: "Governança e LGPD", href: "/governanca", Icone: Shield, disponivel: true, adminOnly: true },
      { rotulo: "Auditoria", href: "/auditoria", Icone: History, disponivel: true, adminOnly: true },
      { rotulo: "Tentativas de Acesso", href: "/seguranca/tentativas", Icone: ShieldAlert, disponivel: true, adminOnly: true },
    ],
  },
  {
    titulo: "Próximas versões",
    cor: "#64748B",
    itens: [
      // "Histórico Policial Militar" saiu daqui: virou a aba /historico.
      { rotulo: "Motoristas / CNH", Icone: Car, adminOnly: true },
      { rotulo: "Livro do CPU", Icone: NotebookPen, adminOnly: true },
      { rotulo: "RG Militar Digital (via DAL)", Icone: CreditCard, adminOnly: true },
      { rotulo: "P/3", Icone: Crosshair, adminOnly: true },
      { rotulo: "P/4", Icone: Truck, adminOnly: true },
    ],
  },
];

// admin = acesso total. Qualquer outro perfil (ex: "policial") = restrito.
function ehAdmin(perfil?: string | null): boolean {
  return (perfil ?? "").toLowerCase() === "admin";
}

// Acha o rotulo da pagina atual para o breadcrumb e saudacao.
function tituloAtual(pathname: string): string {
  let melhor = "Painel";
  let tam = -1;
  for (const s of NAV) {
    for (const i of s.itens) {
      if (i.href && (pathname === i.href || pathname.startsWith(i.href + "/"))) {
        if (i.href.length > tam) {
          tam = i.href.length;
          melhor = i.rotulo;
        }
      }
    }
  }
  // rotulos fora do NAV
  if (pathname === "/trocar-senha" || pathname.startsWith("/trocar-senha/")) {
    return "Trocar Senha";
  }
  return melhor;
}

function saudacao(): string {
  const h = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })
  ).getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

export default function AppShell({
  userName,
  perfil,
  children,
}: {
  userName: string;
  perfil: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [aberto, setAberto] = useState(false);
  const pagina = tituloAtual(pathname);

  /* PARA ONDE ESTAMOS INDO.
     Toda tela do sistema vai ao banco a cada visita, e o Next mantem a tela
     ATUAL na frente ate a nova ficar pronta. Sem sinal nenhum, o usuario
     clica e parece que nada aconteceu — entao clica de novo. Guardando o
     destino do clique dá para acender o item no menu e correr a barra no
     topo: a espera continua a mesma, mas deixa de parecer travamento. */
  const [indoPara, setIndoPara] = useState<string | null>(null);
  // Chegou: o endereco mudou, entao a tela nova esta na frente.
  useEffect(() => { setIndoPara(null); }, [pathname]);
  useEffect(apagarVencidos, [pathname]);   // rascunho de auto tem dado de cidadão: some em 24 horas
  /* Rede de seguranca: se a navegacao morrer no caminho (erro, sessao caida),
     ninguem fica com a barra correndo para sempre. */
  useEffect(() => {
    if (!indoPara) return;
    const t = setTimeout(() => setIndoPara(null), 15000);
    return () => clearTimeout(t);
  }, [indoPara]);
  /* ESBOÇO: se a tela nova demora mais que um instante, a antiga dá lugar ao
     esboço da que vem, já com o nome dela. A antiga fica só escondida: se a
     troca não acontecer, volta como estava, com o que a pessoa digitou. */
  const [esboco, setEsboco] = useState(false);
  useEffect(() => {
    if (!indoPara) { setEsboco(false); return; }
    const t = setTimeout(() => { setEsboco(true); window.scrollTo(0, 0); }, 220);
    return () => clearTimeout(t);
  }, [indoPara]);
  /* PRÉ-CARGA: o mouse parou em cima de um item do menu -> a tela já começa a
     ser montada no servidor. Até o clique (uns 200-300 ms depois) boa parte da
     espera já passou. O pequeno atraso evita carregar tudo o que o mouse
     apenas atravessa. No celular, começa no toque. */
  const router = useRouter();
  const preCarga = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preCarregar = (href: string, atraso = 120) => {
    if (href === pathname) return;
    if (preCarga.current) clearTimeout(preCarga.current);
    preCarga.current = setTimeout(() => { preCarga.current = null; router.prefetch(href); }, atraso);
  };
  const cancelarPreCarga = () => {
    if (preCarga.current) { clearTimeout(preCarga.current); preCarga.current = null; }
  };
  useEffect(() => cancelarPreCarga, []);
  const irPara = (href: string, e?: React.MouseEvent) => {
    setAberto(false);
    // Ctrl/Shift + clique abre em outra aba: esta aqui não vai a lugar nenhum.
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
    // Clicar na tela em que ja se esta nao navega — nao acende nada.
    if (href !== pathname) setIndoPara(href);
  };
  const admin = ehAdmin(perfil);
  const primeiroNome = (userName || "").split(" ")[0] || "Usuário";

  // Busca o efetivoId e se ja tem foto, para montar o avatar (sem que as
  // paginas precisem passar isso). Roda uma vez ao carregar.
  const [meuEfetivoId, setMeuEfetivoId] = useState<string | null>(null);
  const [tenhoFoto, setTenhoFoto] = useState(false);
  const [versaoFoto, setVersaoFoto] = useState<string | null>(null);
  const [meuNome, setMeuNome] = useState<string>("");
  const [meuLugar, setMeuLugar] = useState<{ noId: string; rotulo: string } | null>(null);
  const [meuLivro, setMeuLivro] = useState(false);
  const [meuDisc, setMeuDisc] = useState(false);
  const [meusAutos, setMeusAutos] = useState(false);
  const [euPronto, setEuPronto] = useState(false);   // já sabemos o que esta pessoa acessa
  useEffect(() => {
    let vivo = true;
    const aplicar = (d: DadosEu) => {
      if (!vivo) return;
      setMeuEfetivoId(d.efetivoId ?? null);
      setTenhoFoto(!!d.temFoto);
      setVersaoFoto(d.fotoH ?? null);
      setMeuNome(d.nomeExibicao || "");
      setMeuLugar(d.lugar ?? null);
      setMeuLivro(!!d.livroGraduado);
      setMeuDisc(!!d.disciplinar);
      setMeusAutos(!!d.meusAutos);
      setEuPronto(true);
    };
    // Já buscado nesta aba (lib/euCache): mostra na hora, sem ir ao servidor
    // a cada tela; só busca de novo quando a cópia vence.
    const guardado = euGuardado(userName);
    if (guardado) aplicar(guardado.dados);
    if (!guardado || guardado.vencido) {
      fetch("/api/eu")
        .then((r) => r.json())
        .then((d: DadosEu) => {
          guardarEu(userName, d);
          aplicar(d);
        })
        .catch(() => {});
    }
    return () => { vivo = false; };
  }, [userName]);
  // Cmt/Sargenteante de lugar: não-admin que tem uma unidade vinculada.
  const souLugar = !admin && !!meuLugar;

  // Nome a exibir no cabecalho: usa "Posto + nome de guerra" da ficha quando
  // disponivel; enquanto carrega, cai no primeiro nome do login.
  const nomeExibir = meuNome || primeiroNome;

  // Secoes ja filtradas pelo perfil; secoes que ficaram vazias somem.
  const secoesVisiveis = NAV
    .map((secao) => ({
      ...secao,
      itens: secao.itens
        .filter((item) => {
          if (item.soLivro) return meuLivro;               // só quem tem acesso ao Livro do Graduado
          if (item.soAutos) return meusAutos;              // encarregado ou escrivão de algum procedimento
          if (item.soDisc) return meuDisc;                 // só Cmt, Subcmt, Cmt FT, P/1 (encargos)
          if (item.soLugar) return souLugar;               // só comando de lugar
          return admin ? !item.policialOnly : (!item.adminOnly || (souLugar && item.lugarOk));
        })
        // O policial vai direto para a propria tela de certidoes. Sem isto, o
        // link "/promocoes" faz um redirect no servidor ate
        // "/promocoes/minhas-certidoes", e esse pulo extra causava o "flash
        // branco" ao abrir a aba. Levar direto ao destino elimina o pulo.
        .map((item) =>
          !admin && item.href === "/promocoes"
            ? { ...item, href: "/promocoes/minhas-certidoes" }
            : item
        ),
    }))
    .filter((secao) => secao.itens.length > 0);

  // as telas do menu desta pessoa: a busca do topo também acha por elas
  const telasBusca = secoesVisiveis.flatMap((s) =>
    s.itens.filter((i) => i.href && i.disponivel).map((i) => ({ rotulo: i.rotulo, href: i.href! })));

  const sidebar = (
    <div className="ui-glass flex h-full w-60 flex-col border-r border-white/5 text-white">
      {/* logo */}
      <div className="flex items-center gap-3 border-b border-white/5 px-5 py-5">
        <Image
          src="/login/brasao-18bpm.png"
          alt="18º BPM"
          width={38}
          height={46}
          className="drop-shadow"
        />
        <div>
          <p className="text-sm font-extrabold leading-tight tracking-wide">
            SIGEP-<span className="text-[#D4AF37]">18BPM</span>
          </p>
          <p className="text-[10px] uppercase leading-tight tracking-wider text-[#94A3B8]">
            Gestão de Efetivo
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {secoesVisiveis.map((secao) => {
          /* A cor da seção fica no ÍCONE, nunca no texto: assim o bloco se
             identifica de longe e o rótulo continua legível. O item ativo
             puxa o dourado do sistema, para não competir com a seção. */
          const corSecao = secao.cor || "#94A3B8";
          return (
          <div key={secao.titulo} className="mb-5">
            <p
              className="flex items-center gap-2 px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#94A3B8]/60"
            >
              <span
                aria-hidden
                className="h-[3px] w-[3px] shrink-0 rounded-full"
                style={{ ...fundo(corSecao), boxShadow: corSombra(`0 0 6px ${corSecao}`) }}
              />
              {secao.titulo}
            </p>
            <ul className="space-y-1">
              {secao.itens.map((item) => {
                const ativo =
                  !!item.href &&
                  (pathname === item.href || pathname.startsWith(item.href + "/"));

                if (item.disponivel && item.href) {
                  // Item clicado, tela ainda a caminho: acende e roda.
                  const indo = indoPara === item.href;
                  return (
                    <li key={item.rotulo}>
                      <Link
                        href={item.href}
                        onClick={(e) => irPara(item.href!, e)}
                        onMouseEnter={() => preCarregar(item.href!)}
                        onMouseLeave={cancelarPreCarga}
                        onTouchStart={() => preCarregar(item.href!, 0)}
                        aria-current={ativo ? "page" : undefined}
                        aria-busy={indo || undefined}
                        className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                          ativo
                            ? "ui-nav-ativo font-semibold text-white"
                            : indo
                              ? "bg-white/10 text-white"
                              : "text-[#94A3B8] hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        {indo ? (
                          <Loader2 className="h-[18px] w-[18px] shrink-0 animate-spin" style={{ color: corTexto("#D4AF37") }} />
                        ) : (
                          <item.Icone
                            className="h-[18px] w-[18px] shrink-0 transition-opacity"
                            style={{
                              color: corTexto(ativo ? "#D4AF37" : corSecao),
                              // fora do item ativo a cor entra suave: marca o
                              // bloco sem transformar a barra num arco-íris
                              opacity: ativo ? 1 : 0.75,
                            }}
                          />
                        )}
                        {item.rotulo}
                      </Link>
                    </li>
                  );
                }

                return (
                  <li key={item.rotulo}>
                    <div className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-[#94A3B8]/40">
                      <item.Icone
                        className="h-[18px] w-[18px] shrink-0"
                        style={{ color: corTexto(corSecao), opacity: 0.45 }}
                      />
                      {item.rotulo}
                      <span className="ml-auto rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#94A3B8]/60">
                        em breve
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          );
        })}

        {/* Conta: visivel a todos os perfis */}
        <div className="mb-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#94A3B8]/60">
            Conta
          </p>
          <ul className="space-y-1">
            <li>
              <Link
                href="/trocar-senha"
                onClick={() => setAberto(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  pathname === "/trocar-senha" || pathname.startsWith("/trocar-senha/")
                    ? "ui-nav-ativo font-semibold text-white"
                    : "text-[#94A3B8] hover:bg-white/5 hover:text-white"
                }`}
              >
                <KeyRound
                  className={`h-[18px] w-[18px] ${
                    pathname === "/trocar-senha" || pathname.startsWith("/trocar-senha/")
                      ? "text-[#D4AF37]"
                      : ""
                  }`}
                />
                Trocar Senha
              </Link>
            </li>
            <UsoSemInternet usuario={userName} efetivoId={meuEfetivoId} admin={admin} pronto={euPronto} />
          </ul>
        </div>
      </nav>

      <div className="border-t border-white/5 px-5 py-3 text-[10px] text-[#94A3B8]/50">
        18º BPM · Presidente Dutra - MA
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#08111F] text-white">
      {/* A barra de progresso no topo é global agora (components/NavProgress,
          no layout): acende em qualquer link interno, não só no menu. */}

      <aside className="sticky top-0 hidden h-screen md:block">{sidebar}</aside>

      {aberto && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setAberto(false)} />
          <div className="absolute left-0 top-0 h-full">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="ui-glass sticky top-0 z-30 flex items-center gap-3 border-b border-white/5 px-4 py-4">
          {/* breadcrumb + saudacao */}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <span>SIGEP</span>
              <ChevronRight className="h-3 w-3" />
              <span className="truncate text-white/80">{pagina}</span>
            </div>
            <p className="line-clamp-2 text-sm font-semibold leading-tight text-white">
              {/* no celular só o nome: com a saudação ele não cabia */}
              <span className="hidden sm:inline">{saudacao()}, </span>{nomeExibir}
            </p>
          </div>

          <BuscaGlobal telas={telasBusca} admin={admin} />

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            {admin && <AcoesRapidas isAdmin={true} />}
            {/* No celular o relógio espremia a saudação até um texto passar
                por cima do outro — e o celular já mostra a hora. */}
            <div className="hidden sm:block">
              <Relogio />
            </div>

            <BotaoAa />
            <SinoNotificacoes />
            {/* "falta você neste requerimento" — uma vez por login */}
            <AvisoAoEntrar nome={(nomeExibir || "").replace(/\.$/, "")} />
            {/* vídeo de novidades e Feliz Natal: a cada login, até 31/12/2026 */}
            <VideoNovidades completo={euPronto ? meuDisc : null} />

            <div className="hidden items-center gap-3 border-l border-white/10 pl-4 sm:flex">
              <div className="text-right leading-tight">
                <p className="text-sm font-semibold text-white">{nomeExibir}</p>
                <p className="text-[11px] uppercase tracking-wide text-[#D4AF37]">
                  {perfil}
                </p>
              </div>
              <AvatarPerfil
                efetivoId={meuEfetivoId}
                inicial={(admin ? "P" : (primeiroNome.charAt(0) || "P")).toUpperCase()}
                temFoto={tenhoFoto}
                versaoFoto={versaoFoto}
                podeEditar={!!meuEfetivoId}
                tamanho={46}
              />
            </div>

            <RelogioInatividade minutos={admin ? 60 : 30} />

            <Link
              href="/trocar-senha"
              title="Trocar senha"
              onClick={(e) => irPara("/trocar-senha", e)}
              className="hidden items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1.5 text-sm text-[#94A3B8] transition hover:border-[#D4AF37]/40 sm:flex sm:px-3 hover:bg-[#D4AF37]/10 hover:text-[#D4AF37]"
            >
              {indoPara === "/trocar-senha"
                ? <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
                : <KeyRound className="h-4 w-4" />}
              <span className="hidden sm:inline">Senha</span>
            </Link>

            <button
              onClick={async () => {
                await apagarCopias();   // modo sem internet: sair apaga o que ficou no aparelho
                if (!navigator.onLine) { window.location.href = "/offline.html"; return; }
                signOut({ callbackUrl: "/login" });
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1.5 text-sm text-[#94A3B8] transition hover:border-red-500/40 sm:px-3 hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          {esboco && indoPara && <Esboco titulo={tituloAtual(indoPara)} />}
          <div className={esboco ? "hidden print:block" : "contents"}>{children}</div>
        </main>
        {/* espaço para a barra de baixo não cobrir o fim da tela */}
        <div aria-hidden className="espaco-barra-celular md:hidden" />
      </div>

      <BarraCelular admin={admin} caminho={pathname} indoPara={indoPara} aoIr={irPara} aoMenu={() => setAberto((a) => !a)} menuAberto={aberto} />

      {/* A bolha do chat flutuante saiu daqui: ela consultava o banco em TODA
          tela, de todo usuário (contatos de 45 em 45 s e a procura de
          ligação de 2,5 em 2,5 s), e pesava na cota de tráfego do Neon. O chat
          continua na tela própria (menu Chat); mensagem nova aparece no sino. */}
    </div>
  );
}