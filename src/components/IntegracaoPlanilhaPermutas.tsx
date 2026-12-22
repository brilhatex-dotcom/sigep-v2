"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import { corTexto } from "@/lib/tema";

type Info = { chave: string; total: number; pendentes: number; conferir: number; ultimo: string | null };

const ABA_PADRAO = "Respostas ao formulário 2";

/* O script que vai DENTRO da planilha (Extensões → Apps Script). Manda as
   linhas para o SIGEP: na hora em que o formulário é respondido e, a cada
   5 minutos, TODAS as linhas de hoje em diante, estejam onde estiverem na
   planilha — só quando alguma delas mudou (pega também o que for digitado
   direto). Antes eram "as últimas 200 linhas", e os pedidos da RP, que ficam
   acima dos da FT, iam saindo dessa faixa. Reenviar não duplica nada. */
function scriptDaPlanilha(url: string, chave: string): string {
  return `/* SIGEP 18º BPM — envia as permutas desta planilha para a escala do SIGEP.
   Instalação: cole tudo aqui, salve (Ctrl+S), escolha a função
   "instalarSIGEP" no menu de cima e clique em Executar. Autorize o acesso
   (inclusive ao Google Drive: é para ler o PDF da solicitação).
   Não compartilhe a CHAVE: quem tem a chave consegue mandar permutas. */

var SIGEP_URL = "${url}/api/permutas/formulario/receber";
var SIGEP_URL_PDF = "${url}/api/permutas/formulario/pdf";
var SIGEP_CHAVE = "${chave}";
var ABA = "${ABA_PADRAO}";

function instalarSIGEP() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (["enviarNovaResposta", "sincronizarSIGEP"].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  var ss = SpreadsheetApp.getActive();
  ScriptApp.newTrigger("enviarNovaResposta").forSpreadsheet(ss).onFormSubmit().create();
  ScriptApp.newTrigger("sincronizarSIGEP").timeBased().everyMinutes(5).create();
  enviarTudoSIGEP();
}

function enviarNovaResposta(e) {
  if (e && e.range) enviarLinhas_(e.range.getSheet(), e.range.getRow(), e.range.getNumRows());
}

/* A cada 5 minutos: confere todas as linhas com data de HOJE em diante, em
   qualquer lugar da planilha, e só chama o SIGEP se elas MUDARAM desde a
   última vez (ou se ainda há PDF para mandar). Sem mudança, não gasta nada. */
function sincronizarSIGEP() {
  var sh = aba_(), n = sh.getLastRow();
  if (n < 2) return;
  var vals = sh.getRange(1, 1, n, sh.getLastColumn()).getDisplayValues();
  var cab = vals[0], colsData = [];
  cab.forEach(function (h, j) { if (/^\\s*data/i.test(h)) colsData.push(j); });
  var hoje = Number(Utilities.formatDate(new Date(), "America/Sao_Paulo", "yyyyMMdd"));
  var linhas = [];
  for (var i = 1; i < n; i++) {
    if (colsData.some(function (j) { return dia_(vals[i][j]) >= hoje; })) linhas.push(objeto_(cab, vals[i], i + 1));
  }
  if (!linhas.length) return;
  var tudo = JSON.stringify(linhas);
  var impressao = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, tudo, Utilities.Charset.UTF_8));
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty("SIGEP_IMPRESSAO") === impressao) return;
  var pediuPdf = false;
  for (var k = 0; k < linhas.length; k += 200) {
    if (mandar_(sh, linhas.slice(k, k + 200))) pediuPdf = true;
  }
  // só marca como enviado quando o SIGEP não pediu mais PDF (senão manda de novo)
  if (!pediuPdf) props.setProperty("SIGEP_IMPRESSAO", impressao);
}

function enviarTudoSIGEP() {
  var sh = aba_(), n = sh.getLastRow();
  for (var i = 2; i <= n; i += 200) enviarLinhas_(sh, i, Math.min(200, n - i + 1));
}

function aba_() {
  var ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(ABA) || ss.getSheets()[0];
}

/* "25/12/2026" -> 20261225 (0 se não for data) */
function dia_(t) {
  var m = /^\\s*(\\d{1,2})\\/(\\d{1,2})\\/(\\d{2,4})/.exec(t || "");
  if (!m) return 0;
  var ano = Number(m[3]);
  return (ano < 100 ? ano + 2000 : ano) * 10000 + Number(m[2]) * 100 + Number(m[1]);
}

function objeto_(cab, linha, numero) {
  var o = { _linha: numero };
  cab.forEach(function (h, j) { if (h) o[h] = linha[j]; });
  return o;
}

function enviarLinhas_(sh, ini, qtd) {
  if (qtd < 1) return;
  var col = sh.getLastColumn();
  var cab = sh.getRange(1, 1, 1, col).getDisplayValues()[0];
  var vals = sh.getRange(ini, 1, qtd, col).getDisplayValues();
  return mandar_(sh, vals.map(function (r, i) { return objeto_(cab, r, ini + i); }));
}

function mandar_(sh, linhas) {
  var resp = UrlFetchApp.fetch(SIGEP_URL, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ chave: SIGEP_CHAVE, aba: sh.getName(), linhas: linhas }),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error("SIGEP respondeu " + resp.getResponseCode() + ": " + resp.getContentText().slice(0, 300));
  }
  Logger.log(resp.getContentText());
  // o SIGEP pede o PDF das permutas novas que ainda vão acontecer (uma vez cada)
  var r = JSON.parse(resp.getContentText());
  (r.pdfs || []).forEach(function (x) { enviarPdf_(x); });
  return (r.pdfs || []).length > 0;
}

function enviarPdf_(x) {
  var corpo = { chave: SIGEP_CHAVE, id: x.id };
  try {
    corpo.base64 = Utilities.base64Encode(DriveApp.getFileById(x.arquivo).getBlob().getBytes());
  } catch (e) {
    corpo.erro = "sem_acesso";
  }
  var resp = UrlFetchApp.fetch(SIGEP_URL_PDF, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(corpo),
    muteHttpExceptions: true,
  });
  Logger.log("PDF " + x.id + ": " + resp.getContentText().slice(0, 200));
}
`;
}

