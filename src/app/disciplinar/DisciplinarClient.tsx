"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import OficioSind, { type ModeloOficio } from "@/components/OficioSind";
import FatdDoc, { type FatdRegistro } from "@/components/FatdDoc";
import PortariaDoc, { type PortariaRegistro, type PortariaModelo } from "@/components/PortariaDoc";
import TermoDoc, { type TermoRegistro, type TermoModelo, TERMO_LABEL } from "@/components/TermoDoc";
import SeletorEfetivo, { type MilitarLite, refMilitar } from "@/components/SeletorEfetivo";
import { dadosDoTexto } from "@/lib/refMilitar";
import { avisar, confirmar } from "@/components/Avisos";
import PassoAPassoDisciplinar from "@/components/PassoAPassoDisciplinar";

/* Modulo Disciplinar (FATD / Sindicancia / IPS / IPM). Para cada tipo:
   uma AREA DE CONTROLE no topo (criar novo + ver os passados) com os campos de
   controle (numero, encarregado/sindicante, portaria, envolvido, objeto,
   prazo, status...). Salvo em /api/disciplinar (Config), valendo em todos os PCs. */

type Registro = {
  id: string; tipo: string; numero: string; encarregado: string; portaria: string;
  dataInstauracao: string; envolvido: string; objeto: string; prazo: string;
  status: string; obs: string; criadoEm: string; criadoPor: string;
  escrivao: string; testemunhas: string; ofendido: string; especie: string;
};
// Manual de Sindicância da PMMA (2022), art. 3º
const MESES_CURTOS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const ESPECIES_SINDICANCIA = ["Investigativa", "Acusatória", "Especial", "Apuratória de bravura"];
const STATUS = ["Em andamento", "Prorrogado", "Concluído", "Arquivado"];
const STATUS_COR: Record<string, string> = {
  "Em andamento": "#3a2f10;#f3df9d", "Prorrogado": "#12233a;#8fc6ff",
  "Concluído": "#12351f;#9fe6bd", "Arquivado": "#22262b;#9aa6b2",
};
const vazio = (tipo: string): Registro => ({
  id: "", tipo, numero: "", encarregado: "", portaria: "", dataInstauracao: "",
  envolvido: "", objeto: "", prazo: "", status: "Em andamento", obs: "", criadoEm: "", criadoPor: "",
  escrivao: "", testemunhas: "", ofendido: "", especie: "",
});
function brData(iso: string) { return iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso || "—"; }

// Resolve grau/nome/RG do militar a partir do texto salvo (ex.: "SD PM 169/24
// Fulano..."). A regra mora em @/lib/refMilitar porque o Word do FATD é
// montado no servidor e precisa sair idêntico ao da tela.
const dadosDocFatd = dadosDoTexto;

// Data + N dias ÚTEIS (pula sábado/domingo). Usado para o prazo do FATD
// (3 dias úteis após o ciente), mas o campo continua editável.
function somaDiasUteis(iso: string, dias: number): string {
  if (!iso || iso.length < 10) return "";
  const d = new Date(iso + "T00:00:00");
  let restam = dias;
  while (restam > 0) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) restam--;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Converte "DD/MM/AAAA" (ou "AAAA-MM-DD") para ISO. Vazio -> "".
function dataParaISO(v: string): string {
  const s = (v || "").trim();
  const br = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/);
  if (br) { const a = br[3].length === 2 ? "20" + br[3] : br[3]; return `${a}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`; }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : "";
}
// Parseia o texto colado (Excel = TAB; aceita ; também). Colunas por posição:
// Número | Envolvido | Objeto | Encarregado | Portaria | Data | Status
// Também aceita o arquivo do levantamento (JSON): uma lista de procedimentos,
// cada um com "tipo" — só entram os do tipo desta aba.
const CAMPOS_JSON = ["numero", "envolvido", "objeto", "encarregado", "portaria", "dataInstauracao", "status", "obs", "escrivao", "testemunhas", "ofendido", "especie", "prazo"];
function parseJson(texto: string, tipo: string, statusPadrao: string): any[] | null {
  const t = texto.trim();
  if (!t.startsWith("[") && !t.startsWith("{")) return null;
  try {
    const bruto = JSON.parse(t);
    const lista: any[] = Array.isArray(bruto) ? bruto : Array.isArray(bruto?.procedimentos) ? bruto.procedimentos : [];
    return lista
      .filter((x) => x && typeof x === "object" && (!x.tipo || String(x.tipo) === tipo))
      .map((x) => {
        const o: any = {};
        for (const c of CAMPOS_JSON) o[c] = String(x[c] ?? "").trim();
        o.dataInstauracao = dataParaISO(o.dataInstauracao);
        o.status = o.status || statusPadrao;
        return o;
      })
      .filter((o) => o.numero || o.envolvido || o.objeto);
  } catch { return []; }
}
function parseImport(texto: string, statusPadrao: string, tipo = "") {
  const json = parseJson(texto, tipo, statusPadrao);
  if (json) return json;
  return texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((linha) => {
    const c = linha.includes("\t") ? linha.split("\t") : linha.split(";");
    const g = (i: number) => (c[i] || "").trim();
    return {
      numero: g(0), envolvido: g(1), objeto: g(2), encarregado: g(3),
      portaria: g(4), dataInstauracao: dataParaISO(g(5)), status: g(6) || statusPadrao,
    };
  });
}
function brDataHora(iso: string) { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); }

