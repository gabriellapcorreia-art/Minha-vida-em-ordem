// Não há interceptação de fetch nem cache de registros privados.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Minha Vida em Ordem', {
    body: 'Você tem um aviso disponível no aplicativo.', tag: 'mvo-aviso-privado', data: { path: '/#aurora-config' },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#aurora-config'));
});
