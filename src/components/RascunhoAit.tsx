"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, ChevronRight, CircleAlert, ClipboardCheck, Clock, CopyPlus, FileText, Lock, Search, Trash2 } from "lucide-react";
import { noAuto } from "@/components/ComoPreencherAit";
import { lerMedicao } from "@/lib/etilometro";
import type { Infracao } from "@/lib/infracoesTransito";
import { agora, conferir, ehAlcool, ehDroga, ESPECIES, pedeCarga, perguntaAparelho, semRecolher, soPlaca, valorDoAuto, type Rascunho } from "@/lib/rascunhoAit";

/* =========================================================================
   RASCUNHO DO AUTO — preencher no celular, conferir e copiar para o talão.
   Duas telas: a de escrever (na ordem do guia) e a de conferir, que mostra o
   que falta e depois cada campo em letra grande, para copiar à mão.
   Regras e privacidade: src/lib/rascunhoAit.ts.
   ========================================================================= */

const UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");
const CAMPO = "mt-1.5 h-14 w-full rounded-xl border border-white/15 bg-[#0B1220] px-4 text-lg text-white outline-none placeholder:text-[#64748B] focus:border-[#D4AF37]";
const AREA = "mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B1220] p-4 leading-relaxed text-white outline-none focus:border-[#D4AF37]";

type Props = {
  r: Rascunho; f?: Infracao; outros: Rascunho[];
  mudar: (m: Partial<Rascunho>) => void; buscar: (t: string) => Infracao[];
  verFicha: () => void; voltar: () => void; irConferir: () => void; irEscrever: () => void;
  outroAuto: () => void; apagar: () => void;
};

export default function RascunhoAit({ conferindo, ...p }: Props & { conferindo: boolean }) {
  const [foco, setFoco] = useState("");
  return conferindo
    ? <Conferir {...p} corrigir={(campo) => { setFoco(campo); p.irEscrever(); }} />
    : <Escrever {...p} foco={foco} focado={() => setFoco("")} />;
}

/* ----------------------------------------------------------------- escrever */

