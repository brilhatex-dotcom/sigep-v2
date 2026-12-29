import { lerEncargos } from "@/lib/encargos";
import { enviarParaAdmins, enviarParaEfetivos } from "@/lib/push";

/* Avisos no celular do 1/3 de férias. Sem nome nem dado de ninguém no texto:
   ele aparece na tela bloqueada. */

export async function avisarP1(req: string): Promise<void> {
  try {
    const mapa = await lerEncargos();
    const p1 = Object.keys(mapa).filter((id) => mapa[id] === "chefe_p1" || mapa[id] === "aux_p1");
    const n = { title: "📄 1/3 de férias", body: "Chegaram documentos para conferir.", url: `/requerimentos/${req}`, tag: `terco-${req}` };
    await (p1.length ? enviarParaEfetivos(p1, n) : enviarParaAdmins(n));
  } catch (e) { console.error("[terco] aviso", e); }
}

export async function avisarRequerente(efetivoId: string, req: string, o: "aceito" | "devolvido" | "no_sei"): Promise<void> {
  const body = {
    aceito: "Seus documentos estão certos. Agora é com a P/1.",
    devolvido: "Um documento precisa ser corrigido. Toque para ver.",
    no_sei: "Seu pedido foi lançado no SEI.",
  }[o];
  await enviarParaEfetivos([efetivoId], { title: "📄 Seu 1/3 de férias", body, url: `/requerimentos/${req}`, tag: `terco-${req}` }).catch(() => {});
}
