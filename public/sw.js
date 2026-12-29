/* Service Worker do SIGEP-18BPM
   - habilita instalacao (PWA)
   - recebe e exibe notificacoes Web Push
   - abre o sistema ao clicar na notificacao
   - no chat: botao "Marcar como lida" direto no aviso e bolinha com o total
     de nao lidas no icone do app
   - uso SEM INTERNET (no fim do arquivo): so em aparelho que ligou a opcao
*/

// ---- nomes dos guardados do modo sem internet (iguais em lib/semInternet.ts e offline.html)
const C_CFG = 'sigep-off-cfg';      // quem ligou, neste aparelho
const C_DADOS = 'sigep-off-dados';  // telas e dados (apagados no Sair)
const C_APP = 'sigep-off-app';      // programa e imagens, sem dado pessoal

self.addEventListener('install', (event) => {
  // ativa o novo SW imediatamente
  self.skipWaiting();
  // tela de "sem internet": nao tem dado nenhum, fica em todo aparelho
  event.waitUntil(caches.open(C_APP).then((c) => c.add('/offline.html')).catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Bolinha com o numero no icone do app (Android/desktop instalados).
// Onde nao existe, simplesmente nao faz nada.
function bolinha(n) {
  try {
    if (typeof n !== 'number' || n < 0) return;
    if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {});
    if (n === 0 && navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  } catch (e) { /* navegador sem suporte */ }
}

// Recebe um push e mostra a notificacao
self.addEventListener('push', (event) => {
  let dados = {
    title: 'SIGEP 18º BPM',
    body: 'Você tem uma nova notificação.',
    url: '/dashboard',
  };

  try {
    if (event.data) {
      dados = { ...dados, ...event.data.json() };
    }
  } catch (e) {
    // payload nao-JSON: usa o texto cru no corpo
    if (event.data) dados.body = event.data.text();
  }

  const ehChat = dados.tipo === 'chat' && !!dados.com;

  const opcoes = {
    body: dados.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: dados.url || '/dashboard', com: dados.com || null, tipo: dados.tipo || null },
    vibrate: [120, 60, 120],
    tag: dados.tag || 'sigep',
    renotify: true,
    // no chat, da para resolver pela propria notificacao
    actions: ehChat
      ? [
          { action: 'abrir', title: 'Responder' },
          { action: 'lida', title: 'Marcar como lida' },
        ]
      : [],
  };

  bolinha(dados.contador);
  event.waitUntil(self.registration.showNotification(dados.title, opcoes));
});

// Clique na notificacao: foca uma aba aberta ou abre uma nova.
// No botao "Marcar como lida" nao abre nada: so limpa e sai.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const dados = event.notification.data || {};
  const destino = dados.url || '/dashboard';

  if (event.action === 'lida' && dados.com) {
    event.waitUntil(
      fetch('/api/chat/lida', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ com: dados.com }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d && typeof d.naoLidas === 'number') bolinha(d.naoLidas); })
        .catch(() => { /* sem rede: fica como estava, a pessoa abre depois */ })
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      for (const cliente of lista) {
        if ('focus' in cliente) {
          cliente.navigate(destino);
          return cliente.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(destino);
    })
  );
});


/* =========================================================================
   USO SEM INTERNET

   So funciona no aparelho em que a pessoa LIGOU a opcao (menu > Conta). Nos
   outros este bloco nao toca em nada: sem opcao ligada, nenhum dado fica no
   aparelho (os PCs do quartel sao compartilhados).

   Com internet, a tela vem sempre do servidor e a copia e renovada. Sem
   internet, entra a ultima copia, com a data dela a vista. E so consulta:
   quem grava e o servidor (lib/semInternet barra gravacao em tela de copia).

   A lista do que pode ser guardado e FECHADA: tela nova nao entra sozinha.
   Fora de proposito: Disciplinar, Chat, Auditoria, Historico, Dashboard e
   Cadastro (CPF, saude). CPF, RG e telefone saem dos dados antes de guardar.
   ========================================================================= */
const TELAS = ['/minha-escala', '/meu-mapa', '/minhas-ferias', '/permutas', '/escalas', '/escalas/mapa', '/ferias', '/licenca-premio', '/hierarquia', '/lotacao', '/organograma', '/infracoes'];
const DADOS = ['/api/eu', '/api/publicacoes', '/api/escala-chefe', '/api/escala-brasoes', '/api/escala-dias', '/api/escala-config', '/api/assinatura-sigep', '/api/escala/afastamentos-plano',
  '/api/escala/proximas-ausencias', '/api/escala/reducao-judicial', '/api/ferias/avulsas', '/api/ferias/meu-memorando', '/api/permutas/pedidos', '/api/permutas/formulario', '/api/joe', '/api/efetivo'];
