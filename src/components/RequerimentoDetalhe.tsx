"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Download, Loader2, Pencil, Trash2, Receipt, ExternalLink } from "lucide-react";
import { ehModeloAquisicao, ehModeloTransferencia, ehPermanenciaArma } from "@/lib/requerimentos";
import { GRU_TAXA_PCE, competenciaAtual } from "@/lib/gru";
import { confirmar } from "@/components/Avisos";
import { baixarDocxComoPdf } from "@/lib/docxParaPdf";
import DocumentosTerco from "@/components/DocumentosTerco";

type Dados = {
  id: string; modalidade: string; modelo: string; status: string;
  nomeCompleto: string; postoGrad: string; matricula: string;
  amparoLegal: string; infoAdicional: string; temDocx: boolean;
  parecer: string; criadoEm: string;
  // resumo do produto controlado (so nos modelos de aquisicao de arma)
  pce?: string;
  // quem passa a arma (so na transferencia)
  alienante?: string;
  // CPF do adquirente: o contribuinte da GRU
  cpf?: string;
  // 1/3 de férias: mostra o passo a passo dos documentos (dono ou P/1)
  terco?: boolean;
  dono?: boolean;
};

/* Anexo do pedido de permanência com o armamento nas férias. As datas vêm do
   plano de férias do militar e podem ser ajustadas antes de baixar; sem plano,
   o documento sai com a linha da data para completar à mão. O próprio
   requerente pode ASSINAR no SIGEP (senha): o Word passa a sair com o carimbo
   e o QR, preso às datas assinadas. */
type AssinaturaExpo = { id: string; nome: string; em: string; inicio: string; fim: string };
const brData = (d: string) => (d ? d.split("-").reverse().join("/") : "—");

