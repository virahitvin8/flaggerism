if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register(new URL('sw.js', document.baseURI));
      let acceptingUpdate = false;
      const offerUpdate = () => {
        if (!navigator.serviceWorker.controller || !registration.waiting || document.querySelector('#app-update')) return;
        const button = document.createElement('button');
        button.id = 'app-update';
        button.className = 'primary';
        button.textContent = 'Update available · reload';
        button.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:1000';
        button.addEventListener('click', () => {
          acceptingUpdate = true;
          button.disabled = true;
          registration.waiting?.postMessage('ACTIVATE_UPDATE');
        });
        document.body.append(button);
      };
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (acceptingUpdate) location.reload();
      });
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed') offerUpdate();
        });
      });
      offerUpdate();
      const check = () => registration.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 15 * 60 * 1000);
    } catch (error) {
      console.warn('Offline installation unavailable:', error.message);
    }
  });
}
