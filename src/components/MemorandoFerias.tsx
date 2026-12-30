"use client";

import { useRef, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Printer, Pencil, Check, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, FileDown, Loader2 } from "lucide-react";
import { nomeDocumento, imprimirComNome } from "@/lib/nomeArquivo";
import CarimboSigep from "@/components/CarimboSigep";
import { avisar } from "@/components/Avisos";

export type DadosMemorando = {
  numero: string;
  postoGrad: string;
  numeroBarra: string;
  nome: string;
  quadro: string;            // QOE / QOEM (oficiais) — vazio para praças
  ehOficial: boolean;
  inicioBR: string;
  apresentacaoBR: string;
  diasFerias: number;
  nomeGuerra?: string;       // opcional: trecho do nome a destacar em negrito (ex.: "CESAR SANTOS")
  horaApresentacao?: string; // opcional: ex. "07h30min" -> sai ", às 07h30min" (default "07h30min"); passe "" para sem hora
  observacao?: string;       // opcional: texto da OBS. undefined = OBS padrão; "" = sem OBS
  prazoTexto?: string;       // Licença-Prêmio: texto do prazo (ex.: "3 (três) meses"); default "3 (três) meses"
  /* Férias SUSTADAS (equipe com 2º período — eleição, São João...): o militar
     volta em apresentacaoBR "por necessidade do serviço" e goza os dias
     restantes a partir de inicio2BR, apresentando-se em apres2BR. */
  sustacao?: { motivo?: string; inicio2BR: string; apres2BR: string };
  exercicio?: string;        // opcional: férias atrasadas (default: ano anterior ao do gozo)
};

