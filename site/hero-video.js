// Banner da home: o vídeo do YouTube começa sem som (regra dos navegadores para tocar sozinho).
// O botão liga e desliga o som pelo canal de comandos do player incorporado.
(function () {
  var frame = document.getElementById('hero-video');
  var button = document.getElementById('hero-som');
  if (!frame || !button) return;
  var muted = true;
  function send(func, args) {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), 'https://www.youtube-nocookie.com');
  }
  button.hidden = false;
  button.addEventListener('click', function () {
    muted = !muted;
    if (muted) send('mute');
    else { send('unMute'); send('setVolume', [100]); send('playVideo'); }
    button.textContent = muted ? '🔊 Ativar som' : '🔇 Tirar som';
  });
})();
