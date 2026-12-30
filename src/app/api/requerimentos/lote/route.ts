import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  modeloDaModalidade, ehModeloMovimentacao, ehModeloTransferencia, ehModeloAquisicao, infoMovimentacao,
} from "@/lib/requerimentos";
import { camposJsonDoModelo, jsonArma, obrigatoriosDoModelo, temCamposJson, semLixo } from "@/lib/requerimentoArma";
import { dadosPessoais } from "@/lib/requerimentoDados";
import { registrar } from "@/lib/auditoria";
import { comportamentoMilitar } from "@/lib/comportamento";

export const dynamic = "force-dynamic";

/* POST /api/requerimentos/lote
   { modalidade, idsPmma: [], acao: "rascunho" | "enviar",
     dados: {...compartilhados}, porMilitar: { [idPmma]: {...} } }

   Cria o MESMO requerimento para VÁRIOS militares de uma vez — a mesma
   dinâmica da viagem em grupo das diárias: o P/1 digita uma vez o que é igual
   para todo mundo (amparo legal, o que se pede, o texto do "OUTROS") e o
   sistema abre um requerimento por militar, cada um com os dados da PRÓPRIA
   ficha (nome, endereço, matrícula, posto, CPF).

   No modelo de CURSOS a página 2 tem dados que mudam de pessoa para pessoa
   (conceito militar, data e BG da última promoção). Esses vêm em `porMilitar`,
   já ajustados um a um na tela.

   Nos requerimentos de AQUISIÇÃO DE ARMA vale o mesmo: a arma é de cada um
   (produto, marca, modelo, calibre, quantidade), então também vem por militar
   — a linha "igual para todos" da tela é só um atalho para preencher a tabela.
   Na TRANSFERÊNCIA, além da arma registrada, o ALIENANTE também é de cada um;
   o RG e o CEP do adquirente (o termo de doação pede) saem da ficha dele.

   Na TRANSFERÊNCIA PARA OUTRA UNIDADE (movimentação), o que é de cada um é o
   DESTINO — e com ele o texto do pedido ("... PARA O 11º BPM (TIMON-MA)."),
   montado aqui para cada militar.

   Só o admin. E, ao contrário de /api/requerimentos, aqui NÃO se exige que o
   admin tenha ficha de efetivo: o requerimento é dos militares da lista, não
   dele.

   ENVIAR É TUDO OU NADA. Requerimento não tem edição depois de criado (só
   gerar o .docx), então criar um incompleto deixaria lixo impossível de
   consertar. Se faltar dado de alguém, nada é criado e a resposta diz de quem
   e o que falta — o P/1 corrige e manda de novo. Rascunho não valida: serve
   justamente para adiantar o que já dá, e o documento sai do mesmo jeito. */

const CAMPOS_PAGINA2 = ["p2Conceito", "p2UltimaPromocao", "p2BgNumero", "p2BgData"] as const;

const ROTULO_FALTA: Record<string, string> = {
  cpf: "CPF",
  email: "e-mail",
  p2Conceito: "conceito militar",
  p2UltimaPromocao: "data da última promoção",
  p2BgNumero: "nº do BG",
  p2BgData: "data do BG",
};

