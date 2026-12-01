/* =========================================================================
   FOLHA DA TELA -> PDF (no navegador)

   Para documentos que o SIGEP desenha em HTML (ex.: a parte diária do Livro do
   Graduado): a folha vira imagem (html-to-image, o próprio motor do navegador
   desenha) e vai para um PDF A4 (jsPDF). Folha mais alta que uma página é
   fatiada em várias. Nada sai do computador de quem clica.
   ========================================================================= */

export async function baixarElementoComoPdf(el: HTMLElement, nomeArquivo: string): Promise<void> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const largura = el.offsetWidth;
  const altura = el.scrollHeight;
  const img = await toJpeg(el, {
    pixelRatio: 2, backgroundColor: "#ffffff", quality: 0.92, cacheBust: false, skipFonts: true,
    width: largura, height: altura,
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  const alturaMm = (altura / largura) * 210;
  const paginas = Math.max(1, Math.ceil(alturaMm / 297 - 0.02)); // folga: não abrir página só com a borda
  for (let i = 0; i < paginas; i++) {
    if (i > 0) pdf.addPage("a4", "portrait");
    pdf.addImage(img, "JPEG", 0, -i * 297, 210, alturaMm);
  }
  pdf.save(nomeArquivo.toLowerCase().endsWith(".pdf") ? nomeArquivo : `${nomeArquivo}.pdf`);
}
