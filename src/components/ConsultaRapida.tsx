"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, FilePen, RotateCcw } from "lucide-react";
import { Exemplos } from "@/components/ComoPreencherAit";
import { escrever, lerMedicao, resultado, valorConsiderado } from "@/lib/etilometro";
import type { Infracao } from "@/lib/infracoesTransito";
import type { Rascunho } from "@/lib/rascunhoAit";

/* =========================================================================
   CONSULTA RÁPIDA PARA A ABORDAGEM (dentro de Infrações de Trânsito).
   Bafômetro:    Resolução Contran 1.031/2026.
   CNH:          CTB, arts. 143 e 144; Resoluções 1.020/2025 (ciclomotor),
                 996/2023 (bicicleta elétrica e autopropelido), 1.022/2026
                 (quadriciclo).
   Equipamentos: Resolução 993/2023, Anexo I, tabelas 1 e 4 e notas;
                 capacete na Resolução 940/2022.
   ========================================================================= */

export type Consulta = "bafometro" | "cnh" | "equipamentos";
export const CONSULTAS: [Consulta, string][] = [["bafometro", "Bafômetro"], ["cnh", "Categoria da CNH"], ["equipamentos", "Equipamentos"]];
export const ehConsulta = (v: string | null): v is Consulta => CONSULTAS.some(([c]) => c === v);

export type Abordagem = { medicao: string; sinais: string[] };
export const ABORDAGEM_VAZIA: Abordagem = { medicao: "", sinais: [] };

type Rascunhar = (c: string, m: Partial<Rascunho>) => void;
type Fichas = { porCodigo: Map<string, Infracao>; abrir: (c: string) => void };

export default function ConsultaRapida({ qual, voltar, abordagem, mudar, rascunhar, ...fichas }: Fichas & {
  qual: Consulta; voltar: () => void; abordagem: Abordagem; mudar: (a: Abordagem) => void; rascunhar: Rascunhar;
}) {
  return (
    <article>
      <button type="button" onClick={voltar} className="-ml-2 inline-flex h-12 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]">
        <ArrowLeft className="h-5 w-5" /> Voltar para a busca
      </button>
      {qual === "bafometro" ? <Bafometro a={abordagem} mudar={mudar} rascunhar={rascunhar} {...fichas} /> : qual === "cnh" ? <Cnh {...fichas} /> : <Equipamentos {...fichas} />}
    </article>
  );
}

/* ---------------------------------------------------------------- bafômetro */

// Anexo II da resolução. Onde ela pergunta "sabe onde está", o sinal é não saber.
const SINAIS: [string, string[]][] = [
  ["Aparência", ["sonolência", "olhos vermelhos", "vômito", "soluços", "desordem nas vestes", "odor de álcool no hálito"]],
  ["Atitude", ["agressividade", "arrogância", "exaltação", "ironia", "falante", "dispersão"]],
  ["Orientação e memória", ["não sabe onde está", "não sabe a data e a hora", "não sabe o próprio endereço", "não lembra dos atos cometidos"]],
  ["Movimento e fala", ["dificuldade no equilíbrio", "fala alterada"]],
];
const TOM = {
  nada: ["border-emerald-500/40 bg-emerald-500/10", "text-emerald-300", "Não é infração"],
  multa: ["border-amber-500/40 bg-amber-500/10", "text-amber-300", "Multa"],
  crime: ["border-red-500/40 bg-red-500/10", "text-red-300", "Multa e crime"],
} as const;

