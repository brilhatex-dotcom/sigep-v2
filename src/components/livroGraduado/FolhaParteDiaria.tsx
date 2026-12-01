"use client";

import CarimboSigep from "@/components/CarimboSigep";
import {
  fraseOcorrencia, kmBR, kmRodado, servicoPorExtenso, dataBR, diaSeguinte,
  type DadosParte, type Alteracao, type Ocorrencia, type ModoAssinatura,
} from "@/lib/livroGraduado";

/* =========================================================================
   A FOLHA DA PARTE DIÁRIA — no desenho do livro do adjunto: quadro do VISTO
   do SubCmt à esquerda, cabeçalho da PMMA à direita, as seções na ordem do
   livro e a assinatura no pé.

   Só estilo em linha: a impressão copia a folha para uma janela limpa (sem o
   CSS do sistema), e o PDF é a fotografia dela.
   ========================================================================= */

export type FolhaProps = {
  data: string;
  dados: DadosParte;
  vistoEm?: string;
  vistoPor?: string;
  modo?: ModoAssinatura | "";
  assinatura?: { id: string; token: string; nome: string; em: string } | null;
};

const fonte = "'Times New Roman', Times, serif";
const borda = "1px solid #000";

export const ID_FOLHA = "folha-parte-diaria";

function linhaAlteracao(rotulo: string, a: Alteracao) {
  return (
    <span>
      {rotulo} – <b>{a.ca ? "C/A" : "S/A"}</b>
    </span>
  );
}

function Secao({ titulo, sa, recuo = true, children }: { titulo: string; sa?: boolean; recuo?: boolean; children?: React.ReactNode }) {
  return (
    <div style={{ marginTop: "5mm", breakInside: "avoid" }}>
      <div style={{ fontWeight: "bold", textTransform: "uppercase" }}>
        * {titulo}{sa === undefined ? "" : sa ? " – S/A" : " – C/A"}
      </div>
      {children && <div style={{ marginTop: "1.5mm", paddingLeft: recuo ? "8mm" : 0 }}>{children}</div>}
    </div>
  );
}

function ListaOcorrencias({ itens }: { itens: Ocorrencia[] }) {
  return (
    <>
      {itens.map((o, i) => (
        <p key={i} style={{ margin: "0 0 1.5mm", textAlign: "justify" }}>
          {i + 1}. {fraseOcorrencia(o)}
        </p>
      ))}
    </>
  );
}

const celCab: React.CSSProperties = { border: borda, padding: "1.2mm 1.5mm", fontWeight: "bold", fontSize: "9.5pt", textAlign: "center", background: "#f2f2f2" };
const cel: React.CSSProperties = { border: borda, padding: "1.2mm 1.5mm", textAlign: "center", fontSize: "11pt" };

