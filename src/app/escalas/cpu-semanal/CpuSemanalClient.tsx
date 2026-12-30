"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CarimboSigep from "@/components/CarimboSigep";
import { naoAfasta, jmsDoDia, textoJms } from "@/lib/escalaMotor";
import { useGravacao } from "@/lib/gravacaoEscala";
import { avisar } from "@/components/Avisos";
import { comTema, corBorda, corTexto, fundo, letra } from "@/lib/tema";

/* =========================================================================
   Escala de Serviço SEMANAL do CPU (paisagem) — no padrão da Escala Diária.
   UMA SEMANA POR PÁGINA. Tudo editável (nome, telefone, permuta na mesma caixa).
   Nomes arrastaveis entre os dias. Brasoes clicaveis. VISTO do Cmt ao lado do
   titulo (canto inferior esquerdo). Overrides salvos em /api/cpu-permutas.
   ========================================================================= */

type Afastamento = { militar: string; tipo: string; inicio: string; fim: string };
type Cadastro = { cpu: string[]; afastamentos: Afastamento[]; refCpuISO: string; cpuOverrides?: Record<string, string> };
type Militar = { id: string; postoGrad: string; numeroBarra: string; nome: string; nomeGuerra: string; telefone?: string; quadro?: string };
type Chefe = { nome: string; funcao: string; assinatura?: string; assinarGov?: boolean; cmtAssinatura?: string; cmtModo?: "imagem" | "sigep" | "gov"; comandante?: string };
type AssRec = { id: string; token: string; nome: string; cargo: string; em: string };
type Override = { nome?: string; fone?: string; permuta?: string };
type Brasoes = { pmma: string; ma: string; bpm: string };

const DAY = 86400000;
const parseISO = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
const diasEntre = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / DAY);
const proxDia = (iso: string) => toISO(new Date(parseISO(iso).getTime() + DAY));
const somaDias = (iso: string, n: number) => toISO(new Date(parseISO(iso).getTime() + n * DAY));

const DIAS_SEMANA = ["DOMINGO", "SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA", "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO"];
function brData(iso: string) { return iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso; }