function Bafometro({ a, mudar, rascunhar, ...fichas }: Fichas & { a: Abordagem; mudar: (a: Abordagem) => void; rascunhar: Rascunhar }) {
  const c = lerMedicao(a.medicao);
  const r = c === null ? null : resultado(c);
  const doisSinais = a.sinais.length >= 2;
  const marcar = (s: string) => mudar({ ...a, sinais: a.sinais.includes(s) ? a.sinais.filter((x) => x !== s) : [...a.sinais, s] });
  // na ordem do anexo, não na ordem em que tocou
  const vistos = SINAIS.flatMap(([, l]) => l).filter((s) => a.sinais.includes(s));
  const autuar = (r !== null && r !== "nada") || doisSinais;
  const relato = `Condutor apresentou os seguintes sinais de alteração da capacidade psicomotora: ${vistos.join(", ")}.`;
  const crime = r === "crime" || doisSinais;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Bafômetro</h1>
        {(a.medicao || a.sinais.length > 0) && (
          <button type="button" onClick={() => mudar(ABORDAGEM_VAZIA)} className="inline-flex h-11 items-center gap-2 rounded-xl px-2 text-[15px] font-medium text-[#D4AF37]"><RotateCcw className="h-5 w-5" /> Limpar</button>
        )}
      </div>

      <Bloco titulo="Fez o teste">
        <label className="block">
          <span className="text-[15px] text-[#CBD5E1]">Número que apareceu no aparelho</span>
          <input value={a.medicao} onChange={(e) => mudar({ ...a, medicao: e.target.value.replace(/[^\d.,]/g, "").slice(0, 4) })} type="text" inputMode="decimal" autoComplete="off" placeholder="0,00"
            className="mt-2 h-16 w-full rounded-2xl border border-[#D4AF37]/40 bg-[#0B1220] px-4 text-center text-3xl font-bold tabular-nums text-white outline-none placeholder:text-[#64748B] focus:border-[#D4AF37]" />
        </label>
        {a.medicao && c === null && <p className="text-[15px] text-[#94A3B8]">Escreva com as duas casas, como no aparelho. Exemplo: 0,34</p>}
        <div aria-live="polite">
          {r && c !== null && (
            <div data-resultado={r} className={`rounded-xl border p-4 ${TOM[r][0]}`}>
              <p className={`text-2xl font-bold ${TOM[r][1]}`}>{TOM[r][2]}</p>
              {r === "nada"
                ? <p className="mt-1 text-[15px] leading-relaxed text-[#E2E8F0]">Só é infração a partir de 0,05. Se ele tem dois sinais ou mais, veja a parte dos sinais, abaixo.</p>
                : <>
                    <p className="mt-1 text-[15px] leading-relaxed text-[#E2E8F0]">{r === "multa" ? "De 0,05 a 0,33 é só multa. Mas, se ele também tem dois sinais ou mais, há crime." : "De 0,34 para cima é multa e também crime (art. 306)."}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm text-[#CBD5E1]">
                      <div><dt>Medição</dt><dd className="text-2xl font-bold tabular-nums text-white">{escrever(c)}</dd></div>
                      <div><dt>Valor considerado</dt><dd data-vc className="text-2xl font-bold tabular-nums text-white">{escrever(valorConsiderado(c))}</dd></div>
                    </dl>
                  </>}
            </div>
          )}
        </div>
        {r && r !== "nada" && <Codigo c="516-91" {...fichas} />}
      </Bloco>

      <Bloco titulo="Sinais que você viu">
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Use quando ele recusou o teste, quando não tem aparelho ou para reforçar a prova. São precisos pelo menos dois, que mostrem, juntos, que ele não está bem para dirigir.</p>
        {SINAIS.map(([grupo, itens]) => (
          <fieldset key={grupo}>
            <legend className="text-sm font-semibold text-[#94A3B8]">{grupo}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {itens.map((s) => {
                const sim = a.sinais.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={sim} onClick={() => marcar(s)} className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl border px-3 py-2 text-left text-[15px] ${sim ? "border-[#D4AF37] bg-[#D4AF37]/15 font-semibold text-white" : "border-white/10 bg-white/[0.03] text-[#E2E8F0]"}`}>
                    {sim && <Check className="h-4 w-4 shrink-0 text-[#D4AF37]" />}<span className="first-letter:uppercase">{s}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div data-sinais={vistos.length} aria-live="polite" className={`rounded-xl border p-4 ${doisSinais ? TOM.crime[0] : "border-white/10 bg-white/[0.03]"}`}>
          <p className={`text-lg font-bold ${doisSinais ? TOM.crime[1] : "text-white"}`}>{vistos.length === 0 ? "Nenhum sinal marcado" : vistos.length === 1 ? "1 sinal" : `${vistos.length} sinais: multa e crime`}</p>
          <p className="mt-1 text-[15px] leading-relaxed text-[#E2E8F0]">
            {doisSinais ? "Autue na 516-91, mesmo sem o teste. Escreva os sinais no auto ou no termo que vai junto com ele." : r === "nada" ? "Teste abaixo de 0,05 e menos de dois sinais: não autue." : r ? "O teste já basta para a multa." : "Com menos de dois sinais, só há autuação se ele recusou o teste: use a 757-91."}
          </p>
        </div>
        {(doisSinais || !r) && <Codigo c={doisSinais ? "516-91" : "757-91"} {...fichas} />}
        {doisSinais && <Exemplos itens={[relato]} />}
      </Bloco>

      {autuar && (
        <Bloco titulo="O que fazer agora">
          <Lista itens={[
            ...(crime ? ["Leve o condutor à delegacia, com as testemunhas, se houver, e as provas: comprovante do teste, termo, fotos e vídeos."] : []),
            "Não recolha a CNH. Pela regra de 2026, o agente não recolhe mais a habilitação nestas infrações.",
            "O veículo só sai com outro condutor habilitado, que também passa pela fiscalização. Se ninguém aparecer, vai para o depósito, com recibo.",
            "Avise quem receber o veículo: se devolver a quem foi autuado, essa pessoa também responde.",
            ...(r && r !== "nada" ? ["No auto: marca, modelo e número de série do aparelho, número do teste, medição e valor considerado. O limite não precisa.", "Junte o comprovante do aparelho ao auto."] : []),
          ]} />
          <button type="button" onClick={() => rascunhar("516-91", { aparelho: r && r !== "nada" ? "s" : "n", medicao: r && r !== "nada" ? a.medicao : "", obs: doisSinais ? relato : "" })}
            className="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-base font-semibold text-[#0B1220]"><FilePen className="h-5 w-5" /> Fazer o rascunho do auto</button>
        </Bloco>
      )}

      <Mais titulo="Suspeita de outra droga">
        <p className="text-[15px] leading-relaxed text-[#E2E8F0]">O bafômetro só mede álcool. Para outra droga, vale o aparelho próprio ou pelo menos dois sinais. Teste positivo ou dois sinais: multa e crime. Recusou e tem menos de dois sinais: só a multa da recusa.</p>
        <Codigo c="516-92" {...fichas} /><Codigo c="757-92" {...fichas} />
      </Mais>
      <Mais titulo="Dúvidas comuns">
        <Lista itens={[
          "O teste rápido, de aproximação, serve só para triagem. Não dá para autuar com ele.",
          "O condutor não escolhe o tipo de teste. Recusar o que você ofereceu já é recusa.",
          "Só repita o teste se o primeiro não deu resultado válido.",
          "É um código ou o outro: 516-91 ou 757-91, nunca os dois pela mesma abordagem.",
          "Devolveram o veículo ao condutor e ele foi pego de novo: fiscalize outra vez. Se confirmar, o veículo vai direto para o depósito.",
        ]} />
      </Mais>
      <Fonte>Resolução Contran 1.031/2026 e art. 306 do CTB.</Fonte>
    </>
  );
}

/* ---------------------------------------------------------------------- CNH */

const VEICULOS: [string, string, string[]][] = [
  ["Moto, motoneta e triciclo", "Duas ou três rodas", ["A"]],
  ["Ciclomotor (cinquentinha)", "Até 50 cilindradas, ou elétrico até 4 kW, e até 50 km/h", ["ACC", "A"]],
  ["Quadriciclo", "Quem só tem A não pode", ["B"]],
  ["Carro, caminhonete e utilitário", "Até 3.500 kg de peso bruto total e até 8 lugares, fora o motorista", ["B"]],
  ["Carro elétrico ou híbrido mais pesado", "Até 4.250 kg, se a tração for principalmente elétrica", ["B"]],
  ["Motor-casa", "Até 6.000 kg", ["B"]],
  ["Caminhão", "Carga, acima de 3.500 kg", ["C"]],
  ["Van, micro-ônibus e ônibus", "Mais de 8 lugares, fora o motorista", ["D"]],
  ["Carreta e reboque pesado", "Reboque de 6.000 kg ou mais, ou com mais de 8 lugares", ["E"]],
  ["Reboque leve", "Menos de 6.000 kg: vale a categoria de quem puxa", ["B", "C", "D"]],
  ["Trator de roda e máquina agrícola", "Na via pública", ["B", "C", "D", "E"]],
  ["Trator de esteira e máquina de obra", "Na via pública", ["C", "D", "E"]],
];
const SEM_CNH: [string, string][] = [
  ["Bicicleta elétrica", "O motor só ajuda quando pedala, não tem acelerador, vai até 32 km/h e tem até 1.000 W."],
  ["Patinete, monociclo e outros autopropelidos", "Até 32 km/h, 1.000 W, 70 cm de largura e 130 cm entre as rodas. O monociclo que se equilibra sozinho pode ter até 4.000 W."],
];

function Cnh(fichas: Fichas) {
  return (
    <>
      <h1 className="text-2xl font-bold text-white">Categoria da CNH</h1>
      <p className="mt-1 text-[15px] leading-relaxed text-[#94A3B8]">Ache o veículo e veja a categoria mínima. Quem tem C também dirige o que é B. Quem tem D dirige B e C. Quem tem E dirige B, C e D. A categoria A é separada.</p>
      <ul aria-label="Veículos e categorias" className="mt-3 divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#0F1B2D] px-4">
        {VEICULOS.map(([nome, detalhe, cats]) => (
          <li key={nome} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1"><span className="block text-base font-semibold leading-snug text-white">{nome}</span><span className="mt-0.5 block text-sm leading-snug text-[#94A3B8]">{detalhe}</span></span>
            <span className="flex max-w-[6.5rem] shrink-0 flex-wrap justify-end gap-1.5">{cats.map((x) => <b key={x} className="flex h-10 min-w-[2.5rem] items-center justify-center rounded-lg bg-[#D4AF37]/15 px-2 text-lg font-bold text-[#D4AF37]">{x}</b>)}</span>
          </li>
        ))}
      </ul>
      <Bloco titulo="Não precisa de CNH nem de placa">
        {SEM_CNH.map(([nome, detalhe]) => <div key={nome}><p className="text-base font-semibold text-white">{nome}</p><p className="mt-0.5 text-[15px] leading-relaxed text-[#CBD5E1]">{detalhe}</p></div>)}
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]"><b className="font-semibold text-white">Passou desses limites?</b> Já é ciclomotor ou moto: precisa de placa e habilitação.</p>
      </Bloco>
      <Bloco titulo="Qual código usar">
        <Situacao t="Não tem habilitação, ou tem só ACC e está de moto" cs={["501-00"]} {...fichas} />
        <Situacao t="Tem CNH, mas de outra categoria" cs={["503-71"]} {...fichas} />
        <Situacao t="Tem permissão (PPD), mas de outra categoria" cs={["503-72"]} {...fichas} />
        <Situacao t="CNH vencida há mais de 30 dias" cs={["504-50"]} {...fichas} />
        <Situacao t="CNH cassada ou suspensa" cs={["502-91", "502-92"]} {...fichas} />
        <Situacao t="Transporte escolar, coletivo, de emergência, produto perigoso, motofrete ou mototáxi sem o curso" cs={["774-91"]} {...fichas} />
        <Situacao t="O dono entregou o veículo a quem não tem habilitação" cs={["506-10"]} {...fichas} />
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]"><b className="font-semibold text-white">Esqueceu a CNH?</b> Vale a do celular. Se você consegue consultar no sistema que a pessoa é habilitada, ela não precisa estar com o documento.</p>
      </Bloco>
      <Fonte>CTB, arts. 143, 144 e 159, e Resoluções Contran 996/2023, 1.020/2025 e 1.022/2026.</Fonte>
    </>
  );
}

/* ------------------------------------------------------------- equipamentos */

type Grupo = [string, (string | [string, string])[]];
const MOTO: Grupo[] = [
  ["Luzes", ["Farol dianteiro", "Lanterna traseira", "Luz de freio", "Setas dianteiras e traseiras", "Luz da placa", ["Refletor traseiro", "Opcional em moto feita antes de 1990"]]],
  ["Visão e aviso", ["Retrovisores", "Buzina", "Velocímetro"]],
  ["Motor e rodas", ["Escapamento com silenciador", ["Protetor do escapamento", "Contra queimadura. Desde 2009, também com redutor de calor"], "Pneus em boas condições"]],
];
const CARRO: Grupo[] = [
  ["Luzes", ["Farol dianteiro e lanternas dianteiras", "Lanternas traseiras", "Luz de freio", "Setas dianteiras e traseiras", ["Seta lateral", "Depende do ano do carro. Na dúvida, não autue só por ela"], "Pisca-alerta", "Luz da placa", ["Luz de ré e refletor traseiro", "Opcionais em carro feito antes de 1990"], ["Terceira luz de freio", "Feitos a partir de 2021"], ["Luz de rodagem diurna", "Projetos novos a partir de 2021 e todos a partir de 2024"]]],
  ["Segurança", ["Cinto para todos os ocupantes", ["Encosto de cabeça", "Feitos a partir de 1999. No banco do meio, só a partir de 30/01/2020"], ["Fixação para cadeirinha (Isofix)", "Automóvel, camioneta e utilitário feitos a partir de 30/01/2020"], "Para-choques dianteiro e traseiro", "Trava do capô", "Freio de serviço e freio de mão"]],
  ["Visão e aviso", ["Retrovisor interno", ["Retrovisores externos", "Obrigatórios desde 1999"], ["Limpador e lavador de para-brisa", "Lavador: só para os feitos a partir de 1974"], "Para-sol do motorista", "Buzina", "Velocímetro"]],
  ["Rodas e ferramentas", ["Pneus em boas condições", ["Estepe, macaco e chave de roda", "Dispensados com pneu que roda vazio ou enchimento automático, e em modelos que já saem de fábrica com outra solução"], "Triângulo", ["Ferramenta para tirar a calota", "Se precisar dela"], "Escapamento com silenciador"]],
];

function Equipamentos(fichas: Fichas) {
  const [moto, setMoto] = useState(true);
  return (
    <>
      <h1 className="text-2xl font-bold text-white">Equipamentos obrigatórios</h1>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {([["Moto", true], ["Carro", false]] as const).map(([r, v]) => (
          <button key={r} type="button" aria-pressed={moto === v} onClick={() => setMoto(v)} className={`h-14 rounded-2xl border text-lg font-semibold ${moto === v ? "border-[#D4AF37] bg-[#D4AF37] text-[#0B1220]" : "border-white/10 bg-[#0F1B2D] text-[#E2E8F0]"}`}>{r}</button>
        ))}
      </div>
      <p className="mt-3 text-[15px] leading-relaxed text-[#94A3B8]">{moto ? "Moto, motoneta e ciclomotor." : "Automóvel, caminhonete, camioneta e utilitário de até 3.500 kg."}</p>
      <section aria-label="Lista de equipamentos">
        {(moto ? MOTO : CARRO).map(([titulo, itens]) => (
          <Bloco key={titulo} titulo={titulo}>
            <ul className="space-y-3">
              {itens.map((i) => {
                const [nome, nota] = typeof i === "string" ? [i, ""] : i;
                return <li key={nome} className="flex gap-3"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" /><span><span className="block text-base text-white">{nome}</span>{nota && <span className="block text-sm leading-snug text-[#94A3B8]">{nota}</span>}</span></li>;
              })}
            </ul>
          </Bloco>
        ))}
      </section>
      {moto ? (
        <>
          <Bloco titulo="Capacete">
            <Situacao t="Condutor sem capacete, ou com capacete de bicicleta, de obra ou coquinho" cs={["703-01"]} {...fichas} />
            <Situacao t="Passageiro sem capacete" cs={["704-81"]} {...fichas} />
            <Situacao t="Capacete na cabeça, mas sem prender a cinta, ou de tamanho errado" cs={["520-70"]} {...fichas} />
            <Situacao t="Sem viseira e sem óculos de proteção: condutor e passageiro" cs={["768-41", "771-41"]} {...fichas} />
            <Situacao t="Capacete danificado, sem refletivo ou sem selo do Inmetro. O refletivo e o selo só valem para os feitos a partir de 01/08/2007" cs={["664-50"]} {...fichas} />
            <p className="text-[15px] leading-relaxed text-[#CBD5E1]">À noite, a viseira tem que ser transparente. Película na viseira é proibida. Óculos de sol ou de grau não substituem os de proteção.</p>
          </Bloco>
          <Bloco titulo="Não é obrigatório em moto comum">
            <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Antena corta-pipa e protetor de motor (mata-cachorro). O CTB exige os dois na moto usada para entrega (motofrete).</p>
          </Bloco>
        </>
      ) : (
        <Bloco titulo="Não é obrigatório">
          <p className="text-[15px] leading-relaxed text-[#CBD5E1]">Extintor de incêndio. No carro de passeio é opcional: nem vazio ou vencido dá multa.</p>
        </Bloco>
      )}
      <Bloco titulo="Qual código usar">
        <Situacao t="Falta o equipamento" cs={["663-71"]} {...fichas} />
        <Situacao t="Tem, mas não funciona" cs={["663-72"]} {...fichas} />
        <Situacao t="Tem, mas fora do padrão" cs={["664-50"]} {...fichas} />
        <Situacao t="Lâmpada queimada ou defeito na luz" cs={["676-90"]} {...fichas} />
        <Situacao t="Pneu careca: menos de 1,6 mm ou no limite do indicador" cs={["672-61"]} {...fichas} />
        <Situacao t="Escapamento aberto, ou silenciador com defeito" cs={["665-31", "665-32"]} {...fichas} />
        <p className="text-[15px] leading-relaxed text-[#CBD5E1]"><b className="font-semibold text-white">Faltam vários?</b> Um auto só, com todos escritos nas Observações.</p>
      </Bloco>
      <Fonte>Resolução Contran 993/2023, Anexo I{moto ? ", Resolução 940/2022 (capacete) e art. 139-A do CTB" : ""}.</Fonte>
    </>
  );
}

/* ------------------------------------------------------------------- partes */

function Codigo({ c, porCodigo, abrir }: Fichas & { c: string }) {
  const f = porCodigo.get(c);
  if (!f) return null;
  return (
    <button type="button" onClick={() => abrir(c)} className="flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left">
      <span className="shrink-0 font-bold tabular-nums text-[#D4AF37]">{c}</span>
      <span className="min-w-0 flex-1 text-[15px] leading-snug text-[#E2E8F0]">{f.e || f.r}</span>
      <ChevronRight className="h-5 w-5 shrink-0 text-[#64748B]" />
    </button>
  );
}

function Situacao({ t, cs, porCodigo, abrir }: Fichas & { t: string; cs: string[] }) {
  return (
    <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 text-[15px] leading-snug text-[#E2E8F0]">{t}</p>
      <div className="flex shrink-0 flex-col gap-2">
        {cs.filter((c) => porCodigo.has(c)).map((c) => <button key={c} type="button" onClick={() => abrir(c)} aria-label={`Abrir a infração ${c}`} className="flex h-11 items-center gap-1 rounded-xl bg-[#D4AF37]/15 pl-3 pr-1.5 font-bold tabular-nums text-[#D4AF37]">{c}<ChevronRight className="h-5 w-5" /></button>)}
      </div>
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section className="mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D] p-4"><h2 className="text-lg font-semibold text-white">{titulo}</h2><div className="mt-3 space-y-4">{children}</div></section>;
}

function Mais({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <details className="group mt-3 rounded-2xl border border-white/10 bg-[#0F1B2D]">
      <summary className="flex min-h-[3.25rem] cursor-pointer list-none items-center gap-2.5 px-4 text-base font-semibold text-sky-300 [&::-webkit-details-marker]:hidden"><span className="flex-1">{titulo}</span><ChevronDown className="h-5 w-5 text-[#94A3B8] transition group-open:rotate-180" /></summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}

const Lista = ({ itens }: { itens: string[] }) => (
  <ul className="space-y-2.5 text-[15px] leading-relaxed text-[#E2E8F0]">
    {itens.map((t) => <li key={t} className="flex gap-2.5"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" /><span>{t}</span></li>)}
  </ul>
);

const Fonte = ({ children }: { children: React.ReactNode }) => <p className="mt-4 text-sm leading-relaxed text-[#94A3B8]">Fonte: {children} Serve para consulta: na dúvida, vale o texto oficial.</p>;
