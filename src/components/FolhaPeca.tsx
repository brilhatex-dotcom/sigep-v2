"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { avisar, confirmar } from "@/components/Avisos";
import { imprimirComNome, nomeDaResposta } from "@/lib/nomeArquivo";
import { blocosDe, camposFaltando, juntoDaAssinatura, medidas, rotuloDe, textoDe, type Bloco, type Peca } from "@/lib/pecas";

/* =========================================================================
   A FOLHA DA PEÇA — edita-se direto no papel: toca no trecho e escreve.
   O que falta preencher aparece em amarelo; "Próximo campo" leva de um ao
   outro já selecionado. Grava sozinha depois de uma pausa.
   ========================================================================= */

type Foco = { chave: string; ini: number; fim: number } | null;
type Props = { url: string; peca: Peca; via: number; numeroProc: string; editavel: boolean; fechar: () => void };

/* Um pedaço de texto da folha: leitura com os campos em amarelo; com o foco, vira caixa de texto. */
function Trecho({ valor, chave, foco, setFoco, mudar, editavel, enter, juntar, rotulo }: {
  valor: string; chave: string; foco: Foco; setFoco: (f: Foco) => void; mudar: (v: string) => void; editavel: boolean;
  enter?: (pos: number) => void; juntar?: () => void; rotulo?: string;
}) {
  const ativo = editavel && foco?.chave === chave;
  const ref = useRef<HTMLTextAreaElement>(null);
  const ajustar = () => { const t = ref.current; if (t) { t.style.height = "0"; t.style.height = `${t.scrollHeight}px`; } };
  useLayoutEffect(() => { if (ativo) ajustar(); }, [ativo, valor]);
  useEffect(() => {
    if (!ativo || !ref.current) return;
    ref.current.focus({ preventScroll: true });
    ref.current.setSelectionRange(foco!.ini, foco!.fim);
    ref.current.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco]);

  if (ativo) return (
    <textarea ref={ref} value={valor} rows={1} aria-label={rotulo || "Trecho da peça"} className="folha-edita"
      onChange={(e) => mudar(e.target.value.replace(/[\r\n]+/g, " "))}
      onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest?.("[data-mantem-foco]")) setFoco(null); }}
      onKeyDown={(e) => {
        const t = e.currentTarget;
        if (e.key === "Enter") { e.preventDefault(); enter?.(t.selectionStart); }
        else if (e.key === "Backspace" && juntar && t.selectionStart === 0 && t.selectionEnd === 0) { e.preventDefault(); juntar(); }
        else if (e.key === "Escape") setFoco(null);
      }} />
  );
  const partes = valor.split(/(\[[^\[\]]+\])/);
  let pos = 0;
  const r = rotulo && valor.startsWith(rotulo) ? rotulo : "";
  return (
    <span role={editavel ? "button" : undefined} tabIndex={editavel ? 0 : undefined} className={editavel ? "folha-clica" : undefined}
      onKeyDown={editavel ? (e) => { if (e.key === "Enter") { e.preventDefault(); setFoco({ chave, ini: valor.length, fim: valor.length }); } } : undefined}
      onClick={editavel ? () => {
        // clicou no meio do texto: o cursor vai para onde clicou
        const s = window.getSelection();
        const base = Number((s?.anchorNode?.parentElement?.closest("[data-pos]") as HTMLElement | null)?.dataset.pos ?? NaN);
        const p = isNaN(base) ? valor.length : Math.min(valor.length, base + (s?.anchorOffset ?? 0));
        setFoco({ chave, ini: p, fim: p });
      } : undefined}>
      {partes.map((x, i) => {
        const ini = pos; pos += x.length;
        if (i % 2) return <mark key={i} onClick={editavel ? (e) => { e.stopPropagation(); setFoco({ chave, ini, fim: ini + x.length }); } : undefined}>{x}</mark>;
        if (i === 0 && r) return <span key={i}><b data-pos={0}>{r}</b><span data-pos={r.length}>{x.slice(r.length)}</span></span>;
        return <span key={i} data-pos={ini}>{x}</span>;
      })}
      {!valor && <span>&nbsp;</span>}
    </span>
  );
}

