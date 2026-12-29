"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { RefreshCw, WifiOff } from "lucide-react";
import { copiaDaTela, EVENTO_COPIA } from "@/lib/semInternet";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ");

/* Faixa no pé da tela: sem internet e/ou mostrando cópia salva no aparelho,
   sempre com a data. Escala velha sem data à vista seria pior que nenhuma. */
export default function FaixaSemInternet() {
  const caminho = usePathname();
  const [semRede, setSemRede] = useState(false);
  const [copia, setCopia] = useState<string | null>(null);
  const primeiro = useRef(caminho);

  useEffect(() => {
    const ler = () => { setSemRede(!navigator.onLine); setCopia(copiaDaTela()); };
    ler();
    window.addEventListener("online", ler); window.addEventListener("offline", ler); window.addEventListener(EVENTO_COPIA, ler);
    return () => { window.removeEventListener("online", ler); window.removeEventListener("offline", ler); window.removeEventListener(EVENTO_COPIA, ler); };
  }, []);

  // saiu da cópia para outra tela já com internet: recarrega, para voltar a gravar
  useEffect(() => {
    if (primeiro.current === caminho) return;
    primeiro.current = caminho;
    if (copiaDaTela() && navigator.onLine) location.reload();
  }, [caminho]);

  if (!semRede && !copia) return null;
  return (
    <div role="status" className="sobre-barra nao-imprimir fixed bottom-4 left-1/2 z-[60] flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#1a1205] shadow-2xl print:hidden">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {copia ? <>{semRede ? "Sem internet. " : ""}Cópia salva em {quando(copia)}. Só consulta.</> : "Sem internet. Nada será gravado até a conexão voltar."}
      </span>
      {copia && !semRede && (
        <button onClick={() => location.reload()} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1a1205] px-2.5 py-1.5 text-xs font-bold text-amber-300">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      )}
    </div>
  );
}
