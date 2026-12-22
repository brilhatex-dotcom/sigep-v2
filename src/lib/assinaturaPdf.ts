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

const ehGovbr = (nomes: string[]) => nomes.some((n) => /governo federal do brasil/i.test(n));

/* O /Contents do mesmo dicionário do ByteRange (vem logo depois ou logo antes). */
function contentsPerto(txt: string, i: number): RegExpExecArray | null {
  const fim = txt.indexOf("endobj", i);
  const ini = txt.lastIndexOf(" obj", i);
  return /\/Contents\s*<([0-9A-Fa-f\s]{200,})>/.exec(txt.slice(Math.max(0, ini), fim < 0 ? i + 200_000 : fim));
}

/* Além dos brasões do modelo (3), há mais alguma imagem? É a assinatura feita
   à mão no celular, ou a marca de uma assinatura que se perdeu. */
export function temImagemExtra(pdf: Buffer): boolean {
  const txt = pdf.toString("latin1");
  const imagens = (txt.match(/\/Subtype\s*\/Image\b/g) || []).length;
  const mascaras = new Set(txt.match(/\/SMask\s+\d+\s+\d+\s+R/g) || []).size;
  return imagens - mascaras > 3;
}

const DE_AUTORIDADE = /^(AC\b|AUTORIDADE|CARIMBO|SERVIDOR DE CARIMBO|SCT\b|ACT\b)/i;

export function assinaturasDoPdf(pdf: Buffer): AssinaturaPdf[] {
  const out: AssinaturaPdf[] = [];
  const txt = pdf.toString("latin1");
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  for (let m = re.exec(txt); m && out.length < 10; m = re.exec(txt)) {
    const [a, l, c, d] = m.slice(1).map(Number);
    /* No lugar certo, a assinatura está no "buraco" entre os dois trechos. Se
       não está, o PDF foi salvo de novo por outro aplicativo (CamScanner,
       leitor do celular): a assinatura continua no arquivo, ao lado do
       ByteRange, mas já não dá para provar que o conteúdo é o mesmo. */
    const noLugar = a === 0 && c >= a + l && c + d <= pdf.length ? /^\s*<([0-9A-Fa-f\s]+)>\s*$/.exec(txt.slice(a + l, c)) : null;
    const hex = noLugar ?? contentsPerto(txt, m.index);
    if (!hex) continue;
    const der = Buffer.from(hex[1].replace(/\s+/g, ""), "hex");
    const nomes = nomesDoCertificado(der);
    // "FULANO DE TAL:12345678900" (ICP-Brasil): o CPF não é guardado
    const nome = (nomes.find((n) => !DE_AUTORIDADE.test(n.trim())) || "").split(":")[0].trim();
    if (!nome) continue; // carimbo do tempo etc.: não é assinatura de pessoa
    if (!noLugar) { out.push({ nome, govbr: ehGovbr(nomes), integra: false, resalvo: true }); continue; }
    const partes = [pdf.subarray(a, a + l), pdf.subarray(c, c + d)];
    const integra = ["sha256", "sha512", "sha384", "sha1"].some((alg) => {
      const h = createHash(alg);
      partes.forEach((x) => h.update(x));
      return der.includes(h.digest());
    });
    out.push({ nome, govbr: ehGovbr(nomes), integra });
  }
  return out;
}