function ExposicaoMotivos({ id }: { id: string }) {
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [doPlano, setDoPlano] = useState<boolean | null>(null);
  const [assinatura, setAssinatura] = useState<AssinaturaExpo | null>(null);
  const [possoAssinar, setPossoAssinar] = useState(false);
  const [reassinar, setReassinar] = useState(false);
  const [senha, setSenha] = useState("");
  const [assinando, setAssinando] = useState(false);
  const [msg, setMsg] = useState("");
  const url = `/api/requerimentos/${encodeURIComponent(id)}/exposicao`;

  const carregar = async () => {
    try {
      const r = await fetch(`${url}?sugestao=1`);
      const d = r.ok ? await r.json() : null;
      const a: AssinaturaExpo | null = d?.assinatura || null;
      setAssinatura(a);
      setPossoAssinar(!!d?.possoAssinar);
      setInicio(a?.inicio || d?.inicio || ""); setFim(a?.fim || d?.fim || "");
      setDoPlano(!!(d?.inicio && d?.fim));
    } catch { setDoPlano(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { carregar(); }, [id]);

  const assinar = async () => {
    setMsg("");
    if (!inicio || !fim) { setMsg("Informe o início e o último dia das férias para assinar."); return; }
    setAssinando(true);
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senha, inicio, fim }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(d?.error || "Falha ao assinar."); return; }
      setSenha(""); setReassinar(false);
      setMsg(`✅ Exposição de motivos assinada no SIGEP (${d.id}).`);
      await carregar();
    } catch { setMsg("Falha ao assinar."); }
    finally { setAssinando(false); }
  };

  const travado = !!assinatura && !reassinar;
  const qs = new URLSearchParams();
  if (!travado && inicio) qs.set("inicio", inicio);
  if (!travado && fim) qs.set("fim", fim);
  const campo = "rounded-lg border border-[#28395a] bg-[#0a1626] px-3 py-2 text-sm text-[#E8EEF6] disabled:opacity-60";
  const botao = "inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37] disabled:opacity-60";
  return (
    <section className="ui-card p-6">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
        <FileText className="h-4 w-4 text-[#D4AF37]" /> Exposição de motivos
      </h2>
      <p className="mb-4 text-[12px] text-[#94A3B8]">
        O documento em anexo deste pedido. Sai com o posto, o nome e a matrícula daqui, e assinado
        pelo próprio requerente. {assinatura ? "" : doPlano === null ? "Buscando as férias no plano…"
          : doPlano ? "O período veio do plano de férias — ajuste se precisar."
          : "Não achei férias no plano para este militar: informe o período (ou deixe em branco para completar à mão)."}
      </p>

      {assinatura && (
        <div className="mb-4 rounded-lg border border-[#1d6f3a] bg-[#0f2a1b] px-4 py-3 text-[13px] text-[#9fe6bd]">
          ✔ Assinada no SIGEP por <b>{assinatura.nome}</b> em {new Date(assinatura.em).toLocaleString("pt-BR")} —
          férias de {brData(assinatura.inicio)} a {brData(assinatura.fim)} · autenticação {assinatura.id}.
          O Word sai com o carimbo e o QR de verificação.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[12px] text-[#94A3B8]">Início das férias
          <input type="date" value={inicio} disabled={travado} onChange={(e) => setInicio(e.target.value)} className={campo} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-[#94A3B8]">Último dia de férias
          <input type="date" value={fim} disabled={travado} onChange={(e) => setFim(e.target.value)} className={campo} />
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <a href={`${url}${qs.toString() ? `?${qs}` : ""}`} className={botao}>
          <Download className="h-4 w-4" /> Baixar exposição de motivos (.docx)
        </a>
        {possoAssinar && travado && (
          <button type="button" className={botao} onClick={() => { setReassinar(true); setMsg(""); }}>
            Mudar as datas e assinar de novo
          </button>
        )}
      </div>

      {possoAssinar && !travado && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-[#1d2c44] pt-4">
          <label className="flex flex-col gap-1 text-[12px] text-[#94A3B8]">Sua senha do SIGEP
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && senha) assinar(); }}
              placeholder="confirme para assinar" className={campo} />
          </label>
          <button type="button" onClick={assinar} disabled={assinando || !senha}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-60">
            {assinando ? <Loader2 className="h-4 w-4 animate-spin" /> : "🔏"} {assinando ? "Assinando..." : "Assinar no SIGEP"}
          </button>
          {reassinar && (
            <button type="button" className={botao} onClick={() => { setReassinar(false); setMsg(""); carregar(); }}>Cancelar</button>
          )}
        </div>
      )}
      {!possoAssinar && !assinatura && (
        <p className="mt-3 text-[12px] text-[#94A3B8]">
          Aguardando o requerente assinar no SIGEP (pela tela dele) — ou baixe e assine à mão/gov.br.
        </p>
      )}
      {msg && <p className={"mt-3 text-[12px] " + (msg.startsWith("✅") ? "text-[#9fe6bd]" : "text-[#ffb3b3]")}>{msg}</p>}
    </section>
  );
}

