import { createHash } from "crypto";
import type { AssinaturaPdf } from "@/lib/permutaFormularioComum";

/* =========================================================================
   Assinaturas DIGITAIS de um PDF (gov.br / ICP-Brasil).
   Cada assinatura fica gravada no arquivo com o certificado de quem assinou —
   e o nome completo está no certificado. Aqui se lê quem assinou e se o
   trecho assinado continua igual (o resumo do conteúdo bate com o que foi
   assinado). NÃO valida a cadeia do certificado: a prova oficial continua
   sendo o validar.iti.gov.br.
   ========================================================================= */

const CN = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]); // OID 2.5.4.3 (nome comum)

function nomesDoCertificado(der: Buffer): string[] {
  const out: string[] = [];
  for (let i = der.indexOf(CN); i >= 0; i = der.indexOf(CN, i + 1)) {
    let p = i + CN.length;
    const tipo = der[p++];
    let n = der[p++];
    if (n === 0x81) n = der[p++];
    if (!n || n > 255 || p + n > der.length) continue;
    const b = der.subarray(p, p + n);
    if (tipo === 0x1e) { let s = ""; for (let k = 0; k + 1 < b.length; k += 2) s += String.fromCharCode(b.readUInt16BE(k)); out.push(s); }
    else out.push(b.toString(tipo === 0x0c ? "utf8" : "latin1"));
  }
  return out;
}

const DE_AUTORIDADE = /^(AC\b|AUTORIDADE|CARIMBO|SERVIDOR DE CARIMBO|SCT\b|ACT\b)/i;

export function assinaturasDoPdf(pdf: Buffer): AssinaturaPdf[] {
  const out: AssinaturaPdf[] = [];
  const txt = pdf.toString("latin1");
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  for (let m = re.exec(txt); m && out.length < 10; m = re.exec(txt)) {
    const [a, l, c, d] = m.slice(1).map(Number);
    if (a !== 0 || c < a + l || c + d > pdf.length) continue;
    const hex = /<([0-9A-Fa-f\s]+)>/.exec(txt.slice(a + l, c));
    if (!hex) continue;
    const der = Buffer.from(hex[1].replace(/\s+/g, ""), "hex");
    const nomes = nomesDoCertificado(der);
    // "FULANO DE TAL:12345678900" (ICP-Brasil): o CPF não é guardado
    const nome = (nomes.find((n) => !DE_AUTORIDADE.test(n.trim())) || "").split(":")[0].trim();
    if (!nome) continue; // carimbo do tempo etc.: não é assinatura de pessoa
    const partes = [pdf.subarray(a, a + l), pdf.subarray(c, c + d)];
    const integra = ["sha256", "sha512", "sha384", "sha1"].some((alg) => {
      const h = createHash(alg);
      partes.forEach((x) => h.update(x));
      return der.includes(h.digest());
    });
    out.push({ nome, govbr: nomes.some((n) => /governo federal do brasil/i.test(n)), integra });
  }
  return out;
}
