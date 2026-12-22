/* Esboço da tela que está chegando: blocos cinza no lugar do conteúdo. Só
   desenho, sem ir ao servidor. */
export default function Esboco({ titulo }: { titulo?: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-6xl space-y-5">
      {titulo ? <h1 className="text-2xl font-bold text-white">{titulo}</h1> : <div className="ui-skeleton h-8 w-56" />}
      <span className="sr-only">Carregando…</span>
      <div aria-hidden className="space-y-5">
        <div className="ui-skeleton h-4 w-72 max-w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="ui-card p-4"><div className="ui-skeleton mb-3 h-7 w-7" /><div className="ui-skeleton h-5 w-16" /></div>)}
        </div>
        <div className="ui-card space-y-3 p-5">
          {[90, 75, 84, 62, 78, 70].map((l, i) => <div key={i} className="ui-skeleton h-5" style={{ width: `${l}%` }} />)}
        </div>
      </div>
    </div>
  );
}
