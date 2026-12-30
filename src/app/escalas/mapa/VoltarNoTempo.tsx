"use client";

import { useState } from "react";
import { avisar } from "@/components/Avisos";
import { emLotes, planejar, situacao, type Lote, type Mud, type Plano, type Reg, type Valores } from "@/lib/mapaHistorico";
import { vazioNaMao } from "@/lib/escalaMotor";
import { corBorda, corSombra, corTexto, fundo, letra } from "@/lib/tema";

/* =========================================================================
   DESFAZER / REFAZER / VOLTAR NO TEMPO — só no Mapa Mensal.
   Nada muda sem antes mostrar a lista do que volta e a pessoa confirmar.
   ========================================================================= */

type Acao = { tipo: "desfazer" | "refazer" } | { tipo: "voltar"; hora: string };
type Atual = { valores: Valores; marca: string };
type Tela = { t: "lista"; regs: Reg[] } | { t: "plano"; acao: Acao; plano: Plano; marca: string; regs: Reg[]; aviso?: string };

const FUNCAO: Record<string, string> = {
  cpuDeDia: "CPU de dia", ftGraduado: "FT · Graduado", ftMotorista: "FT · Motorista", ftPatrulheiro: "FT · Patrulheiro",
  rpAdjunto: "RP · Adjunto", rpMotorista: "RP · Motorista", rpPatrulheiro: "RP · Patrulheiro",
  guardaPermanente: "Guarda · Permanente", inteligencia: "Inteligência", rotemMilitares: "ROTEM",
};
const CADASTRO: Record<string, string> = {
  afastamentos: "Afastamentos", rotemEquipes: "Equipes da ROTEM", linhasExtras: "Linhas a mais no quadro", padraoEscala: "Padrão da escala",
};
const limpo = (s: unknown) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const dd = (n: number) => String(n).padStart(2, "0");
const quandoFoi = (iso: string) => { const d = new Date(iso); return `${dd(d.getDate())}/${dd(d.getMonth() + 1)} às ${dd(d.getHours())}:${dd(d.getMinutes())}`; };
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`; };

const objetoDia = (v: any): Record<string, any> | null => (v && typeof v === "object" ? v : null);

type Descricao = { onde: string; de: string; para: string; dia: string };

function descrever(m: Mud, nomeDe: (id: string) => string): Descricao {
  const nome = (t: unknown) => { const s = limpo(t); return /^\d+$/.test(s) ? nomeDe(s) : s; };
  const preso = (v: any) => (Array.isArray(v) ? v : [v]).some((x) => x?.manual);
  const vagas = (v: any) => {
    const l = (Array.isArray(v) ? v : v ? [v] : []).filter((x: any) => limpo(x?.titular));
    return l.map((x: any) => nome(x.titular) + (limpo(x.permuta) ? ` (permuta: ${nome(x.permuta)})` : "")).join(", ") || "vazio";
  };
  if (m.k === "dias") {
    const [dia, campo] = m.c;
    if (!campo) {
      // dia que só existia no rodízio: mostra os lugares postos à mão nele
      const cheio = objetoDia(m.a) ?? objetoDia(m.d) ?? {};
      const mao = Object.keys(FUNCAO).filter((f) => preso(cheio[f]) || vazioNaMao(cheio, f));
      if (mao.length && ("a" in m) !== ("d" in m)) {
        const t = mao.map((f) => `${FUNCAO[f]}: ${vagas(cheio[f])}`).join("; ");
        return { onde: `${br(dia)} · dia sem gravação antes`, de: "a" in m ? t : "rodízio automático", para: "d" in m ? t : "rodízio automático", dia };
      }
    }
    if (!campo) return { onde: `${br(dia)} · dia inteiro`, de: "a" in m ? "dia gravado" : "sem gravação (rodízio)", para: "d" in m ? "dia gravado" : "sem gravação (rodízio)", dia };
    if (!FUNCAO[campo]) return { onde: `${br(dia)} · outros dados do dia`, de: "", para: "", dia };
    const t = preso(m.a) !== preso(m.d);
    const f = (v: any) => vagas(v) + (t ? (preso(v) ? " — fixado à mão" : " — solto no rodízio") : "");
    return { onde: `${br(dia)} · ${FUNCAO[campo]}`, de: f(m.a), para: f(m.d), dia };
  }
  const [chave, x, y] = m.c;
  if (chave === "cpuOverrides" && x) {
    const f = (v: any) => (v === undefined ? "automático (rodízio)" : v === "" ? "sem CPU" : v === "__FOLGA__" ? "Folga" : nome(v));
    return { onde: `${br(x)} · CPU de dia`, de: f(m.a), para: f(m.d), dia: x };
  }
  if (chave === "quadroEquipes" && y) {
    const [f, n] = y.split("#");
    return { onde: `Quadro · Equipe ${x} · ${FUNCAO[f] ?? f}${n ? ` ${n}` : ""}`, de: nome(m.a) || "vazio", para: nome(m.d) || "vazio", dia: "" };
  }
  return { onde: CADASTRO[chave] ?? "Equipes e rodízio", de: "", para: "", dia: "" };
}

/* Só o que a pessoa enxerga no Mapa: "vazio → vazio" sai e os dados internos do
   dia viram uma linha só, no fim, e apenas quando não há mais nada a mostrar. */
function visiveis(ms: Mud[], nomeDe: (id: string) => string): Descricao[] {
  const todas = new Map<string, Descricao>();
  for (const d of ms.map((m) => descrever(m, nomeDe))) if (!d.de || d.de !== d.para) todas.set(d.onde, d);
  const l = [...todas.values()].sort((a, b) => (a.dia || "9").localeCompare(b.dia || "9"));
  const boas = l.filter((d) => d.de || !d.dia);
  if (boas.length) return boas;
  return l.length ? l : [{ onde: "Ajuste interno, sem troca de nomes", de: "", para: "", dia: "" }];
}

export default function VoltarNoTempo({ qs, nomeDe, estado, aplicar }: {
  qs: string;
  nomeDe: (id: string) => string;
  estado: () => Promise<Atual | string>;       // texto = por que não dá agora
  aplicar: (p: Plano) => Promise<boolean>;
}) {
  const [tela, setTela] = useState<Tela | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [podeRefazer, setPodeRefazer] = useState(false);
  const [dia, setDia] = useState(hojeISO);
  const [hora, setHora] = useState("");

  const comEspera = async (f: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    try { await f(); }
    catch { avisar("Não consegui ler o histórico do Mapa. Verifique a internet e tente de novo."); }
    setOcupado(false);
  };
  const historico = async (): Promise<Reg[]> => {
    const r = await fetch(`/api/escala-historico${qs}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).regs as Reg[];
  };

  const ver = (acao: Acao, aviso?: string) => comEspera(async () => {
    const a = await estado();
    if (typeof a === "string") { avisar(a, "atencao"); return; }
    const regs = await historico();
    setPodeRefazer(situacao(emLotes(regs)).refaz.length > 0);
    const plano = planejar(acao, regs, a.valores, crypto.randomUUID());
    if (!plano || (!plano.volta.length && !plano.pulados.length)) {
      avisar(acao.tipo === "desfazer" ? "Não há mudança do Mapa para desfazer." : acao.tipo === "refazer" ? "Não há nada para refazer." : "O Mapa não mudou depois dessa hora. Não há o que voltar.", "info");
      return;
    }
    setTela({ t: "plano", acao, plano, marca: a.marca, regs, aviso });
  });
  const abrirLista = () => comEspera(async () => {
    const regs = await historico();
    setPodeRefazer(situacao(emLotes(regs)).refaz.length > 0);
    setTela({ t: "lista", regs });
  });
  const confirmarPlano = async (x: Extract<Tela, { t: "plano" }>) => {
    if (ocupado) return;
    setOcupado(true);
    let refazerConta = false, erro = "";
    try {
      const a = await estado();
      if (typeof a === "string") erro = a;
      else if (a.marca !== x.marca) refazerConta = true;      // alguém mexeu enquanto a lista estava aberta
      else if (await aplicar(x.plano)) {
        setTela(null);
        setPodeRefazer(x.acao.tipo !== "refazer");
        avisar(x.acao.tipo === "refazer" ? "Refeito. O Mapa ficou como antes do desfazer." : "Pronto, o Mapa voltou. Se não era isso, clique em Refazer.", "sucesso");
      }
    } catch { erro = "Não consegui gravar. Nada mudou; tente de novo."; }
    setOcupado(false);
    if (erro) avisar(erro, "atencao");
    if (refazerConta) ver(x.acao, "A escala mudou enquanto você olhava. Confira a lista de novo:");
  };

  const linhas = (ms: Mud[], soOnde = false) => (
    <div style={{ border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 10 }}>
      {visiveis(ms, nomeDe).map((d, i) => (
        <div key={d.onde} style={{ padding: "8px 10px", borderTop: i ? corBorda("1px solid rgba(255,255,255,.07)") : undefined }}>
          <div style={{ fontSize: letra(12), color: corTexto("#94A3B8") }}>
            {d.onde}{!soOnde && d.dia && d.dia < hojeISO() ? <b style={{ color: corTexto("#e8c877") }}> · este dia já passou</b> : null}
          </div>
          {(d.de || d.para) && !soOnde && (
            <div style={{ fontSize: letra(13.5), color: corTexto("#E8EEF6"), marginTop: 2 }}>
              <span style={{ opacity: .75 }}>{d.de}</span> → <b>{d.para}</b>
            </div>
          )}
        </div>
      ))}
    </div>
  );
  const resumo = (l: Lote) => {
    if (l.tipo !== "edicao") return l.tipo === "desfazer" ? "Desfez uma mudança" : l.tipo === "refazer" ? "Refez uma mudança" : "Voltou o Mapa no tempo";
    const ms = visiveis(l.regs.flatMap((r) => r.muds), nomeDe);
    const t = ms.slice(0, 2).map((d) => d.onde + (d.de || d.para ? `: ${d.de} → ${d.para}` : "")).join("; ");
    return t + (ms.length > 2 ? ` e mais ${ms.length - 2}` : "");
  };

  const caixa = { padding: 14, overflowY: "auto" as const };
  const botao = { padding: "11px 14px", borderRadius: 10, cursor: "pointer", fontSize: letra(14), fontWeight: 600 as const };
  const neutro = { ...botao, ...fundo("#16243a"), border: corBorda("1px solid #2b3f63"), color: corTexto("#E8EEF6") };
  const forte = { ...botao, ...fundo("#1b3a2a"), border: corBorda("1px solid #2e6b48"), color: corTexto("#bff0d0") };
  const campo = { ...fundo("#0b1626"), border: corBorda("1px solid rgba(255,255,255,.18)"), borderRadius: 8, padding: "10px", color: corTexto("#fff"), fontSize: letra(15) };

  const titulo = !tela ? "" : tela.t === "lista" ? "Voltar o Mapa no tempo"
    : tela.acao.tipo === "voltar" ? `Voltar para ${quandoFoi(tela.acao.hora)}` : tela.acao.tipo === "desfazer" ? "Desfazer a última mudança" : "Refazer";
  const lotes = tela?.t === "lista" ? emLotes(tela.regs) : [];

  return (
    <>
      <button className="mp-btn" disabled={ocupado} onClick={() => ver({ tipo: "desfazer" })} title="Desfaz a última mudança feita no Mapa">↩ Desfazer</button>
      {podeRefazer && <button className="mp-btn" disabled={ocupado} onClick={() => ver({ tipo: "refazer" })} title="Traz de volta o que foi desfeito">↪ Refazer</button>}
      <button className="mp-btn" disabled={ocupado} onClick={abrirLista} title="Deixa o Mapa como estava em uma hora escolhida">🕘 Voltar no tempo</button>

      {tela && (
        <div className="no-print" onClick={() => !ocupado && setTela(null)}
          style={{ position: "fixed", inset: 0, zIndex: 80, ...fundo("rgba(0,0,0,.6)"), display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
          <div role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 560, maxHeight: "88vh", display: "flex", flexDirection: "column", ...fundo("#0F1B2D"), border: corBorda("1px solid rgba(255,255,255,.1)"), borderRadius: 14, boxShadow: corSombra("0 20px 60px rgba(0,0,0,.5)") }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: corBorda("1px solid rgba(255,255,255,.1)") }}>
              <b style={{ color: corTexto("#fff"), fontSize: letra(15) }}>{titulo}</b>
              <button aria-label="Fechar" disabled={ocupado} onClick={() => setTela(null)} style={{ background: "none", border: "none", color: corTexto("#94A3B8"), cursor: "pointer", fontSize: letra(22), padding: "0 6px" }}>×</button>
            </div>

            {tela.t === "lista" ? (
              <div style={caixa}>
                <div style={{ fontSize: letra(13.5), color: corTexto("#cdd9ea"), marginBottom: 8 }}>
                  <b>1.</b> Diga o dia e a hora em que o Mapa ainda estava certo:
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input aria-label="Dia" type="date" value={dia} max={hojeISO()} onChange={(e) => setDia(e.target.value)} style={campo} />
                  <input aria-label="Hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} style={campo} />
                  <button style={{ ...forte, opacity: dia && hora ? 1 : .5 }} disabled={!dia || !hora || ocupado}
                    onClick={() => ver({ tipo: "voltar", hora: new Date(`${dia}T${hora}:00`).toISOString() })}>Ver o que volta</button>
                </div>
                <div style={{ fontSize: letra(13.5), color: corTexto("#cdd9ea"), margin: "16px 0 6px" }}>
                  <b>2.</b> Ou escolha na lista (a mais nova em cima):
                </div>
                {lotes.length === 0 && <div style={{ fontSize: letra(13), color: corTexto("#94A3B8") }}>Ainda não há mudança guardada. As próximas que você fizer no Mapa aparecem aqui, por 30 dias.</div>}
                {[...lotes].reverse().slice(0, 40).map((l) => (
                  <div key={l.lote} style={{ padding: "10px 0", borderBottom: corBorda("1px solid rgba(255,255,255,.07)") }}>
                    <div style={{ fontSize: letra(12), color: corTexto("#94A3B8") }}>{quandoFoi(l.quando)}{l.quem ? ` · ${l.quem}` : ""}</div>
                    <div style={{ fontSize: letra(13), color: corTexto("#E8EEF6"), margin: "2px 0 6px" }}>{resumo(l)}</div>
                    <button style={{ ...neutro, padding: "8px 12px", fontSize: letra(12.5) }} disabled={ocupado} onClick={() => ver({ tipo: "voltar", hora: l.quando })}>Voltar para antes desta</button>
                  </div>
                ))}
                {lotes.length > 0 && <div style={{ fontSize: letra(12), color: corTexto("#94A3B8"), marginTop: 10 }}>Guardado desde {quandoFoi(lotes[0].quando)}. Só entram as mudanças feitas no Mapa.</div>}
              </div>
            ) : (
              <>
                <div style={caixa}>
                  {tela.aviso && <div style={{ fontSize: letra(13), color: corTexto("#e8c877"), marginBottom: 8 }}>{tela.aviso}</div>}
                  {tela.plano.alvo && <div style={{ fontSize: letra(12.5), color: corTexto("#94A3B8"), marginBottom: 8 }}>Feita em {quandoFoi(tela.plano.alvo.quando)}{tela.plano.alvo.quem ? ` por ${tela.plano.alvo.quem}` : ""}</div>}
                  {tela.plano.volta.length > 0 && (
                    <>
                      <div style={{ fontSize: letra(13.5), color: corTexto("#cdd9ea"), marginBottom: 6 }}>Vai ficar assim (<b>como está → como fica</b>):</div>
                      {linhas(tela.plano.volta)}
                    </>
                  )}
                  {tela.plano.pulados.length > 0 && (
                    <>
                      <div style={{ fontSize: letra(13), color: corTexto("#e8c877"), margin: "12px 0 6px" }}>Estes foram mexidos depois na escala do dia, então <b>ficam como estão</b>:</div>
                      {linhas(tela.plano.pulados, true)}
                    </>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, padding: 14, borderTop: corBorda("1px solid rgba(255,255,255,.1)") }}>
                  <button style={{ ...neutro, flex: 1 }} disabled={ocupado} onClick={() => setTela(null)}>Cancelar</button>
                  {tela.plano.volta.length > 0 && <button style={{ ...forte, flex: 1 }} disabled={ocupado} onClick={() => confirmarPlano(tela)}>{ocupado ? "Gravando..." : tela.acao.tipo === "refazer" ? "Sim, refazer" : tela.acao.tipo === "desfazer" ? "Sim, desfazer" : "Sim, voltar"}</button>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
