import { escrever, lerMedicao, resultado, valorConsiderado } from "@/lib/etilometro";
import type { Infracao } from "@/lib/infracoesTransito";
import { ehCelular } from "@/lib/semInternet";

/* =========================================================================
   RASCUNHO DO AUTO (AIT) — dados e conferência.
   NÃO é o auto: talão eletrônico precisa de homologação da Senatran, numeração
   do Detran e guarda no banco dele (Portaria Senatran 997/2022). Aqui o
   policial organiza, o SIGEP confere e ele copia para o talão oficial.

   PRIVACIDADE: tem nome, CNH e CPF de cidadão. Nada vai para o servidor. Fica
   no celular (no computador, só enquanto a aba está aberta), separado por
   login, e some 24 horas depois da última alteração.

   Obrigatoriedade dos campos: Portaria Senatran 354/2022, Anexo II (retificado).
   ========================================================================= */

type SimNao = "" | "s" | "n";
export type Rascunho = {
  id: string;
  ab: string;          // abordagem: dois autos do mesmo veículo têm o mesmo
  em: number;          // última alteração
  placa: string; semPlaca: boolean; chassi: string; marca: string; especie: string; deFora: boolean; pais: string;
  parou: SimNao; nome: string; habilitado: SimNao; cnh: string; cnhUf: string; cpf: string;
  local: string; rodovia: boolean; data: string; hora: string; municipio: string; uf: string;
  c: string; desc: string;
  aparelho: SimNao; apMarca: string; apModelo: string; apSerie: string; teste: string; medicao: string; limite: string; valor: string;
  obs: string; emb: string; transp: string; matricula: string;
};
type Guardado = { lista: Rascunho[]; matricula?: string };

/* ------------------------------------------------------- guardar no aparelho */

const PREFIXO = "sigep-rascunho-ait:";
const PRAZO = 24 * 60 * 60 * 1000;
const gaveta = () => (ehCelular() ? localStorage : sessionStorage);

const valido = (r: Rascunho, agora: number) => !!r && typeof r.id === "string" && typeof r.em === "number" && agora - r.em < PRAZO;

export function lerRascunhos(login: string): Guardado {
  try {
    const g = JSON.parse(gaveta().getItem(PREFIXO + login) || "null") as Guardado | null;
    return g && Array.isArray(g.lista) ? { ...g, lista: g.lista.filter((r) => valido(r, Date.now())) } : { lista: [] };
  } catch { return { lista: [] }; }
}
/** false = o aparelho não deixou guardar (sem espaço ou navegação anônima). */
export function guardarRascunhos(login: string, g: Guardado): boolean {
  try { gaveta().setItem(PREFIXO + login, JSON.stringify(g)); return true; } catch { return false; }
}
/** Apaga os vencidos de qualquer login. O AppShell chama ao abrir o SIGEP. */
export function apagarVencidos() {
  try {
    for (const g of [localStorage, sessionStorage]) {
      for (const k of Object.keys(g).filter((x) => x.startsWith(PREFIXO))) {
        const v = JSON.parse(g.getItem(k) || "null") as Guardado | null;
        const lista = (v?.lista || []).filter((r) => valido(r, Date.now()));
        if (lista.length !== (v?.lista || []).length) g.setItem(k, JSON.stringify({ ...v, lista }));
      }
    }
  } catch { /* aparelho sem guardado */ }
}

const dois = (n: number) => String(n).padStart(2, "0");
export function agora(d = new Date()) {
  return { data: `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`, hora: `${dois(d.getHours())}:${dois(d.getMinutes())}` };
}
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function novoRascunho(matricula: string): Rascunho {
  return {
    id: novoId(), ab: novoId(), em: Date.now(),
    placa: "", semPlaca: false, chassi: "", marca: "", especie: "", deFora: false, pais: "",
    parou: "", nome: "", habilitado: "", cnh: "", cnhUf: "MA", cpf: "",
    local: "", rodovia: false, ...agora(), municipio: "Presidente Dutra", uf: "MA",
    c: "", desc: "", aparelho: "", apMarca: "", apModelo: "", apSerie: "", teste: "", medicao: "", limite: "", valor: "",
    obs: "", emb: "", transp: "", matricula,
  };
}
/** Outro auto da mesma abordagem: repete veículo, condutor, local e hora. */
export function mesmaAbordagem(r: Rascunho): Rascunho {
  const v = novoRascunho(r.matricula);
  return { ...r, id: v.id, em: v.em, c: "", desc: "", aparelho: "", apMarca: "", apModelo: "", apSerie: "", teste: "", medicao: "", limite: "", valor: "", obs: "", emb: "", transp: "" };
}