const ABREV: { re: RegExp; abbr: string }[] = [
  { re: /tenente[-\s]?coronel/i, abbr: "TC PM" }, { re: /coronel/i, abbr: "Cel PM" }, { re: /major/i, abbr: "Maj PM" },
  { re: /capit[aã]o/i, abbr: "Cap PM" }, { re: /1.?\s*tenente|primeiro\s+tenente/i, abbr: "1º Ten PM" },
  { re: /2.?\s*tenente|segundo\s+tenente/i, abbr: "2º Ten PM" }, { re: /aspirante/i, abbr: "Asp Of PM" },
  { re: /subtenente|sub\s*tenente/i, abbr: "Sub Ten PM" }, { re: /1.?\s*sargento/i, abbr: "1º Sgt PM" },
  { re: /2.?\s*sargento/i, abbr: "2º Sgt PM" }, { re: /3.?\s*sargento/i, abbr: "3º Sgt PM" },
  { re: /cabo/i, abbr: "Cb PM" }, { re: /soldado/i, abbr: "Sd PM" },
];
function abreviaPosto(p: string) { p = (p || "").trim(); for (const a of ABREV) if (a.re.test(p)) return a.abbr; return p; }
function ehOficial(p: string) { if (/sub\s*ten/i.test(p)) return false; return /\bTC\b|\bCel\b|\bMaj\b|\bCap\b|\bAsp\b|\d\S*\s*Ten/i.test(p); }
function cap(s: string) { const t = (s || "").trim().toLowerCase(); if (!t) return ""; const lig = new Set(["da", "de", "do", "das", "dos", "e"]); return t.split(/\s+/).map((w, i) => (i > 0 && lig.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" "); }
function nomeCpu(m: Militar): string {
  let posto = abreviaPosto(m.postoGrad || "");
  const q = (m.quadro || "").trim().toUpperCase();
  if (q && ehOficial(posto)) posto = posto.replace(/\bPM\b/, q);
  return [posto, cap(m.nomeGuerra || m.nome || "")].filter(Boolean).join(" ").trim();
}
function fone(t: string) { const s = (t || "").replace(/\D/g, ""); if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`; if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`; return (t || "").trim(); }

// Ausente no dia. JMS nao conta: o oficial em JMS esta pronto (com restricao),
// entra no rodizio e so leva a marca JMS na tela; o baixado do servico ativo
// sai (ver lib/escalaMotor).
function afastado(id: string, data: string, lista: Afastamento[]) { return lista.some((a) => !naoAfasta(a) && a.militar === id && data >= a.inicio && data <= a.fim); }
function rodizio(pool: string[], dataAlvo: string, afast: Afastamento[], ref: string): string {
  if (pool.length === 0 || dataAlvo < ref) return "";
  const ultimo: Record<string, string> = {};
  let alvo = "";
  const ordena = (arr: string[]) => arr.slice().sort((x, y) => {
    const lx = ultimo[x] ? parseISO(ultimo[x]).getTime() : 0, ly = ultimo[y] ? parseISO(ultimo[y]).getTime() : 0;
    if (lx !== ly) return lx - ly; return pool.indexOf(x) - pool.indexOf(y);
  });
  for (let d = ref; d <= dataAlvo; d = proxDia(d)) {
    const restOK = (m: string) => !ultimo[m] || diasEntre(ultimo[m], d) >= 3;
    let esc = ordena(pool.filter((m) => !afastado(m, d, afast) && restOK(m)))[0] || "";
    if (!esc) esc = ordena(pool.filter((m) => !afastado(m, d, afast)))[0] || "";
    if (esc) ultimo[esc] = d;
    if (d === dataAlvo) alvo = esc;
  }
  return alvo;
}

const ORG = [
  "ESTADO DO MARANHÃO", "SECRETARIA DE ESTADO DA SEGURANÇA PÚBLICA", "POLÍCIA MILITAR DO MARANHÃO",
  "COMANDO DO POLICIAMENTO DE ÁREA I/2", "18º BATALHÃO DE POLÍCIA MILITAR",
  "Rua do Sol, S/N, Cohab, Presidente Dutra-MA, CEP-65.760-000",
  "(99) 98509-5005(Permanência) – 18batalhaopmma@gmail.com",
];
// Padrao do 18º BPM: esquerda 190 anos PMMA · centro Governo do Estado (armas
// do MA) · direita 18º BPM. Mesmo padrao da Escala Diaria.
const BRASOES_PADRAO: Brasoes = { pmma: "/brasoes/pmma-190.jpg", ma: "/brasao-estado-ma.png", bpm: "/brasoes/brasao-18bpm.png" };

// A semana do CPU vai de TERÇA a SEGUNDA (começa na terça-feira).
// Deslocamento até a terça da semana que contém a data (getDay: dom=0..sáb=6).
function difAteTerca(g: number): number {
  let diff = 2 - g; // terça=2
  if (diff > 0) diff -= 7; // se cair no futuro (dom/seg), volta para a terça anterior
  return diff;
}
function tercaDaSemana(): string {
  const h = new Date();
  return toISO(new Date(h.getTime() + difAteTerca(h.getDay()) * DAY));
}

const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Terças-feiras de cada semana do mês de referência (1ª, 2ª, ... até 5ª/6ª).
function semanasDoMes(refISO: string): { rotulo: string; iso: string }[] {
  const d = parseISO(refISO);
  const ano = d.getFullYear(), mes = d.getMonth();
  const primeiro = new Date(ano, mes, 1);
  let ter = new Date(primeiro.getTime() + difAteTerca(primeiro.getDay()) * DAY); // terça da semana do dia 1
  const ultimo = new Date(ano, mes + 1, 0);
  const out: { rotulo: string; iso: string }[] = [];
  let n = 1;
  while (ter <= ultimo && n <= 6) {
    out.push({ rotulo: `${n}ª`, iso: toISO(ter) });
    ter = new Date(ter.getTime() + 7 * DAY);
    n++;
  }
  return out;
}

/* Celula editavel que imprime o proprio texto (contentEditable). */
function Editavel({ value, onChange, className, placeholder }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  const ref = (el: HTMLSpanElement | null) => { if (el && el.innerText !== (value || "")) el.innerText = value || ""; };
  return (
    <span ref={ref} contentEditable suppressContentEditableWarning data-ph={placeholder || ""}
      onInput={(e) => onChange(e.currentTarget.innerText)}
      className={"cpuw-edit " + (className || "")} />
  );
}

export default function CpuSemanalClient() {
  const [cad, setCad] = useState<Cadastro | null>(null);
  /* Afastamentos vindos do PLANO (férias, licença-prêmio, férias avulsas, JMS
     com data e situação da ficha). Ficam SEPARADOS do `cad`: o `cad` é gravado
     de volta em /api/escala-config, e misturar aqui congelaria no cadastro um
     afastamento que é calculado. Sem isto, o rodízio do CPU só pulava quem
     alguém tinha lembrado de cadastrar à mão — quem estava de férias pelo
     plano continuava entrando na escala. */
  const [planoAfast, setPlanoAfast] = useState<Afastamento[]>([]);
  useEffect(() => {
    fetch("/api/escala/afastamentos-plano")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d?.afastamentos)) setPlanoAfast(d.afastamentos as Afastamento[]); })
      .catch(() => {});
  }, []);

  const [efMap, setEfMap] = useState<Record<string, Militar>>({});
  const [chefe, setChefe] = useState<Chefe>({ nome: "", funcao: "", assinatura: "", assinarGov: false, cmtAssinatura: "/brasoes/assinatura-cmt.png" });
  // Garante que o início caia sempre numa TERÇA (semana terça→segunda).
  // Ajusta para a terça da semana; rejeita valores inválidos/corrompidos
  // (ex.: data vazia ou "1899") voltando para a semana atual — auto-recupera.
  const snapTerca = (iso: string) => {
    const d = parseISO(iso);
    const y = d.getFullYear();
    if (isNaN(d.getTime()) || y < 2000 || y > 2100) return tercaDaSemana();
    return toISO(new Date(d.getTime() + difAteTerca(d.getDay()) * DAY));
  };
  const [inicio, setInicioRaw] = useState<string>(() => {
    // lembra a ultima semana em que o usuario mexeu (nao volta sempre para hoje)
    if (typeof window !== "undefined") {
      const s = localStorage.getItem("sigep_cpu_ultima_semana");
      if (s) return snapTerca(s); // snapTerca ja rejeita valor invalido/corrompido
    }
    return tercaDaSemana();
  });
  const setInicio = (iso: string) => { if (iso) setInicioRaw(snapTerca(iso)); };
  useEffect(() => { try { localStorage.setItem("sigep_cpu_ultima_semana", inicio); } catch { /* ignore */ } }, [inicio]);
  const [ov, setOv] = useState<Record<string, Override>>({});
  const [brasoes, setBrasoes] = useState<Brasoes>(BRASOES_PADRAO);
  const [drag, setDrag] = useState<string | null>(null);
  const [editCpu, setEditCpu] = useState<string | null>(null);
  const [buscaCpu, setBuscaCpu] = useState("");
  // Visto do Cmt pela assinatura avançada SIGEP (lote, por semana). assCmt é
  // indexado pela TERÇA (início) de cada semana.
  const [assCmt, setAssCmt] = useState<Record<string, AssRec>>({});
  const [assinarAberto, setAssinarAberto] = useState(false);
  const [selSem, setSelSem] = useState<Set<string>>(new Set());
  const [senhaAss, setSenhaAss] = useState("");
  const [assinando, setAssinando] = useState(false);
  const [assMsg, setAssMsg] = useState("");
  const salvarTimer = useRef<any>(null);
  const brasoesTimer = useRef<any>(null);
  // grava sozinho, sem apagar o que outra tela gravou no meio (lib/gravacaoEscala)
  const gravCad = useGravacao<Cadastro>({
    url: "/api/escala-config", campo: "cad", valor: cad, setValor: (f) => setCad((c) => (c ? f(c) : c)), atraso: 600,
    falha: "Não consegui salvar a troca do CPU no servidor.", aoFalhar: (t) => avisar(t),
  });

  useEffect(() => {
    fetch("/api/escala-config").then((r) => r.ok ? r.json() : null).then((d) => { if (d?.cad) { gravCad.definir(d.cad, String(d.versao || "")); setCad(d.cad); } }).catch(() => {});
    fetch("/api/efetivo").then((r) => r.ok ? r.json() : null).then((d) => {
      const m: Record<string, Militar> = {}; for (const x of (d?.efetivo || [])) m[x.id] = x; setEfMap(m);
    }).catch(() => {});
    fetch("/api/escala-chefe").then((r) => r.ok ? r.json() : null).then((d) => { if (d) setChefe({ nome: d.nome || "", funcao: d.funcao || "", assinatura: d.assinatura || "", assinarGov: d.assinarGov === true, cmtAssinatura: d.cmtAssinatura || "/brasoes/assinatura-cmt.png", cmtModo: (["imagem", "sigep", "gov"].includes(d.cmtModo) ? d.cmtModo : "sigep"), comandante: d.comandante || "" }); }).catch(() => {});
    fetch("/api/cpu-permutas").then((r) => r.ok ? r.json() : null).then((d) => { if (d?.permutas && typeof d.permutas === "object") setOv(d.permutas); }).catch(() => {});
    fetch("/api/cpu-brasoes").then((r) => r.ok ? r.json() : null).then((d) => { if (d?.brasoes) setBrasoes((b) => ({ pmma: d.brasoes.pmma || b.pmma, ma: d.brasoes.ma || b.ma, bpm: d.brasoes.bpm || b.bpm })); }).catch(() => {});
  }, []);

  const salvarOv = (np: Record<string, Override>) => {
    if (salvarTimer.current) clearTimeout(salvarTimer.current);
    salvarTimer.current = setTimeout(() => {
      fetch("/api/cpu-permutas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permutas: np }) }).catch(() => {});
    }, 700);
  };
  const setOverride = (iso: string, patch: Override) => {
    setOv((prev) => {
      const atual = { ...(prev[iso] || {}) };
      for (const [k, v] of Object.entries(patch)) { if (v && v.trim()) (atual as any)[k] = v; else delete (atual as any)[k]; }
      const np = { ...prev };
      if (Object.keys(atual).length) np[iso] = atual; else delete np[iso];
      salvarOv(np);
      return np;
    });
  };
  const aplicar = (mapa: Record<string, Override>) => {
    setOv((prev) => {
      const np = { ...prev };
      for (const [iso, patch] of Object.entries(mapa)) {
        const atual: Override = {};
        (["nome", "fone", "permuta"] as const).forEach((k) => { const v = patch[k]; if (v && v.trim()) atual[k] = v; });
        if (Object.keys(atual).length) np[iso] = atual; else delete np[iso];
      }
      salvarOv(np);
      return np;
    });
  };

  const auto = (iso: string) => {
    if (!cad) return { nome: "", fone: "" };
    const id = rodizio(cad.cpu || [], iso, [...(cad.afastamentos || []), ...planoAfast], cad.refCpuISO || iso);
    const m = id ? efMap[id] : null;
    return { nome: m ? nomeCpu(m) : "", fone: m ? fone(m.telefone || "") : "" };
  };
  // ID efetivo do CPU no dia: excecao da escala (cad.cpuOverrides) > rodizio.
  // "" = ninguem; "__FOLGA__" = folga. Fonte UNICA, igual escala diaria/mapa.
  const effIdCpu = (iso: string): string => {
    const v = cad?.cpuOverrides?.[iso];
    if (v !== undefined) return v;
    if (!cad) return "";
    return rodizio(cad.cpu || [], iso, [...(cad.afastamentos || []), ...planoAfast], cad.refCpuISO || iso) || "";
  };
  const nomeDe = (iso: string) => {
    const v = cad?.cpuOverrides?.[iso];
    if (v !== undefined) return v === "" ? "" : (v.startsWith("__FOLGA") ? "Folga" : (efMap[v] ? nomeCpu(efMap[v]) : v));
    return ov[iso]?.nome ?? auto(iso).nome;
  };
  const foneDe = (iso: string) => {
    const v = cad?.cpuOverrides?.[iso];
    if (v !== undefined) {
      if (v && !v.startsWith("__FOLGA") && efMap[v]) return ov[iso]?.fone ?? fone(efMap[v].telefone || "");
      return ov[iso]?.fone ?? "";
    }
    return ov[iso]?.fone ?? auto(iso).fone;
  };
  const permDe = (iso: string) => ov[iso]?.permuta ?? "";
  /* JMS do oficial de dia — de quem SERVE: sem permuta, e sem um nome trocado
     à mão que seja de outra pessoa. Leva a marca JMS só na tela (no-print). */
  const jmsDoCpu = (iso: string) => {
    if (!cad || permDe(iso)) return null;
    const id = effIdCpu(iso);
    if (!id || id.startsWith("__FOLGA")) return null;
    const m = efMap[id];
    const nomeMao = cad.cpuOverrides?.[iso] === undefined ? ov[iso]?.nome : undefined;
    if (nomeMao && m && nomeMao !== nomeCpu(m)) return null;
    return jmsDoDia(id, iso, [...(cad.afastamentos || []), ...planoAfast]);
  };

  // Grava a excecao do CPU no MESMO lugar da escala/mapa (cad.cpuOverrides),
  // entao reflete na escala diaria, no mapa e na impressao (fonte unica).
  const setCpuEscala = (iso: string, val: string | null) => setCad((c) => {
    if (!c) return c;
    const o = { ...(c.cpuOverrides || {}) };
    if (val === null) delete o[iso]; else o[iso] = val;
    const nc = { ...c, cpuOverrides: o };
    return nc;
  });

  const soltar = (target: string) => {
    if (!drag || drag === target) { setDrag(null); return; }
    const a = effIdCpu(drag), b = effIdCpu(target);
    setCad((c) => {
      if (!c) return c;
      const o = { ...(c.cpuOverrides || {}) };
      o[target] = a; o[drag] = b; // troca os oficiais entre os dois dias
      const nc = { ...c, cpuOverrides: o };
      return nc;
    });
    // troca tambem fone/permuta manuais (ov) entre os dias
    aplicar({ [target]: { fone: ov[drag]?.fone || "", permuta: ov[drag]?.permuta || "" }, [drag]: { fone: ov[target]?.fone || "", permuta: ov[target]?.permuta || "" } });
    setDrag(null);
  };

  const salvarBrasoes = (novo: Brasoes) => {
    setBrasoes(novo);
    if (brasoesTimer.current) clearTimeout(brasoesTimer.current);
    brasoesTimer.current = setTimeout(() => {
      fetch("/api/cpu-brasoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brasoes: novo }) }).catch(() => {});
    }, 500);
  };
  const pickBrasao = (key: keyof Brasoes) => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => salvarBrasoes({ ...brasoes, [key]: String(rd.result) }); rd.readAsDataURL(f); };
    inp.click();
  };
  const BrasaoImg = ({ k, cls }: { k: keyof Brasoes; cls: string }) => (
    <div className={"cpuw-brasao " + cls} onClick={() => pickBrasao(k)} title="Clique para trocar a logomarca">
      {brasoes[k] ? <img src={brasoes[k]} alt="" /> : <span className="cpuw-brasao-ph no-print">logo</span>}
    </div>
  );

  const semanas = useMemo(() => [0, 1, 2, 3].map((w) => Array.from({ length: 7 }, (_, i) => somaDias(inicio, w * 7 + i))), [inicio]);
  const inicioSemanas = useMemo(() => semanas.map((s) => s[0]), [semanas]);

  // Carrega o visto do Cmt (avançada SIGEP) de cada semana visível.
  const carregarAssCmt = useMemo(() => async () => {
    const out: Record<string, AssRec> = {};
    await Promise.all(inicioSemanas.map(async (ini) => {
      try {
        const r = await fetch(`/api/assinatura-sigep?tipo=cpu_semanal&ref=${encodeURIComponent(ini)}`);
        if (!r.ok) return;
        const d = await r.json();
        const cmt = (d?.assinaturas || []).find((a: any) => a.papel === "cmt");
        if (cmt) out[ini] = cmt;
      } catch { /* ignore */ }
    }));
    setAssCmt(out);
  }, [inicioSemanas]);
  useEffect(() => { carregarAssCmt(); }, [carregarAssCmt]);

  const rotuloSemana = (ini: string) => `${brData(ini)} a ${brData(somaDias(ini, 6))}`;
  const abrirAssinar = () => { setSelSem(new Set(inicioSemanas)); setSenhaAss(""); setAssMsg(""); setAssinarAberto(true); };
  const assinarCmt = async () => {
    const alvos = inicioSemanas.filter((i) => selSem.has(i));
    if (!alvos.length) { setAssMsg("Selecione ao menos uma semana."); return; }
    if (!senhaAss) { setAssMsg("Digite sua senha para assinar."); return; }
    setAssinando(true); setAssMsg("");
    try {
      const itens = alvos.map((ini) => ({
        tipo: "cpu_semanal", ref: ini,
        conteudo: JSON.stringify({ semana: ini, fim: somaDias(ini, 6) }),
        resumo: `Escala Semanal CPU · ${rotuloSemana(ini)}`,
      }));
      const r = await fetch("/api/assinatura-sigep", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ papel: "cmt", senha: senhaAss, itens }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setAssMsg(d?.error || "Falha ao assinar."); setAssinando(false); return; }
      setAssMsg(`✅ ${d.assinaturas?.length || alvos.length} semana(s) assinada(s) pela avançada SIGEP.`);
      setSenhaAss("");
      await carregarAssCmt();
    } catch { setAssMsg("Falha ao assinar."); }
    finally { setAssinando(false); }
  };

  const Pagina = ({ dias, ultima }: { dias: string[]; ultima: boolean }) => (
    <div data-papel className={"cpuw-paper" + (ultima ? "" : " quebra")}>
      <div className="cpuw-hdr">
        <BrasaoImg k="pmma" cls="cpuw-hleft" />
        <div className="cpuw-center">
          <BrasaoImg k="ma" cls="cpuw-hma" />
          <div className="cpuw-org">{ORG.map((l, i) => <div key={i} className={i === 4 ? "s" : ""}>{l}</div>)}</div>
        </div>
        <BrasaoImg k="bpm" cls="cpuw-hright" />
      </div>

      <div className="cpuw-titw">
        <div className="cpuw-visto">
          <div className="cpuw-visto-t">VISTO</div>
          {assCmt[dias[0]]
            ? <CarimboSigep nome={assCmt[dias[0]].nome} cargo="Cmt. do 18º BPM" largura="46mm" escala={0.8} assinatura={{ id: assCmt[dias[0]].id, token: assCmt[dias[0]].token }} />
            : (chefe.cmtModo || "sigep") === "sigep"
            ? <CarimboSigep nome={chefe.comandante || ""} cargo="Cmt. do 18º BPM" largura="56mm" />
            : (chefe.cmtModo || "sigep") === "gov"
            ? <div className="cpuw-visto-esp" />
            : (chefe.cmtAssinatura ? <img src={chefe.cmtAssinatura} alt="" className="cpuw-visto-img" /> : <div className="cpuw-visto-esp" />)}
          <div className="cpuw-visto-c">Cmt. do 18º BPM</div>
        </div>
        <div className="cpuw-titulo">ESCALA DE SERVIÇO SEMANAL CPU (18º BPM)</div>
      </div>

      <table className="cpuw-tab"><tbody>
        <tr>{dias.map((iso) => (
          <td key={iso} className="cpuw-hd">
            <div>{DIAS_SEMANA[parseISO(iso).getDay()]}</div>
            <div>({brData(iso)})</div>
          </td>
        ))}</tr>
        <tr>{dias.map((iso) => (
          <td key={iso} className={"cpuw-nome" + (drag ? " alvo" : "")} onDragOver={(e) => e.preventDefault()} onDrop={() => soltar(iso)}>
            <span className="cpuw-grip no-print" draggable onDragStart={() => setDrag(iso)} onDragEnd={() => setDrag(null)} title="Arraste para mover este oficial para outro dia">⠿</span>
            <span className="cpuw-nome-t cpuw-pick" onClick={() => { setBuscaCpu(""); setEditCpu(iso); }} title={jmsDoCpu(iso) ? `${textoJms(jmsDoCpu(iso))} (não sai na impressão) · clique para escolher o oficial de dia` : "Clique para escolher o oficial de dia"}>
              {nomeDe(iso) || <span className="cpuw-ph no-print">escolher oficial</span>}
              {nomeDe(iso) && jmsDoCpu(iso) && <span className="cpuw-jms no-print">JMS</span>}
            </span>
            {permDe(iso) && <span className="cpuw-perm only-print"> (PERMUTA- {permDe(iso)})</span>}
            <span className="cpuw-perm-edit no-print">(PERMUTA- <Editavel value={permDe(iso)} onChange={(v) => setOverride(iso, { permuta: v })} className="cpuw-perm-in" placeholder="substituto" />)</span>
          </td>
        ))}</tr>
        <tr>{dias.map((iso) => (
          <td key={iso} className="cpuw-fone"><Editavel value={foneDe(iso)} onChange={(v) => setOverride(iso, { fone: v })} placeholder="telefone" /></td>
        ))}</tr>
      </tbody></table>

      <div className="cpuw-ass">
        {chefe.assinarGov ? <div className="cpuw-ass-esp" />
          : chefe.assinatura ? <img className="cpuw-ass-img" src={chefe.assinatura} alt="" /> : <div className="cpuw-ass-esp" />}
        <div className="cpuw-ass-nome">{chefe.nome || "—"}</div>
        <div className="cpuw-ass-func">{chefe.funcao || ""}</div>
      </div>
    </div>
  );

  return (
    <div className="cpuw-wrap">
      <style dangerouslySetInnerHTML={{ __html: comTema(CSS) }} />

      <div className="cpuw-bar no-print">
        <a className="cpuw-btn" href="/escalas/servico/cpu">← Voltar</a>
        <button className="cpuw-btn" title="Mês anterior" onClick={() => { const d = parseISO(inicio); setInicio(semanasDoMes(toISO(new Date(d.getFullYear(), d.getMonth() - 1, 1)))[0].iso); }}>◀</button>
        <span className="cpuw-mes">{MESES_PT[parseISO(inicio).getMonth()]} / {parseISO(inicio).getFullYear()}</span>
        <button className="cpuw-btn" title="Próximo mês" onClick={() => { const d = parseISO(inicio); setInicio(semanasDoMes(toISO(new Date(d.getFullYear(), d.getMonth() + 1, 1)))[0].iso); }}>▶</button>
        <span className="cpuw-semweeks">Semana:
          {semanasDoMes(inicio).map((s) => (
            <button key={s.iso} className={"cpuw-wk" + (s.iso === inicio ? " on" : "")} onClick={() => setInicio(s.iso)}>{s.rotulo}</button>
          ))}
        </span>
        <label className="cpuw-field">Início
          <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </label>
        <span className="cpuw-spacer" />
        <span className="cpuw-hint">Arraste o ⠿ para mover o oficial entre os dias · tudo salva sozinho</span>
        <button className="cpuw-btn" onClick={abrirAssinar} title="Assinar o VISTO como Comandante (avançada SIGEP, com QR) — em lote por semana">🔏 Visto Cmt{Object.keys(assCmt).length ? ` ✅ (${Object.keys(assCmt).length})` : ""}</button>
        <button className="cpuw-btn primary" onClick={() => window.print()}>🖨 Imprimir / PDF</button>
      </div>

      {/* Assinar VISTO do Cmt (avançada SIGEP) — seleciona as semanas, uma senha */}
      {assinarAberto && (
        <div className="no-print" onClick={() => !assinando && setAssinarAberto(false)}
          style={{ position: "fixed", inset: 0, zIndex: 90, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 16, overflow: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 40, width: "100%", maxWidth: 460, ...fundo("#0F1B2D"), border: corBorda("1px solid #2b3f63"), borderRadius: 14, padding: 18 }}>
            <h3 style={{ color: corTexto("#fff"), fontWeight: 700, margin: "0 0 4px" }}>🔏 Visto do Comandante — Escala Semanal CPU</h3>
            <p style={{ color: corTexto("#94A3B8"), fontSize: letra(12), margin: "0 0 10px" }}>Assinatura <b>avançada SIGEP</b> (com sua senha). Marque as semanas que deseja assinar — sai um carimbo com QR verificável em cada uma.</p>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: letra(12), color: corTexto("#94A3B8"), marginBottom: 6 }}>
              <span>{selSem.size} de {inicioSemanas.length} selecionadas</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="cpuw-btn" onClick={() => setSelSem(new Set(inicioSemanas))}>Todas</button>
                <button className="cpuw-btn" onClick={() => setSelSem(new Set())}>Nenhuma</button>
              </div>
            </div>
            <div style={{ border: corBorda("1px solid #28395a"), borderRadius: 8, overflow: "hidden", marginBottom: 10 }}>
              {inicioSemanas.map((ini) => (
                <label key={ini} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderBottom: corBorda("1px solid rgba(255,255,255,.06)"), color: corTexto("#E8EEF6"), fontSize: letra(13), cursor: "pointer" }}>
                  <input type="checkbox" checked={selSem.has(ini)}
                    onChange={(ev) => setSelSem((s) => { const n = new Set(s); if (ev.target.checked) n.add(ini); else n.delete(ini); return n; })} />
                  <span>{rotuloSemana(ini)}</span>
                  {assCmt[ini] && <span style={{ marginLeft: "auto", color: corTexto("#9fe6bd"), fontSize: letra(11) }}>já assinada</span>}
                </label>
              ))}
            </div>
            <input type="password" value={senhaAss} onChange={(ev) => setSenhaAss(ev.target.value)} placeholder="Sua senha"
              style={{ width: "100%", boxSizing: "border-box", ...fundo("#0a1626"), color: corTexto("#E8EEF6"), border: corBorda("1px solid #28395a"), borderRadius: 8, padding: "9px 11px", fontSize: letra(14) }} />
            {assMsg && <div style={{ color: corTexto(assMsg.startsWith("✅") ? "#9fe6bd" : "#ffb3b3"), fontSize: letra(12), marginTop: 8 }}>{assMsg}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button className="cpuw-btn" onClick={() => setAssinarAberto(false)} disabled={assinando}>Fechar</button>
              <button className="cpuw-btn primary" onClick={assinarCmt} disabled={assinando || !senhaAss || selSem.size === 0}>{assinando ? "Assinando…" : `Assinar (${selSem.size})`}</button>
            </div>
          </div>
        </div>
      )}

      {semanas.map((dias, wi) => <Pagina key={wi} dias={dias} ultima={wi === semanas.length - 1} />)}

      {/* Seletor do oficial de dia (autocomplete) — grava na fonte unica */}
      {editCpu && (
        <div className="no-print" onClick={() => setEditCpu(null)}
          style={{ position: "fixed", inset: 0, zIndex: 80, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 380, ...fundo("#0F1B2D"), border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: corBorda("1px solid rgba(255,255,255,.1)") }}>
              <b style={{ color: corTexto("#fff") }}>CPU de dia · {brData(editCpu)}</b>
              <button onClick={() => setEditCpu(null)} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", fontSize: letra(18) }}>×</button>
            </div>
            <div style={{ padding: 14 }}>
              <div style={{ fontSize: letra(12), color: corTexto("#94A3B8"), marginBottom: 8 }}>Atual: <b style={{ color: corTexto("#E8EEF6") }}>{nomeDe(editCpu) || "—"}</b></div>
              <input autoFocus value={buscaCpu} onChange={(e) => setBuscaCpu(e.target.value)} placeholder="Buscar oficial..."
                style={{ width: "100%", ...fundo("#0a1626"), border: corBorda("1px solid rgba(255,255,255,.12)"), borderRadius: 8, padding: "8px 10px", color: corTexto("#fff"), outline: "none", fontSize: letra(13) }} />
              {buscaCpu.trim().length >= 1 && (
                <div style={{ marginTop: 6, maxHeight: 220, overflowY: "auto", border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 8 }}>
                  {Object.values(efMap).filter((m) => (nomeCpu(m) + " " + (m.nomeGuerra || "") + " " + (m.nome || "")).toLowerCase().includes(buscaCpu.trim().toLowerCase())).slice(0, 14).map((m) => (
                    <button key={m.id} onClick={() => { setCpuEscala(editCpu, m.id); setEditCpu(null); }}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", background: "none", border: "none", borderBottom: corBorda("1px solid rgba(255,255,255,.05)"), color: corTexto("#fff"), cursor: "pointer", fontSize: letra(13) }}>
                      {nomeCpu(m)}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button onClick={() => { setCpuEscala(editCpu, "__FOLGA__"); setEditCpu(null); }}
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#241a08"), border: corBorda("1px solid #6b5320"), borderRadius: 8, color: corTexto("#e8c877"), cursor: "pointer", fontSize: letra(13), fontWeight: 600 }}>Folga</button>
                <button onClick={() => { setCpuEscala(editCpu, ""); setEditCpu(null); }}
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 8, color: corTexto("#ffb3b3"), cursor: "pointer", fontSize: letra(13), fontWeight: 600 }}>Excluir</button>
                <button onClick={() => { setCpuEscala(editCpu, null); setEditCpu(null); }}
                  style={{ flex: 1, minWidth: 92, padding: "8px 10px", ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.15)"), borderRadius: 8, color: corTexto("#cdd9ea"), cursor: "pointer", fontSize: letra(13) }}>Automático</button>
              </div>
              <p style={{ fontSize: letra(11), color: corTexto("#94A3B8"), marginTop: 10 }}>Vale para todas as telas (escala diária, mapa e impressão).</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
.cpuw-wrap{ color:#E8EEF6; font-family: ui-sans-serif, system-ui, Segoe UI, Roboto, Arial, sans-serif; }
.cpuw-bar{ display:flex; align-items:center; flex-wrap:wrap; gap:10px; background:#0F1B2D; border:1px solid #1d2c44; border-radius:16px; padding:12px 14px; margin-bottom:14px; }
.cpuw-btn{ background:#16243a; color:#E8EEF6; border:1px solid #2b3f63; border-radius:8px; padding:8px 14px; font-size:13px; cursor:pointer; text-decoration:none; }
.cpuw-mes{ font-weight:700; color:#E8EEF6; text-transform:capitalize; min-width:120px; text-align:center; }
.cpuw-semweeks{ display:inline-flex; align-items:center; gap:4px; font-size:11px; color:#9fb0c7; }
.cpuw-wk{ background:#0a1626; color:#cdd9ea; border:1px solid #28395a; border-radius:7px; width:26px; height:26px; font-size:12px; cursor:pointer; }
.cpuw-wk.on{ background:#D4AF37; color:#1a1205; border-color:#D4AF37; font-weight:700; }
.cpuw-wk:hover:not(.on){ border-color:#D4AF37; }
.cpuw-btn:hover{ border-color:#D4AF37; }
.cpuw-btn.primary{ background:#D4AF37; color:#0a1020; border-color:#D4AF37; font-weight:700; }
.cpuw-field{ display:flex; flex-direction:column; gap:4px; font-size:11px; color:#9fb0c7; }
.cpuw-field input{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 9px; font-size:13px; }
.cpuw-spacer{ flex:1; }
.cpuw-hint{ font-size:11px; color:#8fa3bf; max-width:340px; }

.cpuw-paper{ background:#fff; color:#000; width:297mm; max-width:100%; margin:0 auto 18px; padding:8mm 12mm; box-shadow:0 10px 40px rgba(0,0,0,.5); font-family:"Times New Roman", Georgia, serif; }
.cpuw-hdr{ display:flex; gap:6px; align-items:flex-start; }
.cpuw-center{ flex:1; display:flex; flex-direction:column; align-items:center; }
.cpuw-org{ text-align:center; font-size:13px; margin-top:2px; } .cpuw-org .s{ font-weight:700; }
.cpuw-brasao{ display:flex; align-items:center; justify-content:center; overflow:hidden; cursor:pointer; margin:0 auto; }
.cpuw-brasao img{ max-width:100%; max-height:100%; object-fit:contain; }
.cpuw-hleft{ width:110px; height:82px; }
.cpuw-hma{ width:60px; height:66px; }
.cpuw-hright{ width:84px; height:86px; }

.cpuw-titw{ position:relative; min-height:58px; margin-top:6px; }
.cpuw-visto{ position:absolute; left:0; bottom:0; width:132px; text-align:center; font-size:11px; line-height:1.15; }
.cpuw-visto-t{ font-weight:700; }
.cpuw-visto-img{ max-width:118px; max-height:44px; object-fit:contain; display:block; margin:0 auto; }
.cpuw-visto-esp{ height:44px; }
.cpuw-visto-c{ font-weight:700; border-top:1px solid #000; display:inline-block; padding-top:1px; margin-top:2px; }
.cpuw-titulo{ text-align:center; font-weight:700; font-size:19px; text-decoration:underline; padding-top:16px; }

.cpuw-tab{ width:100%; border-collapse:collapse; table-layout:fixed; margin-top:14px; }
.cpuw-tab td{ border:1px solid #000; text-align:center; padding:8px 4px; vertical-align:middle; }
.cpuw-hd{ font-weight:700; font-size:12.5px; }
.cpuw-nome{ font-style:italic; font-size:14px; padding:14px 4px !important; }
.cpuw-nome.alvo{ outline:2px dashed #3b82f6; outline-offset:-3px; }
.cpuw-nome-t{ display:block; }
.cpuw-pick{ cursor:pointer; border-radius:4px; }
.cpuw-pick:hover{ background:rgba(212,175,55,.12); box-shadow:inset 0 0 0 1px rgba(212,175,55,.5); }
.cpuw-ph{ color:#aaa; font-style:normal; }
.cpuw-grip{ cursor:grab; color:#7a8aa0; font-size:13px; margin-right:3px; user-select:none; }
.cpuw-perm{ font-style:italic; font-weight:700; }
.cpuw-jms{ display:inline-block; margin-left:4px; font-size:10px; font-style:italic; font-weight:700; color:#7a5a17; background:#fff3cd; border:1px dashed #b08a2e; border-radius:4px; padding:0 4px; vertical-align:middle; }
.cpuw-perm-edit{ display:block; font-size:11px; color:#333; margin-top:4px; }
.cpuw-fone{ font-size:12.5px; }
.cpuw-edit{ outline:none; min-width:20px; display:inline-block; }
.cpuw-edit:empty:before{ content:attr(data-ph); color:#aaa; font-style:normal; }
.cpuw-ass{ text-align:center; margin-top:26px; }
.cpuw-ass-img{ max-height:52px; max-width:240px; object-fit:contain; display:block; margin:0 auto 2px; }
.cpuw-ass-esp{ height:52px; }
.cpuw-ass-nome{ font-weight:700; font-size:14px; } .cpuw-ass-func{ font-size:14px; }
.only-print{ display:none; }

@media screen{
  .cpuw-edit{ background:#fbfbe8; border:1px dashed #bbb; border-radius:3px; padding:0 3px; min-height:16px; }
  .cpuw-brasao{ border:1px dashed #b9b9b9; background:#fafafa; }
  .cpuw-brasao:hover{ border-color:#D4AF37; }
  .cpuw-brasao-ph{ font-size:9px; color:#9a9a9a; }
}
@media print{
  @page{ size:A4 landscape; margin:8mm; }
  body{ background:#fff !important; }
  body *{ visibility:hidden !important; }
  .cpuw-paper, .cpuw-paper *{ visibility:visible !important; }
  .cpuw-paper{ position:static; width:100% !important; box-shadow:none !important; padding:0 8mm !important; margin:0 !important; }
  .cpuw-paper.quebra{ break-after:page; page-break-after:always; }
  .only-print{ display:inline !important; }
  .no-print{ display:none !important; }
}
`;