const TIRAR = new Set(['cpf', 'rg', 'telefone', 'fone', 'email', 'endereco', 'motivo', 'jmsmotivo', 'processo', 'portaria', 'anteriores']);
const VALE_MS = 7 * 24 * 60 * 60 * 1000;  // copia mais velha que isso nao aparece
const PRAZO_MS = 10000;                   // internet "presa": passa para a copia

let cfg;  // undefined = ainda nao li; null = desligado; objeto = ligado
async function lerCfg() {
  if (cfg !== undefined) return cfg;
  try {
    // caches.match com cacheName: consultar nao cria guardado vazio
    const r = await caches.match('/__off/cfg', { cacheName: C_CFG });
    cfg = r ? await r.json() : null;
  } catch (e) { cfg = null; }
  return cfg;
}

function telaPermitida(caminho, c) {
  return TELAS.includes(caminho) || (!!c && !!c.id && caminho === '/efetivo/' + encodeURIComponent(c.id));
}
function dadoPermitido(u, c) {
  if (u.searchParams.get('so') === 'versao') return false;
  return DADOS.includes(u.pathname) || (!!c && !!c.id && u.pathname === '/api/efetivo/' + encodeURIComponent(c.id) + '/promocao');
}

function semPessoal(v) {
  if (Array.isArray(v)) return v.map(semPessoal);
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const k of Object.keys(v)) o[k] = TIRAR.has(k.toLowerCase()) ? (Array.isArray(v[k]) ? [] : typeof v[k] === 'string' ? '' : null) : semPessoal(v[k]);
  return o;
}

async function guardar(chave, res, corpo) {
  const h = new Headers(res.headers);
  for (const k of ['content-encoding', 'content-length', 'set-cookie', 'vary']) h.delete(k);
  h.set('x-sigep-salvo', new Date().toISOString());
  // desligou ou saiu enquanto a resposta vinha: nao deixa dado para tras
  if (!(await lerCfg()) || apagando) return;
  await (await caches.open(C_DADOS)).put(chave, new Response(corpo, { status: 200, headers: h }));
}
let apagando = false;

async function guardarTela(caminho, res) {
  if (res.status !== 200 || res.redirected || !(res.headers.get('content-type') || '').includes('text/html')) return null;
  const html = await res.text();
  await guardar(caminho, res, html);
  return html;
}
async function guardarDado(u, res) {
  if (res.status !== 200 || res.redirected || !(res.headers.get('content-type') || '').includes('json')) return null;
  const d = await res.json();
  if (u.pathname === '/api/eu' && !d.efetivoId) return null;   // sessao caida responde vazio
  await guardar(u.pathname + u.search, res, JSON.stringify(semPessoal(d)));
  return d;
}

async function copia(chave) {
  const r = await caches.match(chave, { cacheName: C_DADOS });
  if (!r) return null;
  if (Date.now() - Date.parse(r.headers.get('x-sigep-salvo') || 0) > VALE_MS) { await (await caches.open(C_DADOS)).delete(chave); return null; }
  return r;
}

// servidor primeiro; se falhar (ou demorar demais, tendo copia), a copia
async function servidorOuCopia(event, achar) {
  let prazo;
  const rede = fetch(event.request);
  const demora = new Promise((ok) => { prazo = setTimeout(() => achar().then((r) => r && ok({ copia: r })), PRAZO_MS); });
  try {
    const x = await Promise.race([rede, demora]);
    if (x.copia) { rede.catch(() => {}); return x; }
    return { rede: x };
  } catch (e) {
    const r = await achar();
    if (r) return { copia: r };
    throw e;
  } finally { clearTimeout(prazo); }
}

async function abrirTela(event, u) {
  const c = await lerCfg();
  const pode = !!c && telaPermitida(u.pathname, c);
  try {
    const x = pode ? await servidorOuCopia(event, () => copia(u.pathname)) : { rede: await fetch(event.request) };
    if (x.rede) {
      if (pode && x.rede.ok) event.waitUntil(guardarTela(u.pathname, x.rede.clone()).catch(() => {}));
      return x.rede;
    }
    // marca a tela como copia, com a data (lib/semInternet le daqui)
    const html = (await x.copia.text()).replace('<html', '<html data-salvo="' + x.copia.headers.get('x-sigep-salvo') + '"');
    return new Response(html, { status: 200, headers: x.copia.headers });
  } catch (e) {
    const r = await (await caches.open(C_APP)).match('/offline.html');
    if (r) return r;
    throw e;
  }
}

