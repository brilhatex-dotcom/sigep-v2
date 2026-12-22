import { type Dados, type Peca, CMT, acusado, aosDias, assina, cmt, comDados, enc, localData, maiusc, objeto, quartel, v } from "./base";

/* Peças do FATD, pelo Regulamento Disciplinar do Exército (Decreto nº
   4.346/2002), que vale na PMMA pelo art. 166 da Lei nº 6.513/1995. O rito é o
   do Anexo IV (contraditório e ampla defesa) e a nota de punição segue a
   redação das notas do 18º BPM. O formulário é o oficial do batalhão
   (components/FatdDoc), que aqui só é aberto, nunca reescrito. */

const F1 = "1. Abertura e ciência", F2 = "2. Defesa", F3 = "3. Decisão", F4 = "4. Publicação", F5 = "5. Recursos";
const RDE = "Escrito pelo RDE";
const num = (d: Dados) => v(d.numero, "nº do FATD");
const P1 = "Participante do FATD";
const timbreNota = [
  ">> PUBLIQUE-SE", ">> Em ____/____/______", ">> ______________________________", ">> CMT DO 18º BPM", "",
  "~ 4ª PARTE – JUSTIÇA E DISCIPLINA:", "~ II. DISCIPLINA:", "~ A. ALTERAÇÃO DE [PRAÇAS / OFICIAIS] PM:", "~ 1. ATO DO COMANDANTE DO 18º BPM",
];
/* O relato do FATD continua "na data de…" (é assim que o formulário começa). */
const fato = (d: Dados) => (/^\d/.test(d.objeto.trim()) ? `na data de ${objeto(d)}` : objeto(d));
const militar = (d: Dados) => `O ${acusado(d)}, do 18º BPM,`;
const processo = (d: Dados) => `(FATD nº ${num(d)}, de ${v(d.dataPortaria, "data do FATD")})`;

