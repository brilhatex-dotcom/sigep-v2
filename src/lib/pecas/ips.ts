import { type Dados, type Peca, CMT, aosDias, assina, cmt, enc, localData, maiusc, objeto, oficio, quartel, v } from "./base";

/* Peças da INVESTIGAÇÃO PRELIMINAR SUMÁRIA, pela Portaria nº 080/2025-GCG
   (11/11/2025), que traz os modelos de despacho e de relatório. */

const F1 = "1. Abertura", F2 = "2. Diligências", F3 = "3. Relatório e solução";
const OF = "Oficial responsável pela IPS";
const NORMA = "Portaria nº 080/2025-GCG";
const num = (d: Dados) => v(d.numero, "nº da IPS");
const of = (d: Dados, bloco: string[], corpo: string[]) => oficio(d, "IPS", bloco, corpo, enc(d), OF);

export const PECAS_IPS: Peca[] = [
  {
    id: "despacho_ips", fase: F1, titulo: "Despacho de instauração", quem: "autoridade", modelo: `${NORMA}, Anexo B`, fonte: "ips", base: "arts. 3º a 5º",
    oque: "A IPS começa por despacho, não por portaria, e não precisa de publicação. O responsável tem de ser oficial. Serve para fato sem autoria ou sem prova mínima.",
    texto: (d) => ["# DESPACHO DE INSTAURAÇÃO DE IPS", `> IPS Nº ${num(d)}`, "",
      `O ${cmt(d)}, ${CMT}, no uso de suas atribuições legais, previstas no Art. 3º da ${NORMA}, publicada no Boletim Geral nº [nº do BG], de [data], e:`,
      "~ CONSIDERANDO QUE:",
      `~ I – chegou ao conhecimento desta autoridade por intermédio do [relatório, BO, denúncia anônima, e-mail, ofício ou outros] ${objeto(d)};`,
      "~ II – há necessidade de melhor esclarecer os fatos noticiados em razão [da ausência de autoria e de materialidade do desvio de conduta noticiado, ou outra motivação];",
      "~ III – [outros aspectos relevantes — ou apague].", "> RESOLVE:",
      `~ a) determinar que seja, com a possível urgência, elaborada a IPS, designando, para esse fim, o ${enc(d)}, delegando-lhe as atribuições previstas na ${NORMA};`,
      "~ b) recomendar ao P/1 que proceda ao registro e controle do recebimento desta documentação pelo Oficial responsável, para fins de agendamento e acompanhamento dos prazos;",
      `~ c) determinar o prazo máximo de 15 (quinze) dias corridos, a contar da data de recebimento deste despacho, para a realização das diligências, conforme reza o Art. 6º, caput, da ${NORMA};`,
      "~ d) lançar no sistema eletrônico a presente IPS.", "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "pedido_oitiva", fase: F2, titulo: "Pedido para ouvir alguém", quem: "encarregado", modelo: `Escrito pela ${NORMA}`, fonte: "ips", base: "art. 7º, §§ 1º e 2º",
    quando: "Exceção: na IPS é proibido ouvir pessoas. Só se não houver prova material, e com pedido escrito antes.",
    oque: "Justifica por que a oitiva é indispensável. Em regra, só denunciante, vítima e testemunha presencial.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${OF}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Autorização para coleta de termo de declarações.", `Ref.: IPS nº ${num(d)}.`], [
      `Nos termos do art. 7º, § 2º, da ${NORMA}, solicito de Vossa Senhoria autorização para colher o termo de declarações de [denunciante, vítima ou testemunha presencial], uma vez que não foi possível obter provas materiais alusivas ao fato, porque [justificar].`,
    ]),
  },
  {
    id: "declaracoes", fase: F2, titulo: "Termo de declarações", quem: "encarregado", modelo: `Escrito pela ${NORMA}`, fonte: "ips", base: "art. 7º, § 2º", repete: true, pessoa: "Quem vai declarar?",
    quando: "Só depois de o comandante autorizar o pedido.",
    oque: "Vai anexado ao relatório.",
    texto: (d) => [`# TERMO DE DECLARAÇÕES QUE PRESTA ${maiusc(v(d.pessoa, "nome"))}`, "",
      `~ ${aosDias(d.hoje)}, às [hora] horas, nesta cidade de Presidente Dutra-MA, no Quartel do 18º BPM, perante mim, ${enc(d)}, ${OF}, compareceu ${v(d.pessoa, "nome")}, [qualificar: data de nascimento, filiação, CPF, endereço e telefone], que, perguntado sobre os fatos, DECLAROU que [declarações]. E como nada mais disse nem lhe foi perguntado, foi encerrado o presente termo às [hora] horas, que, lido e achado conforme, vai assinado.`,
      "", assina(v(d.pessoa, "nome"), "Declarante"), assina(enc(d), OF)].join("\n"),
  },
  {
    id: "pedido_prorrogacao", fase: F2, titulo: "Pedido de prorrogação", quem: "encarregado", modelo: `Escrito pela ${NORMA}`, fonte: "ips", base: "art. 6º, §§ 1º e 2º", prazo: "pedir 72 horas antes do fim",
    quando: "Só se os 15 dias não bastarem. É uma vez só, por mais 15.",
    oque: "Diga o que ainda falta fazer.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${OF}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Prorrogação de prazo de IPS.", `Ref.: IPS nº ${num(d)}.`], [
      `Solicito de Vossa Senhoria a prorrogação, por 15 (quinze) dias, do prazo para conclusão da IPS nº ${num(d)}, nos termos do art. 6º, § 1º, da ${NORMA}, considerando que [diligências pendentes].`,
    ]),
  },
  {
    id: "relatorio", fase: F3, titulo: "Relatório de IPS", quem: "encarregado", modelo: `${NORMA}, modelo anexo`, fonte: "ips", base: "art. 9º", prazo: "15 dias corridos",
    oque: "Oito itens, na ordem da norma. No fim, opine pelo arquivamento ou pela abertura de FATD, sindicância, IPM ou conselho.",
    texto: (d) => ["# RELATÓRIO DE IPS", `> IPS Nº ${num(d)}`, "",
      "~ 1. OFICIAL RESPONSÁVEL PELA IPS:", `${enc(d)}, do 18º BPM.`,
      "~ 2. OBJETO:", `${objeto(d)} [origem da notícia, dia, hora e local da ocorrência].`,
      "~ 3. DENUNCIANTE/COMUNICANTE/RECLAMANTE:", `${v(d.ofendido, "pessoa ou órgão que comunicou, com qualificação")}. [síntese da denúncia]`,
      "~ 4. POLICIAL MILITAR INVESTIGADO:", `${v(d.envolvido.nome, "militar investigado, ou “não identificado”")}. [endereço profissional e telefone]`,
      "~ 5. PROVAS DOCUMENTAIS E OUTRAS:", "[descrever cada prova juntada e a relação com o fato: documentos, fotos, gravações, perícias, escalas, BO]",
      "~ 6. DECLARAÇÕES/DEPOIMENTOS:", "[quem foi ouvido excepcionalmente, dia, hora e local — ou “não houve”]",
      "~ 7. ANÁLISE DAS PROVAS:", "[confrontar as provas e fundamentar se existem ou não indícios de crime militar, transgressão, crime comum ou improbidade]",
      "~ 8. CONCLUSÃO:",
      "Inexistindo indícios, em tese, de crime militar, transgressão disciplinar, crime comum e/ou atos de improbidade, concluo pelo arquivamento dos autos, porque [causa de justificação, ou por que a acusação não procede ou não há provas suficientes].",
      "> [OU — apague a conclusão que não usar]",
      "Existindo elementos de [autoria e materialidade de transgressão / crime militar], concluo pela instauração de [FATD / Sindicância / Sindicância Especial / Conselho / IPM], porque [fundamentar].",
      "", quartel(d), assina(enc(d), OF)].join("\n"),
  },
  {
    id: "remessa", fase: F3, titulo: "Ofício de remessa", quem: "encarregado", modelo: `Escrito pela ${NORMA}`, fonte: "ips", base: "arts. 8º, VI e 10",
    oque: "Entrega o relatório e as diligências ao comandante. Ordem dos autos: despacho, documentos de origem, documentos obtidos, provas, relatório e este ofício.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${OF}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Remessa de IPS.", `Anexo: Autos da IPS nº ${num(d)}, com [nº] folhas.`], [
      `Remeto a Vossa Senhoria os autos da Investigação Preliminar Sumária nº ${num(d)}, com o respectivo relatório, para solução, nos termos do art. 10 da ${NORMA}.`,
    ]),
  },
  {
    id: "solucao", fase: F3, titulo: "Solução da IPS", quem: "autoridade", modelo: `Escrito pela ${NORMA}`, fonte: "ips", base: "art. 11",
    oque: "O comandante arquiva, manda abrir o procedimento certo ou representa ao Comando-Geral nos casos de conselho e sindicância especial.",
    texto: (d) => [`# SOLUÇÃO DE INVESTIGAÇÃO PRELIMINAR SUMÁRIA Nº ${num(d)}`, "",
      `Trata-se de Investigação Preliminar Sumária que teve como oficial responsável o ${enc(d)}, instaurada para apurar ${objeto(d)}.`,
      "O oficial responsável concluiu que [conclusão do relatório].",
      `Face ao exposto e do que dos autos consta, com fundamento no art. 11 da ${NORMA}, RESOLVO:`,
      "~ a) [Concordar / Não concordar] com o relatório do oficial responsável, por entender que [fundamentar];",
      "~ b) [Determinar o arquivamento da presente IPS / Determinar a instauração de (FATD, Sindicância, IPM) / Encaminhar representação ao Comandante-Geral];",
      "~ c) [Cientificar o comunicante do resultado — se for o caso];",
      "~ d) Arquivar os autos na 1ª Seção do 18º BPM, para fins de controle.",
      "", localData(d), assina(cmt(d), CMT)].join("\n"),
  },
];
