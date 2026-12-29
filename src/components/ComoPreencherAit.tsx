"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import type { Infracao } from "@/lib/infracoesTransito";

/* =========================================================================
   COMO PREENCHER O AUTO (AIT), campo a campo.
   Campos e obrigatoriedade: Portaria Senatran 354/2022, anexos I e II (texto
   retificado). Regras de autuação: manual do Contran (MBFT), item 7, e CTB,
   art. 280. O convênio do batalhão é com o Detran-MA (órgão 110100).
   A portaria deixa cada órgão desenhar o seu modelo: a ORDEM dos campos no
   papel pode mudar, os campos não.
   Aberto a partir de uma ficha, já mostra o código e as observações dela.
   ========================================================================= */

type Quando = "sempre" | "condutor" | "aparelho" | "livre";
const SELO: Record<Quando, [string, string]> = {
  sempre: ["Obrigatório", "bg-red-500/15 text-red-300"],
  condutor: ["Se identificou o condutor", "bg-amber-500/15 text-amber-300"],
  aparelho: ["Só se usou aparelho", "bg-sky-500/15 text-sky-300"],
  livre: ["Não é obrigatório", "bg-white/10 text-[#CBD5E1]"],
};

/** No auto, "703-01" vira código 7030 e desdobramento 1. */
export const noAuto = (c: string): [string, string] => { const n = c.replace("-", ""); return [n.slice(0, 4), n.slice(4)]; };

export default function ComoPreencherAit({ f, voltar }: { f?: Infracao; voltar: () => void }) {
  const [cod, desd] = noAuto(f?.c || "703-01");
  const alcool = f?.c === "516-91";
  const recusa = f?.c === "757-91";
  const semRecolher = !!f && /^(516-9|757-9)/.test(f.c); // Resolução Contran 1.031/2026, art. 12
  return (
    <article>
      <button type="button" onClick={voltar} className="-ml-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]">
        <ArrowLeft className="h-5 w-5" /> {f ? "Voltar para a ficha" : "Voltar para a busca"}
      </button>
      <h1 className="text-2xl font-bold text-white">Como preencher o auto (AIT)</h1>
      <p className="mt-1 text-[15px] leading-relaxed text-[#94A3B8]">
        {f ? <>Para a infração <b className="font-semibold text-[#D4AF37]">{f.c}</b>: {f.e || f.r}</> : "Siga os passos na ordem. No papel, os campos podem estar em outra posição."}
      </p>

      <Bloco titulo="Antes de escrever">
        <Lista itens={[
          "Uma infração por auto. Viu duas diferentes, faça dois autos.",
          "Não pode ter rasura nem corretivo no auto de papel.",
          "Só autue o que você viu. A exceção é na operação: outro agente dela viu e avisou. Anote isso nas Observações.",
          "Se a infração depende de placa ou pintura na via, veja se ela está visível.",
        ]} />
      </Bloco>

      <Bloco n={1} titulo="Veículo">
        <Campo nome="Placa" q="sempre">Copie olhando para o veículo e confira letra por letra.</Campo>
        <Campo nome="Marca" q="sempre">Exemplo: Honda CG 160, Fiat Strada.</Campo>
        <Campo nome="Espécie" q="sempre">Está no documento do veículo: passageiro, carga, misto.</Campo>
        <Campo nome="País" q="livre">Só para veículo de fora do Brasil.</Campo>
      </Bloco>

      <Bloco n={2} titulo="Condutor">
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Não parou o veículo? Deixe esta parte em branco.</p>
        <Campo nome="Nome" q="condutor">Nome completo, como está no documento.</Campo>
        <Campo nome="Número da habilitação e UF" q="condutor">Só para quem é habilitado. Se não for, deixe em branco.</Campo>
        <Campo nome="CPF" q="livre">Se tiver, anote: ajuda a identificar.</Campo>
      </Bloco>

      <Bloco n={3} titulo="Local, data e hora">
        <Campo nome="Local" q="sempre">Nome da rua e número. Sem número, use um ponto de referência. Em rodovia, o km.</Campo>
        <Campo nome="Data e hora" q="sempre">{alcool ? "Vale a hora em que fez o teste ou viu os sinais. Se houve acidente, anote a hora dele nas Observações." : "O momento em que você viu a infração."}</Campo>
        <Campo nome="Município e UF" q="sempre">Presidente Dutra, MA, ou a cidade onde você está. Em rodovia, só a UF é obrigatória.</Campo>
      </Bloco>

      <Bloco n={4} titulo="Infração">
        <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-3">
          <p className="text-sm text-[#CBD5E1]">{f ? "Escreva assim:" : "Exemplo: a infração 703-01 fica assim:"}</p>
          <div className="mt-1 flex gap-8" data-codigo>
            <p className="text-sm text-[#94A3B8]">Código<span className="block text-3xl font-bold tabular-nums text-[#D4AF37]">{cod}</span></p>
            <p className="text-sm text-[#94A3B8]">Desdobramento<span className="block text-3xl font-bold tabular-nums text-[#D4AF37]">{desd}</span></p>
          </div>
        </div>
        <Campo nome="Código e desdobramento" q="sempre">São os quatro primeiros números e, separado, o último.</Campo>
        <Campo nome="Descrição" q="sempre">{f ? <>Pode escrever: <b className="font-semibold text-white">{f.e || f.r}</b></> : "Diga o que aconteceu, de forma clara. Não precisa copiar igual à tabela."}</Campo>
      </Bloco>

      <Bloco n={5} titulo="Aparelho de medir">
        <Campo nome="Marca, modelo e número do aparelho" q="aparelho">{alcool ? "Do bafômetro. Está na etiqueta dele. Anote também o número do teste." : recusa ? "Do bafômetro que você ofereceu. Escreva nas Observações." : "Exemplo: bafômetro."}</Campo>
        {!recusa && <Campo nome={alcool ? "Medição e valor considerado" : "Medição, limite e valor considerado"} q="aparelho">{alcool ? "A medição está no comprovante. O valor considerado é ela menos a tolerância: a Consulta rápida do bafômetro calcula. O limite não precisa. Junte o comprovante ao auto." : "Copie do comprovante do aparelho. O valor considerado é a medição menos a tolerância."}</Campo>}
        {alcool && <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Sem teste no aparelho, anote pelo menos dois sinais no auto ou no termo que vai junto com ele.</p>}
      </Bloco>

      <Bloco n={6} titulo="Observações">
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Conte em uma ou duas frases o que você viu. Algumas infrações exigem isso para valer.</p>
        {f && f.ob.length > 0
          ? <><p className="text-sm font-semibold text-[#CBD5E1]">Exemplos oficiais. Mude para o que aconteceu de verdade:</p><Exemplos itens={f.ob} /></>
          : <p className="text-sm text-[#94A3B8]">{f ? "O manual não traz exemplo para esta infração." : "Cada infração tem exemplos prontos na ficha dela."}</p>}
      </Bloco>

      <Bloco n={7} titulo="Medida administrativa">
        {f && <p className="text-[15px] font-medium leading-relaxed text-white">{f.m || "Esta infração não tem."}</p>}
        {semRecolher && <p className="text-[15px] leading-relaxed text-amber-300">Atenção: retenha o veículo, mas não recolha a CNH. Desde 2026 o agente não recolhe mais a habilitação nestas infrações.</p>}
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Se o modelo tiver o campo, marque o que você fez de verdade. Não deu para fazer? O auto continua valendo.</p>
      </Bloco>

      <Bloco n={8} titulo="Agente e assinaturas">
        <Campo nome="Código do órgão" q="sempre">Detran-MA é 110100. Normalmente já vem impresso, assim como o número do auto.</Campo>
        <Campo nome="Sua matrícula e assinatura" q="sempre">Sem elas o auto fica irregular.</Campo>
        <Campo nome="Assinatura do condutor" q="livre">Peça sempre que puder. Se a pessoa se recusar, o auto vale do mesmo jeito: anote a recusa nas Observações.</Campo>
      </Bloco>

      <Bloco titulo="Mais de uma infração na mesma abordagem">
        <Lista itens={[
          "Códigos que começam com os mesmos três números: um auto só. Conte tudo nas Observações. Exemplo: condutor e passageiro sem cinto.",
          "Uma infração que já faz parte da outra: um auto só. Exemplo: ultrapassou pelo acostamento, não autue também por andar no acostamento.",
          "Infrações independentes: um auto para cada. Exemplo: sem cinto e mexendo no celular.",
          "Veículo estacionado não leva auto de “conduzir” ou “dirigir”, se você não viu ele andando.",
        ]} />
      </Bloco>

      <p className="mt-4 text-sm leading-relaxed text-[#94A3B8]">
        Campos conforme a Portaria Senatran 354/2022, o manual do Contran e o art. 280 do CTB. Em excesso de peso e produto perigoso, preencha também o embarcador e o transportador.
      </p>
    </article>
  );
}

