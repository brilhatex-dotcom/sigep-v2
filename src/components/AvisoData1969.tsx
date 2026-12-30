import Link from "next/link";
import { AlertTriangle } from "lucide-react";

/* O alerta da data de ingresso em 31/12/1969 (ver ehData1969 em lib/datas). */
export function AvisoData1969({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-[12px] leading-snug text-red-200">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/* Para o P/1: quantas fichas estão assim, com o caminho para corrigir. */
export function AvisoFichas1969({ quantos }: { quantos: number }) {
  if (!quantos) return null;
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <b>{quantos} {quantos > 1 ? "fichas estão" : "ficha está"} com a data de ingresso em 1969.</b>{" "}
        É data errada: atrapalha o tempo de serviço e o comportamento dos requerimentos.
      </span>
      <Link href="/efetivo/inclusao" className="rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#1a1205] hover:brightness-110">Corrigir as datas</Link>
    </div>
  );
}
