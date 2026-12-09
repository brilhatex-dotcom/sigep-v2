import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import RegistrarSW from "@/components/RegistrarSW";
import LiveRefresh from "@/components/LiveRefresh";
import CentralAvisos from "@/components/Avisos";
import NavProgress from "@/components/NavProgress";
import CopiaTextoSimples from "@/components/CopiaTextoSimples";

export const metadata: Metadata = {
  title: "SIGEP 18º BPM",
  description: "Sistema de Gestão de Pessoal — 18º Batalhão de Polícia Militar",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SIGEP",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#08111F",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>
        {/* barra no topo assim que se clica num link: o clique responde na hora */}
        <NavProgress />
        <Providers>{children}</Providers>
        <RegistrarSW />
        <LiveRefresh />
        {/* Avisos e confirmacoes do sistema, no lugar do avisar()/await confirmar() */}
        <CentralAvisos />
        {/* copiar da tela cola como texto simples (preto) no Excel/Word */}
        <CopiaTextoSimples />
      </body>
    </html>
  );
}