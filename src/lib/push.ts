import webpush from "web-push";
import { prisma } from "@/lib/prisma";

// Configura as chaves VAPID uma vez (no carregamento do modulo).
const PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const PRIVATE = process.env.VAPID_PRIVATE_KEY || "";
const SUBJECT = process.env.VAPID_SUBJECT || "mailto:18batalhaopmma@gmail.com";

let configurado = false;
function garantirConfig() {
  if (configurado) return;
  if (PUBLIC && PRIVATE) {
    webpush.setVapidDetails(SUBJECT, PUBLIC, PRIVATE);
    configurado = true;
  }
}

export type Notificacao = {
  title: string;
  body: string;
  url?: string;      // pra onde ir ao clicar
  tag?: string;      // agrupa notificacoes do mesmo tipo
  // Só o chat usa daqui para baixo: com "tipo: chat" o Service Worker mostra o
  // botao "Marcar como lida" (e "com" diz de qual conversa).
  tipo?: string;
  com?: string;
  contador?: number; // total de nao lidas -> bolinha no icone do app
};

/* Envia uma notificacao para TODAS as inscricoes de um login.
   Remove automaticamente inscricoes mortas (410/404). */
export async function enviarParaLogin(login: string, n: Notificacao) {
  garantirConfig();
  if (!configurado) {
    console.error("[push] VAPID nao configurado (faltam env vars).");
    return { enviadas: 0, removidas: 0 };
  }

  return entregar(await prisma.pushSubscription.findMany({ where: { login } }), n);
}

type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string };

/* Entrega em paralelo, em lotes, e com limite de tempo por aparelho: um celular
   que não responde não segura o aviso dos outros. */
async function entregar(inscricoes: Inscricao[], n: Notificacao) {
  const payload = JSON.stringify(n);
  let enviadas = 0;
  let removidas = 0;

  const um = async (s: Inscricao) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: s.endpoint,
          keys: { p256dh: s.p256dh, auth: s.auth },
        },
        payload,
        { timeout: 4000 }
      );
      enviadas++;
    } catch (err: any) {
      const code = err?.statusCode;
      if (code === 404 || code === 410) {
        // inscricao expirou/cancelou: remove
        try {
          await prisma.pushSubscription.delete({ where: { id: s.id } });
          removidas++;
        } catch {}
      } else {
        console.error("[push] falha ao enviar:", code, err?.body || err?.message);
      }
    }
  };
  for (let i = 0; i < inscricoes.length; i += 25) await Promise.all(inscricoes.slice(i, i + 25).map(um));

  return { enviadas, removidas };
}

/* Envia para varios logins de uma vez (util para avisos em massa). */
export async function enviarParaVarios(logins: string[], n: Notificacao) {
  garantirConfig();
  if (!configurado) {
    console.error("[push] VAPID nao configurado (faltam env vars).");
    return { enviadas: 0, removidas: 0 };
  }
  if (!logins.length) return { enviadas: 0, removidas: 0 };
  return entregar(await prisma.pushSubscription.findMany({ where: { login: { in: logins } } }), n);
}

/* Envia para policiais pelo ID da ficha. Quem chama deve ESPERAR (await): na
   Vercel, o que sobra para depois da resposta pode não rodar. Nunca lança erro:
   o aviso no celular é um extra, e não pode derrubar a gravação. */
export async function enviarParaEfetivos(ids: (string | null | undefined)[], n: Notificacao) {
  try {
    const alvo = Array.from(new Set(ids.filter((x): x is string => !!x)));
    if (!alvo.length) return { enviadas: 0, removidas: 0 };
    const us = await prisma.usuario.findMany({ where: { refEfetivo: { in: alvo } }, select: { login: true } });
    return await enviarParaVarios(us.map((u) => u.login), n);
  } catch (e) {
    console.error("[push] efetivos", e);
    return { enviadas: 0, removidas: 0 };
  }
}

/* Envia uma notificacao para TODOS os admins (perfil admin) — util para
   alertas de seguranca (ex.: conta bloqueada por tentativas). Best-effort. */
export async function enviarParaAdmins(n: Notificacao) {
  try {
    const admins = await prisma.usuario.findMany({
      where: { perfil: { equals: "admin", mode: "insensitive" } },
      select: { login: true },
    });
    const logins = admins.map((a) => a.login).filter(Boolean) as string[];
    return await enviarParaVarios(logins, n);
  } catch {
    return { enviadas: 0, removidas: 0 };
  }
}