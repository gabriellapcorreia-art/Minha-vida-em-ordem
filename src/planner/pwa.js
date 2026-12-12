export async function registerPwa(navigatorApi = navigator) {
  return navigatorApi.serviceWorker ? navigatorApi.serviceWorker.register('/mvo-sw.js') : null;
}

export async function optInPush(registration, applicationServerKey, persist, notifications = globalThis.Notification) {
  if (!registration?.pushManager || !notifications || !applicationServerKey) return { state: 'indisponivel' };
  const permission = await notifications.requestPermission();
  if (permission !== 'granted') return { state: 'recusado' };
  const current = await registration.pushManager.getSubscription();
  const subscription = current ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  try { await persist(subscription.toJSON()); }
  catch (error) {
    if (!current) await subscription.unsubscribe();
    throw error;
  }
  return { state: 'ativo' };
}
