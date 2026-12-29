/** @type {import('next').NextConfig} */

// CSP moderada: bloqueia enquadrar o site (clickjacking), scripts/objetos de
// hosts externos e conexoes para fora. Mantem 'unsafe-inline' porque o app usa
// estilos/scripts inline do Next; da pra apertar com nonce depois.
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com https://*.r2.cloudflarestorage.com",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "font-src 'self' data:",
  // O chat envia o anexo do NAVEGADOR direto para o Cloudflare R2 (a Vercel
  // corta requisicoes acima de ~4,5 MB). Sem liberar o R2 aqui, a propria
  // politica do site bloqueia a conexao antes de sair - o erro no console e
  // "violates ... connect-src 'self'". So o dominio do R2 entra na lista.
  "connect-src 'self' https://*.r2.cloudflarestorage.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },                 // nao pode ser aberto dentro de outro site
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // camera/microfone liberados só para o PRÓPRIO site (self) — o chat tem
  // ligação e chamada de vídeo. Com "camera=()" o navegador negava o acesso
  // mesmo com o usuário autorizando. geolocation idem: o login registra a
  // posição na auditoria depois de erro de senha. Terceiros seguem barrados.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
];

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // vídeo de novidades: baixa uma vez e fica no aparelho (o nome do arquivo muda se o vídeo mudar)
      // fichas de trânsito: idem (o nome tem a data da conferência)
      { source: "/dados/:arquivo", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, immutable" }] },
      { source: "/novidades/:arquivo", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, immutable" }] },
    ];
  },
  experimental: {
    /* RAPIDEZ: o navegador guarda por um tempo as telas já abertas. Voltar a
       uma aba visitada há pouco aparece na hora, sem ir ao servidor. Não fica
       dado velho: qualquer gravação, em qualquer PC, muda o sinal de mudança
       e o LiveRefresh chama router.refresh(), que descarta essas cópias.
       - dynamic: tela visitada (30 s)
       - static: tela pré-carregada pelo mouse em cima do menu (2 min) */
    staleTimes: { dynamic: 30, static: 120 },
    /* Leitor de PDF da conferência automática das certidões: carregado do
       node_modules em tempo de execução, sem passar pelo webpack (o pdf.js
       que vem dentro dele não se dá bem empacotado). */
    serverComponentsExternalPackages: ["unpdf", "tesseract.js"],
    /* Empacota os arquivos de /public junto das serverless functions que os
       leem com fs.readFileSync. Sem isto, em producao (Vercel) o arquivo nao
       esta no bundle da function: /public e servido pelo CDN, nao vai junto.

       Sao dois casos com sintomas diferentes:
       - TEMPLATE .docx faltando -> 500 ENOENT, o documento nao sai;
       - BRASAO/ASSINATURA faltando -> nao quebra, as libs devolvem null e o
         documento sai SEM o brasao. Silencioso, e por isso pior de perceber:
         o memorando de ferias, a permuta, o FATD, a portaria e o termo saiam
         em producao sem os brasoes, sem erro nenhum no log. */
    outputFileTracingIncludes: {
      "/api/requerimentos/[id]/gerar": ["./public/templates/**"],
      "/api/requerimentos/[id]/parecer": ["./public/templates/**"],
      "/api/requerimentos/[id]/exposicao": ["./public/templates/**"],
      "/api/requerimentos/[id]/termo": ["./public/templates/**"],
      "/api/joe/[id]/rene": ["./public/templates/**", "./public/brasoes/**"],
      "/api/ferias/memorando-docx": ["./public/brasoes/**"],
      // Plano de Férias em Excel: brasões da escala (o do MA fica na raiz) e
      // a assinatura do Cmt
      "/api/ferias/xlsx": ["./public/brasoes/**", "./public/brasao-estado-ma.png"],
      "/api/permutas/docx": ["./public/brasoes/**"],
      "/api/disciplinar/fatd-docx": ["./public/brasoes/**"],
      "/api/disciplinar/portaria-docx": ["./public/brasoes/**"],
      "/api/disciplinar/termo-docx": ["./public/brasoes/**"],
      "/api/escala/docx": ["./public/brasoes/**"],
      "/api/escala/pdf": ["./public/brasoes/**"],
      // brasão da certidão do P/1 (promoção de oficiais), em Word e PDF
      "/api/promocoes/certidao-p1/documento": ["./public/brasoes/**"],
      // modelo oficial da CPPPM (Portaria 168/2026) preenchido pelo sistema
      "/api/promocoes/planilha/xlsx": ["./public/templates/**"],
      // conferência das certidões: leitura de imagem (OCR) das que chegam
      // como foto/print — o Tesseract carrega o motor e o português do disco
      "/api/promocoes/conferencia": ["./public/ocr/por.traineddata.gz", "./node_modules/tesseract.js/**", "./node_modules/tesseract.js-core/**"],
      "/api/promocoes/status-p1": ["./public/ocr/por.traineddata.gz", "./node_modules/tesseract.js/**", "./node_modules/tesseract.js-core/**"],
    },
  },
};

module.exports = nextConfig;