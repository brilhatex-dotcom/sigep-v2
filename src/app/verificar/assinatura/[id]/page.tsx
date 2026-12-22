import { acharAssinatura, conferirDetalhado } from "@/lib/assinaturaSigep";
import { corBorda, corTexto, fundo, letra } from "@/lib/tema";

export const dynamic = "force-dynamic";

/* Página PÚBLICA de verificação da ASSINATURA AVANÇADA SIGEP (destino do QR nas
   escalas/memorandos). Recalcula o token do registro atual e compara com o do
   QR. Mostra só dados não sensíveis (LGPD). */

const TIPO_ROT: Record<string, string> = {
  memorando_ferias: "Memorando de Férias",
  memorando_lp: "Memorando de Licença-Prêmio",
  escala: "Escala de Serviço",
  escala_semana_cpu: "Escala Semanal do CPU",
  requerimento_pecunia: "Requerimento de Premiação Pecuniária",
  exposicao_arma: "Exposição de Motivos — permanência com armamento nas férias",
  livro_graduado: "Parte Diária do Adjunto de Dia (Livro do Graduado)",
};
const PAPEL_ROT: Record<string, string> = {
  chefe_p1: "Chefe do P/1", cmt: "Comandante do 18º BPM", requerente: "Requerente", militar: "Militar interessado", graduado: "Adjunto de Dia",
};

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

const wrap: React.CSSProperties = { minHeight: "100vh", ...fundo("#0a1220"), color: corTexto("#e6edf7"), fontFamily: "system-ui, sans-serif", display: "flex", justifyContent: "center", padding: "24px 16px" };
const card: React.CSSProperties = { width: "100%", maxWidth: 520, ...fundo("#0F1B2D"), border: corBorda("1px solid #1d2c44"), borderRadius: 16, padding: 22 };
const rot: React.CSSProperties = { fontSize: letra(12), color: corTexto("#8fa3bf"), marginBottom: 2 };
const val: React.CSSProperties = { fontSize: letra(15), fontWeight: 600, color: corTexto("#fff"), marginBottom: 12 };

export default async function VerificarAssinaturaPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: { t?: string };
}) {
  const id = decodeURIComponent(params.id || "");
  const token = searchParams.t || "";
  const a = await acharAssinatura(id);
  const encontrada = !!a;
  const r = encontrada && token ? conferirDetalhado(a!, token) : { ok: false, origemLacrada: false };
  const confere = r.ok;

  return (
    <div style={wrap}>
      <div style={card}>
        <a href="/verificar" style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", color: corTexto("#8fa3bf"), border: corBorda("1px solid #28395a"), borderRadius: 8, padding: "6px 10px", fontSize: letra(13), textDecoration: "none", marginBottom: 14 }}>← Verificar outro documento</a>
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <div style={{ fontWeight: 800, letterSpacing: 0.5 }}>SIGEP · 18º BPM</div>
          <div style={{ fontSize: letra(12), color: corTexto("#8fa3bf") }}>Verificação de assinatura eletrônica</div>
        </div>

        {!encontrada ? (
          <div style={{ ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 12, padding: 16, textAlign: "center" }}>
            <div style={{ fontSize: letra(32) }}>❓</div>
            <div style={{ fontWeight: 700, color: corTexto("#ffb3b3"), marginTop: 6 }}>Assinatura não encontrada</div>
            <div style={{ fontSize: letra(13), color: corTexto("#c99"), marginTop: 4 }}>Confira o código ({id}) ou leia o QR novamente.</div>
          </div>
        ) : confere ? (
          <>
            <div style={{ ...fundo("#0f2a1a"), border: corBorda("1px solid #1f7a3f"), borderRadius: 12, padding: 16, textAlign: "center", marginBottom: 14 }}>
              <div style={{ fontSize: letra(32) }}>✅</div>
              <div style={{ fontWeight: 700, color: corTexto("#9fe6bd"), marginTop: 6 }}>Assinatura autêntica e íntegra</div>
              <div style={{ fontSize: letra(13), color: corTexto("#8fc6a6"), marginTop: 4 }}>Assinado eletronicamente no SIGEP e não alterado depois.</div>
            </div>
            <div style={rot}>Documento</div><div style={val}>{TIPO_ROT[a!.tipo] || a!.tipo}</div>
            <div style={rot}>Assinante</div><div style={val}>{a!.nome} — {PAPEL_ROT[a!.papel] || a!.papel}</div>
            <div style={rot}>Cargo</div><div style={val}>{a!.cargo}</div>
            <div style={rot}>Assinado em</div><div style={val}>{dataHora(a!.em)}</div>
            {a!.resumo ? (<><div style={rot}>Conteúdo assinado</div><div style={val}>{a!.resumo}</div></>) : null}
            <div style={rot}>Código</div><div style={{ ...val, fontFamily: "monospace" }}>{a!.id}</div>

            {/* AUTO DE ASSINATURA — de onde partiu o ato.

                Só aparece quando a origem está COBERTA PELO LACRE. Assinatura
                emitida antes desta informação existir foi lacrada sem ela; se
                os campos forem preenchidos depois, o documento continua
                autêntico, mas a origem não tem a mesma garantia — e apresentar
                as duas coisas com o mesmo peso seria enganar quem confere. */}
            {r.origemLacrada && (a!.ip || a!.dispositivo) ? (
              <div style={{ marginTop: 6, paddingTop: 12, borderTop: corBorda("1px solid #1d2c44") }}>
                <div style={{ fontSize: letra(12), color: corTexto("#8fa3bf"), marginBottom: 8, fontWeight: 600 }}>Auto de assinatura</div>
                {a!.ip ? (<><div style={rot}>Origem (IP)</div><div style={{ ...val, fontFamily: "monospace", fontSize: letra(14) }}>{a!.ip}</div></>) : null}
                {a!.dispositivo ? (<><div style={rot}>Dispositivo</div><div style={{ ...val, fontSize: letra(14) }}>{a!.dispositivo}</div></>) : null}
                <p style={{ fontSize: letra(11), color: corTexto("#8fa3bf"), margin: "0 0 4px" }}>
                  Estas informações também estão dentro do lacre: alterá-las quebra a verificação.
                </p>
              </div>
            ) : null}

            <p style={{ fontSize: letra(11), color: corTexto("#8fa3bf"), marginTop: 10 }}>Confira se o documento impresso confere com o conteúdo assinado acima — qualquer alteração posterior fica evidente.</p>
          </>
        ) : (
          <div style={{ ...fundo("#2a1414"), border: corBorda("1px solid #7a1f1f"), borderRadius: 12, padding: 16, textAlign: "center" }}>
            <div style={{ fontSize: letra(32) }}>⚠️</div>
            <div style={{ fontWeight: 700, color: corTexto("#ffb3b3"), marginTop: 6 }}>Assinatura divergente</div>
            <div style={{ fontSize: letra(13), color: corTexto("#c99"), marginTop: 4 }}>O código de verificação não confere — o documento pode ter sido alterado após a assinatura.</div>
          </div>
        )}

        <p style={{ fontSize: letra(11), color: corTexto("#6f82a0"), marginTop: 16, lineHeight: 1.6, textAlign: "center" }}>
          Assinatura eletrônica avançada (MP 2.200-2/2001 · Lei 14.063/2020). Verificação por lacre HMAC — sem exibir dados pessoais sensíveis (LGPD).
        </p>
      </div>
    </div>
  );
}
