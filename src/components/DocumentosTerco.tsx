"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera, Check, CheckCircle2, ChevronDown, Download, ExternalLink, Eye, FileText, Loader2,
  PenLine, Plus, Receipt, Send, ShieldAlert, Undo2, X,
} from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import { baixarDocxComoPdf } from "@/lib/docxParaPdf";
import { fotosParaPdf } from "@/lib/fotosParaPdf";
import { URL_ASSINADOR_GOVBR } from "@/lib/assinaturaMemorandoMilitar";
import {
  LIMITE_DOC, MOTIVOS_DEVOLUCAO, NOME_DOC, TIPOS_DOC, DIAS_GUARDADOS,
  type AnexoTerco, type EnvioTerco, type TipoDoc,
} from "@/lib/tercoFerias";

/* =========================================================================
   1/3 DE FÉRIAS, PASSO A PASSO

   Para quem tem dificuldade com tela, no celular: um passo aberto por vez,
   um botão grande por passo, dizendo o que fazer com as palavras do dia a dia.
   O que já foi feito fica verde; nada se perde se a pessoa sair e voltar.
   ========================================================================= */

type Tudo = { envio: EnvioTerco; dono: boolean; p1: boolean };
// sem acento nem barra: fácil de achar na pasta Downloads de qualquer aparelho
const NOME_BAIXADO = "Requerimento terco de ferias";
const PORTAL_SERVIDOR = "https://portaldoservidor.ma.gov.br/portal/#/login";

