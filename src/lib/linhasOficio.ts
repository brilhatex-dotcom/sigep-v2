// Medidas do ofício do 18º BPM em vigésimos de ponto (twips).
export function linhasOficio(texto: string) {
  const linhas = texto.trim().split(/\r?\n/).map(l => l.trim());
  const fim = linhas.length - 1;
  const fecho = linhas.findIndex(l => /^(atenciosamente|respeitosamente)[,.]?$/i.test(l));
  return linhas.map((texto, i) => {
    const data = i === 0 && /^Presidente Dutra/i.test(texto);
    const numero = /^Of[ií]cio\s/i.test(texto);
    const campo = texto.match(/^(Do|Da|Ao|À|Assunto|Ref\.?|Referência|Anexo):\s*/i)?.[0] || "";
    const assinatura = i > (fecho < 0 ? 1 : fecho) && i >= fim - 1 && !!texto && !campo;
    const corpo = !data && !numero && !campo && !assinatura;
    const detalhe = corpo && /^(Data|Horário|Local|Finalidade):/i.test(texto);
    return {
      texto, campo, negrito: data || numero || (assinatura && i === fim - 1),
      alinhamento: data || assinatura ? "center" as const : corpo ? "justify" as const : "left" as const,
      esquerda: campo ? 3900 : detalhe ? 1418 : 0,
      recuo: corpo && !detalhe && texto ? 1418 : 0,
      altura: corpo && texto ? 360 : 240,
      antes: data || (assinatura && i === fim - 1) ? 240 : 0,
      depois: data ? 240 : 0,
      manter: i === fecho || i === fim - 1 || (fecho >= 0 && i > fecho && i < fim),
    };
  });
}