function Escrever({ r, f, mudar, buscar, verFicha, voltar, irConferir, apagar, foco, focado }: Props & { foco: string; focado: () => void }) {
  const [busca, setBusca] = useState("");
  const caixa = useRef<HTMLElement>(null);
  // veio da conferência: leva até o campo que falta
  useEffect(() => {
    if (!foco) return;
    const alvo = caixa.current?.querySelector<HTMLElement>(`[data-campo="${foco}"]`);
    alvo?.scrollIntoView({ block: "center" });
    alvo?.querySelector<HTMLElement>("input:not([type=checkbox]), textarea, select")?.focus({ preventScroll: true });
    focado();
  }, [foco, focado]);

  const texto = (campo: keyof Rascunho, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, ajuda?: string) => (
    <label className="block" data-campo={campo}>
      <span className="text-[15px] font-semibold text-white">{rotulo}</span>
      <input value={String(r[campo])} onChange={(e) => mudar({ [campo]: e.target.value })} type="text" autoComplete="off" className={CAMPO} {...extra} />
      {ajuda && <span className="mt-1 block text-sm text-[#94A3B8]">{ajuda}</span>}
    </label>
  );
  const uf = (campo: "uf" | "cnhUf", rotulo: string) => (
    <label className="block" data-campo={campo}>
      <span className="text-[15px] font-semibold text-white">{rotulo}</span>
      <select value={r[campo]} onChange={(e) => mudar({ [campo]: e.target.value })} className={CAMPO}>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
    </label>
  );
  const marca = (campo: "semPlaca" | "deFora" | "rodovia", rotulo: string) => (
    <label className="flex min-h-[2.75rem] items-center gap-3 text-[15px] text-[#E2E8F0]">
      <input type="checkbox" checked={r[campo]} onChange={(e) => mudar({ [campo]: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#D4AF37]" />{rotulo}
    </label>
  );
  const escolher = (x: Infracao) => { mudar({ c: x.c, desc: x.e || x.r, aparelho: "" }); setBusca(""); };
  const achadas = busca.trim() ? buscar(busca).slice(0, 6) : [];
  const alcool = ehAlcool(r.c), droga = ehDroga(r.c);
  const med = lerMedicao(r.medicao);

  return (
    <article ref={caixa}>
      <button type="button" onClick={voltar} className="-ml-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]"><ArrowLeft className="h-5 w-5" /> Voltar para a busca</button>
      <h1 className="text-2xl font-bold text-white">Rascunho do auto</h1>
      <div className="mt-3 flex gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4">
        <Lock className="h-6 w-6 shrink-0 text-sky-300" />
        <p className="text-[15px] leading-relaxed text-[#E2E8F0]"><b className="text-white">Não vale como auto.</b> O que vale é o do Detran. O rascunho fica só neste aparelho e se apaga em 24 horas.</p>
      </div>

      <Bloco n={1} titulo="Infração">
        <div data-campo="c" className="space-y-3">
          {f && (
            <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-3">
              <p className="text-2xl font-bold tabular-nums text-[#D4AF37]">{f.c}</p>
              <p className="mt-1 text-[15px] leading-snug text-white">{f.e || f.r}</p>
              <button type="button" onClick={verFicha} className="mt-1 inline-flex h-11 items-center gap-1 text-[15px] font-medium text-[#D4AF37]">Ver a ficha <ChevronRight className="h-5 w-5" /></button>
            </div>
          )}
          <label className="block">
            <span className="text-[15px] font-semibold text-white">{f ? "Trocar a infração" : "O que você viu?"}</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-4 top-1/2 mt-0.5 h-5 w-5 -translate-y-1/2 text-[#D4AF37]" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} type="text" autoComplete="off" placeholder="capacete, 244 ou 501-00" className={`${CAMPO} pl-12`} />
            </span>
          </label>
          {busca.trim() && (achadas.length ? (
            <ul aria-label="Escolher a infração" className="space-y-2">
              {achadas.map((x) => (
                <li key={x.c}><button type="button" onClick={() => escolher(x)} className="flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left"><span className="shrink-0 font-bold tabular-nums text-[#D4AF37]">{x.c}</span><span className="text-[15px] leading-snug text-[#E2E8F0]">{x.e || x.r}</span></button></li>
              ))}
            </ul>
          ) : <p className="text-[15px] text-[#94A3B8]">Nada encontrado. Tente uma palavra só.</p>)}
        </div>
        {f && (
          <label className="block" data-campo="desc">
            <span className="text-[15px] font-semibold text-white">Descrição no auto</span>
            <textarea value={r.desc} onChange={(e) => mudar({ desc: e.target.value })} rows={3} className={`${AREA} text-base`} />
            <span className="block text-sm text-[#94A3B8]">Pode mudar, desde que fique claro o que aconteceu.</span>
          </label>
        )}
      </Bloco>

      <Bloco n={2} titulo="Veículo">
        {!r.semPlaca && texto("placa", "Placa", { value: r.placa, onChange: (e) => mudar({ placa: soPlaca(e.target.value) }), autoCapitalize: "characters", autoCorrect: "off", spellCheck: false, placeholder: "ABC1D23", className: `${CAMPO} text-center text-2xl font-bold tracking-widest` })}
        {marca("semPlaca", "Está sem placa")}
        {r.semPlaca && texto("chassi", "Chassi ou número do motor", { autoCapitalize: "characters" })}
        {texto("marca", "Marca e modelo", { maxLength: 25, placeholder: "Honda CG 160" })}
        <Escolha campo="especie" rotulo="Espécie (está no documento do veículo)" opcoes={ESPECIES.map((e) => [e, e])} valor={r.especie} escolher={(v) => mudar({ especie: v })} />
        {marca("deFora", "É de outro país")}
        {r.deFora && texto("pais", "País")}
      </Bloco>

      <Bloco n={3} titulo="Condutor">
        <Escolha campo="parou" rotulo="Parou o veículo e identificou o condutor?" opcoes={SN} valor={r.parou} escolher={(v) => mudar({ parou: v as Rascunho["parou"] })} />
        {r.parou === "s" && <>
          {texto("nome", "Nome completo", { maxLength: 60, autoCapitalize: "words" })}
          <Escolha campo="habilitado" rotulo="É habilitado?" opcoes={SN} valor={r.habilitado} escolher={(v) => mudar({ habilitado: v as Rascunho["habilitado"] })} />
          {r.habilitado === "s" && <>{texto("cnh", "Número da habilitação", { inputMode: "numeric", maxLength: 15 })}{uf("cnhUf", "UF da habilitação")}</>}
          {texto("cpf", "CPF (se tiver)", { inputMode: "numeric", maxLength: 14 })}
        </>}
      </Bloco>

      <Bloco n={4} titulo="Local, data e hora">
        {texto("local", "Local", { maxLength: 80 }, r.rodovia ? "Rodovia e km. Exemplo: BR-135, km 312" : "Rua e número. Sem número, use um ponto de referência.")}
        {marca("rodovia", "Foi em rodovia")}
        <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2">{texto("data", "Data", { type: "date" })}{texto("hora", "Hora", { type: "time" })}</div>
        <button type="button" onClick={() => mudar(agora())} className="inline-flex h-11 items-center gap-2 text-[15px] font-medium text-[#D4AF37]"><Clock className="h-5 w-5" /> Usar a hora de agora</button>
        {texto("municipio", r.rodovia ? "Município (em rodovia, não é obrigatório)" : "Município", { maxLength: 50 })}
        {uf("uf", "UF")}
      </Bloco>

      <Bloco n={5} titulo="Aparelho de medir">
        <Escolha campo="aparelho" rotulo={alcool ? "Fez o teste do bafômetro?" : droga ? "Usou o aparelho que detecta drogas?" : perguntaAparelho(r.c) ? "Usou aparelho de medir?" : "Usou algum aparelho de medir? Se não usou, pode pular."} opcoes={SN} valor={r.aparelho} escolher={(v) => mudar({ aparelho: v as Rascunho["aparelho"] })} />
        {r.aparelho === "s" && <>
          {texto("apMarca", "Marca do aparelho")}{texto("apModelo", "Modelo")}{texto("apSerie", "Número de série")}
          {alcool && texto("teste", "Número do teste")}
          {droga ? texto("medicao", "Substância que o teste achou")
            : alcool ? <>
                {texto("medicao", "Número que apareceu no aparelho", { inputMode: "decimal", placeholder: "0,00", maxLength: 4 }, "Com as duas casas, como no aparelho.")}
                {med !== null && <p className="text-[15px] text-[#E2E8F0]">Valor considerado: <b data-vc className="text-xl tabular-nums text-white">{valorDoAuto(r)}</b></p>}
              </>
            : <>{texto("medicao", "Medição", { inputMode: "decimal" })}{texto("limite", "Limite permitido", { inputMode: "decimal" })}{texto("valor", "Valor considerado", { inputMode: "decimal" }, "A medição menos a tolerância. Está no comprovante.")}</>}
        </>}
      </Bloco>

      {pedeCarga(f) && <Bloco titulo="Embarcador e transportador">{texto("emb", "Embarcador: nome e CPF ou CNPJ")}{texto("transp", "Transportador: nome e CPF ou CNPJ")}</Bloco>}

      <Bloco n={6} titulo="Observações">
        <label className="block" data-campo="obs">
          <span className="text-[15px] font-semibold text-white">Conte o que você viu</span>
          <textarea value={r.obs} onChange={(e) => mudar({ obs: e.target.value })} rows={5} className={`${AREA} text-lg`} />
        </label>
        {f && f.ob.length > 0 && (
          <details className="group">
            <summary className="flex min-h-[2.75rem] cursor-pointer list-none items-center gap-2 text-[15px] font-medium text-[#D4AF37] [&::-webkit-details-marker]:hidden"><FileText className="h-5 w-5" /> Começar por um exemplo oficial</summary>
            <ul className="mt-2 space-y-2">
              {f.ob.map((t) => t.replace(/^\d{1,2}\.\s+/, "")).map((t, i) => (
                <li key={i}><button type="button" onClick={(e) => { mudar({ obs: r.obs.trim() ? `${r.obs.trim()} ${t}` : t }); e.currentTarget.closest("details")?.removeAttribute("open"); }} className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left text-[15px] leading-relaxed text-[#E2E8F0]">{t}</button></li>
              ))}
            </ul>
          </details>
        )}
      </Bloco>

      <Bloco n={7} titulo="Você">{texto("matricula", "Sua matrícula", { inputMode: "numeric" }, "O SIGEP lembra dela no próximo rascunho.")}</Bloco>

      <button type="button" onClick={irConferir} className="mt-4 flex min-h-[3.75rem] w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF37] px-4 text-lg font-bold text-[#0B1220]"><ClipboardCheck className="h-6 w-6" /> Conferir e copiar</button>
      <Apagar apagar={apagar} rotulo="Apagar este rascunho" />
    </article>
  );
}

/* ----------------------------------------------------------------- conferir */

function Conferir({ r, f, outros, corrigir, irEscrever, outroAuto, apagar }: Props & { corrigir: (campo: string) => void }) {
  const { faltas, avisos } = conferir(r, f, outros);
  const [copiados, setCopiados] = useState<string[]>([]);
  const [cod, desd] = f ? noAuto(f.c) : ["", ""];
  const [a, m, d] = r.data.split("-");
  const s = r.parou === "s", ap = r.aparelho === "s", alcool = ehAlcool(r.c), droga = ehDroga(r.c);
  const grupos: [string, [string, string | false][]][] = [
    ["Veículo", [["Placa", r.semPlaca ? "SEM PLACA" : r.placa], ["Chassi ou motor", r.semPlaca && r.chassi], ["Marca", r.marca], ["Espécie", r.especie], ["País", r.deFora && r.pais]]],
    ["Condutor", [["Nome", s && r.nome], ["Habilitação", s && r.habilitado === "s" && r.cnh], ["UF da habilitação", s && r.habilitado === "s" && r.cnhUf], ["CPF", s && r.cpf]]],
    ["Local, data e hora", [["Local", r.local], ["Data", r.data ? `${d}/${m}/${a}` : ""], ["Hora", r.hora], ["Município", r.municipio], ["UF", r.uf]]],
    ["Infração", [["Código", cod], ["Desdobramento", desd], ["Descrição", r.desc]]],
    ["Aparelho de medir", ap ? [["Marca", r.apMarca], ["Modelo", r.apModelo], ["Número de série", r.apSerie], ["Número do teste", alcool && r.teste], [droga ? "Substância" : "Medição", r.medicao.replace(".", ",")], ["Limite", !alcool && !droga && r.limite], ["Valor considerado", !droga && valorDoAuto(r)]] : []],
    ["Embarcador e transportador", pedeCarga(f) ? [["Embarcador", r.emb], ["Transportador", r.transp]] : []],
    ["Observações", [["Observações", r.obs.trim()]]],
    ["Agente", [["Matrícula", r.matricula]]],
  ];
  return (
    <article>
      <button type="button" onClick={irEscrever} className="-ml-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]"><ArrowLeft className="h-5 w-5" /> Voltar e corrigir</button>
      <h1 className="text-2xl font-bold text-white">Conferir e copiar</h1>

      {faltas.length > 0 ? (
        <section data-faltas={faltas.length} className="mt-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-red-300"><CircleAlert className="h-6 w-6" /> {faltas.length === 1 ? "Falta 1 item" : `Faltam ${faltas.length} itens`}</h2>
          <p className="mt-1 text-[15px] text-[#CBD5E1]">Toque para corrigir.</p>
          <ul className="mt-2 space-y-2">{faltas.map((x) => <li key={x.texto}><button type="button" onClick={() => corrigir(x.campo)} className="flex min-h-[3rem] w-full items-center gap-2 rounded-xl border border-red-500/30 px-3 py-2 text-left text-[15px] font-medium text-white"><span className="flex-1">{x.texto}</span><ChevronRight className="h-5 w-5 shrink-0 text-red-300" /></button></li>)}</ul>
        </section>
      ) : (
        <p data-faltas="0" className="mt-3 flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-[15px] font-medium text-white"><Check className="h-6 w-6 shrink-0 text-emerald-300" /> Nenhum campo obrigatório faltando.</p>
      )}
      {avisos.length > 0 && (
        <section data-avisos={avisos.length} className="mt-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-amber-300"><AlertTriangle className="h-6 w-6" /> Atenção</h2>
          <ul className="mt-2 space-y-2.5">{avisos.map((t) => <li key={t} className="flex gap-2.5 text-[15px] leading-relaxed text-[#E2E8F0]"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />{t}</li>)}</ul>
        </section>
      )}

      <p className="mt-5 text-[15px] leading-relaxed text-[#CBD5E1]">Copie para o auto do Detran. Toque em cada linha que já copiou, para não se perder. No papel, a ordem pode ser outra.</p>
      {grupos.map(([titulo, linhas]) => {
        const cheias = linhas.filter((l): l is [string, string] => !!l[1]);
        return cheias.length === 0 ? null : (
          <section key={titulo} aria-label={titulo} className="mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D] px-4 py-3">
            <h2 className="text-sm font-semibold text-[#D4AF37]">{titulo}</h2>
            <div className="divide-y divide-white/10">
              {cheias.map(([rotulo, valor]) => {
                const k = titulo + rotulo, ja = copiados.includes(k);
                return (
                  <button key={k} type="button" aria-pressed={ja} onClick={() => setCopiados((c) => (ja ? c.filter((x) => x !== k) : [...c, k]))} className="flex w-full items-center gap-3 py-3 text-left">
                    <span className={`min-w-0 flex-1 ${ja ? "opacity-50" : ""}`}>
                      <span className="block text-sm text-[#94A3B8]">{rotulo}</span>
                      <span className={`block break-words text-white ${valor.length > 40 ? "text-lg leading-relaxed" : "text-2xl font-semibold tabular-nums"}`}>{valor}</span>
                    </span>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${ja ? "border-emerald-500 bg-emerald-500 text-[#0B1220]" : "border-white/20 text-transparent"}`}><Check className="h-5 w-5" /></span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      <section className="mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-4 text-[15px] leading-relaxed text-[#CBD5E1]">
        {f && <p><b className="font-semibold text-white">Medida administrativa:</b> {semRecolher(f.c) ? "retenção do veículo, sem recolher a CNH." : f.m || "esta infração não tem."}</p>}
        <p className={f ? "mt-2" : ""}><b className="font-semibold text-white">No fim:</b> assine e peça a assinatura do condutor. Se ele se recusar, o auto vale do mesmo jeito.</p>
      </section>

      <button type="button" onClick={outroAuto} className="mt-4 flex min-h-[3.5rem] w-full items-center justify-center gap-2 rounded-2xl border border-[#D4AF37]/50 px-4 py-2 text-base font-semibold text-[#D4AF37]"><CopyPlus className="h-5 w-5 shrink-0" /> Outra infração deste mesmo veículo</button>
      <Apagar apagar={apagar} rotulo="Já copiei. Apagar o rascunho" />
    </article>
  );
}

/* ------------------------------------------------------------------- partes */

const SN: [string, string][] = [["s", "Sim"], ["n", "Não"]];

function Escolha({ campo, rotulo, opcoes, valor, escolher }: { campo: string; rotulo: string; opcoes: [string, string][]; valor: string; escolher: (v: string) => void }) {
  return (
    <fieldset data-campo={campo}>
      <legend className="text-[15px] font-semibold text-white">{rotulo}</legend>
      <div className={opcoes.length === 2 ? "mt-2 grid grid-cols-2 gap-2" : "mt-2 flex flex-wrap gap-2"}>
        {opcoes.map(([v, t]) => <button key={v} type="button" aria-pressed={valor === v} onClick={() => escolher(v)} className={`min-h-[3rem] rounded-xl border px-4 text-base font-medium ${valor === v ? "border-[#D4AF37] bg-[#D4AF37]/15 text-white" : "border-white/15 bg-white/[0.03] text-[#E2E8F0]"}`}>{t}</button>)}
      </div>
    </fieldset>
  );
}

function Apagar({ apagar, rotulo }: { apagar: () => void; rotulo: string }) {
  const [certeza, setCerteza] = useState(false);
  return certeza ? (
    <div className="mt-3 rounded-2xl border border-red-500/40 p-4 text-center">
      <p className="text-[15px] text-white">Apagar? Não dá para recuperar.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setCerteza(false)} className="h-12 rounded-xl border border-white/15 font-medium text-[#E2E8F0]">Não</button>
        <button type="button" onClick={apagar} className="h-12 rounded-xl bg-red-600 font-semibold text-white">Sim, apagar</button>
      </div>
    </div>
  ) : <button type="button" onClick={() => setCerteza(true)} className="mt-3 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-medium text-red-300"><Trash2 className="h-5 w-5" /> {rotulo}</button>;
}

function Bloco({ n, titulo, children }: { n?: number; titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-4">
      <h2 className="flex items-center gap-3 text-lg font-semibold text-white">{n && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D4AF37] text-base font-bold text-[#0B1220]">{n}</span>}{titulo}</h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}