const grande = "flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-center text-base font-bold transition disabled:opacity-60";
const ouro = `${grande} bg-[#D4AF37] text-[#1a1205] hover:brightness-110`;
const vazado = `${grande} border border-[#2b3f63] bg-[#16243a] text-[#E8EEF6] hover:border-[#D4AF37]`;
const quando = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/* XMLHttpRequest, e não fetch: é o que informa quanto já subiu. */
function subir(url: string, corpo: Blob, progresso: (pct: number) => void): Promise<void> {
  return new Promise((ok, erro) => {
    const x = new XMLHttpRequest();
    const falhou = () => erro(new Error("O envio parou no meio. Veja se a internet está boa e tente de novo."));
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", "application/pdf");
    x.upload.onprogress = (e) => { if (e.lengthComputable) progresso(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : falhou());
    x.onerror = falhou; x.onabort = falhou;
    x.send(corpo);
  });
}

async function pedir(id: string, corpo: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch(`/api/requerimentos/${id}/documentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  } catch { throw new Error("Sem internet agora. Tente de novo quando voltar o sinal."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || "Não deu certo. Tente de novo.");
  return d;
}

const linkDoc = (id: string, tipo: string, baixar = false) => `/api/requerimentos/${id}/documentos/abrir?tipo=${tipo}${baixar ? "&baixar=1" : ""}`;

function Erro({ t }: { t: string }) {
  return t ? (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-[15px] leading-snug text-red-200">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" /> <span>{t}</span>
    </p>
  ) : null;
}

/* ---------------- escolher, fotografar e mandar um documento ---------------- */

function MandarArquivo({ id, tipo, soPdf, feito, aoTerminar }: {
  id: string; tipo: TipoDoc; soPdf?: boolean; feito?: boolean; aoTerminar: (d: Tudo) => void;
}) {
  const arquivo = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = useState<{ f: File; url: string }[]>([]);
  const [etapa, setEtapa] = useState(""); // texto do que está acontecendo
  const [erro, setErro] = useState("");
  const vivas = useRef(fotos); vivas.current = fotos;
  useEffect(() => () => vivas.current.forEach((x) => URL.revokeObjectURL(x.url)), []);

  async function mandar(corpo: Blob) {
    if (corpo.size > LIMITE_DOC) { setErro(`O arquivo tem ${Math.round(corpo.size / 1048576)} MB. O limite é ${LIMITE_DOC / 1048576} MB.`); setEtapa(""); return; }
    try {
      setEtapa("Preparando o envio…");
      const p = await pedir(id, { acao: "preparar", tipo, tam: corpo.size });
      await subir(p.url, corpo, (pct) => setEtapa(pct < 100 ? `Enviando… ${pct}%` : "Conferindo o arquivo…"));
      setEtapa("Conferindo o arquivo…");
      const d = await pedir(id, { acao: "confirmar", anexo: p.id });
      setFotos([]);
      avisar("Recebido! ✔", "sucesso");
      aoTerminar(d);
    } catch (e) { setErro((e as Error).message); }
    finally { setEtapa(""); }
  }

  function escolheu(lista: FileList | null) {
    const fs = Array.from(lista || []);
    if (!fs.length) return;
    setErro("");
    const pdf = fs.find((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (pdf) { mandar(pdf); return; }
    const imgs = fs.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
    if (soPdf) {
      setErro(imgs.length
        ? "Isto é uma foto. Aqui precisa ser o arquivo PDF que o gov.br devolveu depois da assinatura."
        : "Este arquivo não é um PDF. Escolha o que o gov.br devolveu depois da assinatura.");
      return;
    }
    if (!imgs.length) { setErro("Este arquivo não serve. Mande um PDF ou uma foto."); return; }
    setFotos((o) => [...o, ...imgs.map((f) => ({ f, url: URL.createObjectURL(f) }))]);
  }

  async function mandarFotos() {
    setErro(""); setEtapa("Juntando as fotos…");
    try { await mandar(await fotosParaPdf(fotos.map((x) => x.f))); }
    catch (e) { setErro((e as Error).message); setEtapa(""); }
  }

  const entradas = (
    <>
      <input ref={arquivo} type="file" accept={soPdf ? "application/pdf,.pdf" : "application/pdf,.pdf,image/*"} multiple={!soPdf}
        aria-label={`Escolher arquivo: ${NOME_DOC[tipo]}`} className="hidden"
        onChange={(e) => { escolheu(e.target.files); e.target.value = ""; }} />
      {!soPdf && <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
        aria-label={`Tirar foto: ${NOME_DOC[tipo]}`} onChange={(e) => { escolheu(e.target.files); e.target.value = ""; }} />}
    </>
  );

  if (etapa) return (
    <div role="status" className="flex min-h-[56px] items-center justify-center gap-3 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-base font-semibold text-[#D4AF37]">
      <Loader2 className="h-5 w-5 animate-spin" /> {etapa} <span className="font-normal">Não feche a tela.</span>
    </div>
  );

  if (fotos.length) return (
    <div className="space-y-3">
      {entradas}
      <Erro t={erro} />
      <p className="text-[15px] font-semibold text-white">Dá para ler tudo? Se a foto ficou escura ou cortada, apague e tire outra.</p>
      <div className="grid grid-cols-3 gap-2">
        {fotos.map((x, i) => (
          <div key={x.url} className="relative overflow-hidden rounded-lg border border-white/15">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.url} alt={`Folha ${i + 1}`} className="h-32 w-full object-cover" />
            <button type="button" aria-label={`Apagar a folha ${i + 1}`} onClick={() => { URL.revokeObjectURL(x.url); setFotos((o) => o.filter((y) => y !== x)); }}
              data-escuro className="absolute right-1 top-1 rounded-full bg-black/75 p-2 text-white"><X className="h-4 w-4" /></button>
            <span data-escuro className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 text-xs font-bold text-white">Folha {i + 1}</span>
          </div>
        ))}
      </div>
      <button type="button" className={ouro} onClick={mandarFotos}>
        <Send className="h-5 w-5" /> {fotos.length === 1 ? "Mandar esta foto" : `Mandar as ${fotos.length} fotos`}
      </button>
      <button type="button" className={vazado} onClick={() => camera.current?.click()}><Plus className="h-5 w-5" /> Tem outra folha? Tirar mais uma foto</button>
      <button type="button" className="w-full py-2 text-[15px] text-[#94A3B8] underline" onClick={() => setFotos([])}>Cancelar</button>
    </div>
  );

  return (
    <div className="space-y-3">
      {entradas}
      <Erro t={erro} />
      <button type="button" className={feito ? vazado : ouro} onClick={() => arquivo.current?.click()}>
        <FileText className="h-5 w-5" /> {soPdf ? (feito ? "Trocar o arquivo" : "Escolher o arquivo assinado") : (feito ? "Trocar por outro arquivo" : "Escolher o arquivo")}
      </button>
      {!soPdf && (
        <button type="button" className={vazado} onClick={() => camera.current?.click()}>
          <Camera className="h-5 w-5" /> Está no papel? Tirar foto
        </button>
      )}
    </div>
  );
}

/* ---------------- os passos do policial ---------------- */

function Lista({ itens }: { itens: React.ReactNode[] }) {
  return (
    <ol className="space-y-2.5">
      {itens.map((t, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-snug text-[#E8EEF6]">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[13px] font-bold">{i + 1}</span>
          <span className="min-w-0 pt-0.5">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function Duvida({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <details className="rounded-xl border border-white/10 bg-white/5 px-3">
      <summary className="cursor-pointer py-3 text-[15px] font-semibold text-[#94A3B8]">❓ {titulo}</summary>
      <div className="space-y-2 pb-3 text-[15px] leading-snug text-[#E8EEF6]">{children}</div>
    </details>
  );
}

function Passos({ id, envio, temDocx, aoGerar, aoMudar }: {
  id: string; envio: EnvioTerco; temDocx: boolean; aoGerar: () => void; aoMudar: (d: Tudo) => void;
}) {
  const ok = (t: TipoDoc) => { const a = envio.anexos[t]; return !!a && !a.devolvido && !a.apagadoEm; };

  /* Baixar e assinar acontecem fora do SIGEP: o que a pessoa já fez fica
     anotado no aparelho, para a tela voltar no passo certo. */
  const chave = `sigep-terco-${id}`;
  const [fora, setFora] = useState(0); // 0 nada, 1 baixou, 2 assinou
  useEffect(() => { try { setFora(Number(localStorage.getItem(chave)) || 0); } catch { /* sem armazenamento */ } }, [chave]);
  const anotar = (n: number) => { setFora(n); try { localStorage.setItem(chave, String(n)); } catch { /* idem */ } };

  const assinado = ok("assinado");
  const refazer = !!envio.anexos.assinado?.devolvido; // a P/1 devolveu: baixa e assina de novo
  const feitos = [assinado || fora >= 1, assinado || fora >= 2, assinado, ok("contracheque"), ok("ficha")];
  const primeiro = feitos.findIndex((x) => !x); // -1: só falta mandar
  const atual = primeiro < 0 ? 5 : primeiro;
  const [aberto, setAberto] = useState(atual);
  // passou de passo: abre o próximo e leva a tela até ele
  const caixas = useRef<(HTMLDivElement | null)[]>([]), anterior = useRef(atual);
  useEffect(() => {
    setAberto(atual);
    if (anterior.current === atual) return;
    anterior.current = atual;
    const t = setTimeout(() => caixas.current[atual]?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(t);
  }, [atual]);
  // devolvido o requerimento: o "já baixei" antigo não vale mais
  useEffect(() => {
    if (!refazer) return;
    const marca = `${chave}-devolvido`, vez = envio.conferidoEm;
    try { if (localStorage.getItem(marca) === vez) return; localStorage.setItem(marca, vez); } catch { return; }
    anotar(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refazer, envio.conferidoEm]);

  const [baixando, setBaixando] = useState(false), [erroBaixar, setErroBaixar] = useState("");
  const [enviando, setEnviando] = useState(false), [erro, setErro] = useState("");

  async function baixar() {
    setErroBaixar(""); setBaixando(true);
    try {
      if (!temDocx) {
        const r = await fetch(`/api/requerimentos/${id}/gerar`, { method: "POST" });
        if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error || "Não consegui preparar o requerimento. Tente de novo.");
        aoGerar();
      }
      await baixarDocxComoPdf(`/api/requerimentos/${id}/baixar`, NOME_BAIXADO);
      anotar(Math.max(1, fora));
    } catch (e) { setErroBaixar((e as Error).message || "Não consegui baixar. Tente de novo."); }
    finally { setBaixando(false); }
  }

  async function mandar() {
    setErro(""); setEnviando(true);
    try { aoMudar(await pedir(id, { acao: "enviar" })); window.scrollTo({ top: 0, behavior: "smooth" }); }
    catch (e) { setErro((e as Error).message); }
    finally { setEnviando(false); }
  }

  const recebido = (t: TipoDoc) => {
    const a = envio.anexos[t];
    if (!a || a.apagadoEm) return null;
    return a.devolvido ? (
      <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-[15px] leading-snug text-amber-200">
        <b>A P/1 devolveu este documento:</b> {a.devolvido} <br />Mande outro no lugar.
      </div>
    ) : (
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-[15px] text-emerald-300">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5 shrink-0" /> Já recebemos este documento.</p>
        {!!a.assinantes.length && <p className="mt-1">Assinado por {a.assinantes.join(" e ")}.</p>}
        {a.aviso && <p className="mt-1 text-amber-200">Atenção: {a.aviso}</p>}
        <a href={linkDoc(id, t)} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1.5 py-2 font-semibold underline"><Eye className="h-4 w-4" /> Ver o que eu mandei</a>
      </div>
    );
  };

  const portal = (
    <a href={PORTAL_SERVIDOR} target="_blank" rel="noopener noreferrer" className={vazado}><ExternalLink className="h-5 w-5" /> Abrir o Portal do Servidor</a>
  );

  const passos: { t: string; Icone: typeof Check; corpo: React.ReactNode }[] = [
    { t: "Baixe o seu requerimento", Icone: Download, corpo: (
      <>
        <p className="text-[15px] leading-snug text-[#E8EEF6]">Toque no botão. O requerimento já preenchido vai ser salvo no seu celular com o nome <b>“{NOME_BAIXADO}”</b>.</p>
        <Erro t={erroBaixar} />
        <button type="button" className={ouro} onClick={baixar} disabled={baixando}>
          {baixando ? <><Loader2 className="h-5 w-5 animate-spin" /> Preparando… aguarde</> : <><Download className="h-5 w-5" /> Baixar meu requerimento</>}
        </button>
        {erroBaixar && temDocx && <a href={`/api/requerimentos/${id}/baixar`} className={vazado}>Baixar em Word (o gov.br também aceita)</a>}
        <Duvida titulo="Onde o arquivo ficou salvo?">
          <p><b>Android:</b> no aplicativo <b>Arquivos</b> (ou Meus Arquivos), pasta <b>Downloads</b>.</p>
          <p><b>iPhone:</b> no aplicativo <b>Arquivos</b>, pasta <b>Downloads</b>. Se abrir o documento na tela, toque em compartilhar e em “Salvar em Arquivos”.</p>
        </Duvida>
      </>
    ) },
    { t: "Assine no gov.br", Icone: PenLine, corpo: (
      <>
        <Lista itens={[
          <>Toque no botão amarelo abaixo para abrir o site de assinatura do gov.br.</>,
          <>Entre com o seu <b>CPF</b> e a sua <b>senha do gov.br</b>.</>,
          <>Toque em <b>“Escolher arquivo”</b> e pegue o requerimento que você baixou.</>,
          <>Toque no documento, <b>em cima da linha da sua assinatura</b>.</>,
          <>Toque em <b>“Assinar digitalmente”</b>. Se aparecer, escolha <b>“usar gov.br”</b>.</>,
          <>Digite o <b>código</b> que chega no aplicativo gov.br do seu celular.</>,
          <>Toque em <b>baixar</b> para salvar o arquivo assinado. <b>Não use “imprimir”</b>: a assinatura se perde.</>,
          <>Volte para cá e toque em <b>“Já assinei”</b>.</>,
        ]} />
        <a href={URL_ASSINADOR_GOVBR} target="_blank" rel="noopener noreferrer" className={ouro}><ExternalLink className="h-5 w-5" /> Abrir o gov.br para assinar</a>
        <button type="button" className={vazado} onClick={() => anotar(2)}><Check className="h-5 w-5" /> Já assinei e baixei</button>
        <Duvida titulo="O gov.br não me deixa assinar">
          <p>Sua conta precisa ser <b>Prata</b> ou <b>Ouro</b>. Abra o aplicativo <b>gov.br</b>, toque em <b>“Aumentar nível”</b> e siga o que ele pedir (reconhecimento do rosto ou o seu banco).</p>
        </Duvida>
        <Duvida titulo="O código não chegou">
          <p>Ele aparece no aplicativo <b>gov.br</b>, não por SMS. Abra o aplicativo e veja as notificações. As notificações dele precisam estar permitidas no celular.</p>
        </Duvida>
      </>
    ) },
    { t: "Mande o requerimento assinado", Icone: FileText, corpo: (
      <>
        {recebido("assinado")}
        {!assinado && <p className="text-[15px] leading-snug text-[#E8EEF6]">Escolha o arquivo que o <b>gov.br devolveu</b>. O nome dele costuma terminar com <b>“_assinado”</b>. Ele fica na pasta <b>Downloads</b>.</p>}
        <MandarArquivo id={id} tipo="assinado" soPdf feito={assinado} aoTerminar={aoMudar} />
        {!assinado && <button type="button" className="w-full py-2 text-[15px] text-[#94A3B8] underline" onClick={() => setAberto(1)}>Ainda não assinei. Voltar para o passo 2</button>}
      </>
    ) },
    { t: "Mande o contracheque atual", Icone: Receipt, corpo: (
      <>
        {recebido("contracheque")}
        {!ok("contracheque") && (
          <>
            <p className="text-[15px] leading-snug text-[#E8EEF6]">Precisa ser o contracheque do <b>mês mais recente</b>. Já tem ele no celular? Toque em “Escolher o arquivo”.</p>
            <Duvida titulo="Não tenho. Onde eu pego?">
              <p>No <b>Portal do Servidor do Maranhão</b>: entre com CPF e senha, abra <b>Contracheque</b>, escolha o mês mais recente e salve em PDF.</p>
              {portal}
            </Duvida>
          </>
        )}
        <MandarArquivo id={id} tipo="contracheque" feito={ok("contracheque")} aoTerminar={aoMudar} />
      </>
    ) },
    { t: "Mande a ficha financeira", Icone: Receipt, corpo: (
      <>
        {recebido("ficha")}
        {!ok("ficha") && (
          <>
            <p className="text-[15px] leading-snug text-[#E8EEF6]">Mande a ficha financeira <b>completa, com todas as folhas</b>. Já tem ela no celular? Toque em “Escolher o arquivo”.</p>
            <Duvida titulo="Não tenho. Onde eu pego?">
              <p>No mesmo <b>Portal do Servidor do Maranhão</b>: entre com CPF e senha, abra <b>Ficha financeira</b> e salve em PDF.</p>
              {portal}
            </Duvida>
          </>
        )}
        <MandarArquivo id={id} tipo="ficha" feito={ok("ficha")} aoTerminar={aoMudar} />
      </>
    ) },
    { t: "Mande tudo para a P/1", Icone: Send, corpo: primeiro >= 0 ? (
      <p className="text-[15px] leading-snug text-[#E8EEF6]">
        Ainda falta: <b>{TIPOS_DOC.filter((t) => !ok(t)).map((t) => NOME_DOC[t].toLowerCase()).join(", ")}</b>. Quando os três estiverem verdes, o botão de enviar aparece aqui.
      </p>
    ) : (
      <>
        <p className="text-[15px] leading-snug text-[#E8EEF6]">Os três documentos estão aqui. Falta só este toque:</p>
        <Erro t={erro} />
        <button type="button" className={ouro} onClick={mandar} disabled={enviando}>
          {enviando ? <><Loader2 className="h-5 w-5 animate-spin" /> Enviando…</> : <><Send className="h-5 w-5" /> Enviar para a P/1</>}
        </button>
      </>
    ) },
  ];

  const prontos = feitos.filter(Boolean).length;
  return (
    <section aria-label="Passo a passo do 1/3 de férias" className="space-y-3">
      <div className="ui-card p-4">
        <p className="text-lg font-bold text-white">{envio.estado === "devolvido" ? "Corrija o que a P/1 devolveu" : `Passo ${atual + 1} de 6`}</p>
        <p className="mt-0.5 text-[15px] text-[#94A3B8]">
          {atual === 5 ? "Está quase! Falta só enviar para a P/1." : "Faça um passo de cada vez. Pode sair e voltar: nada se perde."}
        </p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={6} aria-valuenow={prontos}>
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(prontos / 6) * 100}%` }} />
        </div>
      </div>

      {passos.map((p, i) => {
        const feito = i < 5 && feitos[i], esta = aberto === i;
        return (
          <div key={p.t} ref={(el) => { caixas.current[i] = el; }} className={`ui-card scroll-mt-24 overflow-hidden ${i === atual ? "ring-2 ring-[#D4AF37]" : ""}`}>
            <button type="button" aria-expanded={esta} onClick={() => setAberto(esta ? -1 : i)} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${feito ? "bg-emerald-500/20 text-emerald-300" : i === atual ? "bg-[#D4AF37] text-[#1a1205]" : "bg-white/10 text-[#94A3B8]"}`}>
                {feito ? <Check className="h-5 w-5" /> : i + 1}
              </span>
              <span className={`min-w-0 flex-1 text-base font-bold ${feito ? "text-emerald-300" : i === atual ? "text-white" : "text-[#94A3B8]"}`}>{p.t}</span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-[#94A3B8] transition ${esta ? "rotate-180" : ""}`} />
            </button>
            {esta && <div className="space-y-3 border-t border-white/10 p-4">{p.corpo}</div>}
          </div>
        );
      })}
      <p className="px-1 text-[13px] leading-snug text-[#94A3B8]">
        🔒 Só você e a P/1 abrem estes documentos. O contracheque e a ficha financeira são apagados do SIGEP {DIAS_GUARDADOS} dias depois.
      </p>
    </section>
  );
}