/* GET /api/requerimentos/lote?contato=<ID PMMA> — endereço, telefone e
   e-mail do militar como sairiam no requerimento (ficha + o que ele já
   ajustou). O cartão do lote de transferência abre com isso preenchido para o
   P/1 conferir e corrigir. Só o admin. */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if (((session.user as any).perfil ?? "").toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Somente o administrador." }, { status: 403 });
  }
  const id = (new URL(req.url).searchParams.get("contato") || "").trim();
  if (!id) return NextResponse.json({ error: "contato obrigatorio" }, { status: 400 });
  try {
    const p = await dadosPessoais(id);
    if (!p) return NextResponse.json({ error: "Militar nao encontrado" }, { status: 404 });
    return NextResponse.json({
      adqEndereco: [semLixo(p.endereco), semLixo(p.complemento)].filter(Boolean).join(", "),
      adqBairro: semLixo(p.bairro),
      adqMunicipio: semLixo(p.municipio),
      adqCep: semLixo(p.cep),
      adqFone: semLixo(p.fone),
      adqEmail: semLixo(p.email),
      // "Identidade:" das folhas de arma — o número do RG
      rg: semLixo(p.rg),
    });
  } catch (err) {
    console.error("[GET /api/requerimentos/lote]", err);
    return NextResponse.json({ error: "Falha ao ler a ficha" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  if ((session.user.perfil ?? "").toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Somente o administrador." }, { status: 403 });
  }

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Envio invalido" }, { status: 400 }); }

  const modalidade = String(body.modalidade || "").trim();
  if (!modalidade) return NextResponse.json({ error: "Modalidade obrigatoria" }, { status: 400 });
  const modelo = modeloDaModalidade(modalidade);
  // arma (e, na transferência, o alienante) ou o destino da movimentação:
  // o que vai no JSON de cada um
  const camposJson = camposJsonDoModelo(modelo);

  const idsPmma: string[] = Array.isArray(body?.idsPmma)
    ? Array.from(new Set(body.idsPmma.map((x: any) => String(x || "").trim()).filter(Boolean)))
    : [];
  if (!idsPmma.length) {
    return NextResponse.json({ error: "Selecione ao menos um militar." }, { status: 400 });
  }

  const querEnviar = body.acao === "enviar";
  const d = (body.dados || {}) as Record<string, string>;
  const porMilitar = (body.porMilitar || {}) as Record<string, Record<string, string>>;

  const limpo = (x: unknown) => {
    const s = x == null ? "" : String(x).trim();
    return s === "" ? null : s;
  };

  const amparoLegal = limpo(d.amparoLegal);
  const infoAdicional = limpo(d.infoAdicional);
  const modalidadeOutros = limpo(d.modalidadeOutros);
  const p2Complementares = limpo(d.p2Complementares);

  try {
    // ---- 1) carrega as fichas e confere o que falta ----
    type Preparado = {
      efetivoId: string;
      pessoais: Record<string, string>;
      p2: Record<string, string | null>;
      extras: Record<string, string | null>;
    };
    const preparados: Preparado[] = [];
    const semFicha: string[] = [];
    const pendencias: string[] = [];

    for (const efetivoId of idsPmma) {
      const pessoais = await dadosPessoais(efetivoId);
      if (!pessoais) { semFicha.push(efetivoId); continue; }

      // página 2: o que veio por militar; se não veio, cai no valor comum
      const doMilitar = porMilitar[efetivoId] || {};
      const p2: Record<string, string | null> = {};
      for (const k of CAMPOS_PAGINA2) p2[k] = limpo(doMilitar[k] ?? d[k]);
      // conceito em branco: o da regra do P/1 (praça pelo tempo de inclusão; oficial fica em branco)
      if (!p2.p2Conceito) p2.p2Conceito = limpo(comportamentoMilitar(pessoais.postoGrad, pessoais.dataInclusao, pessoais.numeroPm));
      // arma (ou destino) de cada um; sem valor próprio, cai no "igual para todos"
      const extras: Record<string, string | null> = {};
      for (const k of camposJson) extras[k] = limpo(doMilitar[k] ?? d[k]);
      if (ehModeloTransferencia(modelo)) {
        // do adquirente, mas sem coluna no requerimento: vem da ficha dele
        // (o RG — a "Identidade" da folha — corrigido no cartão vale primeiro)
        extras.rg = extras.rg || limpo(pessoais.rg);
        extras.cep = limpo(pessoais.cep);
        extras.orgao = "PMMA";
        /* Endereço/telefone/e-mail corrigidos no cartão do militar valem no
           lugar da ficha (o endereço digitado já leva o complemento). */
        const adq = (k: string) => (k in doMilitar ? semLixo(doMilitar[k]) : null);
        if (adq("adqEndereco") !== null) { pessoais.endereco = adq("adqEndereco")!; pessoais.complemento = ""; }
        if (adq("adqBairro") !== null) pessoais.bairro = adq("adqBairro")!;
        if (adq("adqMunicipio") !== null) pessoais.municipio = adq("adqMunicipio")!;
        if (adq("adqFone") !== null) pessoais.fone = adq("adqFone")!;
        if (adq("adqEmail") !== null) pessoais.email = adq("adqEmail")!;
        if (adq("adqCep") !== null) extras.cep = limpo(adq("adqCep"));
        // "#N/D" da planilha não vai para o papel
        for (const k of ["fone", "email", "bairro", "municipio", "endereco"]) pessoais[k] = semLixo(pessoais[k]);
      }

      // compra direta: "Identidade:" é o RG — o digitado na tabela ou o da ficha
      if (ehModeloAquisicao(modelo) && !ehModeloTransferencia(modelo)) {
        extras.rg = extras.rg || limpo(pessoais.rg);
      }

      if (querEnviar && modelo === "cursos") {
        const falta = [
          ...(["cpf", "email"] as const).filter((k) => !limpo(pessoais[k])),
          ...CAMPOS_PAGINA2.filter((k) => !p2[k]),
        ];
        if (falta.length) {
          const quem = [pessoais.postoGrad, pessoais.nomeCompleto].filter(Boolean).join(" ").trim() || efetivoId;
          pendencias.push(`${quem}: falta ${falta.map((k) => ROTULO_FALTA[k] || k).join(", ")}`);
        }
      }

      // mesma lista de obrigatórios do POST individual: o que é da arma/
      // alienante (ou o destino) vem da tela; o resto (nome, CPF, endereço...)
      // da ficha
      if (querEnviar) {
        const falta = Object.entries(obrigatoriosDoModelo(modelo))
          .filter(([k]) => !(k in extras ? extras[k] : limpo(pessoais[k])))
          .map(([, rotulo]) => rotulo);
        if (falta.length) {
          const quem = [pessoais.postoGrad, pessoais.nomeCompleto].filter(Boolean).join(" ").trim() || efetivoId;
          pendencias.push(`${quem}: falta ${falta.join(", ")}`);
        }
      }

      preparados.push({ efetivoId, pessoais, p2, extras });
    }

    if (!preparados.length) {
      return NextResponse.json(
        { error: "Nenhum dos militares selecionados tem ficha de efetivo." },
        { status: 400 }
      );
    }

    if (pendencias.length) {
      return NextResponse.json(
        {
          error:
            "Nada foi criado — requerimento não pode ser editado depois, então não dá para enviar incompleto.\n\n" +
            pendencias.join("\n") +
            "\n\nComplete os dados (ou use “Criar como rascunho”).",
        },
        { status: 400 }
      );
    }

    // ---- 2) cria ----
    const status = querEnviar ? "enviado" : "rascunho";

    for (const { efetivoId, pessoais, p2, extras } of preparados) {
      const p = (k: string) => limpo(pessoais[k]);

      // O banco não tem colunas próprias para "Nº do BG" e "Data do BG" — como
      // no POST individual, os dois vão como JSON na coluna p2SituacaoJur, que
      // nunca foi usada. A página 2 é composta na hora de GERAR o documento.
      const p2SituacaoJur = (p2.p2BgNumero || p2.p2BgData)
        ? JSON.stringify({ bgNumero: p2.p2BgNumero || "", bgData: p2.p2BgData || "" })
        : null;

      // Aquisição de arma: o produto controlado (e, na transferência, a arma
      // registrada e o alienante) ocupa a coluna p2Complementares (JSON),
      // mesma convenção do POST individual. Idem o destino da movimentação.
      const complementares = temCamposJson(modelo)
        ? jsonArma(modelo, (k) => extras[k] ?? null)
        : p2Complementares;

      await prisma.requerimento.create({
        data: {
          efetivoId,
          modelo,
          modalidade,
          modalidadeOutros,
          nomeCompleto: p("nomeCompleto"),
          endereco: p("endereco"),
          complemento: p("complemento"),
          bairro: p("bairro"),
          municipio: p("municipio"),
          fone: p("fone"),
          dataNasc: p("dataNasc"),
          dataInclusao: p("dataInclusao"),
          matricula: p("matricula"),
          idPmmaTxt: p("idPmmaTxt"),
          postoGrad: p("postoGrad"),
          numeroPm: p("numeroPm"),
          tempoServico: p("tempoServico"),
          cargoFuncao: p("cargoFuncao"),
          estadoCivil: p("estadoCivil"),
          opmClassificado: p("opmClassificado"),
          opmExercicio: p("opmExercicio"),
          cpf: p("cpf"),
          email: p("email"),
          amparoLegal,
          // movimentação: o pedido leva o destino de cada um
          infoAdicional: ehModeloMovimentacao(modelo) ? infoMovimentacao(extras.destino || "") : infoAdicional,
          p2Conceito: p2.p2Conceito,
          p2SituacaoJur,
          p2UltimaPromocao: p2.p2UltimaPromocao,
          p2Complementares: complementares,
          status,
        },
      });
    }

    try {
      await registrar({
        acao: "requerimento_em_lote",
        alvo: modalidade,
        alvoNome: modalidade,
        detalhe: `${preparados.length} requerimento(s) de "${modalidade}" criado(s) em lote como ${status}`,
      });
    } catch {}

    return NextResponse.json({
      ok: true,
      total: preparados.length,
      status,
      semFicha: semFicha.length,
    });
  } catch (err) {
    console.error("[POST /api/requerimentos/lote]", err);
    return NextResponse.json({ error: "Falha ao criar os requerimentos" }, { status: 500 });
  }
}
