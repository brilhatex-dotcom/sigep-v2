/* =========================================================================
   PASSO A PASSO DOS PROCEDIMENTOS — o roteiro didático de cada aba

   · SINDICÂNCIA: Manual de Sindicância da PMMA (MPAD-PMMA-001-2022), arts.
     14 a 18 (instauração e instrução), 55 a 57 (prazos) e os modelos dos
     Apêndices I a XXXVIII.
   · IPM: Código de Processo Penal Militar (Decreto-Lei nº 1.002/1969),
     arts. 9º a 28.
   · FATD: o rito do Anexo IV do Regulamento Disciplinar do Exército (aplicado à PMMA pelo art.
     166 da Lei nº 6.513/1995, como lembra o próprio Manual).
   · IPS: Portaria nº 080/2025-GCG, de 11/11/2025 (Instruções Gerais da IPS).
   Cada passo diz O QUE fazer, QUEM faz, o PRAZO (quando há) e o MODELO.
   ========================================================================= */

export type Passo = {
  titulo: string;
  oQue: string;
  quem?: string;
  prazo?: string;
  modelo?: string;   // apêndice do Manual / peça do SIGEP
  base?: string;     // artigo
  dica?: string;
};

export type Roteiro = { titulo: string; fonte: string; resumoPrazos?: string[]; passos: Passo[]; aviso?: string };

