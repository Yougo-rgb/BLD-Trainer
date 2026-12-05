import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

let installPrompt: InstallPromptEvent | undefined;
let waitingWorker: ServiceWorker | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// Registered at module load because the browser may fire these before any component mounts.
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event as InstallPromptEvent;
  notify();
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  notify();
});

export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  const announce = (worker: ServiceWorker | null) => {
    // Without a controller this is the first install, not an update.
    if (!worker || !navigator.serviceWorker.controller) return;
    waitingWorker = worker;
    notify();
  };
  window.addEventListener("load", async () => {
    const registration = await navigator.serviceWorker.register("./sw.js");
    announce(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener(
        "statechange",
        () => worker.state === "installed" && announce(worker),
      );
    });
  });
  // Asks the browser not to evict the training history when disk space runs low.
  void navigator.storage?.persist?.();
}

function applyUpdate(): void {
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => window.location.reload(),
    { once: true },
  );
  waitingWorker?.postMessage("skip-waiting");
}

async function install(): Promise<void> {
  await installPrompt?.prompt();
  installPrompt = undefined;
  notify();
}

export function usePwa() {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const listener = () => setVersion((version) => version + 1);
    listeners.add(listener);
    listener();
    return () => void listeners.delete(listener);
  }, []);
  return {
    canInstall: installPrompt !== undefined,
    install,
    hasUpdate: waitingWorker !== undefined,
    applyUpdate,
  };
}