export default function IntegracaoPlanilhaPermutas() {
  const [info, setInfo] = useState<Info | null>(null);
  const [erro, setErro] = useState("");
  const [origem, setOrigem] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/permutas/formulario/config", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setInfo(await r.json());
      setErro("");
    } catch {
      setErro("Não foi possível carregar a integração.");
    }
  }, []);

  useEffect(() => { setOrigem(window.location.origin); carregar(); }, [carregar]);

  const script = info ? scriptDaPlanilha(origem, info.chave) : "";

  const copiar = async () => {
    try { await navigator.clipboard.writeText(script); avisar("Script copiado. Cole no Apps Script da planilha.", "sucesso"); }
    catch { avisar("Não deu para copiar. Selecione o texto e copie com Ctrl+C."); }
  };

  const novaChave = async () => {
    if (!await confirmar("Gerar uma chave nova? A chave antiga para de funcionar na hora, e o script da planilha precisa ser colado de novo com a chave nova.")) return;
    try {
      const r = await fetch("/api/permutas/formulario/config", { method: "POST" });
      if (!r.ok) throw new Error();
      await carregar();
      avisar("Chave nova gerada. Copie o script de novo e cole na planilha.", "sucesso");
    } catch { avisar("Não foi possível gerar a chave."); }
  };

  const ultimo = info?.ultimo ? new Date(info.ultimo).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;

  return (
    <div className="space-y-4">
      {erro && <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{erro}</p>}

      <section className="ui-card p-5">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-white">Situação</h2>
        {!info ? <p className="text-sm text-[#94A3B8]">Carregando…</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Numero rotulo="Recebidas" valor={info.total} />
            <Numero rotulo="Aguardando aprovação" valor={info.pendentes} cor="#EAB308" />
            <Numero rotulo="Nome não reconhecido" valor={info.conferir} cor="#F97316" />
            <div className="rounded-xl border border-white/5 bg-white/5 p-3">
              <p className="text-[11px] text-[#94A3B8]">Última recebida</p>
              <p className="mt-1 text-sm font-semibold text-white">{ultimo ?? "nenhuma ainda"}</p>
            </div>
          </div>
        )}
        <p className="mt-3 flex items-start gap-2 text-xs text-[#94A3B8]">
          {info && info.total > 0
            ? <><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> A planilha já está mandando as permutas. Elas aparecem no topo da <a href="/escalas" className="text-[#D4AF37] hover:underline">Escala do dia</a>.</>
            : <><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" /> Ainda não chegou nada. Siga os passos abaixo uma vez só.</>}
        </p>
      </section>

      <section className="ui-card p-5">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-white">Como ligar a planilha (uma vez só)</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[#cdd9ea]">
          <li>Abra a planilha <b>Solicitação de Permuta - 18ºBPM (respostas)</b> com a conta que é <b>dona</b> dela.</li>
          <li>Menu <b>Extensões → Apps Script</b>. Apague o que estiver lá.</li>
          <li>Clique em <b>Copiar script</b> aqui embaixo e cole no Apps Script. Salve (<b>Ctrl+S</b>).</li>
          <li>No menu de cima do Apps Script, escolha a função <b>instalarSIGEP</b> e clique em <b>Executar</b>.</li>
          <li>O Google pede autorização: <b>Revisar permissões</b> → escolha a sua conta → <b>Avançado</b> → <b>Acessar (não seguro)</b> → <b>Permitir</b>. O aviso aparece porque o script é seu, não de uma empresa.</li>
          <li><b>Já tinha instalado antes?</b> Cole o script novo por cima do antigo, salve e rode <b>instalarSIGEP</b> de novo. Se o Google pedir autorização, é a mesma de antes (planilha e PDFs no Drive).</li>
          <li>Pronto: ele manda todas as linhas de uma vez e, daí em diante, cada resposta nova chega na hora. A cada 5 minutos ele confere todas as linhas de hoje em diante (e só fala com o SIGEP se algo mudou), então também pega o que for digitado direto na planilha.</li>
        </ol>
        <p className="mt-3 text-xs text-[#94A3B8]">
          Permutas de dias que já passaram entram só como histórico. As de hoje em diante aparecem na escala do dia para você <b>aprovar</b> ou <b>recusar</b>.
          A aba lida é <b>{ABA_PADRAO}</b>. Se o nome da aba mudar, troque a linha <code>var ABA</code> no script.
        </p>
      </section>

      <section className="ui-card p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Script da planilha</h2>
          <span className="flex-1" />
          <button onClick={copiar} disabled={!info} className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-sm font-semibold text-[#1a1205] disabled:opacity-50">
            <Copy className="h-4 w-4" /> Copiar script
          </button>
          <button onClick={novaChave} disabled={!info} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-[#cdd9ea] hover:bg-white/5 disabled:opacity-50" title="Use se a chave vazar">
            <KeyRound className="h-4 w-4" /> Gerar nova chave
          </button>
          <button onClick={carregar} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-[#cdd9ea] hover:bg-white/5" title="Atualizar os números">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        <textarea readOnly value={script} rows={14} spellCheck={false}
          className="w-full rounded-lg border border-white/10 bg-[#0a1626] p-3 font-mono text-[11.5px] leading-relaxed text-[#cdd9ea]" />
        <p className="mt-2 text-xs text-[#94A3B8]">A chave é secreta: não mande este script em grupo de WhatsApp. Se ela vazar, clique em <b>Gerar nova chave</b> e cole o script de novo.</p>
      </section>
    </div>
  );
}

function Numero({ rotulo, valor, cor = "#3B82F6" }: { rotulo: string; valor: number; cor?: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/5 p-3">
      <p className="text-xl font-bold" style={{ color: corTexto(cor) }}>{valor}</p>
      <p className="text-[11px] text-[#94A3B8]">{rotulo}</p>
    </div>
  );
}