export default function FolhaParteDiaria({ data, dados, vistoEm, vistoPor, modo, assinatura }: FolhaProps) {
  const instalacoesCa = [
    ["Física", dados.fisica], ["Elétrica", dados.eletrica], ["Hidráulica", dados.hidraulica],
  ].filter(([, a]) => (a as Alteracao).ca) as [string, Alteracao][];
  const viaturas = dados.viaturas.filter((v) => v.prefixo || v.kmInicial || v.kmFinal);
  const fimServico = diaSeguinte(data);

  return (
    <div
      id={ID_FOLHA}
      style={{
        width: "210mm", minHeight: "297mm", boxSizing: "border-box", padding: "14mm 16mm 16mm",
        background: "#fff", color: "#000", fontFamily: fonte, fontSize: "12pt", lineHeight: 1.35,
      }}
    >
      {/* cabeçalho: VISTO do SubCmt | PMMA */}
      <table style={{ width: "100%", borderCollapse: "collapse", border: borda }}>
        <tbody>
          <tr>
            <td style={{ width: "34%", borderRight: borda, padding: "3mm", verticalAlign: "top" }}>
              <div style={{ fontWeight: "bold", letterSpacing: "3px" }}>VISTO</div>
              <div style={{ marginTop: "2mm" }}>EM: {vistoEm ? dataBR(vistoEm.slice(0, 10)) : "_____/_____/_______"}</div>
              {vistoPor && <div style={{ marginTop: "1mm", fontSize: "9.5pt" }}>{vistoPor}</div>}
              <div style={{ marginTop: vistoPor ? "1mm" : "6mm" }}>SubCmt do 18º BPM</div>
            </td>
            <td style={{ padding: "3mm", textAlign: "center", verticalAlign: "middle", fontWeight: "bold", lineHeight: 1.45 }}>
              ESTADO DO MARANHÃO<br />
              POLÍCIA MILITAR DO MARANHÃO<br />
              CPA I/2<br />
              18º BPM — PRESIDENTE DUTRA-MA
            </td>
          </tr>
        </tbody>
      </table>

      <p style={{ marginTop: "7mm", textAlign: "justify", textIndent: "12mm" }}>
        <b>PARTE DIÁRIA DO ADJUNTO DE DIA {(dados.adjuntoNome || "__________________").toUpperCase()}</b>, REFERENTE AO
        SERVIÇO DO DIA {servicoPorExtenso(data).toUpperCase()}, AO SUBCMT DO 18º BPM.
      </p>

      <Secao titulo="Parada diária" sa={!dados.parada.ca}>
        {dados.parada.ca && <p style={{ margin: 0, textAlign: "justify", whiteSpace: "pre-wrap" }}>{dados.parada.texto}</p>}
      </Secao>

      <Secao titulo="Instalações do quartel">
        <div>
          {linhaAlteracao("Física", dados.fisica)}, {linhaAlteracao("Elétrica", dados.eletrica)}, {linhaAlteracao("Hidráulica", dados.hidraulica)}
        </div>
        {instalacoesCa.map(([rot, a]) => (
          <p key={rot} style={{ margin: "1mm 0 0", textAlign: "justify", whiteSpace: "pre-wrap" }}><b>{rot}:</b> {a.texto}</p>
        ))}
      </Secao>

      <Secao titulo="Viatura operacional" recuo={false}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={celCab}>PREFIXO</th>
              <th style={celCab}>KM INICIAL</th>
              <th style={celCab}>KM ABASTEC.</th>
              <th style={celCab}>LITROS</th>
              <th style={celCab}>KM FINAL</th>
              <th style={celCab}>KM RODADO</th>
            </tr>
          </thead>
          <tbody>
            {(viaturas.length ? viaturas : [{ prefixo: "", kmInicial: "", kmAbastecimento: "", litros: "", kmFinal: "" }]).map((v, i) => {
              const rod = kmRodado(v);
              return (
                <tr key={i}>
                  <td style={cel}>{v.prefixo || "—"}</td>
                  <td style={cel}>{kmBR(v.kmInicial) || "—"}</td>
                  <td style={cel}>{kmBR(v.kmAbastecimento) || "—"}</td>
                  <td style={cel}>{v.litros || "—"}</td>
                  <td style={cel}>{kmBR(v.kmFinal) || "—"}</td>
                  <td style={cel}>{rod === null ? "—" : kmBR(rod)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Secao>

      <Secao titulo="Ocorrências policial militar" sa={!dados.ocorrenciasPm.length}>
        {dados.ocorrenciasPm.length > 0 && <ListaOcorrencias itens={dados.ocorrenciasPm} />}
      </Secao>

      <Secao titulo="Ocorrências policiais diversas" sa={!dados.ocorrenciasDiversas.length}>
        {dados.ocorrenciasDiversas.length > 0 && <ListaOcorrencias itens={dados.ocorrenciasDiversas} />}
      </Secao>

      <Secao titulo="Passagem de serviço">
        <p style={{ margin: 0, textAlign: "justify", textIndent: "8mm", whiteSpace: "pre-wrap" }}>{dados.passagem}</p>
      </Secao>

      {dados.observacoes.trim() && (
        <Secao titulo="Observações">
          <p style={{ margin: 0, textAlign: "justify", whiteSpace: "pre-wrap" }}>{dados.observacoes}</p>
        </Secao>
      )}

      <p style={{ marginTop: "9mm", textAlign: "center" }}>
        Quartel em Presidente Dutra-MA, {dataBR(fimServico)}.
      </p>

      <div style={{ marginTop: modo === "sigep" && assinatura ? "4mm" : "14mm", textAlign: "center", breakInside: "avoid" }}>
        {modo === "sigep" && assinatura ? (
          <CarimboSigep nome={assinatura.nome} cargo="Adjunto de Dia — 18º BPM" data={assinatura.em} assinatura={{ id: assinatura.id, token: assinatura.token }} largura="78mm" />
        ) : (
          <>
            <div style={{ width: "75mm", margin: "0 auto", borderTop: borda }} />
            <div style={{ marginTop: "1mm" }}>{dados.adjuntoNome || "Adjunto de Dia"}</div>
            <div style={{ fontSize: "10.5pt" }}>Adjunto de Dia</div>
          </>
        )}
      </div>
    </div>
  );
}