export const ROTEIROS: Record<string, Roteiro> = {
  sindicancia: {
    titulo: "Sindicância — do início ao fim",
    fonte: "Manual de Sindicância da PMMA (MPAD-PMMA-001-2022)",
    resumoPrazos: [
      "30 dias corridos, contados do recebimento da portaria publicada (art. 55)",
      "Até 2 prorrogações de 30 dias — pedir com 5 dias de antecedência (art. 55, § 3º)",
      "Notificar o sindicado 3 dias úteis antes de cada diligência (art. 56)",
      "Defesa prévia: 3 dias úteis · Alegações finais: 5 dias corridos (art. 57)",
    ],
    passos: [
      { titulo: "Portaria de delegação", quem: "Autoridade delegante", base: "art. 14",
        oQue: "A autoridade competente delega a sindicância e publica em boletim (BI, BG ou BR). A portaria traz a síntese dos fatos, local, data, o sindicante, o escrivão (se houver), a vítima e o acusado (se houver).",
        modelo: "Apêndice II — Portaria de delegação" },
      { titulo: "Portaria de instauração", quem: "Sindicante", base: "art. 15, I",
        oQue: "Ao receber a delegação, o sindicante lavra a portaria de instauração. O prazo de 30 dias começa no dia em que ele recebe a portaria já publicada.",
        modelo: "Apêndice III — Portaria de instauração (no SIGEP: 📄 Peças → Portaria de instauração)" },
      { titulo: "Cópia à Diretoria de Pessoal", quem: "Sindicante", base: "art. 15, II", prazo: "5 dias corridos",
        oQue: "Enviar por meio eletrônico a cópia da portaria de instauração à Diretoria de Pessoal, para controle." },
      { titulo: "Termo de abertura e juntada da delegação", quem: "Sindicante", base: "art. 15, III",
        oQue: "Lavrar o termo de abertura e juntar a portaria de delegação aos autos.",
        modelo: "Apêndices IX (termo de abertura) e X (juntada da portaria de delegação)" },
      { titulo: "Autuação (capa)", quem: "Sindicante / escrivão", base: "art. 15, IV",
        oQue: "Montar a capa com o número da sindicância, posto e nome do sindicante, do sindicado e do escrivão, o resumo do objeto, o local e o ano.",
        modelo: "Apêndice I — Capa (no SIGEP: 📄 Peças → Autuação)" },
      { titulo: "Designar o escrivão", quem: "Sindicante", base: "art. 15, V",
        oQue: "Quando couber, designar o escrivão e lavrar o termo de compromisso dele.",
        modelo: "Apêndices XI (designação) e XII (compromisso) — no SIGEP: Portaria de designação de escrivão" },
      { titulo: "Notificar o sindicado", quem: "Sindicante, por meio do comandante do sindicado", base: "arts. 15, VI, 56 e 57", prazo: "defesa prévia em 3 dias úteis",
        oQue: "A primeira notificação vai pelo comandante da unidade do sindicado: ele toma conhecimento do fato, pode acompanhar os atos, apresentar defesa prévia, arrolar testemunhas e juntar documentos.",
        modelo: "Apêndices XV (comunicação ao comandante) e XVI (notificação prévia) — no SIGEP: Notificação" },
      { titulo: "Ouvir as pessoas — nesta ordem", quem: "Sindicante e escrivão", base: "arts. 18 a 25",
        oQue: "1º o denunciante ou ofendido; 2º as testemunhas do denunciante/ofendido; 3º as testemunhas do sindicado; por último, o sindicado (qualificação e interrogatório). Depoimentos em dia de expediente, das 8h às 18h, no máximo 4 horas seguidas.",
        modelo: "Apêndices XXII (depoimento de testemunha), XXIII (qualificação e interrogatório), XVIII e XIX (apresentação de testemunha militar / civil), XXV (acareação), XX (carta precatória)",
        dica: "Avise o sindicado de cada oitiva com 3 dias úteis de antecedência. Testemunha militar é requisitada pelo comandante dela." },
      { titulo: "Juntar provas e documentos", quem: "Sindicante / escrivão", base: "art. 15, VII a IX",
        oQue: "Juntar tudo em ordem cronológica, numerando e rubricando as folhas no canto superior direito. Pedir perícias, avaliações e pareceres quando precisar.",
        modelo: "Apêndices XIV (certidão e juntada) e XXXI (juntada de documentos recebidos)" },
      { titulo: "Prorrogação de prazo (se precisar)", quem: "Sindicante pede · autoridade delegante concede", base: "art. 55", prazo: "pedir com 5 dias de antecedência",
        oQue: "Só por força maior, complexidade, extrema dificuldade ou perícia pendente. Até 2 prorrogações de 30 dias. Sem resposta até o fim do prazo, o pedido se presume atendido e o trabalho segue.",
        modelo: "Apêndices XXI (pedido) e V (portaria de prorrogação) — no SIGEP: Portaria de prorrogação de prazo" },
      { titulo: "Volumes (a cada 200 folhas)", quem: "Escrivão", base: "art. 15, X e XI",
        oQue: "Quando os autos chegarem a 200 folhas, encerrar o volume e abrir o seguinte.",
        modelo: "Apêndices XXVI (encerramento) e XXVII (abertura de volume)" },
      { titulo: "Encerrar a instrução e pedir alegações finais", quem: "Sindicante", base: "arts. 15, XII e 57, § 2º", prazo: "alegações finais em 5 dias corridos",
        oQue: "Lavrar o termo de encerramento da instrução e notificar o sindicado para ver os autos e apresentar alegações finais. Se não apresentar, certificar nos autos.",
        modelo: "Apêndices XXVIII (encerramento da instrução), XXIX (notificação para alegações finais) e XXX (certidão)" },
      { titulo: "Relatório", quem: "Sindicante", base: "art. 15, XIII a XV",
        oQue: "Em quatro partes: introdução, diligências realizadas, parte expositiva (análise das provas) e parte conclusiva (o parecer: crime militar ou comum, transgressão, prejuízo ao erário e providências sugeridas). A sindicância especial e a de bravura têm itens próprios.",
        modelo: "Apêndice XXXIII — Relatório (no SIGEP: 📄 Peças → Relatório)" },
      { titulo: "Termo de encerramento e remessa", quem: "Sindicante", base: "arts. 15, XVI e 16", prazo: "remeter em 5 dias",
        oQue: "Encerrar os trabalhos e enviar uma via integral dos autos à autoridade delegante, em papel e em PDF.",
        modelo: "Apêndices XXXIV (termo de encerramento) e XXXV (documento de remessa)" },
      { titulo: "Solução e homologação", quem: "Autoridade delegante", base: "arts. 16, parágrafo único, e 17",
        oQue: "A autoridade dá a solução (ou manda fazer diligências complementares) e envia cópia integral à Diretoria de Pessoal em 5 dias. Em certos casos (material da Fazenda, conselho, movimentação, bravura) a remessa é física e digital.",
        modelo: "Apêndices XXXVII (solução), XXXVI (diligências complementares) e XXXVIII (homologação) — no SIGEP: Solução" },
    ],
  },

  ipm: {
    titulo: "Inquérito Policial Militar — do início ao fim",
    fonte: "Código de Processo Penal Militar (Decreto-Lei nº 1.002/1969), arts. 9º a 28",
    resumoPrazos: [
      "40 dias se o indiciado estiver solto · 20 dias se estiver preso (art. 20)",
      "Prorrogação de até 20 dias pela autoridade militar superior, só com o indiciado solto (art. 20, § 1º)",
    ],
    aviso: "Roteiro pelo CPPM. Os modelos no padrão do 18º BPM entram quando você mandar um IPM completo do acervo.",
    passos: [
      { titulo: "Portaria de instauração", quem: "Autoridade militar (ou o oficial delegado)", base: "arts. 9º e 10",
        oQue: "O IPM começa por portaria, de ofício ou por determinação/requisição, com o fato a apurar e o encarregado designado.",
        modelo: "No SIGEP: 📄 Peças → Portaria de instauração" },
      { titulo: "Designar e compromissar o escrivão", quem: "Encarregado", base: "art. 11",
        oQue: "Se o indiciado for oficial, o escrivão é 1º ou 2º tenente; nos demais casos, sargento ou subtenente. O escrivão presta compromisso de manter o sigilo e cumprir fielmente o encargo.",
        modelo: "No SIGEP: Portaria de designação de escrivão" },
      { titulo: "Autuação e juntada", quem: "Escrivão",
        oQue: "Autuar a portaria e os documentos que a acompanham e juntar, em ordem, tudo o que for produzido.",
        modelo: "No SIGEP: Autuação · Juntada" },
      { titulo: "Diligências", quem: "Encarregado", base: "art. 13",
        oQue: "Ouvir o ofendido, o indiciado e as testemunhas; fazer reconhecimento de pessoas e coisas e acareações; determinar exames de corpo de delito e outras perícias; reconstituição, se cabível; juntar documentos.",
        modelo: "No SIGEP: Termo de declarações · Notificação" },
      { titulo: "Controlar o prazo", quem: "Encarregado", base: "art. 20", prazo: "40 dias (solto) · 20 dias (preso)",
        oQue: "Contar o prazo e, se precisar, pedir a prorrogação de até 20 dias à autoridade superior antes do vencimento.",
        modelo: "No SIGEP: Portaria de prorrogação de prazo" },
      { titulo: "Relatório", quem: "Encarregado", base: "art. 22",
        oQue: "Relatório minucioso do que foi apurado, dizendo se há infração disciplinar a punir ou indício de crime, e indicando o autor, se houver.",
        modelo: "No SIGEP: 📄 Peças → Relatório" },
      { titulo: "Remessa e solução", quem: "Encarregado · autoridade que delegou", base: "arts. 22, § 1º, e 23",
        oQue: "Os autos vão à autoridade que delegou, que homologa ou não a conclusão (solução) e encaminha o inquérito à Justiça Militar.",
        modelo: "No SIGEP: Solução" },
    ],
  },

  fatd: {
    titulo: "FATD — do fato ao arquivamento",
    fonte: "Regulamento Disciplinar do Exército (RDE), Anexo IV, aplicado à PMMA pelo art. 166 da Lei nº 6.513/1995",
    resumoPrazos: [
      "Defesa: 3 dias úteis do ciente (RDE, Anexo IV, 4, “a”)",
      "Reconsideração de ato: 5 dias úteis da ciência da decisão; resposta em 10 dias úteis (art. 53)",
      "Recurso disciplinar: 5 dias úteis; encaminhar ao superior em 3 dias úteis (art. 54)",
    ],
    aviso: "Abra o 🧭 Passo a passo de cada FATD para ter as peças já preenchidas.",
    passos: [
      { titulo: "Fato comunicado", quem: "Quem presenciou / chefe imediato", base: "Anexo IV, 5, “a”",
        oQue: "O fato chega por parte ou outro documento, com data, local, quem estava e o que aconteceu.",
        modelo: "🧭 Passo a passo → Parte" },
      { titulo: "Formulário e ciente do militar", quem: "P/1", prazo: "3 dias úteis para a defesa", base: "Anexo IV, 4, “a”",
        oQue: "Imprimir 2 vias. O militar assina e data o ciente na 1ª e fica com a 2ª.",
        modelo: "📄 FATD (Word ou PDF)",
        dica: "Ao lançar a data do ciente no cadastro, o SIGEP calcula o prazo e avisa quando estiver acabando." },
      { titulo: "Defesa", quem: "O militar arrolado", base: "art. 35 e Anexo IV, 4, “b” a “d”",
        oQue: "Ele escreve a defesa no verso do formulário. Se não quiser, declara isso do próprio punho. Se o prazo passar em branco, a P/1 certifica com duas testemunhas.",
        modelo: "🧭 Passo a passo → Defesa, Declaração ou Certidão" },
      { titulo: "Conclusão e decisão", quem: "Comandante", base: "arts. 16 a 24 e 37",
        oQue: "Analisar o fato e cada argumento da defesa, ver se há causa de justificação, atenuantes e agravantes, classificar a transgressão (leve, média ou grave) e decidir. A decisão vai de próprio punho no formulário.",
        modelo: "🧭 Passo a passo → Conclusão da apuração e Decisão" },
      { titulo: "Publicação", quem: "P/1", base: "art. 34",
        oQue: "Publicar a nota de punição ou de arquivamento em boletim. Advertência não se publica: só se registra na ficha disciplinar individual.",
        modelo: "🧭 Passo a passo → Nota de punição, de arquivamento ou Registro de advertência" },
      { titulo: "Ciência da decisão e recursos", quem: "P/1 · o militar", prazo: "5 dias úteis para pedir reconsideração", base: "arts. 52 a 54",
        oQue: "Dar ciência da decisão ao militar, por escrito. É dela que corre o prazo para recorrer.",
        modelo: "🧭 Passo a passo → Ciência da decisão" },
      { titulo: "Arquivar", quem: "P/1", base: "Anexo IV, 6, “d”",
        oQue: "Guardar o processo na unidade do militar e marcar o FATD como Concluído no SIGEP." },
    ],
  },


  ips: {
    titulo: "IPS — Investigação Preliminar Sumária",
    fonte: "Portaria nº 080/2025-GCG, de 11/11/2025",
    resumoPrazos: ["15 dias corridos do recebimento do despacho", "+ 15 dias, uma vez só, pedidos 72 horas antes"],
    passos: [
      { titulo: "Despacho de instauração", oQue: "Serve para fato sem autoria ou sem prova mínima. O comandante instaura por despacho (não por portaria), registra o número e não precisa publicar.", quem: "Comandante", modelo: "Anexo B da Portaria 080/2025", base: "arts. 1º a 4º", dica: "Se já há indício de autoria e prova, a IPS é dispensada: abra direto o FATD, a sindicância ou o IPM." },
      { titulo: "Oficial responsável", oQue: "As diligências são feitas só por oficial. Ele pode ter um escrivão, se o comandante quiser.", quem: "Comandante", base: "art. 5º", dica: "O militar investigado não deve ser avisado de que existe a IPS." },
      { titulo: "Diligências", oQue: "Identificar possíveis autores, ir ao local, buscar imagens, exames, escalas, fotos e documentos.", quem: "Oficial responsável", prazo: "15 dias corridos", base: "arts. 6º e 7º" },
      { titulo: "Oitivas: em regra, não", oQue: "É proibido ouvir pessoas na IPS. Só em caso excepcional, sem outra prova possível, e com pedido escrito autorizado pelo comandante.", quem: "Oficial responsável", base: "art. 7º, §§ 1º e 2º" },
      { titulo: "Relatório", oQue: "Conta o fato, as diligências e os indícios, e opina: arquivar ou abrir FATD, sindicância, IPM ou conselho.", quem: "Oficial responsável", modelo: "Modelo de Relatório da Portaria 080/2025", base: "art. 9º" },
      { titulo: "Remessa e solução", oQue: "O oficial entrega os autos por ofício e o comandante decide: arquiva, manda abrir o procedimento ou representa ao Comando-Geral.", quem: "Comandante", base: "arts. 10 e 11" },
    ],
  },
};
