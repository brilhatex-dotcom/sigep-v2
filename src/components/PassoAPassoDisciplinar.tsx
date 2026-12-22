"use client";

import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, Clock, FileText, Scale, User, Lightbulb } from "lucide-react";
import { ROTEIROS } from "@/lib/passoAPassoDisciplinar";
import { corBorda, corTexto, fundo, letra } from "@/lib/tema";

/* O roteiro didático do procedimento, no topo de cada aba do Disciplinar.
   Abre/fecha e lembra a escolha (só neste navegador). */
export default function PassoAPassoDisciplinar({ tipo }: { tipo: string }) {
  const r = ROTEIROS[tipo];
  const chave = `sigep_passo_${tipo}`;
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    try { setAberto(localStorage.getItem(chave) === "1"); } catch { /* sem armazenamento */ }
  }, [chave]);
  const alternar = () => setAberto((a) => {
    try { localStorage.setItem(chave, a ? "0" : "1"); } catch { /* ignora */ }
    return !a;
  });
  if (!r) return null;

  return (
    <section style={{ margin: "0 0 16px", border: corBorda("1px solid rgba(212,175,55,.35)"), borderRadius: 14, ...fundo("linear-gradient(180deg, rgba(212,175,55,.08), rgba(15,27,45,.6))"), overflow: "hidden" }}>
      <button onClick={alternar} style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "12px 16px", background: "none", border: "none", cursor: "pointer", color: corTexto("#fff"), textAlign: "left" }}>
        <BookOpen style={{ width: 18, height: 18, color: corTexto("#D4AF37"), flexShrink: 0 }} />
        <span style={{ flex: 1 }}>
          <b style={{ fontSize: letra(15) }}>Passo a passo · {r.titulo}</b>
          <span style={{ display: "block", fontSize: letra(11.5), color: corTexto("#94A3B8") }}>
            {r.passos.length ? `${r.passos.length} passos · ` : ""}{r.fonte}
          </span>
        </span>
        <ChevronDown style={{ width: 18, height: 18, color: corTexto("#94A3B8"), transform: aberto ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
      </button>

      {aberto && (
        <div style={{ padding: "0 16px 16px" }}>
          {r.aviso && (
            <p style={{ margin: "0 0 12px", fontSize: letra(12.5), color: corTexto("#fde68a"), ...fundo("rgba(234,179,8,.08)"), border: corBorda("1px solid rgba(234,179,8,.3)"), borderRadius: 10, padding: "8px 10px" }}>{r.aviso}</p>
          )}
          {r.resumoPrazos && r.resumoPrazos.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "0 0 14px" }}>
              {r.resumoPrazos.map((p) => (
                <span key={p} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: letra(11.5), color: corTexto("#cdd9ea"), ...fundo("rgba(59,130,246,.12)"), border: corBorda("1px solid rgba(59,130,246,.3)"), borderRadius: 999, padding: "4px 10px" }}>
                  <Clock style={{ width: 12, height: 12, color: corTexto("#93c5fd") }} /> {p}
                </span>
              ))}
            </div>
          )}
          <ol style={{ listStyle: "none", margin: 0, padding: 0, position: "relative" }}>
            {r.passos.map((p, i) => (
              <li key={i} style={{ display: "flex", gap: 12, paddingBottom: i === r.passos.length - 1 ? 0 : 14, position: "relative" }}>
                {i < r.passos.length - 1 && <span style={{ position: "absolute", left: 15, top: 32, bottom: 0, width: 2, ...fundo("rgba(212,175,55,.25)") }} />}
                <span style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 999, ...fundo("#D4AF37"), color: corTexto("#1a1205"), fontWeight: 800, fontSize: letra(14), display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1 }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0, ...fundo("rgba(255,255,255,.03)"), border: corBorda("1px solid rgba(255,255,255,.07)"), borderRadius: 12, padding: "10px 12px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <b style={{ color: corTexto("#fff"), fontSize: letra(14) }}>{p.titulo}</b>
                    {p.prazo && <span style={{ fontSize: letra(11), color: corTexto("#fca5a5"), ...fundo("rgba(239,68,68,.1)"), border: corBorda("1px solid rgba(239,68,68,.3)"), borderRadius: 999, padding: "1px 8px" }}>⏱ {p.prazo}</span>}
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: letra(13), lineHeight: 1.5, color: corTexto("#cdd9ea") }}>{p.oQue}</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 6, fontSize: letra(11.5), color: corTexto("#94A3B8") }}>
                    {p.quem && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><User style={{ width: 12, height: 12 }} /> {p.quem}</span>}
                    {p.base && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Scale style={{ width: 12, height: 12 }} /> {p.base}</span>}
                    {p.modelo && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: corTexto("#D4AF37") }}><FileText style={{ width: 12, height: 12 }} /> {p.modelo}</span>}
                  </div>
                  {p.dica && (
                    <p style={{ margin: "6px 0 0", fontSize: letra(12), color: corTexto("#a7f3d0"), display: "flex", gap: 5 }}>
                      <Lightbulb style={{ width: 13, height: 13, flexShrink: 0, marginTop: 2 }} /> {p.dica}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
