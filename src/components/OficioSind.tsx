"use client";
import { linhasOficio } from "../lib/linhasOficio";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { imprimirComNome } from "@/lib/nomeArquivo";
import type { TermoRegistro } from "./TermoDoc";

export type ModeloOficio = "solicitacao" | "apresentacao";
type Versao = { versao: number; texto: string; salvo: string };
type Props = { reg: TermoRegistro; modelo: ModeloOficio; comandante: string; fechar: () => void };

function minuta({reg, modelo, comandante}: Props) {
  const ano = new Intl.DateTimeFormat("pt-BR", {year:"numeric", timeZone:"America/Fortaleza"}).format(new Date());
  const hoje = new Date().toLocaleDateString("pt-BR", {dateStyle:"long", timeZone:"America/Fortaleza"});
  const sind = reg.encarregado.trim() || "[nome do sindicante]";
  const cmt = comandante.trim() || "[nome do comandante]";
  const militar = reg.envolvido.trim() || "[posto ou graduação e nome do militar]";
  const unidade = "Comandante do 18º BPM";
  const pedido = modelo === "solicitacao";
  const ref = "Sindicância nº " + (reg.numero || "[número/ano]") + " – 18º BPM";
  return [
    "Presidente Dutra-MA, " + hoje + ".",
    "Ofício nº [número]/" + ano + (pedido ? " – SIND" : " – 18º BPM"),
    "Do: " + (pedido ? sind + ", Sindicante" : cmt + ", " + unidade),
    "Ao: " + (pedido ? cmt + ", " + unidade : sind + ", Sindicante"),
    "Assunto: " + (pedido ? "Solicitação de apresentação de militar." : "Apresentação de militar."),
    "Ref.: " + ref + (pedido ? "" : " – Ofício nº [número/ano] – SIND"),
    "",
    pedido ? "Senhor Comandante," : "Senhor Sindicante,",
    "",
    pedido
      ? "Na qualidade de sindicante designado pela " + (reg.portaria || "Portaria nº [número/ano]") + ", solicito a Vossa Senhoria que adote as providências necessárias para apresentar " + militar + ", na condição de sindicado, em [local], no dia [data], às [hora], para [finalidade], nos autos da sindicância em referência."
      : "Em atendimento ao ofício em referência, apresento a Vossa Senhoria " + militar + ", na condição de sindicado, para [finalidade], em [local], no dia [data], às [hora], no âmbito da sindicância em epígrafe.",
    "",
    "Atenciosamente,",
    "",
    pedido ? sind : cmt,
    pedido ? "Sindicante" : unidade,
  ].join("\n");
}