/* ---------------- depois de enviado, na tela do policial ---------------- */

function Andamento({ id, envio }: { id: string; envio: EnvioTerco }) {
  const etapas = [
    { t: "Você enviou os documentos", em: envio.enviadoEm, ok: true },
    { t: "A P/1 conferiu", em: envio.estado === "enviado" ? "" : envio.conferidoEm, ok: envio.estado !== "enviado" },
    { t: envio.sei ? `Lançado no SEI — processo ${envio.sei}` : "Lançado no SEI", em: envio.seiEm, ok: envio.estado === "no_sei" },
  ];
  return (
    <section className="ui-card space-y-4 p-5">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="h-9 w-9 shrink-0 text-emerald-300" />
        <div>
          <p className="text-lg font-bold text-white">
            {envio.estado === "enviado" ? "Pronto! Está com a P/1." : envio.estado === "aceito" ? "Seus documentos estão certos." : "Seu pedido foi lançado no SEI."}
          </p>
          <p className="mt-0.5 text-[15px] leading-snug text-[#94A3B8]">
            {envio.estado === "enviado" ? "Você não precisa fazer mais nada. Se faltar algo, o SIGEP avisa você."
              : envio.estado === "aceito" ? "Agora a P/1 vai lançar o pedido no SEI. Você não precisa fazer mais nada."
              : "Sua parte acabou."}
          </p>
        </div>
      </div>
      <ul className="space-y-2.5">
        {etapas.map((e) => (
          <li key={e.t} className="flex items-center gap-3 text-[15px]">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${e.ok ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-[#94A3B8]"}`}>{e.ok ? <Check className="h-4 w-4" /> : "…"}</span>
            <span className={e.ok ? "text-white" : "text-[#94A3B8]"}>{e.t}{e.em && <span className="block text-[13px] text-[#94A3B8]">{quando(e.em)}</span>}</span>
          </li>
        ))}
      </ul>
      <Duvida titulo="Ver o que eu mandei">
        {TIPOS_DOC.map((t) => { const a = envio.anexos[t]; return a && (
          a.apagadoEm ? <p key={t} className="text-[#94A3B8]">{NOME_DOC[t]}: já foi apagado, como combinado.</p>
            : <a key={t} href={linkDoc(id, t)} target="_blank" rel="noopener" className="flex items-center gap-2 py-2 underline"><Eye className="h-4 w-4" /> {NOME_DOC[t]}</a>
        ); })}
      </Duvida>
    </section>
  );
}

/* ---------------- a P/1 ---------------- */

function LinhaP1({ id, tipo, a, podeDevolver, podeAnexar, motivo, aoMotivo, aoMudar }: {
  id: string; tipo: TipoDoc; a?: AnexoTerco; podeDevolver: boolean; podeAnexar: boolean;
  motivo: string | undefined; aoMotivo: (m: string | undefined) => void; aoMudar: (d: Tudo) => void;
}) {
  const [mandando, setMandando] = useState(false);
  const devolvendo = motivo !== undefined;
  return (
    <li className="space-y-2.5 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-sm font-semibold text-white">{NOME_DOC[tipo]}</p>
          <p className="text-[13px] text-[#94A3B8]">
            {!a ? "Ainda não chegou" : a.apagadoEm ? `Apagado em ${quando(a.apagadoEm).slice(0, 10)} (${DIAS_GUARDADOS} dias)` : `Chegou em ${quando(a.em)}`}
          </p>
        </div>
        {a && !a.apagadoEm && (
          <a href={linkDoc(id, tipo)} target="_blank" rel="noopener" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2b3f63] bg-[#16243a] px-3 text-sm font-semibold text-[#E8EEF6] hover:border-[#D4AF37]"><Eye className="h-4 w-4" /> Abrir</a>
        )}
        {a && podeDevolver && !a.devolvido && !a.apagadoEm && (
          <button type="button" onClick={() => aoMotivo(devolvendo ? undefined : "")} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold ${devolvendo ? "border-amber-500/60 bg-amber-500/15 text-amber-200" : "border-white/15 text-[#94A3B8] hover:text-white"}`}>
            <Undo2 className="h-4 w-4" /> {devolvendo ? "Não devolver" : "Tem erro"}
          </button>
        )}
      </div>
      {!!a?.assinantes.length && !a.aviso && <p className="text-[13px] text-emerald-300">✔ Assinado por {a.assinantes.join(" e ")}</p>}
      {a?.aviso && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-200">⚠ {a.aviso}</p>}
      {a?.devolvido && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-200">Devolvido: {a.devolvido}</p>}
      {devolvendo && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 p-3">
          <p className="text-[13px] font-semibold text-white">O que está errado? O policial vai ler este texto.</p>
          <div className="flex flex-wrap gap-2">
            {MOTIVOS_DEVOLUCAO[tipo].map((m) => (
              <button key={m} type="button" onClick={() => aoMotivo(m)} className={`rounded-full border px-3 py-1.5 text-[13px] ${motivo === m ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]" : "border-white/15 text-[#E8EEF6]"}`}>{m}</button>
            ))}
          </div>
          <textarea rows={2} maxLength={300} value={motivo} onChange={(e) => aoMotivo(e.target.value)} aria-label={`Motivo: ${NOME_DOC[tipo]}`} placeholder="Ou escreva com suas palavras"
            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
        </div>
      )}
      {podeAnexar && !devolvendo && (mandando
        ? <MandarArquivo id={id} tipo={tipo} soPdf={tipo === "assinado"} feito={!!a} aoTerminar={(d) => { setMandando(false); aoMudar(d); }} />
        : <button type="button" onClick={() => setMandando(true)} className="text-[13px] text-[#94A3B8] underline">{a ? "Trocar" : "Anexar"} eu mesmo, pelo policial</button>)}
    </li>
  );
}