/* Todos os trechos editáveis, na ordem da folha (para o "Próximo campo"). */
function trechos(b: Bloco[]): { chave: string; valor: string }[] {
  return b.flatMap((x, i) => (x.t === "vazio" ? [] : x.t === "tabela" ? x.linhas.flatMap((l, j) => l.map((c, k) => ({ chave: `${i}.${j}.${k}`, valor: c })))
    : x.t === "assina" ? x.quem.flatMap((q, j) => [{ chave: `${i}.${j}.nome`, valor: q.nome }, { chave: `${i}.${j}.papel`, valor: q.papel }])
    : [{ chave: `${i}`, valor: x.x }]));
}

export default function FolhaPeca({ url, peca, via, numeroProc, editavel, fechar }: Props) {
  const [blocos, setBlocos] = useState<Bloco[] | null>(null);
  const [feita, setFeita] = useState(false);
  const [pessoa, setPessoa] = useState("");
  const [foco, setFoco] = useState<Foco>(null);
  const [estado, setEstado] = useState<"salvo" | "mudou" | "salvando" | "erro" | "conflito">("salvo");
  const [ocupado, setOcupado] = useState(false);
  const versao = useRef(0);
  const salvo = useRef("");
  const atual = useRef("");
  const gravando = useRef<Promise<boolean> | null>(null);
  const desfazer = useRef<Bloco[][]>([]);

  const texto = useMemo(() => (blocos ? textoDe(blocos) : ""), [blocos]);
  atual.current = texto;
  const faltam = camposFaltando(texto);
  const mexe = editavel && !feita;
  const nome = [peca.titulo, pessoa || (via > 1 ? `via ${via}` : ""), numeroProc].filter(Boolean).join(" - ");

  const receber = useCallback((p: any) => {
    const b = blocosDe(p.texto);
    versao.current = p.versao; salvo.current = textoDe(b); desfazer.current = [];
    setBlocos(b); setFeita(p.status === "feita"); setPessoa(p.pessoa || ""); setEstado("salvo"); setFoco(null);
  }, []);
  const ler = useCallback(async () => {
    try {
      const r = await fetch(`${url}?peca=${peca.id}&via=${via}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      receber(j.peca);
    } catch (e: any) { avisar(e?.message || "Não foi possível abrir a peça."); fechar(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, peca.id, via, receber]);
  useEffect(() => { ler(); }, [ler]);

  /* Grava o que está na tela. Uma gravação por vez; se o texto mudou no meio, grava de novo. */
  const gravar = useCallback(async (): Promise<boolean> => {
    if (gravando.current) { await gravando.current; }
    if (atual.current === salvo.current) return true;
    const enviado = atual.current;
    const tarefa = (async () => {
      setEstado("salvando");
      try {
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "salvar", peca: peca.id, via, versao: versao.current, texto: enviado }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409) { setEstado("conflito"); return false; }
        if (!r.ok) throw new Error();
        versao.current = j.versao; salvo.current = enviado;
        setEstado(atual.current === enviado ? "salvo" : "mudou");
        return true;
      } catch { setEstado("erro"); return false; }
    })();
    gravando.current = tarefa;
    const ok = await tarefa;
    gravando.current = null;
    return ok;
  }, [url, peca.id, via]);

  useEffect(() => {
    if (!blocos || texto === salvo.current || estado === "conflito") return;
    if (estado === "salvo") setEstado("mudou");
    const t = setTimeout(gravar, estado === "erro" ? 8000 : 2500);
    return () => clearTimeout(t);
  }, [texto, blocos, gravar, estado]);
  useEffect(() => {
    if (estado === "salvo") return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [estado]);

  const mudar = (f: (b: Bloco[]) => Bloco[], guardar = false) => setBlocos((b) => {
    if (!b) return b;
    if (guardar) desfazer.current = [...desfazer.current.slice(-19), b];
    return f(b);
  });
  const trocar = (i: number, novo: Bloco) => mudar((b) => b.map((x, k) => (k === i ? novo : x)));

  function proximoCampo() {
    if (!blocos) return;
    const todos = trechos(blocos).flatMap((t) => Array.from(t.valor.matchAll(/\[[^\[\]]+\]/g)).map((m) => ({ chave: t.chave, ini: m.index!, fim: m.index! + m[0].length })));
    if (!todos.length) { avisar("Nenhum campo em amarelo. A peça está preenchida."); return; }
    const ordem = trechos(blocos).map((t) => t.chave);
    const onde = foco ? ordem.indexOf(foco.chave) : -1;
    const depois = todos.find((c) => { const o = ordem.indexOf(c.chave); return o > onde || (o === onde && c.ini > (foco?.ini ?? -1)); });
    setFoco({ ...(depois || todos[0]) });
  }
  function apagarTrecho() {
    if (!foco) return;
    const [i, j] = foco.chave.split(".").map(Number);
    mudar((b) => {
      const x = b[i];
      if (x?.t === "tabela" && x.linhas.length > 1) return b.map((y, k) => (k === i ? { t: "tabela", linhas: x.linhas.filter((_, l) => l !== j) } : y));
      if (x?.t === "assina" && x.quem.length > 1) return b.map((y, k) => (k === i ? { t: "assina", quem: x.quem.filter((_, l) => l !== j) } : y));
      return b.filter((_, k) => k !== i);
    }, true);
    setFoco(null);
  }
  function incluir() {
    if (!blocos) return;
    const i = foco ? Number(foco.chave.split(".")[0]) : Math.max(0, blocos.findIndex((b) => b.t === "assina") - 1);
    const x = blocos[i];
    if (foco && x?.t === "tabela") {
      const j = Number(foco.chave.split(".")[1]);
      const linhas = [...x.linhas.slice(0, j + 1), x.linhas[0].map(() => ""), ...x.linhas.slice(j + 1)];
      mudar((b) => b.map((y, k) => (k === i ? { t: "tabela", linhas } : y)), true);
      setFoco({ chave: `${i}.${j + 1}.0`, ini: 0, fim: 0 });
    } else if (foco && x?.t === "assina") {
      mudar((b) => [...b.slice(0, i + 1), { t: "assina", quem: [{ nome: "[nome]", papel: "[função]" }] }, ...b.slice(i + 1)], true);
      setFoco({ chave: `${i + 1}.0.nome`, ini: 0, fim: 6 });
    } else {
      mudar((b) => [...b.slice(0, i + 1), { t: "p", x: "" }, ...b.slice(i + 1)], true);
      setFoco({ chave: String(i + 1), ini: 0, fim: 0 });
    }
  }
  const blocoAtivo = foco && blocos ? blocos[Number(foco.chave.split(".")[0])]?.t : null;

  async function sair() {
    if (mexe && !(await gravar()) && !await confirmar("As últimas mudanças não foram gravadas. Fechar mesmo assim?", { rotuloOk: "Fechar sem gravar", perigo: true })) return;
    fechar();
  }
  const podeSair = async () => (faltam === 0 || !mexe || await confirmar(`Ainda há ${faltam} campo(s) em amarelo para preencher. Gerar assim mesmo?`, { rotuloOk: "Gerar assim" })) && (!mexe || await gravar() || (avisar("Não foi possível gravar. Tente de novo."), false));
  async function word() {
    setFoco(null);
    if (!(await podeSair())) return;
    setOcupado(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "word", peca: peca.id, via }) });
      if (!r.ok) throw new Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob()); a.download = nomeDaResposta(r, `${peca.titulo}.docx`); a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch { avisar("Não foi possível gerar o Word."); }
    finally { setOcupado(false); }
  }
  async function imprimir() { setFoco(null); if (await podeSair()) setTimeout(() => imprimirComNome(nome), 50); }
  async function modelo() {
    if (!await confirmar("Voltar ao modelo, com os dados de agora do procedimento? O que você escreveu nesta peça sai da folha.", { rotuloOk: "Voltar ao modelo", perigo: true })) return;
    setOcupado(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "modelo", peca: peca.id, via }) });
      if (!r.ok) throw new Error();
      const j = await r.json();
      setFoco(null); mudar(() => blocosDe(j.texto), true);
    } catch { avisar("Não foi possível buscar o modelo."); }
    finally { setOcupado(false); }
  }
  async function pronta() {
    if (faltam > 0 && !await confirmar(`Ainda há ${faltam} campo(s) em amarelo. Marcar como pronta mesmo assim?`)) return;
    if (!(await gravar())) { avisar("Não foi possível gravar. Tente de novo."); return; }
    setOcupado(true);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "status", peca: peca.id, via, status: "feita" }) }).catch(() => null);
    setOcupado(false);
    if (r?.ok) fechar(); else avisar("Não foi possível marcar. Tente de novo.");
  }

  const trecho = (chave: string, valor: string, ao: (v: string) => void, mais: { enter?: (p: number) => void; juntar?: () => void; rotulo?: string } = {}) => (
    <Trecho chave={chave} valor={valor} mudar={ao} foco={foco} setFoco={setFoco} editavel={mexe} {...mais} />
  );
  const desenhar = (b: Bloco, i: number) => {
    const gruda = blocos ? juntoDaAssinatura(blocos, i) : false;
    if (b.t === "vazio") return <div key={i} style={{ height: "1.15em", breakAfter: gruda ? "avoid" : "auto" }} />;
    if (b.t === "tabela") return (
      <table key={i} className="folha-tab"><tbody>{b.linhas.map((l, j) => <tr key={j}>{l.map((c, k) => (
        <td key={k} style={{ fontWeight: j === 0 ? 700 : 400 }}>{trecho(`${i}.${j}.${k}`, c, (v) => trocar(i, { t: "tabela", linhas: b.linhas.map((x, a) => (a === j ? x.map((y, z) => (z === k ? v : y)) : x)) }))}</td>
      ))}</tr>)}</tbody></table>
    );
    if (b.t === "assina") return (
      <div key={i} className="folha-assina">{b.quem.map((q, j) => {
        const muda = (campo: "nome" | "papel") => (v: string) => trocar(i, { t: "assina", quem: b.quem.map((x, a) => (a === j ? { ...x, [campo]: v } : x)) });
        return <div key={j}><div className="linha" /><div style={{ fontWeight: 700 }}>{trecho(`${i}.${j}.nome`, q.nome, muda("nome"))}</div><div>{trecho(`${i}.${j}.papel`, q.papel, muda("papel"))}</div></div>;
      })}</div>
    );
    const m = medidas(b.t);
    return (
      <div key={i} style={{ textAlign: m.alinhar, fontWeight: m.negrito ? 700 : 400, textIndent: `${m.recuo / 20}pt`, paddingLeft: m.esquerda ? "min(195pt, 40%)" : 0, lineHeight: m.altura / 240, marginBottom: `${m.depois / 20}pt`, breakAfter: b.t === "titulo" || gruda ? "avoid" : "auto" }}>
        {trecho(String(i), b.x, (v) => trocar(i, { ...b, x: v }), {
          rotulo: b.t === "direita" ? rotuloDe(b.x) : undefined,
          enter: (p) => { mudar((l) => [...l.slice(0, i), { ...b, x: b.x.slice(0, p).trimEnd() }, { t: b.t === "titulo" ? "p" : b.t, x: b.x.slice(p).trimStart() } as Bloco, ...l.slice(i + 1)], true); setFoco({ chave: String(i + 1), ini: 0, fim: 0 }); },
          juntar: () => {
            const a = blocos?.[i - 1];
            if (!a) return;
            if (a.t === "vazio") { mudar((l) => l.filter((_, k) => k !== i - 1), true); setFoco({ chave: String(i - 1), ini: 0, fim: 0 }); }
            else if ("x" in a) { const liga = a.x && b.x ? " " : ""; mudar((l) => [...l.slice(0, i - 1), { ...a, x: a.x + liga + b.x }, ...l.slice(i + 1)], true); const p = a.x.length + liga.length; setFoco({ chave: String(i - 1), ini: p, fim: p }); }
          },
        })}
      </div>
    );
  };

  const situacao = { salvo: "Tudo gravado", mudou: "Gravando em instantes…", salvando: "Gravando…", erro: "Sem conexão: vou tentar gravar de novo", conflito: "" }[estado];
  return createPortal(
    <div id="folha-peca" role="dialog" aria-modal="true" aria-label={peca.titulo}>
      <div className="barra" data-mantem-foco>
        <div className="topo">
          <b>{peca.titulo}{pessoa ? ` · ${pessoa}` : ""}</b>
          <span role="status">{!blocos ? "Abrindo…" : !mexe ? (feita ? "Peça pronta: para mudar, use “Reabrir” nos autos" : "Só leitura") : situacao}</span>
          <button onClick={sair} className="fecha">Fechar</button>
        </div>
        <div className="acoes">
          {mexe && <button className="ouro" onMouseDown={(e) => e.preventDefault()} onClick={proximoCampo}>{faltam ? `Próximo campo (faltam ${faltam})` : "✓ Tudo preenchido"}</button>}
          {mexe && <button onMouseDown={(e) => e.preventDefault()} onClick={incluir}>+ {blocoAtivo === "tabela" ? "Linha" : blocoAtivo === "assina" ? "Assinatura" : "Parágrafo"}</button>}
          {mexe && <button onMouseDown={(e) => e.preventDefault()} disabled={!foco} onClick={apagarTrecho}>Apagar {blocoAtivo === "tabela" ? "linha" : blocoAtivo === "assina" ? "assinatura" : "parágrafo"}</button>}
          {mexe && <button disabled={!desfazer.current.length} onClick={() => { const v = desfazer.current.pop(); if (v) { setFoco(null); setBlocos(v); } }}>Desfazer</button>}
          <button disabled={ocupado || !blocos} onClick={word}>Word</button>
          <button disabled={ocupado || !blocos} onClick={imprimir}>Imprimir / PDF</button>
          {mexe && <button disabled={ocupado} onClick={modelo}>Voltar ao modelo</button>}
          {mexe && <button className="verde" disabled={ocupado || !blocos} onClick={pronta}>Marcar como pronta</button>}
        </div>
        {peca.fonte === "cppm" && mexe && <p className="aviso">O batalhão não tinha modelo desta peça no acervo. O texto foi escrito pelo Código de Processo Penal Militar: confira antes de assinar.</p>}
        {estado === "conflito" && <p className="aviso forte">Outra pessoa mudou esta peça enquanto você escrevia. Copie o que for importante e <button onClick={ler}>abra a versão mais nova</button>.</p>}
      </div>
      <article data-papel>
        <div className="cab">
          <img src="/brasoes/pmma-190.jpg" alt="" style={{ width: "26mm", height: "22mm" }} />
          <div>
            <img src="/brasoes/armas-ma.png" alt="" style={{ height: "16mm", margin: "0 auto 1mm" }} />
            {["ESTADO DO MARANHÃO", "SECRETARIA DE ESTADO DA SEGURANÇA PÚBLICA", "POLÍCIA MILITAR DO MARANHÃO",
              ...(peca.cabecalho ? ["COMANDO-GERAL"] : ["COMANDO DO POLICIAMENTO DE ÁREA I/2", "18º BATALHÃO DE POLÍCIA MILITAR"])].map((l) => <p key={l}>{l}</p>)}
          </div>
          <img src="/brasoes/brasao-18bpm.png" alt="" style={{ width: "22mm", height: "22mm" }} />
        </div>
        {!peca.cabecalho && <p className="end">Rua do Sol, S/N, Cohab, Presidente Dutra-MA, CEP-65.760-000<br />TELEFAX: (99) 98497-1918 (Permanência) — 18batalhaopmma@gmail.com</p>}
        <div className="corpo">{blocos?.map(desenhar)}</div>
      </article>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>, document.body);
}

const CSS = `
#folha-peca{position:fixed;inset:0;z-index:80;overflow:auto;background:#0b1524}
#folha-peca .barra{position:sticky;top:0;z-index:2;background:#0f1b2d;border-bottom:1px solid #2b3f63;padding:10px 12px;color:#cbd5e1;font-size:13px}
#folha-peca .topo{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}
#folha-peca .topo b{color:#fff;font-size:14px}
#folha-peca .topo span{flex:1;min-width:120px;font-size:12px;color:#94a3b8}
#folha-peca .acoes{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#folha-peca .barra button{border:1px solid #475569;border-radius:8px;padding:6px 11px;color:#e2e8f0;font-size:12.5px;font-weight:600;cursor:pointer}
#folha-peca .barra button:disabled{opacity:.45;cursor:default}
#folha-peca .barra button.ouro{background:#D4AF37;border-color:#D4AF37;color:#1a1205}
#folha-peca .barra button.verde{background:#059669;border-color:#059669;color:#fff}
#folha-peca .aviso{margin:8px 0 0;font-size:12px;color:#fde68a}
#folha-peca .aviso.forte{color:#fecaca;font-size:13px}
#folha-peca article{box-sizing:border-box;width:210mm;max-width:100%;min-height:297mm;margin:16px auto 60px;padding:15mm 20mm 20mm 30mm;background:#fff;color:#000;font-family:"Times New Roman",Times,serif;font-size:12pt;line-height:1.35}
#folha-peca .cab{display:flex;align-items:center;gap:4mm}
#folha-peca .cab>div{flex:1;text-align:center;line-height:1.2}
#folha-peca .cab img{object-fit:contain;display:block}
#folha-peca .cab p{margin:0;font-weight:700;font-size:11pt}
#folha-peca .end{text-align:center;font-size:8.5pt;margin:1mm 0 0;line-height:1.2}
#folha-peca .corpo{margin-top:5mm;overflow-wrap:anywhere}
#folha-peca mark{background:#fde047;color:#000;border-radius:2px;cursor:pointer}
#folha-peca .folha-clica{cursor:text;display:block;outline-offset:2px}
#folha-peca .folha-clica:hover{background:#f1f5f9}
#folha-peca .folha-edita{display:block;width:100%;margin:0;padding:0;border:0;resize:none;overflow:hidden;background:#fef9c3;color:#000;font:inherit;line-height:inherit;text-align:inherit;text-indent:inherit;outline:2px solid #D4AF37;border-radius:2px}
#folha-peca .folha-tab{width:100%;border-collapse:collapse;margin:2mm 0 4mm;font-size:11pt}
#folha-peca .folha-tab td{border:1px solid #000;padding:1mm 1.5mm;text-align:center;vertical-align:middle}
#folha-peca .folha-assina{display:flex;gap:8mm;justify-content:center;margin-top:10mm;text-align:center;line-height:1.25;break-inside:avoid}
#folha-peca .folha-assina>div{flex:1;min-width:0;max-width:110mm}
#folha-peca .folha-assina .linha{border-top:1px solid #000;margin:0 auto 1mm;width:min(80mm,100%)}
@media screen and (max-width:790px){
  #folha-peca article{padding:20px 4.5%;font-size:12.5pt;margin-top:8px;min-height:0}
  #folha-peca .cab img{max-width:15vw;height:auto!important}
  #folha-peca .cab p{font-size:8.5pt}
  #folha-peca .barra button{padding:8px 10px}
  #folha-peca .acoes{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}
  #folha-peca .acoes button{flex-shrink:0;white-space:nowrap}
}
@media print{
  body>*:not(#folha-peca){display:none!important}
  #folha-peca{position:static!important;overflow:visible!important;background:#fff!important}
  #folha-peca .barra{display:none!important}
  #folha-peca article{padding:0!important;margin:0!important;width:auto!important;min-height:0!important}
  #folha-peca .cab{display:flex!important}
  #folha-peca mark{background:none!important}
  @page{size:A4;margin:15mm 20mm 20mm 30mm}
}`;
