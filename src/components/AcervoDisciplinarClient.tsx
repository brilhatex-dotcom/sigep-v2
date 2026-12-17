"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Folder, FileText, FileImage, File as FileIcon, Search, Upload, FolderUp, Download, ExternalLink, Trash2, ChevronRight, X, Loader2,
} from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import { partesCaminho, tamanhoLegivel } from "@/lib/acervoBusca";

type Arquivo = { id: string; caminho: string; pasta: string; nome: string; tamanho: number; tipo: string; enviadoEm: string; enviadoPor: string };
type Subpasta = { nome: string; caminho: string; arquivos: number; bytes: number };
type Envio = {
  ativo: boolean; total: number; feitos: number; pulados: number; enviados: number;
  bytesTotal: number; bytesFeitos: number; erros: { caminho: string; erro: string }[]; atual: string;
};

const ENVIO_VAZIO: Envio = { ativo: false, total: 0, feitos: 0, pulados: 0, enviados: 0, bytesTotal: 0, bytesFeitos: 0, erros: [], atual: "" };
const LOTE = 50;          // caminhos por pedido ao servidor
const PARALELO = 3;       // arquivos subindo ao mesmo tempo

// arquivos de sistema que não fazem parte do acervo
function ignorar(nome: string): boolean {
  const n = nome.toLowerCase();
  return n === "thumbs.db" || n === "desktop.ini" || n === ".ds_store" || n.startsWith("~$");
}

function Icone({ nome }: { nome: string }) {
  const ext = nome.toLowerCase().split(".").pop() || "";
  if (["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"].includes(ext)) return <FileImage className="h-4 w-4 shrink-0 text-sky-300" />;
  if (["pdf", "doc", "docx", "odt", "rtf", "txt"].includes(ext)) return <FileText className={`h-4 w-4 shrink-0 ${ext === "pdf" ? "text-red-300" : "text-blue-300"}`} />;
  return <FileIcon className="h-4 w-4 shrink-0 text-[#94A3B8]" />;
}

