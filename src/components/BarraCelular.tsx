"use client";

import Link from "next/link";
import { ArrowLeftRight, Bell, CalendarDays, Contact, Home, Loader2, Menu, Sun } from "lucide-react";

/* Barra de atalhos no pé da tela, só no celular. O polegar alcança embaixo;
   o menu completo continua no último botão. Some na impressão e enquanto se
   digita (o teclado empurraria a barra para cima do campo). */
export default function BarraCelular({ admin, caminho, indoPara, aoIr, aoMenu, menuAberto }: {
  admin: boolean; caminho: string; indoPara: string | null; aoIr: (href: string, e: React.MouseEvent) => void; aoMenu: () => void; menuAberto: boolean;
}) {
  // Avisos é tela do P/1; para o policial o aviso chega no sino.
  const itens = [
    // o Dashboard é do P/1: a primeira tela do policial é a ficha
    admin ? { rotulo: "Início", href: "/dashboard", Icone: Home } : { rotulo: "Ficha", href: "/ficha", Icone: Contact },
    { rotulo: "Escala", href: admin ? "/escalas" : "/minha-escala", Icone: CalendarDays },
    { rotulo: "Permutas", href: "/permutas", Icone: ArrowLeftRight },
    admin ? { rotulo: "Avisos", href: "/avisos", Icone: Bell } : { rotulo: "Férias", href: "/minhas-ferias", Icone: Sun },
  ];
  const classe = (ativo: boolean) => `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] transition ${ativo ? "font-semibold text-[#D4AF37]" : "text-[#94A3B8]"}`;
  return (
    <nav aria-label="Atalhos" className="barra-celular ui-glass fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-white/10 px-2 pt-1 md:hidden">
      {itens.map((i) => {
        const ativo = !menuAberto && (caminho === i.href || caminho.startsWith(i.href + "/"));
        return (
          <Link key={i.href} href={i.href} onClick={(e) => aoIr(i.href, e)} aria-current={ativo ? "page" : undefined} className={classe(ativo || indoPara === i.href)}>
            {indoPara === i.href ? <Loader2 className="h-6 w-6 animate-spin" /> : <i.Icone className="h-6 w-6" />}
            <span className="max-w-full truncate">{i.rotulo}</span>
          </Link>
        );
      })}
      <button type="button" onClick={aoMenu} aria-expanded={menuAberto} className={classe(menuAberto)}>
        <Menu className="h-6 w-6" /><span>Menu</span>
      </button>
    </nav>
  );
}