async function buscarDado(event, u) {
  const c = await lerCfg();
  if (!c || !dadoPermitido(u, c)) return fetch(event.request);
  const x = await servidorOuCopia(event, () => copia(u.pathname + u.search));
  if (x.rede) {
    if (x.rede.ok) event.waitUntil(guardarDado(u, x.rede.clone()).catch(() => {}));
    return x.rede;
  }
  const cli = event.clientId && (await self.clients.get(event.clientId));
  if (cli) cli.postMessage({ tipo: 'off-copia', em: x.copia.headers.get('x-sigep-salvo') });
  return x.copia;
}

// programa (/_next/static tem nome unico por versao: a copia nunca fica velha)
async function buscarApp(event, fixo) {
  const chave = event.request.url;
  const c = await caches.open(C_APP);
  const r = fixo ? await c.match(chave, { ignoreVary: true }) : null;
  if (r) return r;
  try {
    const n = await fetch(event.request);
    if (n.status === 200 && (await lerCfg())) event.waitUntil(c.put(chave, n.clone()).catch(() => {}));
    return n;
  } catch (e) {
    const v = await c.match(chave, { ignoreVary: true });
    if (v) return v;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const r = event.request;
  if (r.method !== 'GET' || r.headers.get('range')) return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  // opcao desligada e com rede: o navegador segue sozinho, como sempre foi
  if (cfg === null && self.navigator.onLine !== false) return;
  if (r.mode === 'navigate') { if (!u.pathname.startsWith('/api/')) event.respondWith(abrirTela(event, u)); return; }
  if (u.pathname.startsWith('/_next/static/') || u.pathname.startsWith('/dados/')) { event.respondWith(buscarApp(event, true)); return; }
  if (r.destination === 'image' && !u.pathname.startsWith('/api/')) { event.respondWith(buscarApp(event, false)); return; }
  if (DADOS.includes(u.pathname) || /^\/api\/efetivo\/[^/]+\/promocao$/.test(u.pathname)) event.respondWith(buscarDado(event, u));
});

// ---- baixar as telas principais de uma vez
const ACHAR_APP = /(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s)<>]+?\.(?:js|css|woff2?)/g;
const enderecosApp = (t) => Array.from(new Set((t.match(ACHAR_APP) || []).map((x) => (x.startsWith('/_next/') ? x : '/_next/' + x))));