export const OBS_PADRAO =
  "OBS: O Policial Militar em tela deve devolver todos os materiais, equipamentos, armamentos e munições, pertencentes 18º BPM.";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function hojeExtenso() {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const meses = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  return `${pad2(d.getDate())} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

export function dataExtenso(br: string): string {
  const meses = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return br;
  return `${pad2(parseInt(m[1]))} de ${meses[parseInt(m[2]) - 1]} de ${m[3]}`;
}

// "06/10/2026" -> "06 DE OUTUBRO DE 2026" (modelo da sustação)
export function dataExtensoCaixaAlta(br: string): string {
  return dataExtenso(br).toUpperCase();
}

// Abrevia o posto/graduação no padrão dos memorandos.
// caixaAlta=true  -> "CB" / "SD" (linha de assinatura)
// caixaAlta=false -> "Cb" / "Sd" (linha do Ao)
function abreviaPosto(posto: string, caixaAlta: boolean): string {
  const p = (posto || "").trim().toLowerCase();
  const mapa: Record<string, string> = {
    "coronel": "Cel.",
    "tenente-coronel": "Ten. Cel.",
    "tenente coronel": "Ten. Cel.",
    "major": "Maj.",
    "capitão": "Cap.",
    "capitao": "Cap.",
    "1º tenente": "1º Ten.",
    "1° tenente": "1º Ten.",
    "primeiro tenente": "1º Ten.",
    "2º tenente": "2º Ten.",
    "2° tenente": "2º Ten.",
    "segundo tenente": "2º Ten.",
    "aspirante a oficial": "Asp. Of.",
    "aspirante": "Asp. Of.",
    "subtenente": "ST",
    "1º sargento": "1º Sgt.",
    "2º sargento": "2º Sgt.",
    "3º sargento": "3º Sgt.",
    "cabo": caixaAlta ? "CB" : "Cb",
    "soldado": caixaAlta ? "SD" : "Sd",
  };
  return mapa[p] ?? posto;
}

// Title Case para nomes em português (mantém conectivos minúsculos).
function tituloNome(nome: string): string {
  const minus = new Set(["de", "da", "do", "das", "dos", "e"]);
  return (nome || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (minus.has(w) && i !== 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

// Envolve o nome de guerra em <strong> dentro do nome já formatado.
// Formata o "guerra" na MESMA caixa do nome para o replace bater.
function destacaGuerra(nomeFormatado: string, guerra: string | undefined, caixaAlta: boolean): string {
  if (!guerra || !guerra.trim()) return nomeFormatado;
  const alvo = caixaAlta ? guerra.trim().toUpperCase() : tituloNome(guerra.trim());
  if (!alvo) return nomeFormatado;
  const idx = nomeFormatado.indexOf(alvo);
  if (idx < 0) return nomeFormatado;
  return (
    nomeFormatado.slice(0, idx) +
    `<strong>${alvo}</strong>` +
    nomeFormatado.slice(idx + alvo.length)
  );
}

// Linha do Ao (caixa-título). Praça: "Cb PM nº 438/14- Carlos César Santos Guimarães"
// Oficial: "Cap. QOEM Rurik Ramos Trinta"
export function linhaAo(d: DadosMemorando): string {
  const nome = destacaGuerra(tituloNome(d.nome), d.nomeGuerra, false);
  if (d.ehOficial) {
    const posto = abreviaPosto(d.postoGrad, false);
    const quadro = (d.quadro || "").trim();
    const meio = quadro ? `${posto} ${quadro}` : posto;
    return `${meio} ${nome}`;
  }
  const posto = abreviaPosto(d.postoGrad, false);
  const barra = (d.numeroBarra || "").trim();
  return `${posto} PM nº ${barra}- ${nome}`;
}

// Linha de assinatura do destinatário (CAIXA-ALTA).
// Praça: "CB PM Nº 438/14- CARLOS CÉSAR SANTOS GUIMARÃES"
// Oficial: "CAP. QOEM RURIK RAMOS TRINTA"
export function linhaAssinaturaDestino(d: DadosMemorando): string {
  const nomeUp = (d.nome || "").toUpperCase();
  if (d.ehOficial) {
    const posto = abreviaPosto(d.postoGrad, true).toUpperCase();
    const quadro = (d.quadro || "").trim().toUpperCase();
    const meio = quadro ? `${posto} ${quadro}` : posto;
    return `${meio} ${destacaGuerra(nomeUp, d.nomeGuerra, true)}`;
  }
  const posto = abreviaPosto(d.postoGrad, true);
  const barra = (d.numeroBarra || "").trim();
  return `${posto} PM Nº ${barra}- ${destacaGuerra(nomeUp, d.nomeGuerra, true)}`;
}

// Campo editável com contentEditable — suporta bold/italic/underline via execCommand.
// Salva a edição no ref a CADA digitação (onInput), de modo que o conteúdo nunca
// se perde ao sair do modo de edição ou ao re-renderizar.
function Campo({
  html, editando, style, multiline, onCommit,
}: {
  html: string; editando: boolean; style?: React.CSSProperties; multiline?: boolean;
  onCommit?: (novoHtml: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== html) {
      ref.current.innerHTML = html;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, editando]);

  return (
    <div
      ref={ref}
      contentEditable={editando}
      suppressContentEditableWarning
      onInput={() => { if (ref.current && onCommit) onCommit(ref.current.innerHTML); }}
      onBlur={() => { if (ref.current && onCommit) onCommit(ref.current.innerHTML); }}
      style={{
        display: "inline",
        outline: editando ? "1px solid #f59e0b" : "none",
        background: editando ? "#fefce8" : "transparent",
        borderRadius: 2,
        padding: editando ? "0 2px" : 0,
        minWidth: "2ch",
        whiteSpace: multiline ? "pre-wrap" : "normal",
        ...style,
      }}
    />
  );
}

// Renderiza o conteudo diretamente no <body> via portal. Isso permite, na
// impressao, dar display:none em todo o resto do app (body > *) sem esconder o
// memorando — eliminando as paginas em branco causadas por visibility:hidden,
// que esconde mas mantem o espaco ocupado.
function Portal({ montado, children }: { montado: boolean; children: React.ReactNode }) {
  if (!montado || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

type ChefeP1 = { nome: string; funcao: string; assinatura: string; assinarGov: boolean; cmtAssinatura: string; cmtModo: "imagem" | "sigep" | "gov"; comandante: string };

// Wrapper: busca o Chefe do P/1 ATUAL (o mesmo campo da Escala de Serviço —
// config "escala_chefe_p1", aba "Chefe do P1"). Esse campo e a fonte unica de
// quem assina; so depois de carregado montamos o documento, para que os useRef
// dos campos ja nasçam com o nome/cargo/assinatura corretos.
export default function MemorandoFerias(props: {
  dados: DadosMemorando; ano: string; onFechar: () => void;
  variante?: "ferias" | "licenca";
  tipoAssinatura?: string;   // ex.: "memorando_ferias"
  refAssinatura?: string;    // ex.: "849988:2026"
  somenteLeitura?: boolean;  // area do policial: ve e baixa, mas nao edita o texto
}) {
  const [chefe, setChefe] = useState<ChefeP1 | null>(null);
  const [carregado, setCarregado] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch("/api/escala-chefe")
      .then((r) => r.json())
      .then((d) => {
        if (!vivo) return;
        setChefe({
          nome: String(d?.nome || ""),
          funcao: String(d?.funcao || ""),
          assinatura: String(d?.assinatura || ""),
          assinarGov: d?.assinarGov === true,
          cmtAssinatura: String(d?.cmtAssinatura || "/brasoes/assinatura-cmt.png"),
          cmtModo: (["imagem", "sigep", "gov"].includes(d?.cmtModo) ? d.cmtModo : "sigep"),
          comandante: String(d?.comandante || ""),
        });
        setCarregado(true);
      })
      .catch(() => { if (vivo) setCarregado(true); });
    return () => { vivo = false; };
  }, []);
  if (!carregado) return null;
  return <MemorandoDoc {...props} chefe={chefe} />;
}

function MemorandoDoc({ dados, ano, onFechar, variante = "ferias", chefe, tipoAssinatura, refAssinatura, somenteLeitura = false }: {
  dados: DadosMemorando; ano: string; onFechar: () => void;
  variante?: "ferias" | "licenca";
  chefe: ChefeP1 | null;
  tipoAssinatura?: string;
  refAssinatura?: string;
  somenteLeitura?: boolean;
}) {
  const ehLicenca = variante === "licenca";
  // nome do arquivo (Word e "Salvar como PDF"): o documento + graduação e nome de guerra
  const nomeArquivoMemo = nomeDocumento(`Memorando de ${ehLicenca ? "Licença-Prêmio" : "Férias"} ${ano}`, dados);
  // Assinatura AVANÇADA do Chefe do P/1 (SIGEP) para ESTE memorando, se houver.
  const [assP1, setAssP1] = useState<{ id: string; token: string; nome: string; cargo: string; em: string } | null>(null);
  // Visto AVANÇADO do Comandante (SIGEP) para ESTE memorando, se houver.
  const [assCmt, setAssCmt] = useState<{ id: string; token: string; nome: string; cargo: string; em: string } | null>(null);
  useEffect(() => {
    if (!tipoAssinatura || !refAssinatura) return;
    fetch(`/api/assinatura-sigep?tipo=${encodeURIComponent(tipoAssinatura)}&ref=${encodeURIComponent(refAssinatura)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const arr = d?.assinaturas || [];
        const a = arr.find((x: any) => x.papel === "chefe_p1"); if (a) setAssP1(a);
        const c = arr.find((x: any) => x.papel === "cmt"); if (c) setAssCmt(c);
      })
      .catch(() => {});
  }, [tipoAssinatura, refAssinatura]);
  const prazoLic = (dados.prazoTexto && dados.prazoTexto.trim()) || "3 (três) meses";
  // Assinatura do emissor (Chefe do P/1): em branco quando assina pelo Gov.br
  // ou quando nao ha imagem configurada; caso contrario usa a assinatura do
  // chefe salva no campo da escala (data URL ou caminho em public/).
  const assinaturaChefe = (!chefe || chefe.assinarGov || !chefe.assinatura) ? "" : chefe.assinatura;
  const [editando, setEditando] = useState(false);
  const [fontSize, setFontSize] = useState(12);
  const [montado, setMontado] = useState(false);
  const [baixandoWord, setBaixandoWord] = useState(false);

  useEffect(() => { setMontado(true); }, []);

  const pt = `${fontSize}pt`;

  const aoHtml = linhaAo(dados);
  const assinaturaHtml = linhaAssinaturaDestino(dados);

  const hora = dados.horaApresentacao === undefined ? "07h30min" : dados.horaApresentacao.trim();
  const sust = !ehLicenca && dados.sustacao ? dados.sustacao : null;
  // no modelo da sustação as datas saem em caixa alta, como no modelo do P/1
  const ext = sust ? dataExtensoCaixaAlta : dataExtenso;
  const apresTexto = `${ext(dados.apresentacaoBR)}${hora ? `, às ${hora}` : ""}`;
  const apres2Texto = sust ? `${ext(sust.apres2BR)}${hora ? `, às ${hora}` : ""}` : "";
  const temMotivo = !!sust && !!(sust.motivo || "").trim();

  const obsInicial = dados.observacao === undefined ? OBS_PADRAO : dados.observacao;
  const temObs = obsInicial.trim() !== "";

  const campos = {
    numero:        useRef(`${dados.numero}`),
    cidadeData:    useRef(`Presidente Dutra-MA, ${hojeExtenso()}.`),
    de:            useRef(`1º Ten QOEM Chefe da 1ª Seção do 18º BPM.`),
    ao:            useRef(`${aoHtml}.`),
    assunto:       useRef(ehLicenca ? `Concessão de Licença-Prêmio (${prazoLic}).` : `Concessão de Férias (${dados.diasFerias} dias).`),
    inicioExtenso: useRef(`<strong><u>${ext(dados.inicioBR)}</u></strong>`),
    apresExtenso:  useRef(`<strong><u>${apresTexto}</u></strong>`),
    // sustação: motivo e o 2º período
    motivo:        useRef((sust?.motivo || "").trim()),
    inicio2Extenso: useRef(sust ? `<strong><u>${ext(sust.inicio2BR)}</u></strong>` : ""),
    apres2Extenso: useRef(`<strong><u>${apres2Texto}</u></strong>`),
    dias:          useRef(`${dados.diasFerias}`),
    prazo:         useRef(prazoLic),
    exercicio:     useRef(dados.exercicio || `${Number(ano) - 1}`),
    observacao:    useRef(obsInicial),
    assinaturaAo:  useRef(`${assinaturaHtml}`),
    nomeCmt:       useRef(chefe?.nome || ""),
    cargoCmt:      useRef(chefe?.funcao || ""),
  };

  function fmt(cmd: string) {
    document.execCommand(cmd, false, undefined);
  }

  // Gera e baixa o memorando em .docx, usando o conteudo ATUAL dos campos
  // (inclui qualquer edicao feita no editor).
  async function baixarWord() {
    setBaixandoWord(true);
    try {
      const payload = {
        numero: campos.numero.current,
        ano,
        cidadeData: campos.cidadeData.current,
        de: campos.de.current,
        ao: campos.ao.current,
        assunto: campos.assunto.current,
        inicioExtenso: campos.inicioExtenso.current,
        dias: campos.dias.current,
        prazo: campos.prazo.current,
        exercicio: campos.exercicio.current,
        apresExtenso: campos.apresExtenso.current,
        variante,
        sustacao: !!sust,
        motivo: temMotivo ? campos.motivo.current : "",
        inicio2Extenso: campos.inicio2Extenso.current,
        apres2Extenso: campos.apres2Extenso.current,
        observacao: campos.observacao.current,
        assinaturaAo: campos.assinaturaAo.current,
        nomeCmt: campos.nomeCmt.current,
        cargoCmt: campos.cargoCmt.current,
        assinaturaChefe,
      };
      const res = await fetch("/api/ferias/memorando-docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        avisar("Não foi possível gerar o Word.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${nomeArquivoMemo}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      avisar("Erro de conexão ao gerar o Word.");
    } finally {
      setBaixandoWord(false);
    }
  }

  const C = ({ campo, style, multiline }: {
    campo: keyof typeof campos; style?: React.CSSProperties; multiline?: boolean;
  }) => (
    <Campo
      key={`campo-${campo}`}
      html={campos[campo].current}
      editando={editando}
      style={style}
      multiline={multiline}
      onCommit={(novo) => { campos[campo].current = novo; }}
    />
  );

  // estilo compartilhado das celulas Do/Ao/Assunto — sem borda, sem fundo,
  // sobrescrevendo qualquer CSS global de tabela do projeto.
  const celaSemBorda: React.CSSProperties = {
    border: "none",
    background: "transparent",
  };

  return (
    <Portal montado={montado}>
    <div id="memorando-overlay" className="fixed inset-0 z-[70] overflow-y-auto bg-black/60 print:bg-white">

      {/* BARRA DE FERRAMENTAS */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 bg-[#0b1626] px-3 py-2 shadow print:hidden">

        <div className={`items-center gap-0.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 ${somenteLeitura ? "hidden" : "flex"}`}>
          <button onMouseDown={(e) => { e.preventDefault(); fmt("bold"); }} title="Negrito (Ctrl+B)"
            className="rounded p-1.5 text-white hover:bg-white/20"><Bold className="h-4 w-4" /></button>
          <button onMouseDown={(e) => { e.preventDefault(); fmt("italic"); }} title="Itálico (Ctrl+I)"
            className="rounded p-1.5 text-white hover:bg-white/20"><Italic className="h-4 w-4" /></button>
          <button onMouseDown={(e) => { e.preventDefault(); fmt("underline"); }} title="Sublinhado (Ctrl+U)"
            className="rounded p-1.5 text-white hover:bg-white/20"><Underline className="h-4 w-4" /></button>
          <div className="mx-1 h-5 w-px bg-white/20" />
          <button onMouseDown={(e) => { e.preventDefault(); fmt("justifyLeft"); }} title="Esquerda"
            className="rounded p-1.5 text-white hover:bg-white/20"><AlignLeft className="h-4 w-4" /></button>
          <button onMouseDown={(e) => { e.preventDefault(); fmt("justifyCenter"); }} title="Centralizar"
            className="rounded p-1.5 text-white hover:bg-white/20"><AlignCenter className="h-4 w-4" /></button>
          <button onMouseDown={(e) => { e.preventDefault(); fmt("justifyRight"); }} title="Direita"
            className="rounded p-1.5 text-white hover:bg-white/20"><AlignRight className="h-4 w-4" /></button>
          <div className="mx-1 h-5 w-px bg-white/20" />
          <button onMouseDown={(e) => { e.preventDefault(); setFontSize((s) => Math.max(8, s - 1)); }}
            className="rounded px-2 py-1 text-sm font-bold text-white hover:bg-white/20">A-</button>
          <span className="w-9 text-center text-xs text-white/80">{fontSize}pt</span>
          <button onMouseDown={(e) => { e.preventDefault(); setFontSize((s) => Math.min(20, s + 1)); }}
            className="rounded px-2 py-1 text-sm font-bold text-white hover:bg-white/20">A+</button>
        </div>

        <div className="ml-auto flex gap-2">
          {!somenteLeitura && (
            <button onClick={() => setEditando((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                editando ? "bg-emerald-600 hover:bg-emerald-700" : "bg-amber-500 hover:bg-amber-600"}`}>
              {editando ? <><Check className="h-4 w-4" /> Pronto</> : <><Pencil className="h-4 w-4" /> Editar</>}
            </button>
          )}
          <button onClick={() => imprimirComNome(nomeArquivoMemo)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium hover:bg-blue-700">
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </button>
          <button onClick={baixarWord} disabled={baixandoWord}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-medium hover:bg-sky-800 disabled:opacity-60">
            {baixandoWord ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            {baixandoWord ? "Gerando..." : "Baixar Word"}
          </button>
          <button onClick={onFechar}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium hover:bg-red-700">
            <X className="h-4 w-4" /> Fechar
          </button>
        </div>
      </div>

      {/* FOLHA A4 */}
      <div id="memorando-print" data-papel className="mx-auto my-6 bg-white text-black shadow-2xl print:my-0 print:shadow-none"
        style={{ width: "210mm", minHeight: "297mm",
          padding: "10mm 20mm 12mm 20mm",
          fontFamily: "Times New Roman, Times, serif", fontSize: pt, lineHeight: "1.45", position: "relative" }}>

        {/* CABECALHO — 3 colunas:
            ESQUERDA: brasao PMMA + VISTO + assinatura do Cmt. + "Cmt. do 18 BPM"
            CENTRO:   brasao do Estado do MA + textos do orgao + cidade/data
            DIREITA:  brasao do 18 BPM */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: "2mm", marginBottom: "5mm" }}>

          {/* Coluna esquerda */}
          <div style={{ width: "38mm", flexShrink: 0, textAlign: "left" }}>
            <div style={{ width: "22mm", height: "22mm", marginBottom: "3mm", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src="/brasao-pmma.png" alt="Brasao PMMA"
                style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
            <p style={{ fontWeight: "bold", margin: "0 0 1mm 0" }}>VISTO</p>
            {/* Visto do Cmt: se ASSINADO pela avançada SIGEP (com senha), sai o
                carimbo com QR; senão, conforme o modo salvo na config (imagem /
                carimbo SIGEP visual / em branco p/ Gov.br) — mesma fonte da escala. */}
            {assCmt ? (
              <div style={{ marginBottom: "1mm" }}>
                <CarimboSigep nome={assCmt.nome} cargo="Cmt. do 18º BPM" data={assCmt.em} largura="40mm" escala={0.82} assinatura={{ id: assCmt.id, token: assCmt.token }} />
              </div>
            ) : (chefe?.cmtModo || "sigep") === "sigep" ? (
              <div style={{ marginBottom: "1mm" }}>
                <CarimboSigep nome={chefe?.comandante || ""} cargo="Cmt. do 18º BPM" largura="36mm" />
              </div>
            ) : (chefe?.cmtModo || "sigep") === "gov" ? (
              <div style={{ width: "34mm", height: "15mm", marginBottom: "1mm" }} />
            ) : (
              <div style={{ width: "34mm", height: "15mm", marginBottom: "1mm", display: "flex", alignItems: "center", justifyContent: "flex-start" }}>
                <img src={chefe?.cmtAssinatura || "/brasoes/assinatura-cmt.png"} alt=""
                  style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                  onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
              </div>
            )}
            <p style={{ margin: 0 }}>Cmt. do 18º BPM</p>
          </div>

          {/* Coluna central */}
          <div style={{ flex: 1, textAlign: "center", lineHeight: "1.25" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1mm" }}>
              <img src="/brasao-estado-ma.png" alt="Brasao do Estado do Maranhao"
                style={{ height: "17mm", objectFit: "contain" }}
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
            <p style={{ margin: 0, fontWeight: "bold", textTransform: "uppercase" }}>Estado do Maranhão</p>
            <p style={{ margin: 0, fontWeight: "bold", textTransform: "uppercase" }}>Secretaria de Estado da Segurança Pública</p>
            <p style={{ margin: 0, fontWeight: "bold", textTransform: "uppercase" }}>Polícia Militar do Maranhão</p>
            <p style={{ margin: 0, fontWeight: "bold", textTransform: "uppercase" }}>Comando do Policiamento de Área I/2</p>
            <p style={{ margin: 0, fontWeight: "bold", textTransform: "uppercase" }}>18º Batalhão de Policia Militar</p>
            <p style={{ margin: "1.5mm 0 0 0", fontSize: `${fontSize - 2}pt` }}>
              Rua do Sol, S/N, Cohab, Presidente Dutra-MA, CEP-65.760-000
            </p>
            <p style={{ margin: 0, fontWeight: "bold", fontSize: `${fontSize - 2}pt` }}>
              TELEFAX: (99) 98509-5005 (Permanência) – <u>18batalhaopmma@gmail.com</u>
            </p>

            {/* Cidade/Data — alinhada com "Cmt. do 18 BPM" da coluna esquerda */}
            <div style={{ marginTop: "7mm" }}>
              <C campo="cidadeData" style={{ display: "block", textAlign: "center" }} />
            </div>
          </div>

          {/* Coluna direita */}
          <div style={{ width: "22mm", flexShrink: 0, display: "flex", alignItems: "flex-start", justifyContent: "center" }}>
            <div style={{ width: "22mm", height: "22mm", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src="/brasao-18bpm.png" alt="Brasao 18 BPM"
                style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
          </div>
        </div>

        {/* Número */}
        <p style={{ margin: "0 0 5mm 0" }}>
          Memorando nº <C campo="numero" />/{ano} – 18º BPM
        </p>

        {/* Do / Ao / Assunto — tabela SEM borda (sobrescreve qualquer CSS global) */}
        <div style={{ marginLeft: "60mm", marginBottom: "6mm" }}>
          <table style={{ borderCollapse: "collapse", border: "none" }}>
            <tbody>
              <tr>
                <td style={{ ...celaSemBorda, fontWeight: "bold", verticalAlign: "top", paddingRight: "3mm", whiteSpace: "nowrap" }}>Do:</td>
                <td style={{ ...celaSemBorda, verticalAlign: "top", paddingBottom: "0.5mm" }}><C campo="de" /></td>
              </tr>
              <tr>
                <td style={{ ...celaSemBorda, fontWeight: "bold", verticalAlign: "top", paddingRight: "3mm", whiteSpace: "nowrap" }}>Ao:</td>
                <td style={{ ...celaSemBorda, verticalAlign: "top", paddingBottom: "0.5mm" }}><C campo="ao" /></td>
              </tr>
              <tr>
                <td style={{ ...celaSemBorda, fontWeight: "bold", verticalAlign: "top", paddingRight: "3mm", whiteSpace: "nowrap" }}>Assunto:</td>
                <td style={{ ...celaSemBorda, verticalAlign: "top" }}><C campo="assunto" /></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Corpo */}
        {ehLicenca ? (
          <p style={{ textAlign: "justify", textIndent: "15mm", marginBottom: temObs ? "4mm" : "22mm" }}>
            Informo a Vossa Senhoria, para conhecimento que a partir do dia{" "}
            <C campo="inicioExtenso" />
            {", "}encontra-se de Licença-Prêmio (<C campo="prazo" />), devendo apresentar-se pronto para o serviço Policial Militar, no dia{" "}
            <C campo="apresExtenso" />.
          </p>
        ) : sust ? (
          /* Férias sustadas: modelo do P/1 para quem volta antes por
             necessidade do serviço e goza o restante depois. */
          <>
            <p style={{ textAlign: "justify", textIndent: "15mm", marginBottom: "3mm" }}>
              Informo a Vossa Senhoria, para conhecimento que a partir do dia{" "}
              <C campo="inicioExtenso" />
              {", "}encontra-se de férias regulamentares, relativa ao exercício de{" "}
              <C campo="exercicio" />, devendo apresentar-se por necessidade do serviço policial militar,{" "}
              {temMotivo && <><C campo="motivo" />{", "}</>}
              no dia <C campo="apresExtenso" />.
            </p>
            <p style={{ textAlign: "justify", textIndent: "15mm", marginBottom: temObs ? "4mm" : "22mm" }}>
              Outrossim, informo ainda que os dias restantes serão gozados a partir do dia{" "}
              <C campo="inicio2Extenso" />
              {", "}devendo apresentar-se pronto para o serviço policial militar no dia{" "}
              <C campo="apres2Extenso" />.
            </p>
          </>
        ) : (
          <p style={{ textAlign: "justify", textIndent: "15mm", marginBottom: temObs ? "4mm" : "22mm" }}>
            Informo a Vossa Senhoria, para conhecimento que a partir do dia{" "}
            <C campo="inicioExtenso" />
            {", "}encontra-se de Férias Regulamentares (<C campo="dias" /> dias) referente ao exercício de{" "}
            <C campo="exercicio" />, devendo apresentar-se pronto para o serviço Policial Militar, no dia{" "}
            <C campo="apresExtenso" />.
          </p>
        )}

        {/* OBS (opcional) */}
        {temObs && (
          <p style={{ textAlign: "justify", textIndent: "15mm", marginBottom: "20mm" }}>
            <C campo="observacao" multiline />
          </p>
        )}

        {/* Assinatura do destinatário (CAIXA-ALTA, nome de guerra em negrito) */}
        <div style={{ textAlign: "center", marginBottom: "22mm" }}>
          <C campo="assinaturaAo" style={{ display: "block", textAlign: "center" }} />
        </div>

        {/* Assinatura do emissor (Chefe do P/1) — vem do campo da escala.
            A rubrica so aparece se houver imagem configurada e o chefe nao
            estiver assinando pelo Gov.br. */}
        <div style={{ textAlign: "center" }}>
          {assP1 ? (
            // Assinou pela avançada SIGEP: carimbo com QR verificável.
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1mm" }}>
              <CarimboSigep nome={assP1.nome} cargo={assP1.cargo} data={assP1.em} largura="80mm" assinatura={{ id: assP1.id, token: assP1.token }} />
            </div>
          ) : assinaturaChefe ? (
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1mm" }}>
              <img src={assinaturaChefe} alt=""
                style={{ height: "16mm", objectFit: "contain" }}
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
          ) : null}
          <C campo="nomeCmt" style={{ display: "block", textAlign: "center" }} />
          <C campo="cargoCmt" style={{ display: "block", textAlign: "center" }} />
        </div>

      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          /* com o overlay portado para o body, escondemos todo o resto do app.
             display:none (e nao visibility:hidden) zera tambem o espaco ocupado,
             evitando paginas em branco. */
          body > *:not(#memorando-overlay) { display: none !important; }
          #memorando-overlay {
            position: static !important;
            overflow: visible !important;
            background: transparent !important;
            inset: auto !important;
            display: block !important;
          }
          #memorando-print {
            position: static !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            /* sem altura minima de 297mm — encolhe ao tamanho do conteudo,
               assim nao sobra uma 2a pagina em branco */
            min-height: 0 !important;
            max-height: none !important;
            height: auto !important;
            width: 100% !important;
            overflow: visible !important;
            padding: 12mm 16mm !important;
          }
          /* zera fundo amarelo, contorno e bordas de TODOS os campos */
          #memorando-print [contenteditable],
          #memorando-print [contenteditable="true"],
          #memorando-print [contenteditable="false"] {
            background: transparent !important;
            outline: none !important;
            border: none !important;
            padding: 0 !important;
          }
          /* garante que a tabela Do/Ao/Assunto nunca imprima com borda,
             mesmo que algum CSS global do projeto defina borda para table/td */
          #memorando-print table,
          #memorando-print table tr,
          #memorando-print table td,
          #memorando-print table th {
            border: none !important;
            background: transparent !important;
          }
          .print\\:hidden { display: none !important; }
          .print\\:border-0 { border: none !important; }
          html, body { margin: 0 !important; padding: 0 !important; height: auto !important; background: #fff !important; }
          /* margin:0 no @page ajuda a suprimir o cabecalho/rodape automatico do navegador */
          @page { size: A4; margin: 0; }
        }
      ` }} />
    </div>
    </Portal>
  );
}
