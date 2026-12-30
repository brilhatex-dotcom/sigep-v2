"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AvisoData1969 } from "@/components/AvisoData1969";
import { Save, Send, Users, AlertTriangle, ChevronDown } from "lucide-react";
import {
  usaQuadrinhoOutros, ehModeloAquisicao, ehModeloTransferencia, registroDeOrigem,
  ehModeloMovimentacao, infoMovimentacao,
} from "@/lib/requerimentos";
import {
  CAMPOS_ARMA_TRANSFERENCIA, CAMPOS_ALIENANTE, CAMPOS_MOVIMENTACAO, CAMPOS_ADQUIRENTE_CONTATO, obrigatoriosDoModelo, padraoTransferencia,
} from "@/lib/requerimentoArma";
import { BuscaMilitarMultiplo, nomeBusca, type Militar } from "@/components/docs/Comum";
import {
  GradeCampos, BuscaAlienante, EtiquetaParte, CAMPOS_TRANSF_ALIENANTE, CAMPOS_TRANSF_ADQUIRENTE_CONTATO, camposArmaTransferencia,
} from "@/components/CamposTransferencia";
import { avisar } from "@/components/Avisos";
import { compararAntiguidade } from "@/lib/antiguidade";

// quadro "2. PRODUTO CONTROLADO A SER ADQUIRIDO" das folhas de PCE
const CAMPOS_PCE: { key: string; label: string; dica: string }[] = [
  { key: "produto", label: "Produto", dica: "Produto (ex: PISTOLA)" },
  { key: "marca", label: "Marca", dica: "Marca (ex: TAURUS)" },
  { key: "modeloArma", label: "Modelo", dica: "Modelo (ex: G3C)" },
  { key: "calibre", label: "Calibre", dica: "Calibre (ex: 9MM)" },
  { key: "quantidade", label: "Qtd.", dica: "Qtd. (ex: 01)" },
];

/* Requerimento em lote: o P/1 digita UMA vez o que é igual para todo mundo e
   escolhe os militares no buscador — o sistema abre um requerimento por
   militar, cada um com os dados da própria ficha. Mesma dinâmica da viagem em
   grupo das diárias. */

