import { lerPermutas } from "@/lib/permutaPedidos";
import { conferirToken, dadosVerificacao } from "@/lib/permutaVerif";
import { corBorda, corTexto, fundo, letra } from "@/lib/tema";

export const dynamic = "force-dynamic";

/* Página PÚBLICA de verificação da permuta (destino dos QR Codes).
   Não exige login. Mostra só dados NÃO sensíveis e o resultado do lacre:
   recalcula o token do registro ATUAL e compara com o token do QR. */

function dBR(iso: string): string {
  const m = (iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "—";
}
function dataHora(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

const wrap: React.CSSProperties = { minHeight: "100vh", ...fundo("#0a1220"), color: corTexto("#e6edf7"), fontFamily: "system-ui, sans-serif", display: "flex", justifyContent: "center", padding: "24px 16px" };
const card: React.CSSProperties = { width: "100%", maxWidth: 560, ...fundo("#0F1B2D"), border: corBorda("1px solid #1d2c44"), borderRadius: 16, padding: 22 };
const rot: React.CSSProperties = { fontSize: letra(12), color: corTexto("#8fa3bf"), marginBottom: 2 };
const val: React.CSSProperties = { fontSize: letra(15), fontWeight: 600, color: corTexto("#fff"), marginBottom: 12 };

export default async function VerificarPermutaPage({
  params, searchParams,
}: {
  params: { protocolo: string };
  searchParams: { t?: string };
}) {
  const protocolo = decodeURIComponent(params.protocolo || "");
  const token = searchParams.t || "";

  const permutas = await lerPermutas();
  const p = permutas.find((x) => (x.protocolo || "") === protocolo);

  const encontrada = !!p;
  const temToken = !!token;
  const confere = encontrada && temToken && conferirToken(p!, token);
  const d = p ? dadosVerificacao(p) : null;
  const status: "nao_encontrada" | "integro" | "divergente" | "localizado" =
    !encontrada ? "nao_encontrada" : temToken ? (confere ? "integro" : "divergente") : "localizado";

  return (
    <div style={wrap}>
      <div style={card}>
        <a href="/verificar" style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", color: corTexto("#8fa3bf"), border: corBorda("1px solid #28395a"), borderRadius: 8, padding: "6px 10px", fontSize: letra(13), textDecoration: "none", marginBottom: 14 }}>
          ← Verificar outro documento
        </a>
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <div style={{ fontWeight: 800, letterSpacing: 0.5 }}>SIGEP · 18º BPM</div>
          <div style={{ fontSize: letra(12), color: corTexto("#8fa3bf") }}>Verificação de autenticidade — Permuta</div>
        </div>

        {status === "nao_encontrada" && (
          <div style={{ ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 12, padding: 16, textAlign: "center" }}>
            <div style={{ fontSize: letra(32) }}>❓</div>
            <div style={{ fontWeight: 700, color: corTexto("#ffb3b3"), marginTop: 6 }}>Permuta não encontrada</div>
            <div style={{ fontSize: letra(13), color: corTexto("#e6b3b3"), marginTop: 4 }}>Nenhum registro para o protocolo <b>{protocolo || "—"}</b>. Confira o número (ex.: PER-2026-000245).</div>
          </div>
        )}

        {status === "integro" && (
          <div style={{ ...fundo("#10301f"), border: corBorda("1px solid #235b3c"), borderRadius: 12, padding: 14, textAlign: "center", marginBottom: 16 }}>
            <div style={{ fontSize: letra(30) }}>✅</div>
            <div style={{ fontWeight: 800, color: corTexto("#9fe6bd"), marginTop: 4 }}>Documento autêntico e íntegro</div>
            <div style={{ fontSize: letra(12.5), color: corTexto("#bfe6cf"), marginTop: 4 }}>O lacre confere: o documento impresso não foi alterado depois da assinatura.</div>
          </div>
        )}

        {status === "divergente" && (
          <div style={{ ...fundo("#3a2f10"), border: corBorda("1px solid #7a4d12"), borderRadius: 12, padding: 16, textAlign: "center", marginBottom: 16 }}>
            <div style={{ fontSize: letra(30) }}>⚠️</div>
            <div style={{ fontWeight: 800, color: corTexto("#ffe9a8"), marginTop: 4 }}>O documento impresso não confere</div>
            <div style={{ fontSize: letra(13), color: corTexto("#f3df9d"), marginTop: 6 }}>O código do QR não bate com o registro atual — o papel pode ter sido <b>alterado depois de impresso</b>. Abaixo está o <b>registro oficial</b> do sistema.</div>
          </div>
        )}

        {status === "localizado" && (
          <div style={{ ...fundo("#12233f"), border: corBorda("1px solid #2b3f63"), borderRadius: 12, padding: 14, textAlign: "center", marginBottom: 16 }}>
            <div style={{ fontSize: letra(30) }}>🔎</div>
            <div style={{ fontWeight: 800, color: corTexto("#bcd2ff"), marginTop: 4 }}>Registro oficial localizado</div>
            <div style={{ fontSize: letra(12.5), color: corTexto("#a9c0e6"), marginTop: 4 }}>Estes são os dados oficiais desta permuta no sistema. Para conferir um documento impresso, use o QR Code da folha.</div>
          </div>
        )}

        {d && (
          <>
            <div style={rot}>Protocolo</div>
            <div style={val}>{d.protocolo}</div>

            <div style={rot}>Solicitante</div>
            <div style={val}>{d.solicitante}{d.assinaturaSolicitante ? ` · assinou em ${dataHora(d.assinaturaSolicitante)}` : ""}</div>

            <div style={rot}>Solicitado</div>
            <div style={val}>{d.solicitado}{d.assinaturaSolicitado ? ` · assinou em ${dataHora(d.assinaturaSolicitado)}` : ""}</div>

            <div style={rot}>Datas</div>
            <div style={val}>Permuta: {dBR(d.dataPermuta)} · Retorno: {dBR(d.dataRetorno)}</div>

            {/* Parecer do P/1 ocultado da verificação pública (a pedido). */}

            {d.visto && (
              <>
                <div style={rot}>Visto do Subcomandante</div>
                <div style={val}>{d.visto.sentido} — {d.visto.nome} · {dataHora(d.visto.em)}</div>
              </>
            )}

            <div style={rot}>Situação</div>
            <div style={{ ...val, color: corTexto(d.estado === "autorizada" ? "#9fe6bd" : d.estado === "nao_autorizada" ? "#ffb3b3" : "#f3df9d") }}>{d.decisao}</div>
          </>
        )}

        <div style={{ textAlign: "center", marginTop: 16 }}>
          <a href="/verificar" style={{ fontSize: letra(13), color: corTexto("#D4AF37"), textDecoration: "none" }}>← Verificar outro documento</a>
        </div>

        <div style={{ fontSize: letra(11), color: corTexto("#6f82a0"), textAlign: "center", marginTop: 14, lineHeight: 1.5 }}>
          Verificação por lacre eletrônico (HMAC-SHA256). Esta página mostra apenas dados administrativos da permuta — sem CPF ou dados bancários (LGPD).
        </div>
      </div>
    </div>
  );
}