export const PECAS_FATD: Peca[] = [
  {
    id: "parte", fase: F1, titulo: "Parte (comunicação do fato)", quem: "encarregado", faz: "Quem presenciou ou soube do fato", modelo: RDE, fonte: "rde", base: "RDE, Anexo IV, 5, “a”",
    oque: "É o documento que dá início ao FATD. Se o fato já chegou por parte, livro, BO ou ofício, anexe esse documento em vez de escrever outro.",
    texto: (d) => ["# PARTE", "", localData(d), "",
      ">> Do: [posto/graduação e nome de quem comunica].", `>> Ao: Sr. ${cmt(d)}, ${CMT}.`, ">> Assunto: Comunicação de fato.", "",
      `Participo a Vossa Senhoria que, no dia [data], por volta das [hora] horas, em [local], o ${acusado(d)} [descrever o que aconteceu, só com fatos, sem opinião].`,
      "Presenciaram o fato: [nomes — ou “ninguém mais presenciou”].",
      "Anexos: [fotos, livro de partes, BO — ou “nenhum”].", "",
      assina("[posto/graduação e nome de quem comunica]", "[função]")].join("\n"),
  },
  {
    id: "formulario", fase: F1, titulo: "Formulário (FATD) e ciente do militar", quem: "encarregado", faz: "P/1", formulario: true,
    modelo: "Formulário oficial do 18º BPM", fonte: "18bpm", base: "RDE, Anexo IV, 4, “a” e Anexo V",
    oque: "Imprima em 2 vias. O militar assina e data o ciente na 1ª via, que volta para a P/1, e fica com a 2ª. Depois lance no cadastro a data do ciente: o prazo da defesa sai dela.",
    texto: () => "",
  },
  {
    id: "defesa", fase: F2, titulo: "Defesa do militar", quem: "encarregado", faz: "O militar arrolado", modelo: RDE, fonte: "rde", base: "RDE, art. 35 e Anexo IV, 4, “a”", prazo: "3 dias úteis do ciente",
    basta: ["renuncia", "certidao_sem_defesa"],
    oque: "Ele escreve no verso do formulário, à mão ou impresso, e assina. Pode juntar documentos e indicar testemunhas. Se faltar espaço, use esta folha. Se ele não quiser se defender ou deixar o prazo passar, use uma das duas peças do “só se precisar”: o passo fica resolvido.",
    texto: (d) => ["# JUSTIFICATIVAS / RAZÕES DE DEFESA", `> FATD Nº ${num(d)}`, "",
      `Eu, ${comDados(d.envolvido, "posto/graduação e nome do militar")}, em resposta ao FATD nº ${num(d)}, apresento as minhas razões de defesa:`,
      "[texto do próprio militar]",
      "Testemunhas: [nomes — ou “não indico”].", "Documentos juntados: [relação — ou “nenhum”].",
      "", localData(d), assina(acusado(d), "Militar arrolado")].join("\n"),
  },
  {
    id: "prorrogacao_defesa", fase: F2, titulo: "Mais prazo para a defesa", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, Anexo IV, 4, “b”",
    quando: "Exceção: só com motivo escrito, pelo tempo necessário.",
    oque: "O comandante decide e fixa a nova data. Corrija também o prazo no cadastro, para o aviso acompanhar.",
    texto: (d) => ["# DESPACHO", `> FATD Nº ${num(d)}`, "",
      `Considerando o pedido do ${acusado(d)} e que [motivo], PRORROGO até [nova data] o prazo para apresentar as alegações de defesa, nos termos do Anexo IV, item 4, letra “b”, do Regulamento Disciplinar do Exército.`,
      "Dê-se ciência ao militar.", "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "renuncia", fase: F2, titulo: "Militar não quer apresentar defesa", quem: "encarregado", faz: "O militar arrolado", modelo: RDE, fonte: "rde", base: "RDE, Anexo IV, 4, “c”",
    quando: "Se ele disser que não vai se defender.",
    oque: "Tem de ser do próprio punho, no verso do formulário. Este texto serve de modelo para ele copiar à mão.",
    texto: (d) => ["# DECLARAÇÃO", `> FATD Nº ${num(d)}`, "",
      `Eu, ${comDados(d.envolvido, "posto/graduação e nome do militar")}, declaro que tomei ciência do FATD nº ${num(d)}, que me foi concedido o prazo de três dias úteis para apresentar defesa e que não desejo apresentá-la.`,
      "", localData(d), assina(acusado(d), "Militar arrolado")].join("\n"),
  },
  {
    id: "certidao_sem_defesa", fase: F2, titulo: "Certidão de prazo sem defesa", quem: "encarregado", faz: "P/1, com 2 testemunhas", modelo: RDE, fonte: "rde", base: "RDE, Anexo IV, 4, “d”",
    quando: "Se o prazo acabou e ele não entregou nada nem desistiu por escrito.",
    oque: "Prova que a defesa foi oferecida. Exige a assinatura de duas testemunhas.",
    texto: (d) => ["# CERTIDÃO", `> FATD Nº ${num(d)}`, "",
      `CERTIFICO que ao ${acusado(d)} foi concedido o prazo de três dias úteis para apresentar defesa no FATD nº ${num(d)}, contado do ciente dado em [data do ciente], e que o prazo terminou em [data] sem que o militar apresentasse as razões de defesa ou manifestasse a renúncia a elas, permanecendo inerte.`,
      "", localData(d), assina(enc(d), P1), "@@ [NOME] | Testemunha ;; [NOME] | Testemunha"].join("\n"),
  },
  {
    id: "declaracoes", fase: F2, titulo: "Termo de declarações", quem: "encarregado", faz: "P/1", modelo: RDE, fonte: "rde", base: "RDE, art. 35, § 2º, II e III", repete: true, pessoa: "Quem vai falar?",
    quando: "Se a defesa indicar testemunha ou o militar pedir para ser ouvido.",
    oque: "O militar tem direito de ser ouvido e de produzir provas. Avise-o do dia e da hora, porque ele pode acompanhar.",
    texto: (d) => [`# TERMO DE DECLARAÇÕES QUE PRESTA ${maiusc(v(d.pessoa, "nome"))}`, `> FATD Nº ${num(d)}`, "",
      `~ ${aosDias(d.hoje)}, às [hora] horas, no Quartel do 18º BPM, em Presidente Dutra-MA, perante mim, ${enc(d)}, compareceu ${v(d.pessoa, "nome")}, [qualificar], que, perguntado sobre os fatos, DECLAROU que [declarações]. E como nada mais disse nem lhe foi perguntado, encerro o presente termo às [hora] horas, que, lido e achado conforme, vai assinado.`,
      "", assina(v(d.pessoa, "nome"), "Declarante"), assina(enc(d), P1)].join("\n"),
  },
  {
    id: "conclusao", fase: F3, titulo: "Conclusão da apuração", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, arts. 16 a 22 e Anexo IV, 4, “e”",
    oque: "Diz se a acusação e a defesa procedem. Tem de responder a cada argumento do militar. Havendo causa de justificação (art. 18), não há punição.",
    texto: (d) => ["# CONCLUSÃO", `> FATD Nº ${num(d)}`, "",
      `~ 1. O FATO: apurou-se que o ${acusado(d)}, ${fato(d)}.`,
      "~ 2. A DEFESA: o militar alegou, em síntese, que [resumo da defesa — ou “não apresentou defesa, conforme certidão / declaração”].",
      "~ 3. ANÁLISE: [responder a cada alegação e prova da defesa, dizendo por que é aceita ou não].",
      "~ 4. CAUSA DE JUSTIFICAÇÃO (art. 18): [nenhuma / inciso e motivo].",
      "~ 5. ATENUANTES (art. 19): [incisos — ou “nenhuma”].",
      "~ 6. AGRAVANTES (art. 20): [incisos — ou “nenhuma”].",
      "~ 7. ENQUADRAMENTO: [número da transgressão no Anexo I do RDE].",
      "~ 8. CLASSIFICAÇÃO (arts. 21 e 22): transgressão [leve / média / grave].",
      "Ante o exposto, concluo que as acusações [procedem / não procedem] e que as alegações de defesa [são / não são] suficientes para justificar o fato.",
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "decisao", fase: F3, titulo: "Decisão", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, arts. 24 e 37 e Anexo IV, 5, “f”",
    oque: "O comandante escreve de próprio punho no verso do formulário; o texto daqui é para copiar. Limites: leve, de advertência a 10 dias de impedimento; média, de repreensão a detenção; grave, de prisão a licenciamento ou exclusão. Depois anexe o formulário completo e assinado.",
    texto: (d) => ["# DECISÃO", `> FATD Nº ${num(d)}`, "",
      `Analisados o fato, a defesa e a conclusão da apuração, DECIDO punir o ${acusado(d)} com [advertência / impedimento disciplinar por (nº) dias / repreensão / detenção disciplinar por (nº) dias / prisão disciplinar por (nº) dias], por transgressão [leve / média / grave], prevista no nº [nº] do Anexo I do RDE.`,
      "> [OU — apague a decisão que não usar]",
      `Analisados o fato, a defesa e a conclusão da apuração, DECIDO não punir o ${acusado(d)} e determinar o arquivamento deste FATD, porque [causa de justificação do art. 18 / o fato não ficou provado / não houve transgressão].`,
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "nota_punicao", fase: F4, titulo: "Nota de punição", quem: "autoridade", modelo: "Nota de punição do 18º BPM", fonte: "18bpm", base: "RDE, art. 34 e Anexos II e IV, 6, “c”",
    basta: ["nota_sem_punicao", "advertencia"],
    oque: "É a publicação em boletim que torna a punição válida. No fim entram o número e a data do FATD. Se não houve punição ou se foi advertência, use a peça certa no “só se precisar”.",
    texto: (d) => [...timbreNota, "~ a) PUNIÇÃO DISCIPLINAR", "",
      `${militar(d)} por ter, ${fato(d)} [acerte o verbo: “por ter faltado”, “por ter deixado”]. Foi-lhe assegurado o direito de defesa por meio do FATD nº ${num(d)}, datado de ${v(d.dataPortaria, "data do FATD")}, e [o militar não apresentou argumentos que justificassem a conduta / outro resumo], tendo cometido a transgressão capitulada no item [nº] do Anexo I do Regulamento Disciplinar do Exército (RDE), Decreto nº 4.346, de 26 de agosto de 2002, com a agravante do art. 20, inciso [nº — ou apague], e a atenuante do art. 19, inciso [nº — ou apague], do mesmo Regulamento. Transgressão [leve / média / grave], fica [repreendido / detido disciplinarmente por (nº) dias / preso disciplinarmente por (nº) dias]. [Permanece / Ingressa] no comportamento [excepcional / ótimo / bom / insuficiente / mau]. ${processo(d)}`,
      "A presente punição disciplinar deverá ser cumprida no Quartel do 18º BPM, em Presidente Dutra-MA, [com / sem] prejuízo do serviço, de [data de início] a [data de término]. [apague se não houver o que cumprir]",
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "nota_sem_punicao", fase: F4, titulo: "Nota de arquivamento (sem punição)", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, art. 18, parágrafo único e art. 34, § 8º",
    quando: "Se a decisão foi não punir.",
    oque: "A causa de justificação ou de exclusão também se registra no formulário e se publica em boletim.",
    texto: (d) => [...timbreNota, "~ a) ARQUIVAMENTO DE FATD", "",
      `Foi arquivado o FATD nº ${num(d)}, datado de ${v(d.dataPortaria, "data do FATD")}, em que figurou como arrolado o ${acusado(d)}, do 18º BPM, sem aplicação de punição, por [causa de justificação do art. 18, inciso (nº), do RDE / não ter ficado provado o fato / não constituir transgressão disciplinar].`,
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "advertencia", fase: F4, titulo: "Registro de advertência", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, art. 25, § 2º e art. 34, II e § 4º",
    quando: "Se a punição foi advertência.",
    oque: "Advertência é verbal: não vai para boletim nem para as alterações. Só se registra na ficha disciplinar individual.",
    texto: (d) => ["# REGISTRO DE ADVERTÊNCIA", `> FATD Nº ${num(d)}`, "",
      `Em [data], o ${acusado(d)} foi advertido verbalmente, em caráter [reservado / ostensivo], por transgressão leve prevista no nº [nº] do Anexo I do RDE, apurada no FATD nº ${num(d)}. Registre-se na ficha disciplinar individual, nos termos do art. 25, § 2º, do mesmo Regulamento.`,
      "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "ciencia_decisao", fase: F4, titulo: "Ciência da decisão ao militar", quem: "encarregado", faz: "P/1", modelo: RDE, fonte: "rde", base: "RDE, art. 35, § 2º, VIII e art. 53, § 2º",
    oque: "A partir do dia seguinte a esta assinatura correm os 5 dias úteis para ele pedir reconsideração. Depois disso, arquive o FATD na P/1 e marque o cadastro como Concluído.",
    texto: (d) => ["# TERMO DE CIÊNCIA", `> FATD Nº ${num(d)}`, "",
      `Dou ciência ao ${acusado(d)} da decisão proferida no FATD nº ${num(d)}, publicada no [Boletim Interno nº (nº), de (data) — ou “comunicada verbalmente, por ser advertência”], cujo inteiro teor lhe foi apresentado.`,
      "Fica o militar informado de que pode requerer reconsideração de ato no prazo de cinco dias úteis, contados do dia seguinte ao desta ciência, nos termos do art. 53, § 2º, do Regulamento Disciplinar do Exército.",
      "", localData(d), assina(enc(d), P1), "~ Ciente em ____/____/______, às ____ horas.", assina(acusado(d), "Militar arrolado")].join("\n"),
  },
  {
    id: "reconsideracao", fase: F5, titulo: "Pedido de reconsideração de ato", quem: "encarregado", faz: "O militar punido", modelo: RDE, fonte: "rde", base: "RDE, art. 53", prazo: "5 dias úteis da ciência",
    quando: "Se o militar não concordar com a punição.",
    oque: "Vai para quem puniu e só pode ser feito uma vez. Anexe o pedido entregue por ele.",
    texto: (d) => ["# REQUERIMENTO DE RECONSIDERAÇÃO DE ATO", "", `>> Ao: Sr. ${cmt(d)}, ${CMT}.`, `>> Ref.: FATD nº ${num(d)}.`, "",
      `${comDados(d.envolvido, "posto/graduação e nome do militar")}, punido com [punição] pela decisão publicada no Boletim Interno nº [nº], de [data], da qual tomou ciência em [data], vem requerer a reconsideração do ato, nos termos do art. 53 do Regulamento Disciplinar do Exército, pelas razões seguintes:`,
      "[razões do próprio militar]", "Nestes termos, pede deferimento.", "", localData(d), assina(acusado(d), "Requerente")].join("\n"),
  },
  {
    id: "decisao_reconsideracao", fase: F5, titulo: "Decisão da reconsideração", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, art. 53, §§ 3º e 4º", prazo: "10 dias úteis do protocolo",
    quando: "Quando o militar pedir reconsideração.",
    oque: "O despacho é publicado em boletim. Se for negado, ele ainda pode recorrer ao superior.",
    texto: (d) => ["# DESPACHO", `> RECONSIDERAÇÃO DE ATO – FATD Nº ${num(d)}`, "",
      `No requerimento em que o ${acusado(d)} pede reconsideração da punição aplicada no FATD nº ${num(d)}, protocolado em [data], DECIDO:`,
      "[DEFERIR, para (anular / atenuar / relevar) a punição, porque (fundamentar) / INDEFERIR, porque (responder às razões apresentadas)].",
      "Publique-se em Boletim Interno e dê-se ciência ao requerente.", "", quartel(d), assina(cmt(d), CMT)].join("\n"),
  },
  {
    id: "encaminha_recurso", fase: F5, titulo: "Encaminhamento de recurso disciplinar", quem: "autoridade", modelo: RDE, fonte: "rde", base: "RDE, art. 54", prazo: "3 dias úteis do protocolo",
    quando: "Se a reconsideração for negada e o militar recorrer ao escalão superior.",
    oque: "Ele tem 5 dias úteis para recorrer, contados do dia seguinte à ciência da negativa. O recurso não pode ser segurado por falta de formalidade.",
    texto: (d) => [localData(d), "~ Ofício nº [nº do batalhão]", "", `>> Do: ${cmt(d)}, ${CMT}.`, ">> Ao: Sr. [autoridade imediatamente superior].", ">> Assunto: Encaminhamento de recurso disciplinar.", `>> Anexo: Recurso e autos do FATD nº ${num(d)}.`, "",
      `Encaminho a Vossa Senhoria, nos termos do art. 54, § 5º, do Regulamento Disciplinar do Exército, o recurso disciplinar interposto pelo ${acusado(d)}, protocolado neste Batalhão em [data], contra a decisão proferida no FATD nº ${num(d)}, acompanhado dos respectivos autos.`,
      "", "Respeitosamente,", assina(cmt(d), CMT)].join("\n"),
  },
];
