import Link from "next/link";
import { Plane, ChevronRight, Users, CalendarClock, AlertTriangle } from "lucide-react";
import { COR_FAIXA, FaixaFerias, IndicadoresFerias, ItemFerias } from "@/lib/feriasPainel";
import { corBorda, corTexto, fundo } from "@/lib/tema";

/* Painel "Efetivo em férias" do Dashboard (P/1): contagem regressiva por
   cartão, barra do período cumprido e indicadores de recomposição. */

const NAO_INFORMADA = "Data não informada";

const LEGENDA: { faixa: FaixaFerias; rotulo: string }[] = [
  { faixa: "azul", rotulo: "8+ dias" },
  { faixa: "amarelo", rotulo: "4–7" },
  { faixa: "laranja", rotulo: "2–3" },
  { faixa: "vermelho", rotulo: "1 dia" },
  { faixa: "verde", rotulo: "termina hoje" },
];

export default function PainelFerias({ cartoes, indicadores, totalMilitares, pct }: {
  cartoes: ItemFerias[];
  indicadores: IndicadoresFerias;
  totalMilitares: number;
  pct: number;
}) {
  return (
    <section className="ui-card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <Plane className="h-4 w-4 text-[#3B82F6]" /> Efetivo em férias · {totalMilitares} ({pct}%)
        </h2>
      </div>

      {/* indicadores: contam MILITARES (sem repetir), não cartões */}
      <div className="mb-4 grid grid-cols-3 gap-2">
        <Indicador Icone={Users} cor="#3B82F6" valor={indicadores.total} rotulo="Em férias" dica="Militares de férias hoje (cada um contado uma vez)" />
        <Indicador Icone={CalendarClock} cor="#EAB308" valor={indicadores.retorno7} rotulo="Retornam em 7 dias" dica="Militares com retorno previsto de hoje até os próximos 7 dias" />
        <Indicador Icone={AlertTriangle} cor="#EF4444" valor={indicadores.iminente} rotulo="Retorno iminente" dica="Férias terminam hoje ou amanhã" />
      </div>

      {cartoes.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#94A3B8]">Ninguém de férias hoje.</p>
      ) : (
        <ul className="space-y-3">
          {cartoes.map((c) => <Cartao key={c.chave} c={c} />)}
        </ul>
      )}

      {cartoes.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#94A3B8]">
          {LEGENDA.map((l) => (
            <span key={l.faixa} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ ...fundo(COR_FAIXA[l.faixa], "backgroundColor") }} />
              {l.rotulo}
            </span>
          ))}
        </div>
      )}

      <Link href="/ferias" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#D4AF37] hover:underline print:hidden">
        Ver plano completo <ChevronRight className="h-4 w-4" />
      </Link>
    </section>
  );
}

function Indicador({ Icone, cor, valor, rotulo, dica }: {
  Icone: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  cor: string; valor: number; rotulo: string; dica: string;
}) {
  return (
    <div className="rounded-lg border border-white/5 bg-white/5 px-2.5 py-2" title={dica}>
      <div className="flex items-center gap-1.5">
        <Icone className="h-3.5 w-3.5 shrink-0" style={{ color: corTexto(cor) }} />
        <span className="text-lg font-bold leading-none text-white">{valor}</span>
      </div>
      <p className="mt-1 text-[10px] leading-tight text-[#94A3B8]">{rotulo}</p>
    </div>
  );
}

function Cartao({ c }: { c: ItemFerias }) {
  const cor = COR_FAIXA[c.faixa];
  const terminaHoje = c.faixa === "verde";
  return (
    <li className="rounded-xl border border-white/5 bg-white/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">
            {c.titulo}
            {c.tipo === "equipe" && (
              <span className="ml-2 whitespace-nowrap rounded-full bg-[#3B82F6]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7Fb4ff]">
                {c.ids.length} {c.ids.length === 1 ? "militar" : "militares"}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-[#94A3B8]">{c.modalidade}</p>

          <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
            <Data rotulo="Início" valor={c.inicioBR} />
            <Data rotulo="Término" valor={c.fimBR} />
            <Data
              rotulo="Retorno"
              valor={c.retornoBR}
              dica={c.retornoPelaRegra ? "Dia seguinte ao término (sem data de apresentação cadastrada)" : "Data de apresentação"}
            />
          </dl>
        </div>

        {/* tarjeta da contagem regressiva */}
        <div
          className="flex w-[76px] shrink-0 flex-col items-center justify-center rounded-lg border px-1 py-2 text-center"
          style={{ borderColor: corBorda(`${cor}66`), ...fundo(`${cor}1f`, "backgroundColor") }}
          title={terminaHoje ? "As férias terminam hoje" : `${c.restam} ${c.restam === 1 ? "dia restante" : "dias restantes"} até o término`}
        >
          <span className="text-2xl font-extrabold leading-none" style={{ color: corTexto(cor) }}>
            {terminaHoje ? "HOJE" : c.restam}
          </span>
          <span className="mt-1 text-[8.5px] font-bold uppercase leading-tight tracking-wide" style={{ color: corTexto(cor) }}>
            {terminaHoje ? "último dia" : c.restam === 1 ? "dia restante" : "dias restantes"}
          </span>
        </div>
      </div>

      {/* período já cumprido */}
      {c.totalDias > 0 && (
        <div className="mt-3">
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"
            role="progressbar" aria-valuenow={c.pct} aria-valuemin={0} aria-valuemax={100}
            aria-label="Período de férias cumprido"
          >
            <div className="h-full rounded-full" style={{ width: `${c.pct}%`, ...fundo(cor, "backgroundColor") }} />
          </div>
          <p className="mt-1 flex justify-between text-[10px] text-[#94A3B8]">
            <span><b className="text-white/90">{c.pct}%</b> cumprido</span>
            <span>{c.cumpridos} de {c.totalDias} dias</span>
          </p>
        </div>
      )}

      {/* lista NOMINAL de quem está de férias nesta equipe */}
      {c.nomes.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/5 pt-3">
          {c.nomes.map((n, j) => (
            <span key={j} className="rounded-full bg-[#0a1626] px-2.5 py-1 text-[11px] text-[#cdd9ea]">{n}</span>
          ))}
        </div>
      )}
    </li>
  );
}

function Data({ rotulo, valor, dica }: { rotulo: string; valor: string; dica?: string }) {
  return (
    <div className="min-w-0" title={dica}>
      <dt className="text-[9.5px] uppercase tracking-wide text-[#5b6b85]">{rotulo}</dt>
      <dd className={valor ? "font-semibold text-white/90" : "italic text-[#94A3B8]"}>{valor || NAO_INFORMADA}</dd>
    </div>
  );
}
