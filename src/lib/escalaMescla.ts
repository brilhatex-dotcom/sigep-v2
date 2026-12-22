/* =========================================================================
   JUNTAR DUAS EDIÇÕES DA ESCALA

   A escala é gravada inteira, de uma vez. Com dois computadores abertos, o
   segundo a gravar apagava o que o primeiro tinha acabado de fazer. Aqui se
   compara o que ESTA tela mudou e o que a OUTRA mudou, sempre em relação à
   versão de onde as duas partiram, e ficam as duas mudanças.

   Só quando as duas mexeram no MESMO lugar é que uma precisa ganhar: ganha a
   desta tela, que é a edição mais nova.
   ========================================================================= */

const objeto = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

export function igual(a: any, b: any): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  if (objeto(a) && objeto(b)) {
    for (const k of Object.keys({ ...a, ...b })) if (!igual(a[k], b[k])) return false;
    return true;
  }
  return false;
}

/* Uma vaga da folha (titular + permuta) não se parte ao meio: a permuta de uma
   tela não pode cair em cima do titular que a outra pôs. */
const vaga = (v: unknown): boolean => objeto(v) && "titular" in v;

function mesclarLista(base: any[], meu: any[], deles: any[]): any[] {
  if ([...base, ...meu, ...deles].some(vaga) && base.length === meu.length && meu.length === deles.length)
    return meu.map((x, i) => (igual(x, base[i]) ? deles[i] : x));
  // parte da minha lista; tira o que eles tiraram e põe o que eles puseram
  const tem = (l: any[], x: any) => l.some((y) => igual(y, x));
  const fica = meu.filter((x) => tem(deles, x) || !tem(base, x));
  return [...fica, ...deles.filter((x) => !tem(base, x) && !tem(meu, x))];
}

export function mesclar3<T>(base: T, meu: T, deles: T): T {
  if (igual(meu, base)) return deles;
  if (igual(deles, base) || igual(meu, deles)) return meu;
  if (vaga(meu) || vaga(deles)) return meu;
  if (Array.isArray(base) && Array.isArray(meu) && Array.isArray(deles)) return mesclarLista(base, meu, deles) as any;
  if (objeto(meu) && objeto(deles)) {
    const b: Record<string, any> = objeto(base) ? base : {};
    const out: Record<string, any> = {};
    for (const k of Object.keys({ ...(deles as any), ...(meu as any) })) {
      const v = mesclar3(b[k], (meu as any)[k], (deles as any)[k]);
      if (v !== undefined) out[k] = v;
    }
    return out as T;
  }
  return meu;
}