// brasoes da folha e os logos que a tela traz (/_next/image)
const BRASOES = ['/brasoes/pmma-190.jpg', '/brasao-estado-ma.png', '/brasoes/brasao-18bpm.png'];
const enderecosLogo = (t) => Array.from(new Set((t.match(/\/_next\/image\?url=[^"'\s\\]+/g) || []).map((x) => x.replace(/&amp;/g, '&'))));

// consulta publica que a tela le de um arquivo (fichas de transito): o nome tem a data, igual ao programa
const enderecosFichas = (t) => Array.from(new Set(t.match(/\/dados\/[\w-]+\.json/g) || []));

async function baixarApp(lista, usados) {
  const c = await caches.open(C_APP);
  const fila = lista.filter((x) => !usados.has(x));
  fila.forEach((x) => usados.add(x));
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let x = fila.shift(); x; x = fila.shift()) {
      try {
        const abs = new URL(x, self.location.origin).href;
        let r = await c.match(abs, { ignoreVary: true });
        if (!r) { r = await fetch(abs); if (r.status !== 200) continue; await c.put(abs, r.clone()); }
        if (x.endsWith('.css')) await baixarApp(enderecosApp(await r.text()), usados);
      } catch (e) { /* um arquivo a menos: a tela que precisar dele avisa */ }
    }
  }));
}

async function preparar(aoAndar) {
  const c = await lerCfg();
  if (!c) return { ok: false };
  const telas = [...(c.id ? ['/efetivo/' + encodeURIComponent(c.id)] : []), '/minha-escala', '/minhas-ferias', '/permutas', '/infracoes',
    ...(c.admin ? ['/escalas', '/escalas/mapa', '/ferias', '/licenca-premio', '/hierarquia', '/lotacao', '/organograma'] : ['/meu-mapa'])];
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date());
  const dados = ['/api/eu', '/api/publicacoes', '/api/escala-chefe', '/api/ferias/meu-memorando', '/api/permutas/pedidos', '/api/efetivo',
    ...(c.id ? ['/api/efetivo/' + encodeURIComponent(c.id) + '/promocao'] : []),
    ...(c.admin ? ['/api/escala-dias', '/api/escala-config', '/api/escala-brasoes', '/api/escala/afastamentos-plano', '/api/escala/proximas-ausencias?dias=5', '/api/escala/reducao-judicial',
      '/api/ferias/avulsas', '/api/ferias/avulsas?ano=' + hoje.slice(0, 4), '/api/joe', '/api/permutas/formulario?data=' + hoje] : [])];
  const total = telas.length + dados.length + 1;
  let feitas = 0, salvas = 0;
  const usados = new Set();
  const andar = () => aoAndar && aoAndar({ feitas: ++feitas, total });
  let lista = [];
  await baixarApp(BRASOES, usados);
  // um de cada vez: quem esta trabalhando nao sente
  for (const t of telas) {
    try {
      const html = await guardarTela(t, await fetch(t, { credentials: 'same-origin', headers: { accept: 'text/html' } }));
      if (html) { salvas++; await baixarApp([...enderecosApp(html), ...enderecosLogo(html), ...enderecosFichas(html)], usados); }
    } catch (e) { /* tenta na proxima */ }
    andar();
  }
  for (const d of dados) {
    try {
      const u = new URL(d, self.location.origin);
      const x = await guardarDado(u, await fetch(d, { credentials: 'same-origin' }));
      if (d === '/api/publicacoes' && x) lista = x.publicacoes || [];
    } catch (e) { /* idem */ }
    andar();
  }
  // as folhas de ontem em diante; a que ja esta guardada nao baixa de novo
  try {
    const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    const quero = lista.filter((p) => p.vigente !== false && p.dataEscala >= ontem).sort((a, b) => a.dataEscala.localeCompare(b.dataEscala)).slice(0, 5);
    for (const p of quero) {
      const u = new URL('/api/publicacoes?id=' + encodeURIComponent(p.id), self.location.origin);
      if (!(await copia(u.pathname + u.search))) await guardarDado(u, await fetch(u, { credentials: 'same-origin' }));
      const a = new URL('/api/assinatura-sigep?tipo=escala&ref=' + p.dataEscala, self.location.origin);
      await guardarDado(a, await fetch(a, { credentials: 'same-origin' }));
    }
  } catch (e) { /* idem */ }
  andar();
  await limparVelhos(usados);
  return { ok: salvas > 0, telas: salvas, de: telas.length };
}

async function limparVelhos(usados) {
  const d = await caches.open(C_DADOS);
  for (const k of await d.keys()) { const r = await d.match(k); if (r && Date.now() - Date.parse(r.headers.get('x-sigep-salvo') || 0) > VALE_MS) await d.delete(k); }
  const a = await caches.open(C_APP);
  for (const k of await a.keys()) {
    const p = new URL(k.url).pathname;
    if (!(p.startsWith('/_next/static/') || p.startsWith('/dados/')) || usados.has(p)) continue;
    const r = await a.match(k);
    if (r && Date.now() - Date.parse(r.headers.get('date') || 0) > 2 * VALE_MS) await a.delete(k);
  }
}

self.addEventListener('message', (event) => {
  const m = event.data || {};
  if (typeof m.tipo !== 'string' || !m.tipo.startsWith('off-')) return;
  const porta = event.ports[0];
  const dizer = (x) => { try { if (porta) porta.postMessage(x); } catch (e) { /* aba fechou */ } };
  event.waitUntil((async () => {
    try {
      if (m.tipo === 'off-apagar' || m.tipo === 'off-desligar') {
        apagando = true;
        if (m.tipo === 'off-desligar') { cfg = null; await caches.delete(C_CFG); }
        await caches.delete(C_DADOS);
        dizer({ fim: true, ok: true });
        return;
      }
      if (m.tipo === 'off-ligar') {
        cfg = { id: String(m.id || ''), admin: !!m.admin };
        await (await caches.open(C_CFG)).put('/__off/cfg', new Response(JSON.stringify(cfg), { headers: { 'content-type': 'application/json' } }));
      }
      apagando = false;
      const r = await preparar((x) => dizer(x));
      dizer({ fim: true, ...r });
    } catch (e) { dizer({ fim: true, ok: false }); }
  })());
});