function dataCurta(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export default function AcervoDisciplinarClient() {
  const [pasta, setPasta] = useState("");
  const [pastas, setPastas] = useState<Subpasta[]>([]);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [total, setTotal] = useState<{ arquivos: number; bytes: number } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<Arquivo[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [envio, setEnvio] = useState<Envio>(ENVIO_VAZIO);
  const inputPasta = useRef<HTMLInputElement>(null);
  const inputArquivos = useRef<HTMLInputElement>(null);
  const pedido = useRef(0);

  const carregar = useCallback(async (p: string) => {
    const n = ++pedido.current;
    setCarregando(true);
    try {
      const r = await fetch(`/api/disciplinar/acervo?pasta=${encodeURIComponent(p)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = await r.json();
      if (n !== pedido.current) return;
      setPastas(j.pastas || []);
      setArquivos(j.arquivos || []);
      if (j.total) setTotal(j.total);
    } catch {
      if (n === pedido.current) avisar("Não foi possível abrir o acervo. Tente de novo.");
    } finally {
      if (n === pedido.current) setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(pasta); }, [pasta, carregar]);

  // busca (com uma pausa curta enquanto digita)
  useEffect(() => {
    const t = q.trim();
    if (!t) { setAchados(null); return; }
    setBuscando(true);
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/disciplinar/acervo?q=${encodeURIComponent(t)}`, { cache: "no-store" });
        const j = await r.json();
        setAchados(Array.isArray(j.achados) ? j.achados : []);
      } catch { setAchados([]); }
      finally { setBuscando(false); }
    }, 350);
    return () => clearTimeout(id);
  }, [q]);

  // não deixa fechar a aba no meio do envio
  useEffect(() => {
    if (!envio.ativo) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [envio.ativo]);

  async function enviar(lista: { arquivo: File; caminho: string }[]) {
    const itens = lista.filter((x) => !ignorar(x.arquivo.name));
    if (!itens.length) { avisar("Nenhum arquivo para enviar."); return; }
    const bytesTotal = itens.reduce((s, x) => s + x.arquivo.size, 0);
    if (!await confirmar(`Enviar ${itens.length} arquivo(s) (${tamanhoLegivel(bytesTotal)}) para ${pasta ? `"${pasta}"` : "o acervo"}?\n\nO que já foi enviado antes (mesmo nome e tamanho) é pulado. Não feche esta aba até terminar.`)) return;

    let st: Envio = { ...ENVIO_VAZIO, ativo: true, total: itens.length, bytesTotal };
    setEnvio(st);
    const atualiza = (p: Partial<Envio>) => { st = { ...st, ...p }; setEnvio(st); };

    for (let i = 0; i < itens.length; i += LOTE) {
      const lote = itens.slice(i, i + LOTE);
      let resp: any[] = [];
      try {
        const r = await fetch("/api/disciplinar/acervo", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "preparar", itens: lote.map((x) => ({ caminho: x.caminho, tamanho: x.arquivo.size, tipo: x.arquivo.type })) }),
        });
        if (!r.ok) throw new Error(String(r.status));
        resp = (await r.json()).itens || [];
      } catch {
        atualiza({ erros: [...st.erros, ...lote.map((x) => ({ caminho: x.caminho, erro: "sem resposta do servidor" }))], feitos: st.feitos + lote.length, bytesFeitos: st.bytesFeitos + lote.reduce((s, x) => s + x.arquivo.size, 0) });
        continue;
      }
      const confirmados: string[] = [];
      const fila = lote.map((x, k) => ({ x, r: resp[k] }));
      const trabalhar = async () => {
        while (fila.length) {
          const { x, r } = fila.shift()!;
          atualiza({ atual: x.caminho });
          if (!r || r.situacao === "erro") {
            atualiza({ erros: [...st.erros, { caminho: x.caminho, erro: r?.erro || "recusado" }], feitos: st.feitos + 1, bytesFeitos: st.bytesFeitos + x.arquivo.size });
            continue;
          }
          if (r.situacao === "pular") {
            atualiza({ pulados: st.pulados + 1, feitos: st.feitos + 1, bytesFeitos: st.bytesFeitos + x.arquivo.size });
            continue;
          }
          try {
            const put = await fetch(r.url, { method: "PUT", headers: { "Content-Type": r.tipo }, body: x.arquivo });
            if (!put.ok) throw new Error(String(put.status));
            confirmados.push(r.id);
            atualiza({ enviados: st.enviados + 1 });
          } catch {
            atualiza({ erros: [...st.erros, { caminho: x.caminho, erro: "falha ao enviar (internet?)" }] });
          }
          atualiza({ feitos: st.feitos + 1, bytesFeitos: st.bytesFeitos + x.arquivo.size });
        }
      };
      await Promise.all(Array.from({ length: PARALELO }, trabalhar));
      if (confirmados.length) {
        try {
          await fetch("/api/disciplinar/acervo", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ acao: "confirmar", ids: confirmados }),
          });
        } catch { /* fica pendente; reenviar a pasta resolve */ }
      }
    }
    atualiza({ ativo: false, atual: "" });
    carregar(pasta);
    avisar(st.erros.length
      ? `Envio terminado com ${st.erros.length} erro(s). Envie a mesma pasta de novo para tentar só os que faltaram.`
      : `Envio terminado: ${st.enviados} enviado(s), ${st.pulados} já estava(m) no acervo.`, st.erros.length ? "erro" : "sucesso");
  }

  function aoEscolherPasta(ev: React.ChangeEvent<HTMLInputElement>) {
    const fs = Array.from(ev.target.files || []);
    ev.target.value = "";
    enviar(fs.map((f) => {
      const rel = (f as any).webkitRelativePath || f.name;
      return { arquivo: f, caminho: pasta ? `${pasta}/${rel}` : rel };
    }));
  }

  function aoEscolherArquivos(ev: React.ChangeEvent<HTMLInputElement>) {
    const fs = Array.from(ev.target.files || []);
    ev.target.value = "";
    enviar(fs.map((f) => ({ arquivo: f, caminho: pasta ? `${pasta}/${f.name}` : f.name })));
  }

  async function excluirArquivo(a: Arquivo) {
    if (!await confirmar(`Excluir "${a.nome}" do acervo?\n\nO arquivo é apagado do SIGEP (fica registrado quem excluiu).`)) return;
    const r = await fetch(`/api/disciplinar/acervo?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
    if (!r.ok) { avisar("Não foi possível excluir."); return; }
    avisar("Arquivo excluído.", "sucesso");
    carregar(pasta);
    if (achados) setAchados(achados.filter((x) => x.id !== a.id));
  }

  const partes = partesCaminho(pasta);
  const pct = envio.bytesTotal ? Math.min(100, Math.round((envio.bytesFeitos / envio.bytesTotal) * 100)) : 0;

  const linhaArquivo = (a: Arquivo, mostrarPasta: boolean) => (
    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 hover:bg-white/5">
      <Icone nome={a.nome} />
      <div className="min-w-0 flex-1">
        <a href={`/api/disciplinar/acervo/abrir?id=${encodeURIComponent(a.id)}`} target="_blank" rel="noopener noreferrer"
          className="block truncate text-sm text-white hover:text-[#D4AF37] hover:underline" title={a.caminho}>{a.nome}</a>
        {mostrarPasta && (
          <button onClick={() => { setQ(""); setPasta(a.pasta); }} className="block truncate text-left text-[11px] text-[#94A3B8] hover:text-[#D4AF37]" title="Abrir a pasta">
            📁 {a.pasta || "Acervo"}
          </button>
        )}
      </div>
      <span className="w-20 text-right text-[11px] text-[#94A3B8]">{tamanhoLegivel(a.tamanho)}</span>
      <span className="hidden w-20 text-right text-[11px] text-[#94A3B8] sm:inline">{dataCurta(a.enviadoEm)}</span>
      <span className="flex gap-1">
        <a href={`/api/disciplinar/acervo/abrir?id=${encodeURIComponent(a.id)}`} target="_blank" rel="noopener noreferrer" title="Abrir"
          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-white/10 hover:text-white"><ExternalLink className="h-4 w-4" /></a>
        <a href={`/api/disciplinar/acervo/abrir?id=${encodeURIComponent(a.id)}&baixar=1`} title="Baixar"
          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-white/10 hover:text-white"><Download className="h-4 w-4" /></a>
        <button onClick={() => excluirArquivo(a)} title="Excluir" disabled={envio.ativo}
          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
      </span>
    </li>
  );

  return (
    <div className="space-y-4">
      {/* busca + envio */}
      <section className="ui-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-[#0a1626] px-3 py-2">
            <Search className="h-4 w-4 text-[#94A3B8]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: ipm 003, sind 12/2025, fatd 3, nome do envolvido…"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#5b6b85]" />
            {buscando ? <Loader2 className="h-4 w-4 animate-spin text-[#94A3B8]" /> : q && (
              <button onClick={() => setQ("")} title="Limpar"><X className="h-4 w-4 text-[#94A3B8]" /></button>
            )}
          </label>
          <button onClick={() => inputPasta.current?.click()} disabled={envio.ativo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-sm font-semibold text-[#1a1205] disabled:opacity-50">
            <FolderUp className="h-4 w-4" /> Enviar pasta
          </button>
          <button onClick={() => inputArquivos.current?.click()} disabled={envio.ativo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-sm text-[#cdd9ea] hover:bg-white/5 disabled:opacity-50">
            <Upload className="h-4 w-4" /> Enviar arquivos
          </button>
          <input ref={inputPasta} type="file" multiple className="hidden" onChange={aoEscolherPasta}
            {...({ webkitdirectory: "", directory: "" } as any)} />
          <input ref={inputArquivos} type="file" multiple className="hidden" onChange={aoEscolherArquivos} />
        </div>
        {total && (
          <p className="mt-2 text-[11px] text-[#94A3B8]">
            {total.arquivos} arquivo(s) no acervo · {tamanhoLegivel(total.bytes)}. &ldquo;Enviar pasta&rdquo; manda a pasta inteira, com as subpastas, para {pasta ? <b>{pasta}</b> : "a raiz do acervo"}.
          </p>
        )}

        {(envio.ativo || envio.total > 0) && (
          <div className="mt-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="mb-1 flex flex-wrap justify-between gap-2 text-[12px] text-[#cdd9ea]">
              <span>{envio.ativo ? "Enviando…" : "Envio terminado"} {envio.feitos} de {envio.total} · {tamanhoLegivel(envio.bytesFeitos)} de {tamanhoLegivel(envio.bytesTotal)}</span>
              <span>{envio.enviados} enviado(s) · {envio.pulados} já estava(m) · <span className={envio.erros.length ? "text-red-300" : ""}>{envio.erros.length} erro(s)</span></span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#D4AF37] transition-all" style={{ width: `${pct}%` }} />
            </div>
            {envio.ativo && <p className="mt-1 truncate text-[11px] text-[#94A3B8]">{envio.atual}</p>}
            {envio.ativo && <p className="mt-1 text-[11px] text-amber-300">Não feche esta aba até terminar.</p>}
            {!envio.ativo && envio.erros.length > 0 && (
              <details className="mt-2 text-[11px] text-red-200">
                <summary className="cursor-pointer">Ver os {envio.erros.length} arquivo(s) com erro</summary>
                <ul className="mt-1 max-h-40 overflow-auto">
                  {envio.erros.map((e, i) => <li key={i} className="truncate">{e.caminho} — {e.erro}</li>)}
                </ul>
              </details>
            )}
            {!envio.ativo && (
              <button onClick={() => setEnvio(ENVIO_VAZIO)} className="mt-2 text-[11px] text-[#94A3B8] hover:text-white">fechar</button>
            )}
          </div>
        )}
      </section>

      {/* resultado da busca */}
      {achados !== null ? (
        <section className="ui-card overflow-hidden">
          <div className="border-b border-white/10 px-4 py-2 text-sm text-[#cdd9ea]">
            {buscando ? "Buscando…" : `${achados.length} arquivo(s) para "${q.trim()}"`}
          </div>
          {achados.length === 0 && !buscando
            ? <p className="p-6 text-center text-sm text-[#94A3B8]">Nada encontrado. Tente só o tipo e o número (ex.: <b>ipm 3</b>) ou um nome.</p>
            : <ul className="divide-y divide-white/5">{achados.map((a) => linhaArquivo(a, true))}</ul>}
        </section>
      ) : (
        <section className="ui-card overflow-hidden">
          {/* caminho */}
          <div className="flex flex-wrap items-center gap-1 border-b border-white/10 px-4 py-2 text-sm">
            <button onClick={() => setPasta("")} className={`hover:text-[#D4AF37] ${pasta ? "text-[#94A3B8]" : "font-semibold text-white"}`}>Acervo</button>
            {partes.map((p, i) => {
              const caminho = partes.slice(0, i + 1).join("/");
              const ultima = i === partes.length - 1;
              return (
                <span key={caminho} className="flex items-center gap-1">
                  <ChevronRight className="h-3.5 w-3.5 text-[#5b6b85]" />
                  <button onClick={() => setPasta(caminho)} className={`max-w-[240px] truncate hover:text-[#D4AF37] ${ultima ? "font-semibold text-white" : "text-[#94A3B8]"}`}>{p}</button>
                </span>
              );
            })}
          </div>

          {carregando ? (
            <p className="flex items-center justify-center gap-2 p-8 text-sm text-[#94A3B8]"><Loader2 className="h-4 w-4 animate-spin" /> Abrindo…</p>
          ) : pastas.length === 0 && arquivos.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#94A3B8]">
              {pasta ? "Pasta vazia." : <>O acervo ainda está vazio. Clique em <b>Enviar pasta</b> e escolha a pasta dos procedimentos (já descompactada).</>}
            </p>
          ) : (
            <ul className="divide-y divide-white/5">
              {pastas.map((p) => (
                <li key={p.caminho}>
                  <button onClick={() => setPasta(p.caminho)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/5">
                    <Folder className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{p.nome}</span>
                    <span className="text-[11px] text-[#94A3B8]">{p.arquivos} arquivo(s) · {tamanhoLegivel(p.bytes)}</span>
                  </button>
                </li>
              ))}
              {arquivos.map((a) => linhaArquivo(a, false))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
