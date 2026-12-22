"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Printer, Upload, Search, Loader2, UserSearch, X } from "lucide-react";
import { avisar, confirmar } from "@/components/Avisos";
import { lerLevantamento } from "@/lib/levantamentoDisciplinar";
import { imprimirElemento } from "@/lib/imprimir";
import { corBorda, corTexto, fundo, letra } from "@/lib/tema";
import TabelaCartao from "@/components/TabelaCartao";

/* Controle de Procedimentos (P/1): rodízio dos encarregados, procedimentos
   do ano e participações de uma pessoa. */

type ItemMes = { id: string; tipo: string; numero: string; objeto: string; envolvido: string };
type Linha = { chave: string; rotulo: string; total: number; meses: { qtd: number; itens: ItemMes[] }[]; semData: { qtd: number; itens: ItemMes[] }; ultimo: string };
type Registro = {
  id: string; tipo: string; numero: string; encarregado: string; portaria: string; dataInstauracao: string;
  envolvido: string; objeto: string; prazo: string; status: string; escrivao: string; testemunhas: string;
  ofendido: string; especie: string;
};
type Mapa = {
  ano: number; anos: number[]; rodizio: Linha[]; totalMes: number[]; semData: number;
  procedimentos: Registro[];
};
type Participacao = { papel: string; registro: Registro };

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const TIPOS: { id: string; rotulo: string }[] = [
  { id: "ipm", rotulo: "IPM" }, { id: "sindicancia", rotulo: "Sindicância" },
  { id: "ips", rotulo: "IPS" }, { id: "fatd", rotulo: "FATD" },
];
const ROTULO_TIPO: Record<string, string> = { ipm: "IPM", sindicancia: "Sindicância", ips: "IPS", fatd: "FATD" };