/* ------------------------------------------------------------------- regras */

export const ESPECIES = ["Passageiro", "Carga", "Misto", "Tração", "Especial", "Coleção", "Competição"];
export const ehAlcool = (c: string) => c === "516-91";
export const ehDroga = (c: string) => c === "516-92";
const ehVelocidade = (c: string) => /^74[5-7]-/.test(c);
const ehPeso = (c: string) => /^(683|688|689|690)-/.test(c);
/** Álcool e drogas: o agente não recolhe a CNH (Resolução Contran 1.031/2026, art. 12). */
export const semRecolher = (c: string) => /^(516|757)-9/.test(c);
/** Infrações em que é preciso dizer se houve aparelho. Nas outras o campo é opcional. */
export const perguntaAparelho = (c: string) => ehAlcool(c) || ehDroga(c) || ehVelocidade(c) || ehPeso(c);
export const pedeCarga = (f?: Infracao) => !!f && (ehPeso(f.c) || /produtos? perigoso/i.test(`${f.r} ${f.e || ""}`));

export const soPlaca = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
export const placaBrasil = (p: string) => /^[A-Z]{3}\d[A-Z0-9]\d\d$/.test(p); // ABC1234 e ABC1D23
export function cpfValido(t: string): boolean {
  const n = t.replace(/\D/g, "");
  if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
  const dv = (q: number) => { let s = 0; for (let i = 0; i < q; i++) s += Number(n[i]) * (q + 1 - i); return ((s * 10) % 11) % 10; };
  return dv(9) === Number(n[9]) && dv(10) === Number(n[10]);
}
/** No bafômetro o valor considerado sai da tabela; nos outros, do comprovante. */
export function valorDoAuto(r: Rascunho): string {
  if (!ehAlcool(r.c)) return r.valor.trim();
  const m = lerMedicao(r.medicao);
  return m === null ? "" : escrever(valorConsiderado(m));
}

export type Falta = { campo: keyof Rascunho; texto: string };

