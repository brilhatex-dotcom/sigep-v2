/* Fotos do celular -> um PDF (uma foto por folha A4), feito no próprio
   aparelho. Diminui a foto antes: uma de 8 MB vira ~400 KB sem perder a
   leitura, e sobe mesmo com internet fraca. */

const LADO = 2000;

function abrir(f: File): Promise<HTMLImageElement> {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error("Não consegui abrir uma das fotos. Tire a foto de novo ou mande em PDF.")); };
    img.src = url; // o navegador já desvira a foto (EXIF) ao desenhar
  });
}

export async function fotosParaPdf(fotos: File[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const f of fotos) {
    const img = await abrir(f);
    const k = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d");
    if (!x) throw new Error("Este aparelho não conseguiu preparar a foto. Mande em PDF.");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const deitada = c.width > c.height, [L, A] = deitada ? [297, 210] : [210, 297];
    if (!pdf) pdf = new jsPDF({ unit: "mm", format: "a4", orientation: deitada ? "landscape" : "portrait", compress: true });
    else pdf.addPage("a4", deitada ? "landscape" : "portrait");
    const e = Math.min((L - 10) / c.width, (A - 10) / c.height), w = c.width * e, h = c.height * e;
    pdf.addImage(c.toDataURL("image/jpeg", 0.82), "JPEG", (L - w) / 2, (A - h) / 2, w, h);
    c.width = c.height = 0; // devolve a memória: celular simples trava com várias fotos
  }
  if (!pdf) throw new Error("Escolha pelo menos uma foto.");
  return pdf.output("blob");
}