export default function DisciplinarClient({ tipo, tipoLabel, descricao, isAdmin }: {
  tipo: string; tipoLabel: string; descricao: string; isAdmin: boolean;
}) {
  const [itens, setItens] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<Registro | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [fAno, setFAno] = useState("");
  const [fMes, setFMes] = useState(0);
  const [fPres, setFPres] = useState("");
  const [fEsc, setFEsc] = useState("");
  const [fPol, setFPol] = useState("");
  const [fCit, setFCit] = useState("");
  const [peca, setPeca] = useState<FatdRegistro | null>(null);
  const [portaria, setPortaria] = useState<{ reg: PortariaRegistro; modelo: PortariaModelo; numeroAuto: string } | null>(null);
  const [oficio, setOficio] = useState<{reg: TermoRegistro; modelo: ModeloOficio} | null>(null);
  const [termoDoc, setTermoDoc] = useState<{ reg: TermoRegistro; modelo: TermoModelo } | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  // importação em massa (colar do Excel)
  const [impAberto, setImpAberto] = useState(false);
  const [impTexto, setImpTexto] = useState("");
  const [impStatus, setImpStatus] = useState("Concluído");
  const [importando, setImportando] = useState(false);
  const [impMsg, setImpMsg] = useState<string | null>(null);

  // Efetivo p/ o buscador + Chefe do P/1 e Comandante (mesma fonte da Escala).
  const [efetivo, setEfetivo] = useState<MilitarLite[]>([]);
  const [chefeP1, setChefeP1] = useState("");
  const [comandante, setComandante] = useState("");
  useEffect(() => {
    fetch("/api/efetivo").then((r) => (r.ok ? r.json() : null)).then((d) => setEfetivo(Array.isArray(d?.efetivo) ? d.efetivo : [])).catch(() => {});
    fetch("/api/escala-chefe").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { setChefeP1(d.nome || ""); setComandante(d.comandante || ""); } }).catch(() => {});
  }, []);

  // Fecha o menu de peças ao clicar fora.
  useEffect(() => {
    if (!menuId) return;
    const fechar = () => setMenuId(null);
    window.addEventListener("click", fechar);
    return () => window.removeEventListener("click", fechar);
  }, [menuId]);

  const carregar = useCallback(() => {
    setCarregando(true);
    fetch(`/api/disciplinar?tipo=${encodeURIComponent(tipo)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setItens(Array.isArray(d?.itens) ? d.itens : []))
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, [tipo]);
  useEffect(() => { carregar(); }, [carregar]);

  const set = (k: keyof Registro, v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const salvar = async () => {
    if (!form) return;
    if (!form.numero.trim() && !form.objeto.trim()) { avisar("Informe ao menos o número ou o objeto."); return; }
    setSalvando(true);
    try {
      const editando = !!form.id;
      const url = editando ? `/api/disciplinar?id=${encodeURIComponent(form.id)}` : "/api/disciplinar";
      const r = await fetch(url, { method: editando ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, tipo }) });
      if (!r.ok) throw new Error();
      setForm(null); carregar();
    } catch { avisar("Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const remover = async (id: string) => {
    if (!await confirmar("Remover este procedimento? As peças feitas no passo a passo dele também são apagadas.", { rotuloOk: "Remover", perigo: true })) return;
    try {
      const r = await fetch(`/api/disciplinar?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      setItens((l) => l.filter((x) => x.id !== id));
    } catch { avisar("Não foi possível remover."); }
  };

  // Abre uma portaria. Prorrogação/escrivão recebem número AUTOMÁTICO (sequência
  // própria por ano); instauração usa o número que você já digita.
  const abrirPortaria = async (r: Registro, modelo: PortariaModelo) => {
    setMenuId(null);
    if (modelo === "instauracao") { setPortaria({ reg: { ...r, tipo }, modelo, numeroAuto: "" }); return; }
    const peca = modelo === "prorrogacao" ? "prorrogacao" : "escrivao";
    try {
      const resp = await fetch("/api/disciplinar/numero", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, peca }) });
      const d = await resp.json().catch(() => ({}));
      setPortaria({ reg: { ...r, tipo }, modelo, numeroAuto: d.numero || "" });
    } catch { setPortaria({ reg: { ...r, tipo }, modelo, numeroAuto: "" }); }
  };

  const previaImport = parseImport(impTexto, impStatus, tipo);
  const lerArquivoImport = (f: File | undefined) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { setImpTexto(String(r.result || "")); setImpMsg(null); };
    r.readAsText(f, "utf-8");
  };
  const importar = async () => {
    if (previaImport.length === 0) { setImpMsg("Cole ao menos uma linha."); return; }
    setImportando(true); setImpMsg(null);
    try {
      const r = await fetch("/api/disciplinar/importar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, itens: previaImport }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setImpMsg(d.error || "Falha ao importar."); return; }
      setImpMsg(`✓ ${d.criados} importado(s)${d.pulados ? `, ${d.pulados} já existiam (pulados)` : ""}.`);
      setImpTexto(""); carregar();
    } catch { setImpMsg("Erro de conexão."); }
    finally { setImportando(false); }
  };

  const termo = filtro.trim().toLowerCase();
  // filtros do topo: ano, mês, presidente/encarregado, escrivão, policial, citado
  const anoDe = (r: Registro): string => {
    if (/^\d{4}/.test(r.dataInstauracao)) return r.dataInstauracao.slice(0, 4);
    const m = /[\/-](\d{4}|\d{2})\s*$/.exec(r.numero || "");
    return m ? (m[1].length === 2 ? `20${m[1]}` : m[1]) : "";
  };
  const mesDe = (r: Registro): number => (/^\d{4}-\d{2}/.test(r.dataInstauracao) ? Number(r.dataInstauracao.slice(5, 7)) : 0);
  const citadosDe = (r: Registro): string[] => [...(r.testemunhas || "").split("\n"), r.ofendido].map((x) => (x || "").trim()).filter(Boolean);
  const distintos = (lista: string[]) => Array.from(new Set(lista.map((x) => x.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const opAnos = Array.from(new Set(itens.map(anoDe).filter(Boolean))).sort().reverse();
  const opPresidentes = distintos(itens.map((r) => r.encarregado));
  const opEscrivaes = distintos(itens.map((r) => r.escrivao));
  const opPoliciais = distintos(itens.map((r) => r.envolvido));
  const opCitados = distintos(itens.flatMap(citadosDe));
  const visiveis = itens.filter((r) => {
    if (fAno && anoDe(r) !== fAno) return false;
    if (fMes && mesDe(r) !== fMes) return false;
    if (fPres && r.encarregado.trim() !== fPres) return false;
    if (fEsc && (r.escrivao || "").trim() !== fEsc) return false;
    if (fPol && r.envolvido.trim() !== fPol) return false;
    if (fCit && !citadosDe(r).includes(fCit)) return false;
    if (termo && !`${r.numero} ${r.encarregado} ${r.envolvido} ${r.objeto} ${r.status} ${r.escrivao} ${r.testemunhas} ${r.ofendido}`.toLowerCase().includes(termo)) return false;
    return true;
  });
  const filtrando = !!(fAno || fMes || fPres || fEsc || fPol || fCit || termo);
  const limparFiltros = () => { setFAno(""); setFMes(0); setFPres(""); setFEsc(""); setFPol(""); setFCit(""); setFiltro(""); };
  const emAndamento = itens.filter((r) => r.status === "Em andamento" || r.status === "Prorrogado").length;

  const cor = (s: string) => { const [bg, fg] = (STATUS_COR[s] || "#22262b;#9aa6b2").split(";"); return { background: bg, color: fg }; };

  return (
    <div className="dsc-wrap">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <div className="dsc-top">
        <div>
          <h1 className="dsc-tit">⚖️ {tipoLabel}</h1>
          <p className="dsc-sub">{descricao}</p>
        </div>
        {isAdmin && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="dsc-import" onClick={() => { setImpAberto(true); setImpMsg(null); }}>⬆ Importar histórico</button>
            <button className="dsc-novo" onClick={() => setForm(vazio(tipo))}>+ Novo {tipoLabel}</button>
          </div>
        )}
      </div>

      <PassoAPassoDisciplinar tipo={tipo} />

      <div className="dsc-filtros">
        <label>Ano
          <select value={fAno} onChange={(e) => setFAno(e.target.value)}>
            <option value="">Todos</option>
            {opAnos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label>Mês
          <select value={fMes} onChange={(e) => setFMes(Number(e.target.value))}>
            <option value={0}>Todos</option>
            {MESES_CURTOS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <label>{tipo === "fatd" ? "Autoridade" : "Presidente / encarregado"}
          <select value={fPres} onChange={(e) => setFPres(e.target.value)}>
            <option value="">Todos</option>
            {opPresidentes.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        {tipo !== "fatd" && (
          <label>Escrivão
            <select value={fEsc} onChange={(e) => setFEsc(e.target.value)}>
              <option value="">Todos</option>
              {opEscrivaes.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        )}
        <label>Policial envolvido
          <select value={fPol} onChange={(e) => setFPol(e.target.value)}>
            <option value="">Todos</option>
            {opPoliciais.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        {tipo !== "fatd" && (
          <label>Citado / testemunha
            <select value={fCit} onChange={(e) => setFCit(e.target.value)}>
              <option value="">Todos</option>
              {opCitados.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        )}
        {filtrando && <button className="dsc-limpar" onClick={limparFiltros}>✕ limpar filtros</button>}
      </div>

      <div className="dsc-controle">
        <div className="dsc-stat"><b>{filtrando ? `${visiveis.length} de ${itens.length}` : itens.length}</b> {filtrando ? "com os filtros" : "no total"}</div>
        <div className="dsc-stat"><b>{emAndamento}</b> em andamento</div>
        <input className="dsc-busca" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar por número, nome, objeto..." />
        <button className="dsc-refresh" onClick={carregar} title="Atualizar">⟳</button>
      </div>

      {form && (
        <div className="dsc-form">
          <div className="dsc-form-tit">{form.id ? "Editar" : "Novo"} procedimento — {tipoLabel}</div>
          <div className="dsc-grid">
            <label>Número<input value={form.numero} onChange={(e) => set("numero", e.target.value)} placeholder="ex: 001/2026" /></label>
            <label>{tipo === "fatd" ? "Chefe do P/1 (participante)" : "Encarregado / Sindicante"}
              <SeletorEfetivo value={form.encarregado} onChange={(v) => set("encarregado", v)} efetivo={efetivo}
                placeholder={tipo === "fatd" ? "vazio = usa o Chefe do P/1 da escala" : "busque o posto/nome…"} />
            </label>
            {/* FATD não usa Portaria; os demais tipos mantêm o campo. */}
            {tipo !== "fatd" && (
              <label>Portaria (nº / data)<input value={form.portaria} onChange={(e) => set("portaria", e.target.value)} placeholder="ex: Port. 12/2026" /></label>
            )}
            <label>Data de instauração{tipo === "fatd" ? " / ciente" : ""}
              <input type="date" value={form.dataInstauracao}
                onChange={(e) => {
                  const v = e.target.value;
                  // FATD: amarra o prazo em 3 dias úteis após o ciente (editável).
                  if (tipo === "fatd" && v) { setForm((f) => f ? { ...f, dataInstauracao: v, prazo: somaDiasUteis(v, 3) } : f); }
                  else set("dataInstauracao", v);
                }} />
            </label>
            <label>Prazo / conclusão{tipo === "fatd" ? " (3 dias úteis — editável)" : ""}
              <input type="date" value={form.prazo} onChange={(e) => set("prazo", e.target.value)} /></label>
            <label>Status
              <select value={form.status} onChange={(e) => set("status", e.target.value)}>
                {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="dsc-col2">Envolvido(s)
              <SeletorEfetivo value={form.envolvido} onChange={(v) => set("envolvido", v)} efetivo={efetivo} placeholder="busque o militar envolvido…" />
            </label>
            {tipo !== "fatd" && (
              <label>Escrivão
                <SeletorEfetivo value={form.escrivao} onChange={(v) => set("escrivao", v)} efetivo={efetivo} placeholder="busque o escrivão…" />
              </label>
            )}
            {tipo === "sindicancia" && (
              <label>Espécie (Manual, art. 3º)
                <select value={form.especie} onChange={(e) => set("especie", e.target.value)}>
                  <option value="">—</option>
                  {ESPECIES_SINDICANCIA.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </label>
            )}
            {tipo !== "fatd" && (
              <label className="dsc-col2">Ofendido / denunciante<input value={form.ofendido} onChange={(e) => set("ofendido", e.target.value)} placeholder="quem fez a denúncia ou foi ofendido (se houver)" /></label>
            )}
            {tipo !== "fatd" && (
              <label className="dsc-col2">Testemunhas / ouvidos (uma por linha)
                <textarea rows={3} value={form.testemunhas} onChange={(e) => set("testemunhas", e.target.value)} placeholder={"Sd PM 338/22 Fulano\nCivil Maria da Silva"} />
              </label>
            )}
            <label className="dsc-col2">Objeto / resumo<textarea rows={2} value={form.objeto} onChange={(e) => set("objeto", e.target.value)} placeholder="fato apurado" /></label>
            <label className="dsc-col2">Observações<textarea rows={2} value={form.obs} onChange={(e) => set("obs", e.target.value)} /></label>
          </div>
          <div className="dsc-form-btns">
            <button className="ok" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
            <button onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {carregando ? (
        <div className="dsc-vazio">Carregando…</div>
      ) : visiveis.length === 0 ? (
        <div className="dsc-vazio">{termo ? "Nenhum resultado." : `Nenhum ${tipoLabel} registrado ainda.`}{isAdmin && !termo && <div className="dsc-dica">Clique em <b>+ Novo {tipoLabel}</b> para registrar o primeiro.</div>}</div>
      ) : (
        <div className="dsc-lista">
          {visiveis.map((r) => (
            <div key={r.id} className="dsc-card">
              <div className="dsc-card-h">
                <span className="dsc-num">{r.numero || "(sem número)"}</span>
                <span className="dsc-badge" style={cor(r.status)}>{r.status}</span>
                <span className="dsc-acoes">
                  {tipo === "fatd" ? (
                    <button className="peca" onClick={() => setPeca(r)} title="Gerar FATD (PDF/Word)">📄 FATD</button>
                  ) : (
                    <Link className="dsc-autos" href={`/disciplinar/autos/${r.id}`} title="A sequência das peças, já preenchidas">🧭 Passo a passo</Link>
                  )}
                  {tipo !== "fatd" && (
                    <span className="dsc-menu-wrap" onClick={(e) => e.stopPropagation()}>
                      <button className="peca" onClick={() => setMenuId((m) => (m === r.id ? null : r.id))} title="Gerar peças (PDF/Word)">📄 Peças ▾</button>
                      {menuId === r.id && (
                        <div className="dsc-menu" style={{maxHeight:"55vh",overflowY:"auto"}}>
                          {tipo === "sindicancia" && <>
                            <button onClick={() => { setOficio({reg:r, modelo:"solicitacao"}); setMenuId(null); }}>Ofício de solicitação de apresentação</button>
                            <button onClick={() => { setOficio({reg:r, modelo:"apresentacao"}); setMenuId(null); }}>Ofício de apresentação</button>
                          </>}
                          <button onClick={() => abrirPortaria(r, "instauracao")}>Portaria de instauração</button>
                          <button onClick={() => abrirPortaria(r, "prorrogacao")}>Portaria de prorrogação de prazo</button>
                          {(tipo === "ipm" || tipo === "sindicancia") && (
                            <button onClick={() => abrirPortaria(r, "escrivao")}>Portaria de designação de escrivão</button>
                          )}
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "autuacao" }); setMenuId(null); }}>{TERMO_LABEL.autuacao}</button>
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "juntada" }); setMenuId(null); }}>{TERMO_LABEL.juntada}</button>
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "notificacao" }); setMenuId(null); }}>{TERMO_LABEL.notificacao}</button>
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "declaracoes" }); setMenuId(null); }}>{TERMO_LABEL.declaracoes}</button>
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "relatorio" }); setMenuId(null); }}>{TERMO_LABEL.relatorio}</button>
                          <button onClick={() => { setTermoDoc({ reg: { ...r, tipo }, modelo: "solucao" }); setMenuId(null); }}>{TERMO_LABEL.solucao}</button>
                        </div>
                      )}
                    </span>
                  )}
                  {isAdmin && <button onClick={() => setForm(r)} title="Editar">✏️</button>}
                  {isAdmin && <button className="del" onClick={() => remover(r.id)} title="Remover">🗑</button>}
                </span>
              </div>
              <div className="dsc-linhas">
                {r.encarregado && <div><b>Encarregado:</b> {r.encarregado}</div>}
                {r.envolvido && <div><b>Envolvido:</b> {r.envolvido}</div>}
                {r.escrivao && <div><b>Escrivão:</b> {r.escrivao}</div>}
                {r.especie && <div><b>Espécie:</b> {r.especie}</div>}
                {r.ofendido && <div><b>Ofendido/denunciante:</b> {r.ofendido}</div>}
                {r.testemunhas && <div><b>Testemunhas:</b> {r.testemunhas.split("\n").join(" · ")}</div>}
                {tipo !== "fatd" && r.portaria && <div><b>Portaria:</b> {r.portaria}</div>}
                {(r.dataInstauracao || r.prazo) && <div><b>Instaurado:</b> {brData(r.dataInstauracao)}{r.prazo ? ` · Prazo: ${brData(r.prazo)}` : ""}</div>}
                {r.objeto && <div className="dsc-obj"><b>Objeto:</b> {r.objeto}</div>}
                {r.obs && <div className="dsc-obs">{r.obs}</div>}
              </div>
              {r.criadoPor && <div className="dsc-meta">registrado por {r.criadoPor} · {brDataHora(r.criadoEm)}</div>}
            </div>
          ))}
        </div>
      )}

      {impAberto && (
        <div className="dsc-modal-bg" onClick={() => setImpAberto(false)}>
          <div className="dsc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="dsc-modal-h">
              <b>Importar histórico de {tipoLabel}</b>
              <button onClick={() => setImpAberto(false)}>✕</button>
            </div>
            <p className="dsc-imp-ajuda">
              Cole direto do Excel/planilha (uma linha por procedimento). As colunas, <b>nesta ordem</b>, separadas por TAB (Excel) ou ponto-e-vírgula:
            </p>
            <div className="dsc-imp-cols">Número&nbsp;•&nbsp;Envolvido&nbsp;•&nbsp;Objeto&nbsp;•&nbsp;Encarregado&nbsp;•&nbsp;Portaria&nbsp;•&nbsp;Data(DD/MM/AAAA)&nbsp;•&nbsp;Status</div>
            <label className="dsc-imp-arq">
              📄 Ou escolha o arquivo do levantamento (.json) — entram só os de {tipoLabel}
              <input type="file" accept=".json,application/json,.txt" onChange={(e) => { lerArquivoImport(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <textarea
              className="dsc-imp-txt" rows={9} value={impTexto}
              onChange={(e) => setImpTexto(e.target.value)}
              placeholder={"001/2024;SD PM 200/20 Fulano;Abandono de posto;ASP OF PM Macêdo;Port. 05/2024;12/03/2024;Concluído\n002/2024;CB PM 150/15 Beltrano;Atraso;;Port. 06/2024;20/04/2024;Arquivado"}
            />
            <div className="dsc-imp-linha">
              <label>Status padrão (p/ linhas sem status)
                <select value={impStatus} onChange={(e) => setImpStatus(e.target.value)}>
                  {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <span className="dsc-imp-conta">{previaImport.length} {impTexto.trim().startsWith("[") || impTexto.trim().startsWith("{") ? `procedimento(s) de ${tipoLabel} no arquivo` : "linha(s) detectada(s)"}</span>
            </div>
            {impMsg && <div className="dsc-imp-msg">{impMsg}</div>}
            <div className="dsc-form-btns">
              <button className="ok" onClick={importar} disabled={importando || previaImport.length === 0}>
                {importando ? "Importando…" : `Importar ${previaImport.length || ""}`}
              </button>
              <button onClick={() => setImpAberto(false)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {peca && <FatdDoc reg={peca} mil={dadosDocFatd(peca.envolvido, efetivo)} enc={dadosDocFatd(peca.encarregado || chefeP1, efetivo)} chefeP1={chefeP1} comandante={comandante} onFechar={() => setPeca(null)} />}
      {portaria && <PortariaDoc reg={portaria.reg} comandante={comandante} modelo={portaria.modelo} numeroAuto={portaria.numeroAuto} onFechar={() => setPortaria(null)} />}
      {oficio && <OficioSind {...oficio} comandante={comandante} fechar={() => setOficio(null)} />}
      {termoDoc && <TermoDoc reg={termoDoc.reg} modelo={termoDoc.modelo} comandante={comandante} onFechar={() => setTermoDoc(null)} />}
    </div>
  );
}

const CSS = `
.dsc-autos{ background:#D4AF37; color:#1a1205; border-radius:8px; padding:5px 10px; font-size:12px; font-weight:700; white-space:nowrap; text-decoration:none; }
.dsc-autos:hover{ filter:brightness(1.1); }
.dsc-wrap{ color:#cdd9ea; }
.dsc-top{ display:flex; align-items:flex-start; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:14px; }
.dsc-tit{ font-size:20px; font-weight:800; color:#fff; margin:0; }
.dsc-sub{ font-size:13px; color:#8fa3bf; margin:2px 0 0; max-width:640px; }
.dsc-novo{ background:#D4AF37; color:#1a1205; border:none; border-radius:9px; padding:9px 16px; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap; }
.dsc-novo:hover{ filter:brightness(1.1); }
.dsc-import{ background:#16243a; color:#bcd2ff; border:1px solid #3f6bd4; border-radius:9px; padding:9px 14px; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap; }
.dsc-import:hover{ border-color:#D4AF37; color:#fff; }
.dsc-modal-bg{ position:fixed; inset:0; z-index:80; background:rgba(0,0,0,.65); display:flex; align-items:center; justify-content:center; padding:16px; }
.dsc-modal{ width:100%; max-width:620px; background:#0F1B2D; border:1px solid #2b3f63; border-radius:14px; padding:18px; box-shadow:0 20px 60px rgba(0,0,0,.6); }
.dsc-modal-h{ display:flex; align-items:center; justify-content:space-between; color:#fff; font-size:15px; margin-bottom:10px; }
.dsc-modal-h button{ background:none; border:none; color:#94a3b8; font-size:16px; cursor:pointer; }
.dsc-imp-ajuda{ font-size:12.5px; color:#9fb4d4; margin:0 0 8px; }
.dsc-imp-cols{ font-size:12px; color:#f3df9d; background:#0a1626; border:1px solid #28395a; border-radius:8px; padding:7px 10px; margin-bottom:10px; }
.dsc-imp-arq{ display:flex; flex-direction:column; gap:6px; margin:0 0 10px; padding:10px 12px; border:1px dashed #D4AF37; border-radius:8px; color:#f3df9d; font-size:12.5px; cursor:pointer; }
.dsc-imp-arq input{ color:#E8EEF6; font-size:12px; }
.dsc-imp-txt{ width:100%; box-sizing:border-box; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:9px 11px; font-size:12.5px; font-family:ui-monospace,Menlo,Consolas,monospace; resize:vertical; }
.dsc-imp-linha{ display:flex; align-items:center; justify-content:space-between; gap:12px; margin:10px 0; flex-wrap:wrap; }
.dsc-imp-linha label{ font-size:12px; color:#94a3b8; display:flex; align-items:center; gap:6px; }
.dsc-imp-linha select{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:6px 8px; font-size:13px; }
.dsc-imp-conta{ font-size:12px; color:#9fb4d4; }
.dsc-imp-msg{ font-size:12.5px; color:#cfe6d6; background:#12351f; border:1px solid #1f5a34; border-radius:8px; padding:8px 10px; margin-bottom:10px; }
.dsc-controle{ display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px; padding:10px 12px; background:#0F1B2D; border:1px solid #1d2c44; border-radius:10px; }
.dsc-stat{ font-size:13px; color:#9fb4d4; } .dsc-stat b{ color:#fff; }
.dsc-filtros{ display:flex; flex-wrap:wrap; gap:8px 10px; align-items:flex-end; margin:0 0 10px; padding:10px 12px; border:1px solid #1e2f4d; border-radius:12px; background:#0c1a2d; }
.dsc-filtros label{ display:flex; flex-direction:column; gap:3px; font-size:11px; color:#94A3B8; min-width:130px; flex:1 1 150px; max-width:260px; }
.dsc-filtros select{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:6px 8px; font-size:12.5px; }
.dsc-limpar{ background:none; border:1px solid #3a4a66; color:#cdd9ea; border-radius:8px; padding:6px 10px; font-size:12px; cursor:pointer; }
.dsc-busca{ flex:1; min-width:200px; background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:7px 10px; font-size:13px; }
.dsc-refresh{ background:#0a1626; color:#cdd9ea; border:1px solid #28395a; border-radius:8px; width:34px; height:34px; cursor:pointer; font-size:15px; }
.dsc-refresh:hover{ border-color:#D4AF37; color:#fff; }
.dsc-form{ background:#0F1B2D; border:1px solid #2b3f63; border-radius:12px; padding:16px; margin-bottom:16px; }
.dsc-form-tit{ font-weight:700; color:#D4AF37; margin-bottom:12px; }
.dsc-grid{ display:grid; grid-template-columns:1fr 1fr; gap:12px; }
@media(max-width:640px){ .dsc-grid{ grid-template-columns:1fr; } }
.dsc-grid label{ display:flex; flex-direction:column; gap:4px; font-size:12px; color:#94a3b8; }
.dsc-col2{ grid-column:1 / -1; }
.dsc-grid input, .dsc-grid select, .dsc-grid textarea{ background:#0a1626; color:#E8EEF6; border:1px solid #28395a; border-radius:8px; padding:8px 10px; font-size:13px; font-family:inherit; }
.dsc-grid input:focus, .dsc-grid select:focus, .dsc-grid textarea:focus{ outline:none; border-color:#D4AF37; }
.dsc-form-btns{ display:flex; gap:10px; margin-top:14px; }
.dsc-form-btns button{ border:1px solid #2b3f63; background:#16243a; color:#E8EEF6; border-radius:8px; padding:8px 16px; font-size:13px; cursor:pointer; }
.dsc-form-btns .ok{ background:#D4AF37; color:#1a1205; border-color:#D4AF37; font-weight:700; }
.dsc-vazio{ background:#0F1B2D; border:1px solid #1d2c44; border-radius:12px; padding:26px; text-align:center; color:#8fa3bf; }
.dsc-dica{ font-size:12px; color:#6f88a8; margin-top:8px; }
.dsc-lista{ display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:12px; }
.dsc-card{ background:#0F1B2D; border:1px solid #1d2c44; border-radius:12px; padding:14px; }
.dsc-card-h{ display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.dsc-num{ font-weight:800; color:#fff; font-size:15px; }
.dsc-badge{ font-size:11px; font-weight:700; border-radius:999px; padding:2px 10px; }
.dsc-acoes{ margin-left:auto; display:flex; gap:4px; align-items:center; }
.dsc-acoes button{ background:none; border:1px solid #2b3f63; border-radius:7px; padding:3px 7px; cursor:pointer; font-size:12px; color:#cdd9ea; }
.dsc-acoes .del:hover{ border-color:#e06464; }
.dsc-acoes .peca{ border-color:#3f6bd4; color:#bcd2ff; font-weight:600; white-space:nowrap; }
.dsc-acoes .peca:hover{ background:#16233f; border-color:#D4AF37; color:#fff; }
.dsc-menu-wrap{ position:relative; display:inline-block; }
.dsc-menu{ position:absolute; right:0; top:calc(100% + 4px); z-index:20; min-width:190px; background:#0F1B2D; border:1px solid #2b3f63; border-radius:9px; padding:4px; box-shadow:0 10px 30px rgba(0,0,0,.5); display:flex; flex-direction:column; }
.dsc-menu button{ text-align:left; background:none; border:none; color:#cdd9ea; padding:8px 10px; border-radius:6px; cursor:pointer; font-size:12.5px; white-space:nowrap; }
.dsc-menu button:hover{ background:#16233f; color:#fff; }
.dsc-linhas{ font-size:12.5px; color:#cdd9ea; line-height:1.7; }
.dsc-linhas b{ color:#9fb4d4; font-weight:600; }
.dsc-obj{ margin-top:4px; }
.dsc-obs{ margin-top:4px; color:#8fa3bf; font-style:italic; }
.dsc-meta{ margin-top:10px; padding-top:8px; border-top:1px solid #16233a; font-size:11px; color:#6f88a8; }
`;