function brData(iso: string) { return iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—"; }

export default function ControleProcedimentosClient() {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [tipos, setTipos] = useState<string[]>(["ipm", "sindicancia"]);
  const [mapa, setMapa] = useState<Mapa | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [fMes, setFMes] = useState(0);
  const [fTipo, setFTipo] = useState("");
  const [fBusca, setFBusca] = useState("");
  const [pessoaQ, setPessoaQ] = useState("");
  const [pessoaRes, setPessoaRes] = useState<{ pessoa: { rotulo: string } | null; itens: Participacao[]; rodizioHist: { ano: number; mes: number; qtd: number }[] } | null>(null);
  const [buscandoPessoa, setBuscandoPessoa] = useState(false);
  const [importando, setImportando] = useState(false);
  const inputDocx = useRef<HTMLInputElement>(null);
  const folha = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const n = ++pedido.current;
    setCarregando(true);
    try {
      const r = await fetch(`/api/disciplinar/controle?ano=${ano}&tipos=${tipos.join(",")}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = await r.json();
      if (n === pedido.current) setMapa(j);
    } catch {
      if (n === pedido.current) avisar("Não foi possível carregar o controle.");
    } finally {
      if (n === pedido.current) setCarregando(false);
    }
  }, [ano, tipos]);
  useEffect(() => { carregar(); }, [carregar]);

  async function buscarPessoa() {
    const q = pessoaQ.trim();
    if (!q) { setPessoaRes(null); return; }
    setBuscandoPessoa(true);
    try {
      const r = await fetch(`/api/disciplinar/controle?pessoa=${encodeURIComponent(q)}`, { cache: "no-store" });
      setPessoaRes(await r.json());
    } catch { avisar("Não foi possível buscar."); }
    finally { setBuscandoPessoa(false); }
  }

  /* O levantamento (.json): todos os tipos de uma vez. O que já está cadastrado não é mexido. */
  async function importarLevantamento(f: File) {
    const itens = lerLevantamento(await f.text());
    const porTipo = TIPOS.map((t) => ({ ...t, itens: (itens || []).filter((x) => x.tipo === t.id) })).filter((t) => t.itens.length);
    if (!porTipo.length) { avisar("Não achei procedimentos nesse arquivo.", "atencao"); return; }
    const resumo = porTipo.map((t) => `• ${t.rotulo}: ${t.itens.length}`).join("\n");
    if (!await confirmar(`Importar estes procedimentos para o Controle?\n${resumo}\n\nOs que já estão cadastrados com o mesmo número não são alterados.`, { rotuloOk: "Importar" })) return;
    setImportando(true);
    let criados = 0; const ja: string[] = [];
    try {
      for (const t of porTipo) {
        const r = await fetch("/api/disciplinar/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: t.id, itens: t.itens }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error();
        criados += j.criados; for (const n of j.jaExistiam || []) ja.push(`${t.rotulo} ${n}`);
      }
      avisar(`${criados} procedimento(s) importado(s).${ja.length ? ` Já existiam e não mexi: ${ja.length > 12 ? `${ja.length} procedimentos` : ja.join(", ")}.` : ""}`, "sucesso");
    } catch {
      avisar(`A importação parou no meio (${criados} entraram). Escolha o mesmo arquivo de novo: o que já entrou não repete.`);
    } finally { setImportando(false); carregar(); }
  }

  async function importar(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    if (/\.json$/i.test(f.name)) return importarLevantamento(f);
    setImportando(true);
    try {
      const fd = new FormData();
      fd.append("arquivo", f);
      const r = await fetch("/api/disciplinar/controle", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "erro");
      avisar(j.marcas
        ? `Controle importado: ${j.marcas} lançamento(s) de ${j.pessoas} encarregado(s), ano(s) ${j.anos.join(", ")}.`
        : "Não achei a tabela de encarregados nesse arquivo.", j.marcas ? "sucesso" : "atencao");
      if (j.anos?.length) setAno(j.anos[j.anos.length - 1]);
      carregar();
    } catch (e: any) {
      avisar(e?.message && e.message !== "erro" ? e.message : "Não foi possível importar o arquivo.");
    } finally { setImportando(false); }
  }

  const alternarTipo = (id: string) => setTipos((t) => (t.includes(id) ? (t.length > 1 ? t.filter((x) => x !== id) : t) : [...t, id]));

  const procs = (mapa?.procedimentos ?? []).filter((r) => {
    if (fTipo && r.tipo !== fTipo) return false;
    if (fMes && Number((r.dataInstauracao || "").slice(5, 7)) !== fMes) return false;
    const t = fBusca.trim().toLowerCase();
    if (t && !`${r.numero} ${r.encarregado} ${r.envolvido} ${r.objeto} ${r.escrivao} ${r.testemunhas} ${r.status}`.toLowerCase().includes(t)) return false;
    return true;
  });

  const imprimir = () => imprimirElemento(folha.current, { landscape: true, titulo: `Controle de encarregados ${ano}` });

  return (
    <div className="space-y-4">
      {/* barra */}
      <section className="ui-card flex flex-wrap items-center gap-2 p-4">
        <label className="text-sm text-[#cdd9ea]">Ano{" "}
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))}
            className="ml-1 rounded-lg border border-white/10 bg-[#0a1626] px-2 py-1.5 text-sm text-white">
            {(mapa?.anos?.length ? mapa.anos : [ano]).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <span className="ml-2 flex flex-wrap gap-1">
          {TIPOS.map((t) => (
            <button key={t.id} onClick={() => alternarTipo(t.id)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${tipos.includes(t.id) ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]" : "border-white/10 text-[#94A3B8] hover:text-white"}`}>
              {t.rotulo}
            </button>
          ))}
        </span>
        <span className="flex-1" />
        <button onClick={() => inputDocx.current?.click()} disabled={importando}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-[#cdd9ea] hover:bg-white/5 disabled:opacity-50"
          title="O levantamento dos procedimentos (.json) ou o CONTROLE DE IPM E SIND antigo (Word)">
          {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Importar controle (.json ou .docx)
        </button>
        <button onClick={imprimir} className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-sm font-semibold text-[#1a1205]">
          <Printer className="h-4 w-4" /> Imprimir
        </button>
        <input ref={inputDocx} type="file" accept=".docx,.json" className="hidden" onChange={importar} />
      </section>

      {/* rodízio */}
      <section className="ui-card overflow-hidden">
        <h2 className="border-b border-white/10 px-4 py-3 text-sm font-bold uppercase tracking-wider text-white">
          Rodízio dos encarregados · {ano} <span className="ml-2 text-[11px] font-normal normal-case tracking-normal text-[#94A3B8]">({tipos.map((t) => ROTULO_TIPO[t]).join(" e ")} pela data de instauração)</span>
        </h2>
        {carregando && !mapa ? (
          <p className="flex items-center justify-center gap-2 p-8 text-sm text-[#94A3B8]"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>
        ) : !mapa?.rodizio.length ? (
          <p className="p-8 text-center text-sm text-[#94A3B8]">
            Nenhum encarregado em {ano}. Cadastre os procedimentos (com encarregado e data de instauração) ou importe o controle antigo em Word.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="bg-white/5 text-[11px] uppercase text-[#94A3B8]">
                  <th className="px-3 py-2 text-left">Encarregado</th>
                  {MESES.map((m) => <th key={m} className="w-10 px-1 py-2 text-center">{m}</th>)}
                  {mapa.semData > 0 && <th className="whitespace-nowrap px-1 py-2 text-center" title="Falta a data de instauração no cadastro">S/ DATA</th>}
                  <th className="px-3 py-2 text-center">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {mapa.rodizio.map((l) => (
                  <tr key={l.chave} className="hover:bg-white/5">
                    <td className="whitespace-nowrap px-3 py-1.5 font-semibold text-white">{l.rotulo}</td>
                    {(mapa.semData > 0 ? [...l.meses, l.semData] : l.meses).map((c, i) => (
                      <td key={i} className="px-1 py-1.5 text-center"
                        title={c.itens.length ? c.itens.map((x) => `${ROTULO_TIPO[x.tipo]} ${x.numero || "s/nº"}${x.objeto ? " — " + x.objeto : ""}`).join("\n") : c.qtd ? "lançado no controle antigo" : ""}>
                        {c.qtd > 0 && (
                          <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded px-1 text-xs font-bold ${c.itens.length ? "bg-[#D4AF37]/20 text-[#D4AF37]" : "bg-white/10 text-white"}`}>
                            {c.qtd === 1 ? "X" : c.qtd}
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-center font-bold text-white">{String(l.total).padStart(2, "0")}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-white/5 text-xs font-semibold text-[#cdd9ea]">
                  <td className="px-3 py-2">Total no mês</td>
                  {mapa.totalMes.map((t, i) => <td key={i} className="px-1 py-2 text-center">{t || ""}</td>)}
                  {mapa.semData > 0 && <td className="px-1 py-2 text-center">{mapa.semData}</td>}
                  <td className="px-3 py-2 text-center">{mapa.totalMes.reduce((a, b) => a + b, mapa.semData)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* procedimentos do ano */}
      <section className="ui-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Procedimentos de {ano}</h2>
          <span className="text-xs text-[#94A3B8]">({procs.length})</span>
          <span className="flex-1" />
          <select value={fTipo} onChange={(e) => setFTipo(e.target.value)} className="rounded-lg border border-white/10 bg-[#0a1626] px-2 py-1 text-xs text-white">
            <option value="">Todos os tipos</option>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
          </select>
          <select value={fMes} onChange={(e) => setFMes(Number(e.target.value))} className="rounded-lg border border-white/10 bg-[#0a1626] px-2 py-1 text-xs text-white">
            <option value={0}>Todos os meses</option>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <label className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0a1626] px-2 py-1">
            <Search className="h-3.5 w-3.5 text-[#94A3B8]" />
            <input value={fBusca} onChange={(e) => setFBusca(e.target.value)} placeholder="número, nome, objeto…" className="w-40 bg-transparent text-xs text-white outline-none" />
          </label>
        </div>
        {procs.length === 0 ? (
          <p className="p-6 text-center text-sm text-[#94A3B8]">Nenhum procedimento com esses filtros.</p>
        ) : (
          <TabelaCartao titulo={1} className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="bg-white/5 text-left text-[11px] uppercase text-[#94A3B8]">
                  <th className="px-3 py-2">Instauração</th><th className="px-3 py-2">Tipo / nº</th><th className="px-3 py-2">Encarregado</th>
                  <th className="px-3 py-2">Envolvido</th><th className="px-3 py-2">Objeto</th><th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[#cdd9ea]">
                {procs.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-white/5">
                    <td className="whitespace-nowrap px-3 py-2">{r.dataInstauracao ? brData(r.dataInstauracao) : <span className="text-amber-200">sem data</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <a href={`/disciplinar/${r.tipo}`} className="font-semibold text-white hover:text-[#D4AF37]">{ROTULO_TIPO[r.tipo]} {r.numero || "s/nº"}</a>
                      {r.especie && <div className="text-[11px] text-[#94A3B8]">{r.especie}</div>}
                    </td>
                    <td className="px-3 py-2">{r.encarregado || "—"}{r.escrivao && <div className="text-[11px] text-[#94A3B8]">escrivão: {r.escrivao}</div>}</td>
                    <td className="px-3 py-2">{r.envolvido || "—"}</td>
                    <td className="max-w-[260px] px-3 py-2">{r.objeto || "—"}{r.testemunhas && <div className="text-[11px] text-[#94A3B8]">testemunhas: {r.testemunhas.split("\n").join(" · ")}</div>}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaCartao>
        )}
      </section>

      {/* pessoa */}
      <section className="ui-card p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <UserSearch className="h-4 w-4 text-[#D4AF37]" /> Participações de uma pessoa
        </h2>
        <div className="flex flex-wrap gap-2">
          <input value={pessoaQ} onChange={(e) => setPessoaQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscarPessoa()}
            placeholder="Nome de guerra ou nº/barra (ex.: Silas, 338/22)"
            className="min-w-[240px] flex-1 rounded-lg border border-white/10 bg-[#0a1626] px-3 py-2 text-sm text-white outline-none" />
          <button onClick={buscarPessoa} disabled={buscandoPessoa}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-sm font-semibold text-[#1a1205] disabled:opacity-50">
            {buscandoPessoa ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
          </button>
          {pessoaRes && <button onClick={() => { setPessoaRes(null); setPessoaQ(""); }} title="Limpar" className="px-2 text-[#94A3B8]"><X className="h-4 w-4" /></button>}
        </div>
        {pessoaRes && (
          !pessoaRes.pessoa ? <p className="mt-3 text-sm text-[#94A3B8]">Não reconheci essa pessoa.</p> : (
            <div className="mt-3">
              <p className="mb-2 text-sm text-white"><b>{pessoaRes.pessoa.rotulo}</b> · {pessoaRes.itens.length} participação(ões) cadastrada(s)
                {pessoaRes.rodizioHist.length > 0 && <> · no controle antigo: {pessoaRes.rodizioHist.map((h) => `${MESES[h.mes - 1]}/${h.ano}`).join(", ")}</>}
              </p>
              {pessoaRes.itens.length > 0 && (
                <ul className="divide-y divide-white/5 rounded-lg border border-white/10">
                  {pessoaRes.itens.map((p, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px] text-[#cdd9ea]">
                      <span className="rounded-full bg-[#D4AF37]/15 px-2 py-0.5 text-[11px] font-semibold text-[#D4AF37]">{p.papel}</span>
                      <a href={`/disciplinar/${p.registro.tipo}`} className="font-semibold text-white hover:text-[#D4AF37]">{ROTULO_TIPO[p.registro.tipo]} {p.registro.numero || "s/nº"}</a>
                      <span className="text-[#94A3B8]">{brData(p.registro.dataInstauracao)}</span>
                      <span className="min-w-0 flex-1 truncate">{p.registro.objeto}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        )}
      </section>

      {/* folha para imprimir (fora da tela) */}
      <div style={{ position: "absolute", left: -10000, top: 0 }} aria-hidden>
        <div data-papel ref={folha} style={{ width: "297mm", padding: "12mm", fontFamily: "Arial, sans-serif", color: corTexto("#000"), ...fundo("#fff") }}>
          <div style={{ textAlign: "center", fontWeight: 700, fontSize: letra(14), marginBottom: 4 }}>
            CONTROLE DE {tipos.map((t) => ROTULO_TIPO[t].toUpperCase()).join(" E ")} - ENCARREGADOS
          </div>
          <div style={{ textAlign: "center", fontWeight: 700, fontSize: letra(13), marginBottom: 8 }}>{ano}</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: letra(11) }}>
            <thead>
              <tr>
                {["ENCARREGADO", ...MESES, ...(mapa?.semData ? ["S/ DATA"] : []), "TOTAL"].map((h) => <th key={h} style={{ border: corBorda("1px solid #000"), padding: "4px 3px", ...fundo("#e5e7eb") }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {(mapa?.rodizio ?? []).map((l) => (
                <tr key={l.chave}>
                  <td style={{ border: corBorda("1px solid #000"), padding: "4px 6px", fontWeight: 700, textTransform: "uppercase" }}>{l.rotulo}</td>
                  {(mapa?.semData ? [...l.meses, l.semData] : l.meses).map((c, i) => <td key={i} style={{ border: corBorda("1px solid #000"), textAlign: "center" }}>{c.qtd ? (c.qtd === 1 ? "X" : c.qtd) : ""}</td>)}
                  <td style={{ border: corBorda("1px solid #000"), textAlign: "center", fontWeight: 700 }}>{String(l.total).padStart(2, "0")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
