export const appUpdateReadyEvent = 'app-update-ready';
const script = '/sw.js';
const workers = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
const registrations = new WeakSet<ServiceWorkerRegistration>();
let starting = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function retryPreparation() {
  if (!navigator.onLine || retryTimer !== undefined) return;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    void prepareOfflineShell();
  }, 6000);
}

function track(registration: ServiceWorkerRegistration) {
  if (registration.waiting) window.dispatchEvent(new Event(appUpdateReadyEvent));
  if (registrations.has(registration)) return;
  registrations.add(registration);
  const observeInstall = () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (registration.waiting) window.dispatchEvent(new Event(appUpdateReadyEvent));
      if (worker.state === 'redundant' && !registration.active) retryPreparation();
    });
  };
  registration.addEventListener('updatefound', observeInstall);
  observeInstall();
}

async function prepareOfflineShell() {
  if (!workers || !navigator.onLine || starting) return;
  starting = true;
  try {
    const registration = await workers.getRegistration();
    if (registration?.active || registration?.waiting || registration?.installing) {
      track(registration);
      return;
    }
    track(await workers.register(script, {scope: '/', updateViaCache: 'none'}));
  } catch {
    if (!workers.controller) retryPreparation();
  } finally {
    starting = false;
  }
}

if (import.meta.env.PROD && workers) {
  void prepareOfflineShell();
  window.addEventListener('online', () => void prepareOfflineShell());
}

export function applyAppUpdate(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      worker.removeEventListener('statechange', checkState);
      if (error) reject(error);
      else resolve();
    };
    const checkState = () => {
      if (worker.state === 'activated') finish();
      if (worker.state === 'redundant') finish(new Error('The update was replaced. Try Update now again.'));
    };
    const timer = setTimeout(() => {
      finish(new Error('The app update is taking longer than expected. Try Update now again to check its progress.'));
    }, 30_000);

    // The target can already be activating, including when another tab applied it.
    // Wait for it to finish even if this page never receives controllerchange.
    worker.addEventListener('statechange', checkState);
    checkState();
    if (worker.state === 'installed') {
      try {
        worker.postMessage({type: 'SKIP_WAITING'});
      } catch {
        finish(new Error('The app update could not be started. Try Update now again.'));
      }
    }
  });
}

export function subscribeOfflineShell(announce: () => void) {
  workers?.addEventListener('controllerchange', announce);
  return () => workers?.removeEventListener('controllerchange', announce);
}

export function offlineShellReady() {
  const controller = workers?.controller;
  return Boolean(controller && new URL(controller.scriptURL).pathname === script);
}
