import {
  type Dados, type Peca, CMT, acusado, aosDias, assina, cmt, comDados, enc, esc, localData, maiusc, objeto, oficio, quartel, v,
} from "./base";

/* Peças do INQUÉRITO POLICIAL MILITAR.
   "18bpm": redação dos IPM do próprio 18º BPM (portaria de 2025, autos de
   2018, solução de 2024). "cppm": o batalhão não tinha modelo no acervo; o
   texto foi escrito pelo Código de Processo Penal Militar e deve ser conferido. */

const F1 = "1. Abertura", F2 = "2. Primeiras providências", F3 = "3. Ouvir e juntar provas",
  F4 = "4. Prazo", F5 = "5. Encerramento", F6 = "6. Solução do comandante";
const ENC = "Encarregado do IPM";
const M18 = "IPM do 18º BPM", MCP = "Escrito pelo CPPM";

const num = (d: Dados) => v(d.numero, "nº do IPM");
const port = (d: Dados) => v(d.portaria, "nº da portaria");
const of = (d: Dados, bloco: string[], corpo: string[]) => oficio(d, "IPM", bloco, corpo, enc(d), ENC);
const designado = (d: Dados) => `Tendo em vista que este signatário foi designado por Ato do senhor ${cmt(d)}, ${CMT}, através da Portaria de Delegação nº ${port(d)}, de ${v(d.dataPortaria, "data da portaria")}, e com a finalidade de instruir o Inquérito Policial Militar em trâmite nesta Unidade`;
const presentes = (d: Dados) => `no Quartel do 18º BPM, onde se achava ${enc(d)}, Encarregado deste Inquérito, comigo ${esc(d)}, servindo de Escrivão`;
const fecho = "E como nada mais disse nem lhe foi perguntado, deu o Encarregado por findo o presente termo, iniciado às [hora] horas e encerrado às [hora] horas, que, depois de lido e achado conforme, vai assinado por todos os presentes e por mim, Escrivão, que o digitei.";
const doisDaMesa = (d: Dados) => `@@ ${maiusc(enc(d))} | ${ENC} ;; ${maiusc(esc(d))} | Escrivão`;