function Bloco({ n, titulo, children }: { n?: number; titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-4">
      <h2 className="flex items-center gap-3 text-lg font-semibold text-white">
        {n && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D4AF37] text-base font-bold text-[#0B1220]">{n}</span>}{titulo}
      </h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

function Campo({ nome, q, children }: { nome: string; q: Quando; children: React.ReactNode }) {
  const [texto, cor] = SELO[q];
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="text-[15px] font-semibold text-white">{nome}</span><span className={`rounded-md px-2 py-0.5 text-xs font-medium ${cor}`}>{texto}</span></p>
      <p className="mt-1 text-[15px] leading-relaxed text-[#CBD5E1]">{children}</p>
    </div>
  );
}

const Lista = ({ itens }: { itens: string[] }) => (
  <ul className="space-y-2.5 text-[15px] leading-relaxed text-[#E2E8F0]">
    {itens.map((t) => <li key={t} className="flex gap-2.5"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" /><span>{t}</span></li>)}
  </ul>
);

/** Exemplos de observação do manual, cada um com o seu botão de copiar. */
export function Exemplos({ itens }: { itens: string[] }) {
  return <ul className="space-y-2">{itens.map((t, i) => <Exemplo key={i} texto={t.replace(/^\d{1,2}\.\s+/, "")} />)}</ul>;
}

function Exemplo({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(relogio.current), []);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); } catch {
      const t = document.createElement("textarea"); t.value = texto; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); const foi = document.execCommand("copy"); t.remove();
      if (!foi) return;
    }
    setOk(true); clearTimeout(relogio.current); relogio.current = setTimeout(() => setOk(false), 2000);
  };
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="break-words text-[15px] leading-relaxed text-[#E2E8F0]">{texto}</p>
      <button type="button" onClick={copiar} className={`mt-1 inline-flex h-11 items-center gap-2 rounded-lg text-[15px] font-medium ${ok ? "text-emerald-300" : "text-[#D4AF37]"}`}>
        {ok ? <><Check className="h-5 w-5" /> Copiado</> : <><Copy className="h-5 w-5" /> Copiar</>}
      </button>
    </li>
  );
}
