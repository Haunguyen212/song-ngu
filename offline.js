let registration;
let installedUpdate;
const workers = navigator.serviceWorker;

export function hasOfflineSupport() {
  return Boolean(workers && window.isSecureContext);
}

export async function startOffline(onChange, onReload) {
  workers.addEventListener("controllerchange", () => {
    if (installedUpdate) onReload();
    else onChange();
  });
  registration = await workers.register("./sw.js", { updateViaCache: "none" });
  function watch(worker) {
    if (worker) worker.addEventListener("statechange", onChange);
  }
  watch(registration.installing);
  registration.addEventListener("updatefound", () => {
    watch(registration.installing);
    onChange();
  });
  return registration;
}

export function hasUpdate() {
  return Boolean(registration?.waiting);
}

export function activateUpdate() {
  const worker = registration?.waiting;
  if (!worker) return false;
  installedUpdate = true;
  worker.postMessage({ type: "ACTIVATE" });
  return true;
}

export async function checkForUpdate() {
  if (!registration) throw new Error("Bộ nhớ ngoại tuyến chưa được khởi tạo.");
  await registration.update();
}

export function checkCache() {
  const controller = workers?.controller;
  if (!controller) return Promise.resolve(false);

  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => finish(false), 3500);
    function finish(result) {
      clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    }
    channel.port1.onmessage = event => finish(event.data?.ready === true);
    try {
      controller.postMessage({ type: "CACHE_STATUS" }, [channel.port2]);
    } catch {
      finish(false);
    }
  });
}
