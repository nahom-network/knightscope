/* First-paint loader watchdog. Tiny, cached, and independent from the app bundle. */
(function () {
  var timeoutId = window.setTimeout(function () {
    var loader = document.getElementById('initial-loader');
    var slow = document.getElementById('ks-loader-slow');
    var status = document.getElementById('ks-loader-status');
    if (!loader || !slow) return;
    slow.hidden = false;
    if (status) status.textContent = 'Taking longer than expected…';
  }, 12000);

  window.addEventListener('knightscope:ready', function () {
    window.clearTimeout(timeoutId);
  });

  // If a JS chunk, engine script, stylesheet or font fails to load, tell the user instead of spinning silently.
  window.addEventListener(
    'error',
    function (event) {
      var target = event.target;
      if (!target || !target.tagName) return;
      var tag = target.tagName.toUpperCase();
      if (tag !== 'SCRIPT' && tag !== 'LINK') return;
      var loader = document.getElementById('initial-loader');
      var slow = document.getElementById('ks-loader-slow');
      var status = document.getElementById('ks-loader-status');
      var slowText = document.getElementById('ks-loader-slow-text');
      if (!loader || !slow) return;
      window.clearTimeout(timeoutId);
      slow.hidden = false;
      if (status) status.textContent = 'Some assets could not be loaded.';
      if (slowText) slowText.textContent = 'A file needed to start KnightScope failed to load. Check your connection and reload.';
    },
    true,
  );

  var reloadButton = document.getElementById('ks-loader-reload');
  if (reloadButton) {
    reloadButton.addEventListener('click', function () {
      window.location.reload();
    });
  }
})();