export default function OficioSind(props: Props) {
  const {reg, modelo, fechar} = props;
  const [editando, modo] = useState(false);
  const [base] = useState(() => minuta(props));
  const [texto, editar] = useState(base);
  const [original, marcar] = useState(base);
  const [lista, versoes] = useState<Versao[]>([]);
  const [msg, informar] = useState("Carregando…");
  const [ocupado, aguardar] = useState(true);
  const url = "/api/disciplinar/oficios?id=" + encodeURIComponent(reg.id) + "&modelo=" + modelo;
  const nome = "Oficio-" + modelo + "-" + reg.numero.replace(/[^a-z0-9-]/gi,"_");
  const pendente = texto !== original;
  const trocar = () => !pendente || window.confirm("Descartar alterações ainda não salvas?");
  useEffect(() => {
    let ativo = true;
    fetch(url, {cache:"no-store"}).then(async r => {
      if (!r.ok) throw Error();
      const v: Versao[] = await r.json();
      if (!ativo) return;
      versoes(v);
      if (v.length) { editar(v[0].texto); marcar(v[0].texto); }
      informar(v.length ? "Última versão salva" : "Nova minuta");
    }).catch(() => { if (ativo) informar("Não foi possível consultar as versões. Confira antes de salvar."); })
      .finally(() => { if (ativo) aguardar(false); });
    return () => { ativo = false; };
  }, [url]);

  function baixar(blob: Blob, ext: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function enviar(acao: "word" | "salvar") {
    aguardar(true);
    try {
      const res = await fetch(url, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({acao,texto})});
      if (!res.ok) throw Error();
      if (acao === "word") baixar(await res.blob(), ".docx");
      else { versoes(await res.json()); marcar(texto); informar("Versão salva no SIGEP"); }
    } catch { informar("Falha ao " + (acao === "word" ? "gerar Word" : "salvar") + ". Exporte o JSON para preservar o texto."); }
    finally { aguardar(false); }
  }
  async function importar(file?: File) {
    if (!file || !trocar()) return;
    try {
      if (file.size > 120000) throw Error();
      const d = JSON.parse(await file.text());
      if (d.id !== reg.id || d.modelo !== modelo || typeof d.texto !== "string" || !d.texto.trim() || d.texto.length > 16000) throw Error();
      editar(d.texto); informar("Importado para revisão");
    } catch { informar("Use um JSON exportado deste ofício e desta sindicância."); }
  }
  const linhas = linhasOficio(texto);
  const revisar = () => !/\[[^\]]+\]/.test(texto) || window.confirm("Ainda há campos entre colchetes. Gerar como minuta?");
  return createPortal(<div id="oficio-sind" role="dialog" aria-label="Ofício de sindicância" className="fixed inset-0 z-[80] overflow-auto bg-slate-900">
    <fieldset disabled={ocupado} className="sticky top-0 flex flex-wrap gap-2 bg-slate-900 p-3 text-sm text-white print:hidden">
      <button className="bg-blue-700" onClick={() => modo(!editando)}>{editando ? "Ver ofício" : "Editar texto"}</button>
      <button onClick={() => { if (trocar()) { editar(base); marcar(base); informar("Nova minuta"); } }}>Novo</button>
      <select aria-label="Versões salvas" className="text-black" value="" onChange={e => {
        const v = lista.find(x => x.versao === Number(e.target.value));
        if (v && trocar()) { editar(v.texto); marcar(v.texto); informar("Versão " + v.versao); }
      }}><option value="">Abrir versão</option>{lista.map(v => <option key={v.versao} value={v.versao}>#{v.versao} · {new Date(v.salvo).toLocaleString("pt-BR")}</option>)}</select>
      <button className="bg-blue-600" disabled={!texto.trim()} onClick={() => enviar("salvar")}>Salvar versão</button>
      <label>Importar JSON<input className="sr-only" type="file" accept=".json" onChange={e => { importar(e.target.files?.[0]); e.target.value=""; }}/></label>
      <button onClick={() => baixar(new Blob([JSON.stringify({id:reg.id,modelo,texto})],{type:"application/json"}),".json")}>Exportar JSON</button>
      <button onClick={() => { if (revisar()) enviar("word"); }}>Word</button>
      <button onClick={() => { if (revisar()) imprimirComNome(nome); }}>Imprimir / PDF</button>
      <button onClick={() => { if (trocar()) fechar(); }}>Fechar</button>
      <div className="w-full text-xs" role="status">{msg}{pendente && " · Alterações não salvas"} · Revise os campos entre colchetes, a condição do militar e o tratamento antes de assinar.</div>
    </fieldset>
    {editando && <section className="mx-auto p-3 print:hidden" style={{maxWidth:"210mm"}}>
      <label className="text-white">Edite o texto abaixo e confira o resultado na folha. Mantenha cada campo em uma linha.
      <textarea disabled={ocupado} aria-label="Texto do ofício" className="mt-2 w-full rounded p-3" style={{color:"black",background:"white"}} rows={10} maxLength={16000} value={texto} onChange={e=>editar(e.target.value)}/></label>
    </section>}
    <article data-papel className="mx-auto bg-white text-black" style={{maxWidth:"210mm",padding:"15mm 20mm 20mm 30mm",boxSizing:"border-box",fontFamily:"Times New Roman, serif",fontSize:"12pt",lineHeight:1.35}}>
      {/* Cabeçalho oficial */}
        <div style={{ display: "flex", alignItems: "center", gap: "4mm" }} contentEditable={false}>
          <img src="/brasoes/pmma-190.jpg" alt="" style={{ width: "26mm", height: "22mm", objectFit: "contain" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
          <div style={{ flex: 1, textAlign: "center", lineHeight: 1.2 }}>
            <img src="/brasoes/armas-ma.png" alt="" style={{ height: "16mm", objectFit: "contain", display: "block", margin: "0 auto 1mm" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
            <p style={{ margin: 0, fontWeight: "bold" }}>ESTADO DO MARANHÃO</p>
            <p style={{ margin: 0, fontWeight: "bold" }}>SECRETARIA DE ESTADO DA SEGURANÇA PÚBLICA</p>
            <p style={{ margin: 0, fontWeight: "bold" }}>POLÍCIA MILITAR DO MARANHÃO</p>
            <p style={{ margin: 0, fontWeight: "bold" }}>COMANDO DO POLICIAMENTO DE ÁREA I/2</p>
            <p style={{ margin: 0, fontWeight: "bold" }}>18º BATALHÃO DE POLÍCIA MILITAR</p>
          </div>
          <img src="/brasoes/brasao-18bpm.png" alt="" style={{ width: "22mm", height: "22mm", objectFit: "contain" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
        </div>
        <p style={{ textAlign: "center", fontSize: "8.5pt", margin: "1mm 0 0", lineHeight: 1.2 }} contentEditable={false}>
          Rua do Sol, S/N, Cohab, Presidente Dutra-MA, CEP-65.760-000<br />
          TELEFAX: (99) 98497-1918 (Permanência) — 18batalhaopmma@gmail.com
        </p>


      <div className="corpo-oficio">
        {linhas.map((l,i) => <p key={i} style={{
          margin:0, paddingTop:l.antes/20+"pt", paddingBottom:l.depois/20+"pt",
          paddingLeft:"min("+l.esquerda/20+"pt, 43.1%)", textIndent:l.recuo/20+"pt",
          textAlign:l.alinhamento, lineHeight:l.altura/240, fontWeight:l.negrito?700:400,
          breakAfter:l.manter?"avoid":"auto", overflowWrap:"anywhere", whiteSpace:"pre-wrap",
        }}>{l.campo && <strong>{l.campo}</strong>}{l.texto.slice(l.campo.length) || (!l.campo && "\u00a0")}</p>)}
      </div>
    </article>
    <style dangerouslySetInnerHTML={{ __html: `
      #oficio-sind fieldset :is(button,label,select){border:1px solid #64748b;padding:6px 10px;border-radius:6px;cursor:pointer}
      @media screen and (max-width:790px) {
        #oficio-sind article{padding:20px 4%!important;font-size:11pt!important}
        #oficio-sind article img{max-width:16vw;height:auto!important}
        #oficio-sind .corpo-oficio p{max-width:100%;}
      }
      @media print {
        body > *:not(#oficio-sind){display:none!important}
        #oficio-sind{position:static!important;overflow:visible!important;background:white!important}
        #oficio-sind article{padding:0!important}
        #oficio-sind fieldset,#oficio-sind section{display:none!important}
        #oficio-sind article>div:last-child{display:block!important}
        @page{size:A4;margin:15mm 20mm 20mm 30mm}
      }` }} />
  </div>, document.body);
}