function PainelP1({ id, envio, aoMudar }: { id: string; envio: EnvioTerco; aoMudar: (d: Tudo) => void }) {
  const [motivos, setMotivos] = useState<Partial<Record<TipoDoc, string>>>({});
  const [sei, setSei] = useState(envio.sei);
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState("");
  const marcados = TIPOS_DOC.filter((t) => motivos[t] !== undefined);
  const semTexto = marcados.some((t) => !motivos[t]!.trim());
  const conferivel = envio.estado === "enviado" || envio.estado === "aceito";
  const completo = TIPOS_DOC.every((t) => { const a = envio.anexos[t]; return a && !a.devolvido && !a.apagadoEm; });

  async function agir(corpo: unknown, feito: string) {
    setErro(""); setOcupado(true);
    try { aoMudar(await pedir(id, corpo)); setMotivos({}); avisar(feito, "sucesso"); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }
  async function aceitar() {
    const avisos = TIPOS_DOC.map((t) => envio.anexos[t]?.aviso).filter(Boolean);
    if (avisos.length && !await confirmar(`Atenção:\n\n${avisos.join("\n")}\n\nAceitar assim mesmo?`)) return;
    agir({ acao: "aceitar" }, "Documentos aceitos. O policial foi avisado.");
  }

  const situacao = {
    montando: "O policial ainda está juntando os documentos.",
    enviado: "Chegou para conferir. Abra os três e diga se estão certos.",
    devolvido: `Devolvido em ${quando(envio.conferidoEm)} por ${envio.conferidoPor}. Esperando o policial corrigir.`,
    aceito: `Conferido em ${quando(envio.conferidoEm)} por ${envio.conferidoPor}. Falta lançar no SEI.`,
    no_sei: `Lançado no SEI em ${quando(envio.seiEm)}.`,
  }[envio.estado];
  const botao = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-60";

  return (
    <section aria-label="Conferência da P/1" className="ui-card p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white"><FileText className="h-4 w-4 text-[#D4AF37]" /> Documentos do 1/3 de férias — P/1</h2>
      <p className="mt-1 text-sm text-[#94A3B8]">{situacao}</p>
      <ul className="mt-2 divide-y divide-white/10">
        {TIPOS_DOC.map((t) => (
          <LinhaP1 key={t} id={id} tipo={t} a={envio.anexos[t]} podeDevolver={conferivel} podeAnexar={envio.estado !== "aceito" && envio.estado !== "no_sei"}
            motivo={motivos[t]} aoMotivo={(m) => setMotivos((o) => { const n = { ...o }; if (m === undefined) delete n[t]; else n[t] = m; return n; })} aoMudar={aoMudar} />
        ))}
      </ul>
      <div className="mt-2 space-y-3">
        <Erro t={erro} />
        {completo && (envio.estado === "montando" || envio.estado === "devolvido") && (
          <button type="button" disabled={ocupado} onClick={() => agir({ acao: "enviar" }, "Pronto para conferir.")} className={`${botao} w-full bg-[#D4AF37] text-[#1a1205] hover:brightness-110`}>
            <Check className="h-4 w-4" /> Os três estão aqui: receber pelo policial
          </button>
        )}
        {conferivel && (marcados.length ? (
          <button type="button" disabled={ocupado || semTexto} onClick={() => agir({ acao: "devolver", motivos }, "Devolvido. O policial foi avisado.")} className={`${botao} w-full bg-amber-500 text-[#1a1205]`}>
            <Undo2 className="h-4 w-4" /> {semTexto ? "Diga o que está errado para devolver" : "Devolver ao policial"}
          </button>
        ) : envio.estado === "enviado" && (
          <button type="button" disabled={ocupado} onClick={aceitar} className={`${botao} w-full bg-[#D4AF37] text-[#1a1205] hover:brightness-110`}>
            <Check className="h-4 w-4" /> Está tudo certo
          </button>
        ))}
        {!marcados.length && (envio.estado === "aceito" || envio.estado === "no_sei") && (
          <>
            {completo && (
              <div className="grid gap-2 sm:grid-cols-2">
                <a href={linkDoc(id, "unico")} target="_blank" rel="noopener" className={`${botao} bg-[#D4AF37] text-[#1a1205] hover:brightness-110`}><Download className="h-4 w-4" /> Baixar os três em um PDF</a>
                <a href={linkDoc(id, "assinado", true)} target="_blank" rel="noopener" className={`${botao} border border-[#2b3f63] bg-[#16243a] text-[#E8EEF6] hover:border-[#D4AF37]`}><Download className="h-4 w-4" /> Baixar só o requerimento assinado</a>
              </div>
            )}
            <p className="text-[13px] leading-snug text-[#94A3B8]">
              No SEI, ponha também o <b>requerimento assinado separado</b>: ao juntar os três, a assinatura aparece no papel, mas o validador do gov.br só confirma o arquivo original.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 basis-56 text-[13px] text-[#94A3B8]">Número do processo no SEI (opcional)
                <input value={sei} onChange={(e) => setSei(e.target.value)} maxLength={60} className="mt-1 w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              </label>
              <button type="button" disabled={ocupado || (envio.estado === "no_sei" && sei.trim() === envio.sei)} onClick={() => agir({ acao: "sei", numero: sei }, "Marcado como lançado no SEI.")} className={`${botao} border border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37]/10`}>
                <Check className="h-4 w-4" /> {envio.estado === "no_sei" ? "Corrigir o número" : "Já lancei no SEI"}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------------- a tela ---------------- */

export default function DocumentosTerco({ id, temDocx, aoGerar }: { id: string; temDocx: boolean; aoGerar: () => void }) {
  const router = useRouter();
  const [d, setD] = useState<Tudo | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch(`/api/requerimentos/${id}/documentos`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Não consegui abrir agora.");
      setD(j);
    } catch (e) { setErro((e as Error).message || "Não consegui abrir agora."); }
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);

  /* Mudou de mãos (enviado, devolvido...): o resto da página também muda — o
     "Editar", por exemplo, só existe enquanto está com o policial. */
  const mudou = (n: Tudo) => { if (n.envio.estado !== d?.envio.estado) router.refresh(); setD(n); };

  if (erro) return (
    <div className="ui-card space-y-3 p-4"><Erro t={erro} /><button type="button" className={vazado} onClick={carregar}>Tentar de novo</button></div>
  );
  if (!d) return <div className="ui-card flex items-center justify-center gap-2 p-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" /> Abrindo…</div>;
  const fazendo = d.envio.estado === "montando" || d.envio.estado === "devolvido";
  return (
    <div className="space-y-4">
      {d.dono && (fazendo
        ? <Passos id={id} envio={d.envio} temDocx={temDocx} aoGerar={aoGerar} aoMudar={mudou} />
        : <Andamento id={id} envio={d.envio} />)}
      {d.p1 && !(d.dono && fazendo) && <PainelP1 key={d.envio.estado} id={id} envio={d.envio} aoMudar={mudou} />}
    </div>
  );
}
