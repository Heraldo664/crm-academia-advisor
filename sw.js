// Service Worker do CRM: sempre busca a versão mais nova na internet;
// o cache só é usado se a internet cair.
const CACHE = 'crm-aa-v4';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});

// ═══ ALERTA DE REUNIÃO (mesmo com o CRM fechado) ═════════════════════════
// O servidor manda um aviso sem conteúdo; aqui o navegador busca quais reuniões estão pedindo atenção e mostra o alerta.
const AA_FN = 'https://spnhtjqwafqubgybyobx.supabase.co/functions/v1/aa-whatsapp';
const AA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNwbmh0anF3YWZxdWJneWJ5b2J4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4MDU1MDAsImV4cCI6MjA5NzM4MTUwMH0.JSIxno7WlwcR0nBliBnwgvppnSByvKPyCP319ghn6Es';
async function aaPost(corpo) {
  const r = await fetch(AA_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: AA_KEY, Authorization: 'Bearer ' + AA_KEY }, body: JSON.stringify(corpo) });
  return r.json().catch(() => ({}));
}
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let alertas = [];
    try {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) alertas = (await aaPost({ acao: 'push_pendentes', endpoint: sub.endpoint })).alertas || [];
    } catch (_) {}
    if (!alertas.length) alertas = [{ id: 0, titulo: '📹 Reunião em breve', corpo: 'Abra o CRM para ver a reunião.' }];
    for (const a of alertas) {
      await self.registration.showNotification(a.titulo, {
        body: a.corpo, tag: 'reuniao-' + a.id, renotify: true, requireInteraction: true, silent: false,
        icon: '/icon-192-v2.png', badge: '/icon-192-v2.png', vibrate: [400, 200, 400, 200, 400],
        data: { id: a.id, lead_id: a.lead_id || null },
        actions: a.id ? [{ action: 'confirmar', title: '✅ Confirmar' }, { action: 'cancelar', title: '✖ Cancelar' }] : []
      });
    }
    // CRM aberto: toca o som de chamada de vídeo e mostra o aviso dentro do sistema
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of janelas) c.postMessage({ tipo: 'aa_alerta_reuniao', alertas });
  })());
});
self.addEventListener('notificationclick', e => {
  const d = e.notification.data || {};
  e.notification.close();
  e.waitUntil((async () => {
    if ((e.action === 'confirmar' || e.action === 'cancelar') && d.id) {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) await aaPost({ acao: 'push_responder', endpoint: sub.endpoint, agendamento_id: d.id, resposta: e.action }).catch(() => {});
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of janelas) c.postMessage({ tipo: 'aa_alerta_respondido', id: d.id });
      return;
    }
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (janelas.length) return janelas[0].focus();
    return self.clients.openWindow('/');
  })());
});