export default function RequerimentoLoteForm({
  modalidade,
  modelo,
  inicial,
}: {
  modalidade: string;
  modelo: string;
  inicial: { amparoLegal: string; infoAdicional: string; modalidadeOutros: string };
}) {
  const router = useRouter();
  const ehTransferencia = ehModeloTransferencia(modelo);
  const ehMovimentacao = ehModeloMovimentacao(modelo);
  /* O que muda de militar para militar (e por isso vai em `porMilitar`):
     na compra, a arma pedida; na transferência, a arma registrada E o
     alienante — cada um compra de quem quiser. O adquirente (RG, CEP,
     endereço...) sai da ficha de cada um no servidor. Na transferência
     para outra unidade, o destino. */
  /* + o RG do adquirente ("Identidade:" da folha de arma), que vem da ficha
     e pode ser corrigido por militar. */
  const camposPorMilitar: readonly string[] = ehTransferencia
    ? [...CAMPOS_ARMA_TRANSFERENCIA, ...CAMPOS_ALIENANTE, "rg"]
    : ehMovimentacao ? CAMPOS_MOVIMENTACAO : [...CAMPOS_PCE.map((c) => c.key), "rg"];
  const [militares, setMilitares] = useState<Militar[]>([]);
  // quem está com a data de ingresso em 1969 (lido uma vez, ao escolher o primeiro)
  const [em1969, setEm1969] = useState<string[] | null>(null);
  const temEscolhido = militares.length > 0;
  useEffect(() => {
    if (!temEscolhido || em1969) return;
    fetch("/api/efetivo/inclusao").then((r) => (r.ok ? r.json() : null))
      .then((d) => setEm1969(((d?.itens || []) as { id: string; motivo: string }[]).filter((i) => i.motivo === "ano_1969").map((i) => i.id)))
      .catch(() => {});
  }, [temEscolhido, em1969]);
  const errados = militares.filter((m) => em1969?.includes(m.id));
  const [f, setF] = useState<Record<string, string>>(() => ({
    amparoLegal: inicial.amparoLegal || "",
    infoAdicional: inicial.infoAdicional || "",
    modalidadeOutros: inicial.modalidadeOutros || "",
    p2Conceito: "",
    p2UltimaPromocao: "",
    p2BgNumero: "",
    p2BgData: "",
    p2Complementares: "",
    produto: "",
    marca: "",
    modeloArma: "",
    calibre: "",
    quantidade: "",
    destino: "",
    // transferência: todos os campos da arma e do alienante, já com o padrão
    ...(ehTransferencia
      ? {
          ...Object.fromEntries([...CAMPOS_ARMA_TRANSFERENCIA, ...CAMPOS_ALIENANTE].map((k) => [k, ""])),
          ...padraoTransferencia(),
        }
      : {}),
  }));
  // página 2 do modelo de cursos: um valor por militar (conceito e última
  // promoção não são iguais entre pessoas)
  const [porMilitar, setPorMilitar] = useState<Record<string, Record<string, string>>>({});
  // transferência: cartões de militar abertos (o resto dos dados de cada um)
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const ehCursos = modelo === "cursos";
  // aquisição de arma (compra ou transferência): folha própria, sem amparo
  // legal nem informações adicionais — o que varia é a arma de cada um
  const ehAquisicao = ehModeloAquisicao(modelo);
  const obrigatorios = obrigatoriosDoModelo(modelo);
  // o que falta de um militar, entre os campos que são de cada um
  const faltaDe = (id: string): string[] => {
    const linha = porMilitar[id] || {};
    return Object.entries(obrigatorios)
      .filter(([k]) => camposPorMilitar.includes(k) && !(linha[k] ?? "").trim())
      .map(([, rotulo]) => rotulo);
  };
  const ehOutros = !ehAquisicao && usaQuadrinhoOutros(modalidade);

  function set(k: string, v: string) {
    setF((o) => ({ ...o, [k]: v }));
  }

  function setLinha(id: string, k: string, v: string) {
    setPorMilitar((o) => ({ ...o, [id]: { ...(o[id] || {}), [k]: v } }));
  }

  // vários campos de um militar (o alienante puxado da ficha)
  function setVariosLinha(id: string, novos: Record<string, string>) {
    setPorMilitar((o) => ({ ...o, [id]: { ...(o[id] || {}), ...novos } }));
  }

  /* A linha "igual para todos" é atalho, não um valor à parte: escreve de uma
     vez na tabela para o P/1 só ajustar quem foge do padrão. */
  function aplicarATodos(k: string, v: string) {
    aplicarVariosATodos({ [k]: v });
  }

  function aplicarVariosATodos(novos: Record<string, string>) {
    setF((o) => ({ ...o, ...novos }));
    setPorMilitar((o) => {
      const novo = { ...o };
      for (const m of militares) novo[m.id] = { ...(novo[m.id] || {}), ...novos };
      return novo;
    });
  }

  function adicionar(m: Militar) {
    // a lista dos escolhidos fica sempre em ordem de hierarquia
    setMilitares((l) => (l.some((x) => x.id === m.id) ? l : [...l, m].sort(compararAntiguidade)));
    // quem entra depois já nasce com o que foi marcado como igual para todos
    setPorMilitar((o) => ({
      ...o,
      [m.id]: {
        p2Conceito: f.p2Conceito,
        p2UltimaPromocao: f.p2UltimaPromocao,
        p2BgNumero: f.p2BgNumero,
        p2BgData: f.p2BgData,
        ...Object.fromEntries(camposPorMilitar.map((k) => [k, f[k] ?? ""])),
        ...(o[m.id] || {}),
      },
    }));
    /* Arma (compra ou transferência): o RG do adquirente ("Identidade:") e,
       na transferência, o endereço vêm da ficha, mas abrem para o P/1
       conferir e corrigir (mudou de casa, telefone novo). */
    if (ehModeloAquisicao(modelo)) {
      fetch(`/api/requerimentos/lote?contato=${encodeURIComponent(m.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setPorMilitar((o) => {
            const atual = o[m.id] || {};
            const novos: Record<string, string> = {};
            const chaves = ehTransferencia ? [...CAMPOS_ADQUIRENTE_CONTATO, "rg"] : ["rg"];
            for (const k of chaves) if (!(atual[k] ?? "").trim() && d[k]) novos[k] = String(d[k]);
            return { ...o, [m.id]: { ...atual, ...novos } };
          });
        })
        .catch(() => { /* sem a ficha, os campos ficam vazios e o servidor usa a ficha */ });
    }
  }

  async function criar(acao: "rascunho" | "enviar") {
    setErro("");
    if (!militares.length) { setErro("Escolha ao menos um militar no buscador."); return; }
    setSalvando(true);
    try {
      const res = await fetch("/api/requerimentos/lote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modalidade,
          idsPmma: militares.map((m) => m.id),
          acao,
          dados: f,
          porMilitar,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(d.error || "Não foi possível criar.");
        // transferência: abre o cartão de quem está incompleto e leva até lá
        if (ehTransferencia) {
          const incompletos = militares.filter((m) => faltaDe(m.id).length > 0);
          if (incompletos.length) {
            setAbertos((o) => ({ ...o, ...Object.fromEntries(incompletos.map((m) => [m.id, true])) }));
            setTimeout(() => document.getElementById("cada-militar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
          }
        }
        return;
      }

      const partes = [
        `${d.total} requerimento(s) criado(s) como ${d.status === "enviado" ? "ENVIADO ao P/1" : "RASCUNHO"}.`,
      ];
      if (d.semFicha) partes.push(`${d.semFicha} militar(es) sem ficha de efetivo foram pulados.`);
      partes.push("O documento de cada um sai pelo botão de gerar, na tela do requerimento.");
      avisar(partes.join("\n"));

      router.push("/requerimentos");
      router.refresh();
    } catch {
      setErro("Erro de conexão ao criar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* militares do lote */}
      <section className="ui-card p-6">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Militares deste requerimento
        </h2>
        {ehTransferencia && (
          <EtiquetaParte
            parte="adquirente"
            detalhe="Os militares escolhidos aqui são os ADQUIRENTES. Nome, posto, CPF e endereço saem da ficha de cada um — o endereço dá para corrigir no cartão de cada militar, mais abaixo."
          />
        )}
        <p className="mb-4 text-[12px] text-[#94A3B8]">
          Cada um recebe o seu próprio requerimento, com os dados da ficha dele (nome, endereço,
          matrícula, posto, CPF). O que você preenche abaixo vale para todos.
        </p>
        <BuscaMilitarMultiplo
          selecionados={militares}
          onAdicionar={adicionar}
          onRemover={(id) => setMilitares((l) => l.filter((m) => m.id !== id))}
          rotulo="Militares"
        />
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
          <Users className="h-3.5 w-3.5 text-[#D4AF37]" />
          {militares.length === 0
            ? "Nenhum militar escolhido ainda."
            : `${militares.length} militar(es) escolhido(s).`}
        </p>
        {errados.length > 0 && (
          <AvisoData1969>
            <b>Data de ingresso em 1969 (errada):</b> {errados.map(nomeBusca).join(", ")}. O requerimento sai sem a
            data. Corrija antes em <Link href="/efetivo/inclusao" className="font-bold underline">Datas de inclusão</Link>.
          </AvisoData1969>
        )}
      </section>

      {/* modalidade OUTROS: especificar */}
      {ehOutros && (
        <section className="ui-card p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Especifique a modalidade (Outros)
          </h2>
          <p className="mb-3 text-[12px] text-[#94A3B8]">
            Sai entre parênteses no documento, ao lado do quadrinho “OUTROS”.
          </p>
          <input type="text" value={f.modalidadeOutros} onChange={(e) => set("modalidadeOutros", e.target.value)}
            placeholder="Ex: INSCRIÇÃO NO CAP PM"
            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
        </section>
      )}

      {/* Amparo legal e informações adicionais: as folhas de PCE não têm
          esses quadros (o texto da solicitação já vem impresso nelas). */}
      {!ehAquisicao && (
        <>
          {/* amparo legal */}
          <section className="ui-card p-6">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Amparo legal
            </h2>
            <textarea rows={3} value={f.amparoLegal} onChange={(e) => set("amparoLegal", e.target.value)}
              placeholder="Base legal do requerimento (lei, artigo, edital...)"
              className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
          </section>

          {/* informacoes adicionais (na movimentação, o texto é de cada um:
              sai montado com o destino dele, logo abaixo) */}
          {!ehMovimentacao && (
            <section className="ui-card p-6">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
                <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Informações adicionais
              </h2>
              <textarea rows={4} value={f.infoAdicional} onChange={(e) => set("infoAdicional", e.target.value)}
                placeholder="Descreva o que solicita..."
                className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
            </section>
          )}
        </>
      )}

      {/* movimentação: a unidade de destino de cada um */}
      {ehMovimentacao && (
        <section className="ui-card p-6">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Unidade de destino
          </h2>
          <p className="mb-4 text-[12px] text-[#94A3B8]">
            Para onde cada militar pede para ir, com a cidade. Se for a mesma unidade para todos, preencha
            “igual para todos”; quem for para outra, ajuste na lista. O texto do pedido de cada um sai
            montado com a unidade dele. Ao <b>enviar</b>, ninguém pode ficar sem unidade — se faltar,
            nada é criado e o sistema diz de quem.
          </p>

          <div className="mb-4 rounded-lg border border-white/10 bg-[#0b1626] p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
              Igual para todos
            </p>
            <input type="text" value={f.destino} onChange={(e) => aplicarATodos("destino", e.target.value)}
              placeholder="Ex: 11º BPM (TIMON-MA)"
              className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm uppercase text-white outline-none placeholder:normal-case focus:border-[#D4AF37]/50" />
          </div>

          {militares.length === 0 ? (
            <p className="text-[12px] text-[#94A3B8]">
              Escolha os militares acima para ajustar um a um.
            </p>
          ) : (
            <div className="space-y-2">
              {militares.map((m) => {
                const destino = porMilitar[m.id]?.destino ?? "";
                return (
                  <div key={m.id} className="rounded-lg border border-white/10 bg-[#0b1626] p-3">
                    <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                      <span className="text-sm font-semibold text-white">{nomeBusca(m)}</span>
                      <input type="text" value={destino}
                        onChange={(e) => setLinha(m.id, "destino", e.target.value)}
                        placeholder="Unidade de destino"
                        className={`w-full rounded-lg border bg-[#0F1B2D] px-2 py-1.5 text-sm uppercase text-white outline-none placeholder:normal-case focus:border-[#D4AF37]/50 ${
                          destino.trim() ? "border-white/10" : "border-amber-500/40"
                        }`} />
                    </div>
                    <p className="mt-2 text-[11px] italic leading-snug text-[#94A3B8]">{infoMovimentacao(destino)}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* transferência: arma registrada e alienante de cada um */}
      {ehTransferencia && (
        <>
          <section className="ui-card p-6">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Igual para todos
            </h2>
            <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[12px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              O que você preencher aqui vai para <b>todos</b> os militares escolhidos (ex.: o mesmo
              alienante, o mesmo tipo de arma). O que for diferente — nº de registro, nº de série,
              outro alienante — ajuste no cartão de cada um, logo abaixo. Os dados do adquirente
              saem da ficha de cada militar.
            </p>
            <EtiquetaParte parte="alienante" detalhe="Quem doa a arma. Se for o mesmo para todos, preencha aqui; se não, no cartão de cada militar." />
            <BuscaAlienante valores={f} setVarios={aplicarVariosATodos} />
            <GradeCampos campos={CAMPOS_TRANSF_ALIENANTE} valores={f} set={aplicarATodos} />
            <p className="mb-3 mt-6 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
              Arma
            </p>
            <GradeCampos
              campos={camposArmaTransferencia(registroDeOrigem(modelo))
                .filter((c) => c.key !== "registro" && c.key !== "serie")}
              valores={f}
              set={aplicarATodos}
            />
            <p className="mt-4 flex items-start gap-2 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 p-3 text-[12px] text-[#f3dc8a]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                O <b>Nº {registroDeOrigem(modelo)}</b> e o <b>Número de série</b> são de cada arma — ficam em{" "}
                <a href="#cada-militar" className="font-semibold underline">CADA MILITAR</a>, logo abaixo, ao lado do nome de cada um.
              </span>
            </p>
          </section>

          <section id="cada-militar" className="ui-card scroll-mt-24 p-6">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
              <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Cada militar
            </h2>
            <p className="mb-4 text-[12px] text-[#94A3B8]">
              O <b>Nº {registroDeOrigem(modelo)}</b> e o <b>Número de série</b> da arma de cada um ficam aqui, à vista.
              Clique no nome para conferir o resto (adquirente, alienante, tipo/marca/modelo). Ao <b>enviar</b>,
              é tudo ou nada: se faltar dado de alguém, nada é criado e o sistema diz de quem.
            </p>
            {militares.length === 0 ? (
              <p className="text-[12px] text-[#94A3B8]">Escolha os militares acima.</p>
            ) : (
              <div className="space-y-3">
                {militares.map((m) => {
                  const linha = porMilitar[m.id] || {};
                  const falta = faltaDe(m.id);
                  const aberto = !!abertos[m.id];
                  const alternar = () => setAbertos((o) => ({ ...o, [m.id]: !o[m.id] }));
                  const camposArma = camposArmaTransferencia(registroDeOrigem(modelo));
                  // únicos de cada arma: sempre à vista, sem precisar abrir o cartão
                  const unicos = camposArma.filter((c) => c.key === "registro" || c.key === "serie");
                  const resumo = [
                    [linha.produto, linha.marca, linha.modeloArma].filter(Boolean).join(" "),
                    linha.alienanteNome ? `de ${linha.alienanteNome}` : "",
                  ].filter(Boolean).join(" · ");
                  return (
                    <div key={m.id} className="rounded-lg border border-white/10 bg-[#0b1626]">
                      <button
                        type="button"
                        onClick={alternar}
                        aria-expanded={aberto}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-white">{nomeBusca(m)}</span>
                          <span className="block truncate text-[11px] text-[#94A3B8]">{resumo || "—"}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {falta.length > 0 ? (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200">
                              falta {falta.length}
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                              completo
                            </span>
                          )}
                          <ChevronDown className={`h-4 w-4 text-[#94A3B8] transition ${aberto ? "rotate-180" : ""}`} />
                        </span>
                      </button>
                      <div className="border-t border-white/10 px-4 py-3">
                        <GradeCampos
                          campos={unicos}
                          valores={linha}
                          set={(k, v) => setLinha(m.id, k, v)}
                          obrigatorios={obrigatorios}
                        />
                        {!aberto && (
                          <button type="button" onClick={alternar} className="mt-3 text-[12px] font-medium text-[#D4AF37] underline">
                            Conferir o restante (adquirente, alienante, tipo/marca/modelo)
                          </button>
                        )}
                      </div>
                      {aberto && (
                      <div className="border-t border-white/10 p-4">
                        {falta.length > 0 && (
                          <p className="mb-3 text-[12px] text-amber-200">Falta: {falta.join(", ")}.</p>
                        )}
                        <EtiquetaParte
                          parte="adquirente"
                          detalhe={<><b className="text-white">{nomeBusca(m)}</b> — Endereço (com telefone e e-mail), da ficha. Mudou? Corrija aqui; vale só para este requerimento.</>}
                        />
                        <GradeCampos
                          campos={[{ key: "rg", label: "Identidade (RG)", dica: "Nº do RG — não é o ID" }, ...CAMPOS_TRANSF_ADQUIRENTE_CONTATO]}
                          valores={linha}
                          set={(k, v) => setLinha(m.id, k, v)}
                          obrigatorios={obrigatorios}
                        />
                        <div className="mt-6" />
                        <EtiquetaParte parte="alienante" />
                        <BuscaAlienante valores={linha} setVarios={(o) => setVariosLinha(m.id, o)} />
                        <GradeCampos
                          campos={CAMPOS_TRANSF_ALIENANTE}
                          valores={linha}
                          set={(k, v) => setLinha(m.id, k, v)}
                          obrigatorios={obrigatorios}
                        />
                        <p className="mb-3 mt-6 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                          Arma
                        </p>
                        <GradeCampos
                          campos={camposArma.filter((c) => c.key !== "registro" && c.key !== "serie")}
                          valores={linha}
                          set={(k, v) => setLinha(m.id, k, v)}
                          obrigatorios={obrigatorios}
                        />
                      </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* aquisição de arma: a arma é de cada um */}
      {ehAquisicao && !ehTransferencia && (
        <section className="ui-card p-6">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Produto controlado de cada militar
          </h2>
          <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[12px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            A arma <b>muda de militar para militar</b>. Preencha a linha “igual para todos” para
            adiantar e ajuste quem for diferente na tabela. Ao <b>enviar</b>, é tudo ou nada: se
            faltar dado de alguém, nada é criado e o sistema diz de quem.
          </p>

          <div className="mb-4 rounded-lg border border-white/10 bg-[#0b1626] p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
              Igual para todos
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {CAMPOS_PCE.map((c) => (
                <input key={c.key} type="text" value={f[c.key]}
                  onChange={(e) => aplicarATodos(c.key, e.target.value)}
                  placeholder={c.dica}
                  className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              ))}
            </div>
          </div>

          {militares.length === 0 ? (
            <p className="text-[12px] text-[#94A3B8]">
              Escolha os militares acima para ajustar um a um.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="px-2 py-2 font-semibold">Militar</th>
                    <th className="px-2 py-2 font-semibold">Identidade (RG) *</th>
                    {CAMPOS_PCE.map((c) => (
                      <th key={c.key} className="px-2 py-2 font-semibold">{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {militares.map((m) => {
                    const linha = porMilitar[m.id] || {};
                    return (
                      <tr key={m.id} className="border-b border-white/5">
                        <td className="px-2 py-2 text-white">{nomeBusca(m)}</td>
                        <td className="px-2 py-2">
                          <input type="text" value={linha.rg ?? ""} placeholder="Nº do RG"
                            onChange={(e) => setLinha(m.id, "rg", e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                        </td>
                        {CAMPOS_PCE.map((c) => (
                          <td key={c.key} className="px-2 py-2">
                            <input type="text" value={linha[c.key] ?? ""}
                              onChange={(e) => setLinha(m.id, c.key, e.target.value)}
                              className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* pagina 2 - so cursos */}
      {ehCursos && (
        <section className="ui-card p-6">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
            <span className="h-4 w-1 rounded bg-[#D4AF37]" /> Informações do comandante (pág. 2 — verso)
          </h2>
          <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[12px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Conceito e última promoção <b>mudam de militar para militar</b>. Preencha a linha
            “igual para todos” para adiantar e depois ajuste quem for diferente, na tabela abaixo.
            Requerimento não tem edição depois de criado, então <b>enviar é tudo ou nada</b>: se
            faltar dado de alguém, nada é criado e o sistema diz de quem.
          </p>

          {/* linha "igual para todos": preenche a tabela de uma vez */}
          <div className="mb-4 rounded-lg border border-white/10 bg-[#0b1626] p-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
              Igual para todos
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input type="text" value={f.p2Conceito} onChange={(e) => aplicarATodos("p2Conceito", e.target.value)}
                placeholder="Conceito (ex: EXCEPCIONAL)"
                className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              <input type="date" value={f.p2UltimaPromocao} onChange={(e) => aplicarATodos("p2UltimaPromocao", e.target.value)}
                title="Data da última promoção"
                className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              <input type="text" value={f.p2BgNumero} onChange={(e) => aplicarATodos("p2BgNumero", e.target.value)}
                placeholder="Nº do BG (ex: 009)"
                className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
              <input type="date" value={f.p2BgData} onChange={(e) => aplicarATodos("p2BgData", e.target.value)}
                title="Data do BG"
                className="w-full rounded-lg border border-white/10 bg-[#0F1B2D] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
            </div>
          </div>

          {militares.length === 0 ? (
            <p className="text-[12px] text-[#94A3B8]">
              Escolha os militares acima para ajustar um a um.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="px-2 py-2 font-semibold">Militar</th>
                    <th className="px-2 py-2 font-semibold">Conceito</th>
                    <th className="px-2 py-2 font-semibold">Última promoção</th>
                    <th className="px-2 py-2 font-semibold">Nº do BG</th>
                    <th className="px-2 py-2 font-semibold">Data do BG</th>
                  </tr>
                </thead>
                <tbody>
                  {militares.map((m) => {
                    const linha = porMilitar[m.id] || {};
                    return (
                      <tr key={m.id} className="border-b border-white/5">
                        <td className="px-2 py-2 text-white">{nomeBusca(m)}</td>
                        <td className="px-2 py-2">
                          <input type="text" value={linha.p2Conceito ?? ""}
                            onChange={(e) => setLinha(m.id, "p2Conceito", e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                        </td>
                        <td className="px-2 py-2">
                          <input type="date" value={linha.p2UltimaPromocao ?? ""}
                            onChange={(e) => setLinha(m.id, "p2UltimaPromocao", e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                        </td>
                        <td className="px-2 py-2">
                          <input type="text" value={linha.p2BgNumero ?? ""}
                            onChange={(e) => setLinha(m.id, "p2BgNumero", e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                        </td>
                        <td className="px-2 py-2">
                          <input type="date" value={linha.p2BgData ?? ""}
                            onChange={(e) => setLinha(m.id, "p2BgData", e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-2 py-1.5 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Observação adicional do comandante (igual para todos, opcional)
            </label>
            <textarea rows={3} value={f.p2Complementares} onChange={(e) => set("p2Complementares", e.target.value)}
              placeholder="Só se houver algo além do texto padrão da página 2..."
              className="w-full rounded-lg border border-white/10 bg-[#0b1626] px-3 py-2 text-sm text-white outline-none focus:border-[#D4AF37]/50" />
          </div>
        </section>
      )}

      {erro && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{erro}</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => criar("enviar")} disabled={salvando || !militares.length}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#1a1205] transition hover:brightness-110 disabled:opacity-40">
          <Send className="h-4 w-4" />
          {salvando ? "Criando..." : `Criar e enviar (${militares.length})`}
        </button>
        <button onClick={() => criar("rascunho")} disabled={salvando || !militares.length}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-5 py-2.5 text-sm text-[#94A3B8] transition hover:bg-white/5 hover:text-white disabled:opacity-40">
          <Save className="h-4 w-4" /> Criar como rascunho
        </button>
      </div>
    </div>
  );
}