export default function RequerimentoDetalhe({
  dados,
  ehAdmin,
}: {
  dados: Dados;
  ehAdmin: boolean;
}) {
  const router = useRouter();
  const [gerando, setGerando] = useState(false);
  const [temDocx, setTemDocx] = useState(dados.temDocx);
  const [erro, setErro] = useState("");
  const [excluindo, setExcluindo] = useState(false);

  const transferencia = ehModeloTransferencia(dados.modelo);
  const simples = !!dados.terco && !!dados.dono && !ehAdmin;

  // O admin mexe em qualquer um. O policial, só enquanto está em rascunho —
  // depois de enviado, alterar por fora mudaria o que o P/1 já está vendo.
  const podeMexer = ehAdmin || dados.status === "rascunho";

  async function excluir() {
    if (!await confirmar(
      `Excluir este requerimento de ${dados.modalidade}?\n\n` +
      "Some da lista e o documento gerado é apagado junto. Não dá para desfazer."
    )) return;
    setErro("");
    setExcluindo(true);
    try {
      const res = await fetch(`/api/requerimentos/${dados.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.error || "Falha ao excluir."); return; }
      router.push("/requerimentos");
      router.refresh();
    } catch {
      setErro("Erro de conexão ao excluir.");
    } finally {
      setExcluindo(false);
    }
  }

  async function gerar() {
    setErro(""); setGerando(true);
    try {
      const res = await fetch(`/api/requerimentos/${dados.id}/gerar`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      setGerando(false);
      if (!res.ok) { setErro(d.error || "Falha ao gerar."); return; }
      setTemDocx(true);
    } catch {
      setGerando(false);
      setErro("Erro de conexão.");
    }
  }

  function baixar() {
    window.location.href = `/api/requerimentos/${dados.id}/baixar`;
  }

  // PDF montado no navegador a partir do mesmo Word (ver lib/docxParaPdf)
  const [gerandoPdf, setGerandoPdf] = useState(false);
  async function baixarPdf() {
    setErro(""); setGerandoPdf(true);
    try {
      // o nome vem do servidor: "Requerimento <modalidade> - Soldado Lucas"
      await baixarDocxComoPdf(`/api/requerimentos/${dados.id}/baixar`);
    } catch (e) {
      setErro((e as Error)?.message || "Não foi possível gerar o PDF.");
    } finally {
      setGerandoPdf(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-white">{dados.modalidade}</h1>
        <p className="text-sm text-[#94A3B8]">
          {dados.postoGrad} {dados.nomeCompleto} · mat. {dados.matricula}
        </p>
      </div>

      {dados.terco && <DocumentosTerco id={dados.id} temDocx={temDocx} aoGerar={() => setTemDocx(true)} />}

      {/* Nas folhas de PCE não existe amparo legal nem informações
          adicionais — o que importa ali é o produto controlado pedido.
          No 1/3 de férias o policial vê só o passo a passo. */}
      {!simples && <section className="ui-card p-6 space-y-3">
        {ehModeloAquisicao(dados.modelo) ? (
          <>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {transferencia ? "Arma objeto da transferência" : "Produto controlado a ser adquirido"}
              </p>
              <p className="mt-0.5 text-sm text-white">{dados.pce || "—"}</p>
            </div>
            {transferencia && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Alienante (doador)
                </p>
                <p className="mt-0.5 text-sm text-white">{dados.alienante || "—"}</p>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">Amparo legal</p>
              <p className="mt-0.5 text-sm text-white">{dados.amparoLegal || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">Informações adicionais</p>
              <p className="mt-0.5 whitespace-pre-wrap text-sm text-white">{dados.infoAdicional || "—"}</p>
            </div>
          </>
        )}
      </section>}

      {erro && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{erro}</p>
      )}

      {/* no 1/3 de férias o policial já baixa pelo passo 1: um botão só */}
      {!simples && <section className="ui-card p-6">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <FileText className="h-4 w-4 text-[#D4AF37]" /> Documento
        </h2>
        <p className="mb-4 text-[12px] text-[#94A3B8]">
          Gere o requerimento no formato oficial. Baixe em Word (para editar ou assinar via gov.br) ou em PDF.
        </p>
        <div className="flex flex-wrap gap-3">
          <button onClick={gerar} disabled={gerando}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-60">
            {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {gerando ? "Gerando..." : (temDocx ? "Gerar requerimento novamente" : "Gerar requerimento")}
          </button>
          {temDocx && (
            <button onClick={baixar}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37]">
              <Download className="h-4 w-4" /> Baixar Word (.docx)
            </button>
          )}
          {temDocx && (
            <button onClick={baixarPdf} disabled={gerandoPdf}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37] disabled:opacity-60">
              {gerandoPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {gerandoPdf ? "Gerando PDF..." : "Baixar PDF"}
            </button>
          )}
        </div>
      </section>}

      {/* Anexo obrigatório de todos os requerimentos de aquisição (compra e
          transferência): sai do mesmo cadastro, com os nomes de quem assina hoje. */}
      {ehModeloAquisicao(dados.modelo) && (
        <section className="ui-card p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <FileText className="h-4 w-4 text-[#D4AF37]" /> Declaração de parecer favorável
          </h2>
          <p className="mb-4 text-[12px] text-[#94A3B8]">
            Anexo obrigatório deste requerimento. Assinada pelo Chefe do P/1 e pelo Cmt do 18º BPM —
            os nomes vêm da configuração do comando, e o produto e o calibre saem do que está aqui.
          </p>
          <a
            href={`/api/requerimentos/${dados.id}/parecer`}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37]"
          >
            <Download className="h-4 w-4" /> Baixar declaração (.docx)
          </a>
        </section>
      )}

      {/* Permanência com a arma nas férias: a exposição de motivos é o anexo. */}
      {ehPermanenciaArma(dados.modalidade) && <ExposicaoMotivos id={dados.id} />}

      {/* Transferência: o alienante doa a arma ao adquirente. */}
      {transferencia && (
        <section className="ui-card p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <FileText className="h-4 w-4 text-[#D4AF37]" /> Termo de doação de arma de fogo
          </h2>
          <p className="mb-4 text-[12px] text-[#94A3B8]">
            Assinado pelo alienante (doador) e pelo adquirente (recebedor), com firma reconhecida em
            cartório. Sai com os dados deste requerimento e a data de hoje — o que faltar volta como
            linha em branco, para completar à mão.
          </p>
          <a
            href={`/api/requerimentos/${dados.id}/termo`}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37]"
          >
            <Download className="h-4 w-4" /> Baixar termo de doação (.docx)
          </a>
        </section>
      )}

      {/* A taxa de aquisição de PCE: a GRU paga também vai nos anexos. */}
      {ehModeloAquisicao(dados.modelo) && (
        <section className="ui-card p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <Receipt className="h-4 w-4 text-[#D4AF37]" /> GRU da taxa de aquisição de PCE
          </h2>
          <p className="mb-4 text-[12px] text-[#94A3B8]">
            Anexo obrigatório: cópia da GRU e do comprovante de pagamento. No PagTesouro, em
            &ldquo;Pagamento de GRU&rdquo;, escolha (1), (2) e (3), clique em Avançar e preencha o resto com os dados abaixo.
          </p>
          <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {[
              ["(1) Órgão arrecadador", `${GRU_TAXA_PCE.orgao} — ${GRU_TAXA_PCE.orgaoNome}`],
              ["(2) Unidade gestora arrecadadora", `${GRU_TAXA_PCE.ug} — ${GRU_TAXA_PCE.ugNome}`],
              ["(3) Serviço", `${GRU_TAXA_PCE.servico} — ${GRU_TAXA_PCE.servicoNome}`],
              ["(4) Número de referência", `${GRU_TAXA_PCE.referencia} — ${GRU_TAXA_PCE.referenciaNome}`],
              ["(5) Competência", competenciaAtual()],
              ["(6) Valor", `R$ ${GRU_TAXA_PCE.valor}`],
              ["Contribuinte", [dados.nomeCompleto, dados.cpf ? `CPF ${dados.cpf}` : ""].filter(Boolean).join(" · ") || "—"],
            ].map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">{rotulo}</dt>
                <dd className="mt-0.5 text-white">{valor}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3">
            <a
              href={GRU_TAXA_PCE.site}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#1a1205] transition hover:brightness-110"
            >
              <ExternalLink className="h-4 w-4" /> Emitir no PagTesouro
            </a>
            <a
              href={`/api/requerimentos/${dados.id}/gru`}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2b3f63] bg-[#16243a] px-4 py-2 text-sm font-semibold text-[#E8EEF6] transition hover:border-[#D4AF37]"
            >
              <Download className="h-4 w-4" /> Baixar instruções da GRU (.docx)
            </a>
          </div>
        </section>
      )}

      {podeMexer && (
        <section className="ui-card p-6">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-white">
            Corrigir ou remover
          </h2>
          <p className="mb-4 text-[12px] text-[#94A3B8]">
            Ao editar, o documento já gerado é descartado — gere de novo depois de salvar, para
            sair com o texto novo.{dados.terco && " Se você já assinou, vai precisar assinar de novo."}
          </p>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => router.push(`/requerimentos/${dados.id}/editar`)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/5">
              <Pencil className="h-4 w-4" /> Editar
            </button>
            <button onClick={excluir} disabled={excluindo}
              className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 px-4 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/10 disabled:opacity-50">
              {excluindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Excluir
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