export function conferir(r: Rascunho, f: Infracao | undefined, outros: Rascunho[], hoje = new Date()): { faltas: Falta[]; avisos: string[] } {
  const faltas: Falta[] = [], avisos: string[] = [];
  const falta = (campo: keyof Rascunho, texto: string) => faltas.push({ campo, texto });
  const vazio = (campo: keyof Rascunho, texto: string) => { if (!String(r[campo]).trim()) falta(campo, texto); };

  // veículo
  if (r.semPlaca) avisos.push("Veículo sem placa: escreva o chassi ou o número do motor nas Observações e veja com o Detran como preencher o campo Placa.");
  else if (!r.placa) falta("placa", "Placa");
  else if (!r.deFora && !placaBrasil(r.placa)) falta("placa", "Placa: confira as letras e os números");
  vazio("marca", "Marca e modelo"); vazio("especie", "Espécie do veículo");
  if (r.deFora) vazio("pais", "País do veículo");

  // condutor
  if (!r.parou) falta("parou", "Dizer se identificou o condutor");
  if (r.parou === "s") {
    vazio("nome", "Nome do condutor");
    if (!r.habilitado) falta("habilitado", "Dizer se o condutor é habilitado");
    if (r.habilitado === "s") {
      vazio("cnh", "Número da habilitação"); vazio("cnhUf", "UF da habilitação");
      if (r.cnh && r.cnh.replace(/\D/g, "").length !== 11) avisos.push("O número da CNH costuma ter 11 números. Confira. Não é o número do espelho.");
    }
    if (r.cpf && !cpfValido(r.cpf)) falta("cpf", "CPF: algum número está errado. Corrija ou deixe em branco");
  }

  // local, data e hora
  vazio("local", "Local"); vazio("data", "Data"); vazio("hora", "Hora");
  if (!r.rodovia) vazio("municipio", "Município");
  vazio("uf", "UF do local");
  if (r.data && r.hora) {
    const h = agora(hoje);
    if (`${r.data} ${r.hora}` > `${h.data} ${h.hora}`) falta("data", "Data e hora: estão no futuro");
    else if (r.data !== h.data) avisos.push("A data não é a de hoje. Confira.");
  }

  // infração
  if (!f) falta("c", "Escolher a infração"); else vazio("desc", "Descrição da infração");

  // aparelho
  if (perguntaAparelho(r.c) && !r.aparelho) falta("aparelho", "Dizer se usou aparelho");
  const med = lerMedicao(r.medicao);
  if (r.aparelho === "s") {
    vazio("apMarca", "Marca do aparelho"); vazio("apModelo", "Modelo do aparelho"); vazio("apSerie", "Número do aparelho");
    if (ehDroga(r.c)) vazio("medicao", "Substância que o teste achou");
    else if (ehAlcool(r.c)) {
      vazio("teste", "Número do teste");
      if (med === null) falta("medicao", "Medição, com as duas casas. Exemplo: 0,34");
      else if (resultado(med) === "nada") falta("medicao", "Medição abaixo de 0,05: pelo teste, não é infração");
    } else { vazio("medicao", "Medição"); vazio("limite", "Limite"); vazio("valor", "Valor considerado"); }
  }

  // observações
  if (/\bx{2,}\b|_{2,}/i.test(r.obs)) falta("obs", "Observações: troque os “xx” pelo que aconteceu");
  else if (!r.obs.trim()) avisos.push("Observações em branco. Conte em uma frase o que você viu.");
  vazio("matricula", "Sua matrícula");

  if (!f) return { faltas, avisos };

  // o que não combina com a infração
  if (f.q === "M") avisos.push("Esta infração é só do Município. O convênio com o Detran não cobre.");
  if (f.k === "A" && r.parou === "n") avisos.push("Esta infração só vale com o veículo parado na abordagem.");
  if (f.c === "501-00" && r.habilitado === "s") avisos.push("Você marcou que o condutor é habilitado, mas a 501-00 é para quem não é.");
  if (/^50[2-5]-/.test(f.c) && r.habilitado === "n") avisos.push(`Você marcou que o condutor não é habilitado, mas a ${f.c} é para quem tem habilitação.`);
  if (ehVelocidade(f.c) && r.aparelho === "n") avisos.push("Excesso de velocidade só vale com medição de aparelho.");
  if ((ehAlcool(f.c) || ehDroga(f.c)) && r.aparelho === "n") avisos.push("Sem o teste, descreva pelo menos dois sinais nas Observações ou no termo que vai junto.");
  if (f.c === "757-91" && !/etil|baf/i.test(r.obs)) avisos.push("Escreva nas Observações a marca, o modelo e o número do bafômetro que você ofereceu.");
  if (pedeCarga(f) && !(r.emb.trim() && r.transp.trim())) avisos.push("Em excesso de peso ou produto perigoso, veja se precisa do nome e do CPF ou CNPJ do embarcador e do transportador.");

  // outros autos da mesma abordagem
  for (const o of outros.filter((x) => x.ab === r.ab && x.id !== r.id && x.c)) {
    if (o.c.slice(0, 3) === f.c.slice(0, 3)) avisos.push(`Já existe um rascunho da ${o.c} nesta abordagem. Quando os três primeiros números são iguais, faça um auto só.`);
    else if ([o.c, f.c].every((x) => /^(516|757)-/.test(x))) avisos.push(`Já existe um rascunho da ${o.c} nesta abordagem. É um código ou o outro, nunca os dois.`);
  }

  // o que fazer além do auto
  const soMulta = ehAlcool(f.c) && med !== null && resultado(med) === "multa";
  if (soMulta) avisos.push("Pelo teste é só multa. Se ele também tem dois sinais ou mais, há crime.");
  else if (f.x) avisos.push(`Pode ser crime também: ${f.x}. Veja se é caso de levar à delegacia.`);
  if (semRecolher(f.c)) avisos.push("Não recolha a CNH. Pela regra de 2026, nesta infração você só retém o veículo.");
  else if (f.o) avisos.push(f.o);
  return { faltas, avisos };
}
