/* QR Code Generator – vanilla JS. Depends on the global `qrcode` from qrcode-generator. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    url: $('urlInput'), err: $('urlError'), gen: $('generateBtn'), clear: $('clearBtn'),
    logoIn: $('logoInput'), logoRm: $('logoRemove'), logoName: $('logoName'),
    canvas: $('qrCanvas'), ph: $('placeholder'), loader: $('loader'), shown: $('shownUrl'),
    png: $('dlPng'), svg: $('dlSvg'), copy: $('copyBtn'),
    histList: $('histList'), histEmpty: $('histEmpty'), histClear: $('clearHistory'),
    toast: $('toast'), theme: $('themeToggle'), label: $('inputLabel')
  };

  var FG = '#000000', BG = '#ffffff';   // fixed colors: black on white for best scan reliability
  var HISTORY_KEY = 'qr-history', MAX_HISTORY = 12;
  var state = { url: '', mode: 'link', logo: null, logoLabel: '', busy: false };
  var toastTimer;

  /* ---------- Helpers ---------- */
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  function showError(msg) {
    el.err.textContent = msg || '';
    el.err.hidden = !msg;
    el.url.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  /** Returns a normalized URL string, or null if invalid. Adds https:// when missing. */
  function normalizeUrl(raw) {
    var v = raw.trim();
    if (!v) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = 'https://' + v;
    try {
      var u = new URL(v);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      var h = u.hostname;
      if (h !== 'localhost' && !/^[^\s.]+(\.[^\s.]+)+$/.test(h)) return null;
      return u.href;
    } catch (e) { return null; }
  }

  /** Switch between 'link' and 'text' content modes and update the labels. */
  function setMode(mode) {
    state.mode = mode;
    var isLink = mode === 'link';
    el.label.textContent = isLink ? 'Website link' : 'Text';
    el.url.placeholder = isLink ? 'https://example.com' : 'A few words or letters';
    el.url.setAttribute('inputmode', isLink ? 'url' : 'text');
    el.copy.textContent = isLink ? 'Copy URL' : 'Copy text';
    showError('');
  }

  function selectedSize() { return parseInt(document.querySelector('input[name="size"]:checked').value, 10); }

  /* ---------- QR building ---------- */
  function buildMatrix(text) {
    var qr = qrcode(0, 'H');           // 'H' = highest error correction, keeps logo overlays scannable
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }

  /** Draw QR onto a canvas at `size` px, including quiet zone and optional logo. */
  function drawQR(canvas, qr, size, fg, bg, logo) {
    var n = qr.getModuleCount(), quiet = 4;
    var cell = Math.max(1, Math.floor(size / (n + quiet * 2)));
    var total = cell * (n + quiet * 2);
    canvas.width = total; canvas.height = total;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = fg;
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++)
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    if (logo) {
      var box = Math.round(total * 0.2), pad = Math.round(box * 0.12), x = Math.round((total - box) / 2);
      ctx.fillStyle = bg; ctx.fillRect(x - pad, x - pad, box + pad * 2, box + pad * 2);
      var s = Math.min(box / logo.naturalWidth, box / logo.naturalHeight);
      var w = logo.naturalWidth * s, h = logo.naturalHeight * s;
      ctx.drawImage(logo, (total - w) / 2, (total - h) / 2, w, h);
    }
  }

  function buildSVG(qr, size, fg, bg, logoSrc, logo) {
    var n = qr.getModuleCount(), quiet = 4, t = n + quiet * 2, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++)
      if (qr.isDark(r, c)) d += 'M' + (c + quiet) + ' ' + (r + quiet) + 'h1v1h-1z';
    var out = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + size + '" height="' + size +
      '" viewBox="0 0 ' + t + ' ' + t + '" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="' + bg + '"/>' +
      '<path fill="' + fg + '" d="' + d + '"/>';
    if (logoSrc && logo) {
      var box = t * 0.2, pad = box * 0.12, x = (t - box) / 2;
      var s = Math.min(box / logo.naturalWidth, box / logo.naturalHeight);
      var w = logo.naturalWidth * s, h = logo.naturalHeight * s;
      out += '<rect x="' + (x - pad) + '" y="' + (x - pad) + '" width="' + (box + pad * 2) + '" height="' + (box + pad * 2) + '" fill="' + bg + '"/>' +
        '<image x="' + (t - w) / 2 + '" y="' + (t - h) / 2 + '" width="' + w + '" height="' + h + '" href="' + logoSrc + '" xlink:href="' + logoSrc + '"/>';
    }
    return out + '</svg>';
  }

  /* ---------- Render ---------- */
  function render() {
    if (!state.url) return;
    var qr = buildMatrix(state.url);
    drawQR(el.canvas, qr, selectedSize(), FG, BG, state.logo);
    el.canvas.hidden = false; el.ph.hidden = true;
    el.shown.textContent = state.url; el.shown.hidden = false;
    el.png.disabled = el.svg.disabled = el.copy.disabled = false;
    // Display at a fixed on-screen size; the canvas keeps its full pixel size for downloads.
    el.canvas.style.width = Math.min(selectedSize(), 300) + 'px';
  }

  function generate() {
    if (state.busy) return;
    var isLink = state.mode === 'link';
    var normalized = isLink ? normalizeUrl(el.url.value) : el.url.value.trim();
    if (!normalized) {
      if (isLink) showError(el.url.value.trim() ? 'Enter a valid link, like https://example.com.' : 'Enter a link to generate a QR code.');
      else showError('Enter some text to generate a QR code.');
      el.url.focus();
      return;
    }
    showError('');
    state.busy = true; state.url = normalized;
    el.url.value = normalized;
    el.gen.disabled = true;
    el.canvas.hidden = true; el.ph.hidden = true; el.loader.hidden = false;
    setTimeout(function () {
      try {
        render();
        saveHistory();
        toast('QR code ready');
      } catch (e) {
        el.ph.hidden = false;
        showError(state.mode === 'link' ? 'That link is too long to fit in a QR code. Try a shorter link.' : 'That text is too long to fit in a QR code. Try something shorter.');
      }
      el.loader.hidden = true; el.gen.disabled = false; state.busy = false;
    }, 450);
  }

  function reset() {
    state.url = ''; el.url.value = ''; showError('');
    el.canvas.hidden = true; el.ph.hidden = false; el.shown.hidden = true;
    el.png.disabled = el.svg.disabled = el.copy.disabled = true;
    el.url.focus();
  }

  /* ---------- Downloads & clipboard ---------- */
  function fileName(ext) {
    var host = 'qr-code';
    if (state.mode === 'text') return 'qr-text.' + ext;
    try { host = new URL(state.url).hostname.replace(/^www\./, ''); } catch (e) {}
    return 'qr-' + host + '.' + ext;
  }
  function saveBlob(blob, name) {
    var a = document.createElement('a'), href = URL.createObjectURL(blob);
    a.href = href; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(href); }, 1000);
  }
  function downloadPNG() {
    if (!state.url) return;
    // Re-draw at exactly the chosen size for a crisp file.
    var c = document.createElement('canvas');
    drawQR(c, buildMatrix(state.url), selectedSize(), FG, BG, state.logo);
    c.toBlob(function (b) { saveBlob(b, fileName('png')); toast('PNG downloaded'); }, 'image/png');
  }
  function downloadSVG() {
    if (!state.url) return;
    var svg = buildSVG(buildMatrix(state.url), selectedSize(), FG, BG, state.logoSrc, state.logo);
    saveBlob(new Blob([svg], { type: 'image/svg+xml' }), fileName('svg'));
    toast('SVG downloaded');
  }
  function copyUrl() {
    if (!state.url) return;
    var done = function () { toast(state.mode === 'link' ? 'Link copied to clipboard' : 'Text copied to clipboard'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(state.url).then(done, fallbackCopy);
    } else fallbackCopy();
    function fallbackCopy() {
      var t = document.createElement('textarea');
      t.value = state.url; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? done() : toast('Copy failed. Select it and copy manually.'); }
      catch (e) { toast('Copy failed. Select it and copy manually.'); }
      t.remove();
    }
  }

  /* ---------- Logo ---------- */
  function setLogo(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast('Logo is too large. Use an image under 2 MB.'); el.logoIn.value = ''; return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        state.logo = img; state.logoSrc = reader.result;
        el.logoName.textContent = file.name; el.logoRm.hidden = false;
        render(); toast('Logo added');
      };
      img.onerror = function () { toast('That image could not be read.'); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  function removeLogo() {
    state.logo = null; state.logoSrc = null; el.logoIn.value = '';
    el.logoName.textContent = 'No logo added'; el.logoRm.hidden = true;
    render();
  }

  /* ---------- History (localStorage) ---------- */
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; }
  }
  function storeHistory(list) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
  }
  function saveHistory() {
    var list = loadHistory().filter(function (h) { return h.url !== state.url || h.mode !== state.mode; });
    list.unshift({ url: state.url, mode: state.mode, size: selectedSize(), ts: Date.now() });
    storeHistory(list.slice(0, MAX_HISTORY));
    renderHistory();
  }
  function renderHistory() {
    var list = loadHistory();
    el.histList.innerHTML = '';
    el.histEmpty.hidden = list.length > 0;
    el.histClear.hidden = list.length === 0;
    list.forEach(function (h, i) {
      var li = document.createElement('li'); li.className = 'hist-item';
      var u = document.createElement('span'); u.className = 'u'; u.title = h.url;
      u.textContent = (h.mode === 'text' ? 'Text: ' : '') + h.url;
      var d = document.createElement('span'); d.className = 'd';
      d.textContent = new Date(h.ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      u.appendChild(d);
      var re = document.createElement('button'); re.type = 'button'; re.className = 'btn ghost small'; re.textContent = 'Regenerate';
      re.addEventListener('click', function () { restore(h); });
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn ghost small'; rm.textContent = 'Delete';
      rm.setAttribute('aria-label', 'Delete ' + h.url + ' from history');
      rm.addEventListener('click', function () {
        var l = loadHistory(); l.splice(i, 1); storeHistory(l); renderHistory(); toast('Removed from history');
      });
      li.append(u, re, rm); el.histList.appendChild(li);
    });
  }
  function restore(h) {
    var m = h.mode || 'link';
    document.querySelector('input[name="mode"][value="' + m + '"]').checked = true;
    setMode(m);
    el.url.value = h.url;
    var r = document.querySelector('input[name="size"][value="' + h.size + '"]'); if (r) r.checked = true;
    generate();
    document.getElementById('generator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Colors, theme ---------- */
  function updateThemeLabel() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    el.theme.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }

  /* ---------- Events ---------- */
  el.gen.addEventListener('click', generate);
  el.url.addEventListener('keydown', function (e) { if (e.key === 'Enter') generate(); });
  el.url.addEventListener('input', function () { if (el.err.textContent) showError(''); });
  el.clear.addEventListener('click', reset);
  document.querySelectorAll('input[name="mode"]').forEach(function (r) {
    r.addEventListener('change', function () { if (r.checked) setMode(r.value); });
  });
  el.png.addEventListener('click', downloadPNG);
  el.svg.addEventListener('click', downloadSVG);
  el.copy.addEventListener('click', copyUrl);
  el.logoIn.addEventListener('change', function () { setLogo(el.logoIn.files[0]); });
  el.logoRm.addEventListener('click', removeLogo);
  el.histClear.addEventListener('click', function () { storeHistory([]); renderHistory(); toast('History deleted'); });
  [el.fg, el.bg].forEach(function (i) { i.addEventListener('input', function () { syncColors(); render(); }); });
  document.querySelectorAll('input[name="size"]').forEach(function (r) { r.addEventListener('change', render); });
  el.theme.addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('qr-theme', next); } catch (e) {}
    updateThemeLabel();
  });

  /* ---------- Init ---------- */
  if (typeof qrcode === 'undefined') {
    showError('The QR library could not load. Check your connection and reload the page.');
    el.gen.disabled = true;
  }
  // Encode text as UTF-8 so accents and non-Latin letters scan correctly
  if (typeof qrcode !== 'undefined' && qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  }
  $('year').textContent = new Date().getFullYear();
  updateThemeLabel(); renderHistory();
})();