export const PECAS_IPM: Peca[] = [
  {
    id: "delegacao", fase: F1, titulo: "Portaria de delegação", quem: "autoridade", modelo: M18, fonte: "18bpm", base: "CPPM, arts. 7º e 10",
    oque: "O comandante manda abrir o IPM e escolhe o encarregado. Confira a letra do art. 10: “a” de ofício, “b” por determinação superior, “c” por requisição do Ministério Público.",
    texto: (d) => ["# PORTARIA DE DELEGAÇÃO", `> INQUÉRITO POLICIAL MILITAR Nº ${num(d)}`, "",
      "O Comandante do 18º Batalhão de Polícia Militar, no uso de suas atribuições legais, com fulcro no art. 7º, “h” e art. 10, “[a, b ou c]”, do Código de Processo Penal Militar e considerando [documento que deu origem: ofício, requisição, parte], apenso à presente Portaria.",
      "> RESOLVE",
      `Art. 1º Designar como Encarregado de Inquérito Policial Militar, o ${comDados(d.encarregado, "posto e nome")}, do 18º BPM, delegando-lhe as atribuições de Polícia Judiciária Militar, que me são conferidas, com vistas a apurar ${objeto(d)}${d.envolvido.nome ? `, envolvendo ${d.envolvido.nome}` : ""}.`,
      "Art. 2º O presente Inquérito Policial Militar deverá ser concluído no prazo previsto no Art. 20 do Código de Processo Penal Militar.",
      "Art. 3º Determinar ao Encarregado que adote as seguintes providências:",
      "~ I - Encaminhar à Diretoria de Pessoal – DP/3 e ao 18º BPM, no prazo de 72 (setenta e duas) horas, a contar do recebimento da Portaria de Delegação, cópia da Portaria de Instauração firmada pelo próprio encarregado quando do início dos trabalhos de investigação;",
      "~ II - Qualificar, inquirir, conhecer e acarear, se for o caso, os envolvidos e demais testemunhas, juntando cópias das Fichas Individuais e Históricos Policial Militar dos indiciados;",
      "~ III - Comunicar os fatos que se encontram em apuração, ao Comandante do Policial Militar envolvido na condição de investigado no presente Inquérito Policial Militar;",
      "~ IV - Encaminhar 01 (uma) via integral do Inquérito Policial Militar para o 18º BPM e 01 (uma) via digital, após conclusão dos trabalhos;",
      "~ V - Havendo necessidade de prorrogação de prazo, o encarregado deverá citar os documentos que ficaram pendentes de realização.",
      "Art. 4º Vai em anexo a esta portaria [citar os anexos].",
      "Art. 5º Publique-se, devendo a 1ª Seção do 18º Batalhão de Polícia Militar adotar as providências complementares.",
      "Art. 6º Esta portaria entrará em vigor na data do recebimento pelo encarregado.",
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "instauracao", fase: F1, titulo: "Portaria de instauração", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 10, § 1º e art. 20",
    prazo: "40 dias (solto) · 20 dias (preso)",
    oque: "Primeira peça do encarregado. É desta data que contam os 40 dias, com o indiciado solto. Se estiver preso, são 20 dias a partir da prisão.",
    texto: (d) => ["# PORTARIA", "",
      `Tendo-me sido delegadas pelo Senhor ${cmt(d)}, Comandante do 18º Batalhão de Polícia Militar (18º BPM/PMMA), as atribuições que lhe competem de Polícia Judiciária Militar, com vistas a apurar ${objeto(d)}, conforme narrado na Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}, determino que se proceda aos necessários exames e diligências para o esclarecimento do fato.`,
      "Determino ao senhor Escrivão que autue a presente Portaria, com os documentos inclusos, juntando sucessivamente as demais peças que forem acrescendo, e intime as pessoas que tiverem conhecimento do aludido fato e suas circunstâncias a comparecerem em dia e hora que forem designados, a fim de serem inquiridas, na forma da Legislação Vigente.",
      "", quartel(d), assina(enc(d), ENC)].join("\n"),
  },
  {
    id: "designacao_escrivao", fase: F1, titulo: "Designação de escrivão", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 11",
    oque: "No IPM sempre há escrivão. Se o indiciado for oficial, o escrivão é 1º ou 2º tenente; nos outros casos, sargento ou subtenente.",
    texto: (d) => ["# DESIGNAÇÃO DE ESCRIVÃO", "", "",
      `Designo, nos termos do artigo 11 do Código de Processo Penal Militar, o ${esc(d)}, para servir como Escrivão do Inquérito Policial Militar do qual sou Encarregado, instaurado através da Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}, lavrando-se o competente Termo de Compromisso.`,
      "", quartel(d), assina(enc(d), ENC)].join("\n"),
  },
  {
    id: "compromisso_escrivao", fase: F1, titulo: "Compromisso do escrivão", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 11, parágrafo único",
    oque: "O escrivão promete guardar o sigilo do inquérito e cumprir o Código. Assinam os dois.",
    texto: (d) => ["# COMPROMISSO DO ESCRIVÃO", "", "",
      `${aosDias(d.hoje)}, no Quartel do 18º BPM, sediado na Rua do Sol, s/nº, Cohab, Presidente Dutra-MA, foi designado pelo senhor ${enc(d)}, Encarregado deste Inquérito Policial Militar, o ${esc(d)}, do 18º BPM, para exercer a função de Escrivão, tendo este, perante o Encarregado, prestado o compromisso legal de manter o sigilo do Inquérito Policial Militar e de cumprir fielmente as determinações contidas no Código de Processo Penal Militar, durante o exercício da função.`,
      "", assina(enc(d), ENC), assina(esc(d), "Escrivão")].join("\n"),
  },
  {
    id: "capa", fase: F1, titulo: "Capa e autuação", quem: "escrivao", modelo: M18, fonte: "18bpm", base: "CPPM, art. 21",
    oque: "A capa dos autos, com quem apura, quem é investigado e o fato. As folhas são numeradas e rubricadas pelo escrivão.",
    texto: (d) => [`# INQUÉRITO POLICIAL MILITAR Nº ${num(d)}`, "",
      `~ ENCARREGADO DO IPM: ${enc(d)}`, `~ ESCRIVÃO DO IPM: ${esc(d)}`, `~ INVESTIGADO: ${v(d.envolvido.nome, "investigado, se houver")}`,
      `~ OBJETO: Com vistas a apurar ${objeto(d)}.`, "", "# AUTUAÇÃO", "",
      `${aosDias(d.hoje)}, nesta cidade de Presidente Dutra-MA, no Quartel do 18º BPM, autuo a Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}, e demais documentos que a este junto e me foram entregues pelo Encarregado do presente Inquérito Policial Militar do que, para constar, lavro este termo. Eu, ${esc(d)}, servindo de Escrivão que o escrevi e subscrevo.`,
      "", assina(esc(d), "Escrivão")].join("\n"),
  },

  /* ---------- 2. primeiras providências ---------- */
  {
    id: "despacho", fase: F2, titulo: "Despacho", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 21, parágrafo único", repete: true,
    oque: "Tudo no IPM anda por despacho: o encarregado manda, o escrivão cumpre. Faça um novo a cada rodada de providências (ofícios, oitivas, juntadas).",
    texto: (d) => ["# DESPACHO", "",
      "1. Oficie-se ao Senhor Coronel QOPM Diretor de Pessoal da Polícia Militar do Maranhão, comunicando a designação como Encarregado do Inquérito Policial Militar;",
      `2. Oficie-se ao Senhor ${cmt(d)}, Comandante do 18º Batalhão de Polícia Militar, comunicando a designação do Escrivão;`,
      `3. Oficie-se ao Senhor ${cmt(d)}, Comandante do 18º Batalhão de Polícia Militar, solicitando a remessa do Histórico Policial Militar e cópia da Ficha Individual do ${acusado(d)};`,
      "4. [outras providências — ajuste a lista a cada despacho].",
      "Providencie o Senhor Escrivão.", "", quartel(d), assina(enc(d), ENC)].join("\n"),
  },
  {
    id: "recebimento", fase: F2, titulo: "Recebimento, certidão e juntada", quem: "escrivao", modelo: M18, fonte: "18bpm", base: "CPPM, art. 21, parágrafo único", repete: true,
    oque: "A resposta do escrivão a cada despacho: recebeu os autos, cumpriu e juntou os documentos. As três vão na mesma folha.",
    texto: (d) => ["# RECEBIMENTO", `${aosDias(d.hoje)}, recebi estes Autos do Senhor Encarregado do Inquérito Policial Militar.`, assina(esc(d), "Escrivão"),
      "", "# CERTIDÃO", "Certifico que foi providenciado de acordo com o despacho do Senhor Encarregado do Inquérito Policial Militar.", quartel(d), assina(esc(d), "Escrivão"),
      "", "# JUNTADA", `${aosDias(d.hoje)}, faço juntada aos presentes autos dos documentos que adiante se seguem: [relacionar].`, assina(esc(d), "Escrivão")].join("\n"),
  },
  {
    id: "oficio_dp", fase: F2, titulo: "Ofício à Diretoria de Pessoal", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "portaria de delegação, art. 3º, I", prazo: "72 horas",
    oque: "Comunica que o IPM começou e manda a cópia da portaria de instauração. A mesma cópia vai também para o 18º BPM.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, "Ao: Sr. Cel QOPM Diretor de Pessoal da PMMA.", "Assunto: Informação.", "Anexo: 01 (uma) cópia da Portaria de Delegação e da Portaria de Instauração."], [
      `${designado(d)}, para apurar ${objeto(d)}, informo a Vossa Senhoria, para conhecimento, que os trabalhos referentes ao citado Inquérito Policial Militar tiveram início no dia [data do início].`,
    ]),
  },
  {
    id: "oficio_escrivao", fase: F2, titulo: "Ofício comunicando o escrivão", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 11",
    oque: "Informa ao comandante quem foi designado escrivão.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Informação."], [
      `Comunico a Vossa Senhoria que designei, nos termos do Art. 11 do CPPM, o ${esc(d)}, para servir como Escrivão do Inquérito Policial Militar do qual sou Encarregado, conforme determinação contida na Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}.`,
    ]),
  },
  {
    id: "oficio_historico", fase: F2, titulo: "Pedir histórico e ficha individual", quem: "encarregado", modelo: M18, fonte: "18bpm", repete: true, pessoa: "De qual militar?",
    base: "portaria de delegação, art. 3º, II e III",
    oque: "Comunica o comandante do militar e pede o Histórico Policial Militar e a Ficha Individual, que entram nos autos.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Solicitação."], [
      `${designado(d)}, solicito de Vossa Senhoria que seja encaminhado a este Encarregado o Histórico Policial Militar e cópia da Ficha Individual do ${acusado(d)}, a fim de servirem como peças no Inquérito Policial Militar do qual sou Encarregado.`,
    ]),
  },
  {
    id: "citacao_defensor", fase: F2, titulo: "Citação para constituir defensor", quem: "encarregado", modelo: MCP, fonte: "cppm", base: "CPPM, art. 16-A", prazo: "48 horas para o defensor", repete: true, pessoa: "Quem é o investigado?",
    quando: "Obrigatória quando o fato envolver uso da força letal em serviço, consumado ou tentado.",
    oque: "O investigado é citado da abertura do IPM e pode constituir defensor em até 48 horas do recebimento. Guarde a via com o “recebi”.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: ${acusado(d)}.`, "Assunto: Citação de instauração de Inquérito Policial Militar.", "Anexo: Cópia da Portaria de Instauração."], [
      `Nos termos do art. 16-A do Código de Processo Penal Militar, CITO Vossa Senhoria da instauração do Inquérito Policial Militar nº ${num(d)}, no qual figura como investigado, destinado a apurar ${objeto(d)}, podendo constituir defensor no prazo de até 48 (quarenta e oito) horas, a contar do recebimento desta.`,
      "~ Recebi em ____/____/______, às ______ horas.",
      "~ Assinatura do citado: ______________________________________",
    ]),
  },
  {
    id: "conclusao", fase: F2, titulo: "Termo de conclusão", quem: "escrivao", modelo: M18, fonte: "18bpm", repete: true,
    oque: "O escrivão devolve os autos ao encarregado depois de cumprir cada despacho. Daqui sai o próximo despacho.",
    texto: (d) => ["# CONCLUSÃO", "", "",
      `${aosDias(d.hoje)}, faço os presentes Autos conclusos ao Senhor Encarregado do Inquérito Policial Militar.`,
      "", assina(esc(d), "Escrivão")].join("\n"),
  },

  /* ---------- 3. ouvir e juntar ---------- */
  {
    id: "apresentacao", fase: F3, titulo: "Pedir a apresentação de militares", quem: "encarregado", modelo: M18, fonte: "18bpm", repete: true,
    oque: "Pede ao comandante que apresente os militares que serão ouvidos, com data e hora de cada um. Marque entre 7h e 18h.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Solicitação de Apresentação de Praças PM."], [
      `${designado(d)}, solicito de Vossa Senhoria que sejam apresentados na [sala] do 18º BPM (Presidente Dutra-MA) os policiais militares abaixo relacionados, a fim de serem ouvidos em Inquérito Policial Militar, do qual sou Encarregado.`,
      "| POSTO/GRADUAÇÃO E NOME | DATA | HORÁRIO |", "| [militar] | [data] | [hora] |", "| [militar] | [data] | [hora] |",
    ]),
  },
  {
    id: "intimacao_civil", fase: F3, titulo: "Intimação de testemunha civil", quem: "encarregado", modelo: MCP, fonte: "cppm", base: "CPPM, art. 13", repete: true, pessoa: "Quem será intimado?",
    quando: "Quando houver ofendido ou testemunha civil.",
    oque: "Chama o civil para ser ouvido. Guarde a via com a assinatura de quem recebeu.",
    texto: (d) => [`~ Ofício nº ${d.oficio} – IPM`, localData(d), "~ A Sua Senhoria o(a) Senhor(a)", `~ ${v(d.pessoa, "nome")}`, "~ [Endereço completo]", "",
      "~ Assunto: Intimação para prestar declarações em Inquérito Policial Militar.", "", "Prezado(a) Senhor(a),",
      `Solicito o comparecimento de Vossa Senhoria no dia [data], às [hora] horas, no Quartel do 18º BPM, Rua do Sol, S/N, Cohab, Presidente Dutra-MA, a fim de ser ouvido(a) na condição de [testemunha / ofendido(a)] no Inquérito Policial Militar nº ${num(d)}, do qual sou Encarregado.`,
      "", assina(enc(d), ENC)].join("\n"),
  },
  {
    id: "ofendido", fase: F3, titulo: "Termo de declarações do ofendido", quem: "escrivao", modelo: MCP, fonte: "cppm", base: "CPPM, arts. 13 e 19", repete: true, pessoa: "Quem é o ofendido?",
    quando: "Quando houver vítima.",
    oque: "O ofendido presta declarações e não faz o compromisso de testemunha.",
    texto: (d) => [`# TERMO DE DECLARAÇÕES QUE PRESTA ${maiusc(v(d.pessoa || d.ofendido, "nome do ofendido"))}`, "",
      `~ ${aosDias(d.hoje)}, nesta cidade de Presidente Dutra-MA, ${presentes(d)}, compareceu ${v(d.pessoa || d.ofendido, "nome do ofendido")}, [qualificar: naturalidade, idade, estado civil, profissão, RG, CPF, endereço e telefone], ofendido nos fatos em apuração. Perguntado sobre os fatos constantes da Portaria de fls. [nº], que lhe foi lida, DECLAROU que [consignar as declarações]. PERGUNTADO [pergunta], RESPONDEU que [resposta]. ${fecho}`,
      "", doisDaMesa(d), `@ ${maiusc(v(d.pessoa || d.ofendido, "nome do ofendido"))} | Declarante`].join("\n"),
  },
  {
    id: "testemunha", fase: F3, titulo: "Termo de inquirição de testemunha", quem: "escrivao", modelo: MCP, fonte: "cppm", base: "CPPM, arts. 13, 19 e 352", repete: true, pessoa: "Quem é a testemunha?",
    prazo: "das 7h às 18h, até 4 horas seguidas",
    oque: "Um termo para cada testemunha, com a hora de início e de fim (a “assentada”). Passou de 4 horas, dê meia hora de descanso.",
    texto: (d) => ["# ASSENTADA", `~ ${aosDias(d.hoje)}, às [hora] horas, nesta cidade de Presidente Dutra-MA, ${presentes(d)}, compareceu a testemunha abaixo nomeada, que foi inquirida sobre os fatos constantes da Portaria de fls. [nº], a qual lhe foi lida, como adiante se vê; do que, para constar, lavrei este termo.`,
      "", `# TESTEMUNHA: ${maiusc(v(d.pessoa, "nome da testemunha"))}`,
      `~ ${v(d.pessoa, "nome da testemunha")}, [qualificar: naturalidade, idade, estado civil, profissão ou posto/graduação, RG, CPF, onde serve ou trabalha, endereço e telefone]. Aos costumes disse [nada / o grau de parentesco ou relação com os envolvidos]. Testemunha compromissada na forma da lei, prometeu dizer a verdade do que souber e lhe for perguntado, ciente do crime de falso testemunho (art. 346 do Código Penal Militar). PERGUNTADO sobre os fatos, RESPONDEU que [resposta]. PERGUNTADO [pergunta], RESPONDEU que [resposta]. ${fecho}`,
      "", doisDaMesa(d), `@ ${maiusc(v(d.pessoa, "nome da testemunha"))} | Testemunha`].join("\n"),
  },
  {
    id: "interrogatorio", fase: F3, titulo: "Qualificação e interrogatório do indiciado", quem: "escrivao", modelo: MCP, fonte: "cppm", base: "CPPM, arts. 13 e 19; CF, art. 5º, LXIII", repete: true, pessoa: "Quem é o indiciado?",
    prazo: "das 7h às 18h",
    oque: "Antes de perguntar, avise os direitos: ficar calado e ter advogado. Se ele preferir o silêncio, registre no termo.",
    texto: (d) => [`# TERMO DE QUALIFICAÇÃO E INTERROGATÓRIO DE ${maiusc(acusado(d))}`, "",
      `~ ${aosDias(d.hoje)}, às [hora] horas, nesta cidade de Presidente Dutra-MA, ${presentes(d)}, compareceu ${acusado(d)}, [qualificar: naturalidade, idade, filiação, estado civil, RG, CPF, onde serve, endereço e telefone], [acompanhado de seu advogado, nome e OAB nº / que declarou dispensar a presença de advogado], a fim de ser interrogado sobre os fatos constantes da Portaria de fls. [nº], que lhe foi lida. Cientificado de seus direitos constitucionais, entre os quais o de permanecer calado, sem que o silêncio importe em prejuízo de sua defesa, e o de ser assistido por advogado, PERGUNTADO sobre os fatos, RESPONDEU que [resposta]. PERGUNTADO [pergunta], RESPONDEU que [resposta]. PERGUNTADO se tem algo mais a alegar em sua defesa, RESPONDEU que [resposta]. ${fecho}`,
      "", doisDaMesa(d), `@@ ${maiusc(acusado(d))} | Indiciado ;; [nome do advogado] | Advogado – OAB [nº]`,
      "@@ [nome] | Testemunha ;; [nome] | Testemunha"].join("\n"),
  },
  {
    id: "acareacao", fase: F3, titulo: "Termo de acareação", quem: "escrivao", modelo: MCP, fonte: "cppm", base: "CPPM, arts. 13 e 365", repete: true,
    quando: "Só se houver divergência em ponto importante das declarações.",
    oque: "Reúne quem disse coisas diferentes para explicar cada ponto divergente.",
    texto: (d) => ["# TERMO DE ACAREAÇÃO", "",
      `~ ${aosDias(d.hoje)}, nesta cidade de Presidente Dutra-MA, ${presentes(d)}, presentes [nomear os acareados], já inquiridos nestes autos, à vista das divergências existentes em suas declarações, nos pontos [citar os pontos divergentes e as fls.], foram reperguntados, um em face do outro, para explicarem as ditas divergências. Depois de lidos perante eles os depoimentos nas partes divergentes, pelo primeiro foi dito que [declaração] e pelo segundo que [declaração]. ${fecho}`,
      "", doisDaMesa(d), "@@ [nome] | Acareado ;; [nome] | Acareado"].join("\n"),
  },
  {
    id: "precatoria", fase: F3, titulo: "Carta precatória", quem: "encarregado", modelo: MCP, fonte: "cppm", base: "CPPM, art. 361", repete: true, pessoa: "Quem será ouvido fora?",
    quando: "Só quando a testemunha serve ou mora em outra cidade.",
    oque: "Pede à autoridade militar do lugar que ouça a testemunha. Mande junto a cópia da portaria e as perguntas.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, "Ao: Sr. [posto, nome e função da autoridade militar do local].", "Assunto: Carta precatória.", "Anexo: Cópia da Portaria e rol de perguntas."], [
      `Nos termos do art. 361 do Código de Processo Penal Militar, solicito de Vossa Senhoria que se digne notificar e inquirir, ou designar oficial que inquira, ${v(d.pessoa, "nome da testemunha")}, [onde serve ou reside], conforme o rol de perguntas em anexo, a fim de instruir o Inquérito Policial Militar nº ${num(d)}, do qual sou Encarregado.`,
      "Solicito, ainda, que o respectivo termo seja remetido a este Encarregado até [data].",
    ]),
  },
  {
    id: "pericia", fase: F3, titulo: "Pedido de perícia, exame ou documento", quem: "encarregado", modelo: "Baseado no ofício do IPM do 18º BPM", fonte: "18bpm", base: "CPPM, art. 13", repete: true,
    quando: "Quando precisar de laudo, orçamento, imagens, escala ou outro documento.",
    oque: "Pede ao órgão certo a prova que falta. Diga exatamente o que quer saber.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, "Ao: Sr. [autoridade ou órgão].", "Assunto: Solicitação.", `Anexo: 01 (uma) cópia da Portaria nº ${port(d)}.`], [
      `${designado(d)}, solicito de Vossa Senhoria [descrever a perícia, o exame ou o documento], a fim de servir como peça no Inquérito Policial Militar do qual sou Encarregado.`,
    ]),
  },

  /* ---------- 4. prazo ---------- */
  {
    id: "pedido_prorrogacao", fase: F4, titulo: "Pedido de prorrogação de prazo", quem: "encarregado", modelo: MCP, fonte: "cppm", base: "CPPM, art. 20, § 1º", prazo: "peça antes de o prazo acabar",
    quando: "Só com o indiciado solto, se faltar exame, perícia ou diligência indispensável.",
    oque: "São no máximo mais 20 dias, uma vez. Cite o que ainda está pendente: a portaria de delegação exige.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Prorrogação de prazo de IPM."], [
      `Tendo sido designado para proceder ao Inquérito Policial Militar nº ${num(d)}, instaurado pela Portaria nº ${port(d)}, e considerando que se encontram pendentes [citar os exames, perícias, documentos ou diligências pendentes], indispensáveis à elucidação do fato, solicito de Vossa Senhoria a prorrogação do prazo por mais 20 (vinte) dias, nos termos do art. 20, § 1º, do Código de Processo Penal Militar.`,
    ]),
  },
  {
    id: "portaria_prorrogacao", fase: F4, titulo: "Portaria de prorrogação", quem: "autoridade", modelo: MCP, fonte: "cppm", base: "CPPM, art. 20, § 1º",
    quando: "Quando a prorrogação for concedida.",
    oque: "Concede até 20 dias. Publique e junte a cópia aos autos.",
    texto: (d) => ["# PORTARIA DE PRORROGAÇÃO DE PRAZO", `> INQUÉRITO POLICIAL MILITAR Nº ${num(d)}`, "",
      "O Comandante do 18º Batalhão de Polícia Militar, no uso de suas atribuições legais, com fulcro no art. 20, § 1º, do Código de Processo Penal Militar, e considerando o teor do Ofício nº [nº do ofício] – IPM, de [data],",
      "> RESOLVE",
      `Art. 1º Conceder ao ${comDados(d.encarregado, "posto e nome")}, Encarregado do Inquérito Policial Militar nº ${num(d)}, 20 (vinte) dias de prorrogação de prazo, a contar de [data], para conclusão dos trabalhos.`,
      "Art. 2º Esta Portaria entra em vigor na data de sua publicação.", "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },

  /* ---------- 5. encerramento ---------- */
  {
    id: "relatorio", fase: F5, titulo: "Relatório", quem: "encarregado", modelo: MCP, fonte: "cppm", base: "CPPM, art. 22",
    oque: "O Código pede: as diligências feitas, as pessoas ouvidas, os resultados e o dia, a hora e o lugar do fato. No fim, diga se há transgressão a punir ou indício de crime.",
    texto: (d) => ["# RELATÓRIO", "", "~ 1. INTRODUÇÃO",
      `O presente Inquérito Policial Militar foi instaurado por determinação do Senhor ${cmt(d)}, ${CMT}, através da Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}, com vistas a apurar ${objeto(d)}, fato ocorrido no dia [data], por volta das [hora], em [local].`,
      "", "~ 2. DILIGÊNCIAS REALIZADAS",
      "Foram realizadas as seguintes diligências: [relacionar ofícios, juntadas, exames e perícias, com as fls.].",
      "", "~ 3. PESSOAS OUVIDAS",
      "Foram ouvidos: o ofendido [nome] (fls. [nº]), as testemunhas [nomes] (fls. [nº]) e o indiciado [nome] (fls. [nº]).",
      "", "~ 4. RESULTADOS OBTIDOS",
      "Da análise das peças que compõem os autos, apurou-se que [narrar o fato apurado, com dia, hora, lugar, circunstâncias, e a prova de cada ponto, citando as fls.].",
      "", "~ 5. CONCLUSÃO",
      "Em face do exposto e do que dos autos consta, conclui-se que [há / não há] indícios de crime [militar / comum], [indicar o dispositivo e o autor, se houver], e que [há / não há] transgressão disciplinar a punir, [indicar qual e por quem], visto que [fundamentar].",
      "[Se houver indício de crime: manifestar-se, com justificativa, sobre a conveniência da prisão preventiva do indiciado, nos termos legais]",
      "", quartel(d), assina(enc(d), ENC)].join("\n"),
  },
  {
    id: "termo_remessa", fase: F5, titulo: "Termo de recebimento e remessa", quem: "escrivao", modelo: M18, fonte: "18bpm",
    oque: "Último ato do escrivão: recebe os autos do encarregado e registra a remessa ao comandante.",
    texto: (d) => ["# RECEBIMENTO", `${aosDias(d.hoje)}, recebi estes Autos do Senhor Encarregado do Inquérito Policial Militar.`, assina(esc(d), "Escrivão"),
      "", "# REMESSA", `${aosDias(d.hoje)}, faço remessa destes Autos ao Senhor ${cmt(d)}, Comandante do 18º Batalhão de Polícia Militar, do que para constar lavrei o presente termo.`,
      assina(esc(d), "Escrivão")].join("\n"),
  },
  {
    id: "remessa", fase: F5, titulo: "Ofício de remessa dos autos", quem: "encarregado", modelo: M18, fonte: "18bpm", base: "CPPM, art. 22, § 1º",
    oque: "Entrega o IPM ao comandante: uma via integral em papel e uma digital.",
    texto: (d) => of(d, [`Do: ${enc(d)}, ${ENC}.`, `Ao: Sr. ${cmt(d)}, ${CMT}.`, "Assunto: Remessa de Autos de IPM.", "Anexo: [nº] volume(s) de Autos de IPM, com [nº] folhas numeradas e rubricadas, e 01 (uma) via digital."], [
      `Remeto a Vossa Senhoria os Autos do Inquérito Policial Militar mandado proceder através da Portaria nº ${port(d)}, datada de ${v(d.dataPortaria, "data da portaria")}, com objetivo de apurar ${objeto(d)}.`,
    ]),
  },

  /* ---------- 6. solução ---------- */
  {
    id: "solucao", fase: F6, titulo: "Solução de IPM", quem: "autoridade", modelo: M18, fonte: "18bpm", base: "CPPM, arts. 22, § 1º, 23 e 24",
    oque: "O comandante concorda ou não com a conclusão. Atenção: ele não pode mandar arquivar os autos do IPM, mesmo sem crime (art. 24). O que se arquiva no batalhão é a cópia.",
    texto: (d) => [`# SOLUÇÃO DE INQUÉRITO POLICIAL MILITAR Nº ${num(d)}`, "",
      `Trata-se de procedimento que tem como encarregado o ${comDados(d.encarregado, "posto e nome")}, lotado no 18º BPM, conforme Portaria de Inquérito Policial Militar nº ${port(d)}, de ${v(d.dataPortaria, "data da portaria")}, com vistas a apurar ${objeto(d)}.`,
      "O encarregado concluiu que [HÁ / NÃO HÁ] indícios de prática de crime [militar / comum] por parte [do investigado / dos investigados].",
      "Face ao acima exposto e do que dos autos consta, RESOLVO:",
      "~ a) [Concordar / Discordar] com o Relatório do Encarregado de Inquérito Policial Militar, por entender que [fundamentar];",
      "~ b) Publicar em Boletim [Interno / Reservado] o Relatório e a Solução de Inquérito Policial Militar;",
      "~ c) Remeter cópia integral dos autos, relatório e solução, via digital pela plataforma SEI!, ao Sr. Cel QOPM Diretor de Pessoal da PMMA;",
      "~ d) Remeter os autos do Inquérito Policial Militar à Justiça Militar do Estado, nos termos do art. 23 do Código de Processo Penal Militar;",
      "~ e) [Remeter uma via, em forma digital, ao Ministério Público de (comarca) — se houve requisição];",
      "~ f) Arquivar uma cópia do presente Inquérito Policial Militar no Arquivo Geral desta Unidade para fins de controle interno.",
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "remessa_justica", fase: F6, titulo: "Remessa dos autos à Justiça Militar", quem: "autoridade", modelo: MCP, fonte: "cppm", base: "CPPM, arts. 23 e 24",
    oque: "Os autos originais seguem à Justiça, com os objetos que interessam à prova. Confira com a DP/3 se a remessa é direta ou pela Diretoria de Pessoal.",
    texto: (d) => oficio(d, "18º BPM", [`Do: Sr. ${cmt(d)}, ${CMT}.`, "Ao: Exmo. Sr. Juiz de Direito da Auditoria da Justiça Militar do Estado do Maranhão.", "Assunto: Remessa de autos de Inquérito Policial Militar.", "Anexo: Autos de IPM, com [nº] volume(s) e [nº] folhas."], [
      `Nos termos do art. 23 do Código de Processo Penal Militar, remeto a Vossa Excelência os autos do Inquérito Policial Militar nº ${num(d)}, instaurado pela Portaria nº ${port(d)}, com a respectiva solução, para as providências cabíveis.`,
      "[Relacionar os instrumentos e objetos que acompanham os autos, se houver]",
    ], cmt(d), CMT),
  },
];
