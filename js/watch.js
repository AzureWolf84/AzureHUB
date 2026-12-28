// Vigia a abertura: se o Den não subir, oferece a recuperação. Sem módulos, para valer mesmo com o resto quebrado.
(function () {
  setTimeout(function () {
    if (document.documentElement.dataset.ready) return;
    var a = document.createElement('a');
    a.className = 'rescue'; a.href = 'recuperar.html'; a.textContent = 'O Den não abriu. Abrir recuperação';
    document.body.appendChild(a);
  }, 8000);
})();
