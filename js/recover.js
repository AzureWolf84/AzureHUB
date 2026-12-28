// Recuperação: não importa nada do Den e nunca toca em bancos de dados.
(function () {
  var msg = document.getElementById('msg'), reload = document.getElementById('reload'), layout = document.getElementById('layout');
  var say = function (t) { msg.textContent = t; };
  reload.addEventListener('click', async function () {
    reload.disabled = true; say('Conferindo a internet');
    try {
      // Só apaga a cópia guardada se der para baixar outra. O endereço único impede resposta do cache.
      var res = await fetch('sw.js?teste=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error();
    } catch (e) { say('Sem internet. Nada foi apagado.'); reload.disabled = false; return; }
    try {
      if ('serviceWorker' in navigator) { var reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.unregister(); }
      // Só as cópias do Den: os núcleos de console e os caches de outros apps ficam.
      for (const name of await caches.keys()) if (/^azure-den-\d/.test(name)) await caches.delete(name);
      say('Pronto. Abrindo o Den'); location.replace('index.html');
    } catch (e) { say('O navegador não permitiu. Feche o app e tente de novo.'); reload.disabled = false; }
  });
  layout.addEventListener('click', function () {
    if (!layout.dataset.sure) { layout.dataset.sure = '1'; layout.textContent = 'Confirmar'; say('Toque de novo para voltar ao padrão.'); return; }
    delete layout.dataset.sure; layout.textContent = 'Voltar ao padrão';
    try {
      var prefs = {};
      try { prefs = JSON.parse(localStorage.getItem('azure-den.prefs')) || {}; } catch (e) { /* dado corrompido: recomeça */ }
      ['theme', 'favs', 'folders', 'widgets', 'windows', 'view', 'intro', 'wolf'].forEach(function (k) { delete prefs[k]; });
      localStorage.setItem('azure-den.prefs', JSON.stringify(prefs));
      say('Aparência no padrão.');
    } catch (e) { say('O navegador não permitiu salvar.'); }
  });
})();
