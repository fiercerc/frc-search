/* Fierce RC chat: loader. The store footer loads this file only in browsers that switched the preview on (?frcchat=on),
   and only after the page has finished loading. Everything about the chat is set here, so the store footer never needs editing again. */
(function () {
  if (window.__frcChatLoader) return;
  window.__frcChatLoader = true;
  var base = 'https://fiercerc.github.io/frc-search/';
  // The chat brain (AI): the Cloudflare Worker "frc-chat". Set aiUrl to '' to go back to the free rule-based chat.
  window.FRCCHAT_CONFIG = window.FRCCHAT_CONFIG || { aiUrl: 'https://frc-chat.pete-2fb.workers.dev/', bottom: 18 };
  var ver = Math.floor(Date.now() / 600000); // refresh files at most every 10 minutes
  var css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = base + 'frc-chat.css?v=' + ver;
  document.head.appendChild(css);
  function loadChat() {
    var s = document.createElement('script');
    s.src = base + 'frc-chat.js?v=' + ver;
    document.body.appendChild(s); // the chat starts itself when it loads
  }
  // The chat finds parts with the store search engine, which is already on every page. Give it up to 3 seconds to appear;
  // if it is not there, load the engine quietly (no search box, results page or cart icon changes).
  var tries = 0;
  (function wait() {
    if (window.FRCSearch) return loadChat();
    if (++tries < 15) return setTimeout(wait, 200);
    window.FRCS_MANUAL = true;
    var e = document.createElement('script');
    e.src = base + 'frc-search.js?v=' + ver;
    e.onload = function () {
      var d = document.createElement('script');
      d.src = base + 'frc-index.js?v=' + ver;
      d.onload = function () { try { if (window.FRCSearch && window.FRCS_INDEX) window.FRCSearch.load(window.FRCS_INDEX); } catch (x) { } loadChat(); };
      d.onerror = loadChat;
      document.body.appendChild(d);
    };
    e.onerror = loadChat;
    document.body.appendChild(e);
  })();
})();
