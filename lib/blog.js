(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const html = document.documentElement;

  function remember(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  // The initial theme is set in the head before the painting loads.
  function syncTheme() {
    const dark = html.dataset.theme === 'dark';
    const label = dark ? '切换到白天' : '切换到夜晚';
    $('#theme').title = label;
    $('#theme').setAttribute('aria-label', label);
    const target = $('.giscus-frame')?.contentWindow;
    target?.postMessage({ giscus: { setConfig: { theme: dark ? 'dark_dimmed' : 'light' } } }, 'https://giscus.app');
  }
  $('#theme').onclick = () => {
    html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
    remember('qaq-theme', html.dataset.theme);
    syncTheme();
  };
  syncTheme();
  if ($('.giscus')) {
    document.addEventListener('load', e => {
      if (e.target.matches?.('iframe.giscus-frame')) syncTheme();
    }, true);
    if ($('.giscus-frame')) syncTheme();
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function syncMotion() {
    const enabled = !motion.matches && !html.classList.contains('still');
    $('#effects').setAttribute('aria-pressed', String(enabled));
    $('#effects').disabled = motion.matches;
    $('#effects').title = motion.matches ? '系统已启用减少动态效果' : (enabled ? '关闭星光动效' : '开启星光动效');
    const sky = $('.landscape');
    sky.replaceChildren();
    if (!enabled) return;
    for (let i = 0; i < 24; i++) {
      const dot = document.createElement('i');
      dot.className = 'spark';
      const edge = Math.random() * 23;
      dot.style.left = (i % 2 ? edge : 100 - edge) + '%';
      dot.style.top = Math.random() * 98 + '%';
      dot.style.height = dot.style.width = 1.5 + Math.random() * 2 + 'px';
      dot.style.animationDelay = -Math.random() * 14 + 's';
      sky.append(dot);
    }
  }
  $('#effects').onclick = () => {
    remember('prts-fx', html.classList.toggle('still') ? '0' : '1');
    syncMotion();
  };
  motion.addEventListener('change', syncMotion);
  syncMotion();

  const modes = document.querySelectorAll('[data-mode]');
  function syncMode() {
    const mode = html.classList.contains('compact') ? 'compact' : 'full';
    modes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  }
  for (const button of modes) {
    button.onclick = () => {
      html.classList.toggle('compact', button.dataset.mode === 'compact');
      remember('qaq-' + document.body.dataset.view, button.dataset.mode);
      syncMode();
      fitMath();
    };
  }
  syncMode();

  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const b = dialog.getBoundingClientRect();
      if (event.clientX < b.left || event.clientX > b.right ||
          event.clientY < b.top || event.clientY > b.bottom) dialog.close();
    });
  }

  // Fetch the existing, public Hexo index only after the user asks to search.
  const search = $('#search');
  const input = $('#keyword');
  const results = $('#results');
  const status = $('#search .status');
  let items, loading;

  function highlight(node, text, query) {
    const pos = text.toLowerCase().indexOf(query);
    if (pos === -1) {
      node.textContent = text;
      return;
    }
    const mark = document.createElement('mark');
    mark.textContent = text.slice(pos, pos + query.length);
    node.append(text.slice(0, pos), mark, text.slice(pos + query.length));
  }

  function showHits() {
    if (!items) return;
    results.replaceChildren();
    const query = input.value.trim().toLowerCase();
    const hits = query ? items.filter(item => item.key.includes(query)) : [];
    status.textContent = query ? (hits.length ? '找到 ' + hits.length + ' 篇文章' : '没有找到相关文章') :
      '共 ' + items.length + ' 篇文章';
    for (const hit of hits) {
      const a = document.createElement('a');
      a.href = hit.url;
      const title = document.createElement('strong');
      highlight(title, hit.title, query);
      const snippet = document.createElement('small');
      // Keep the full index searchable, but avoid starting a prose match halfway
      // through TeX markup. Formula-only hits retain the matched expression.
      const text = hit.preview.toLowerCase().includes(query) || hit.title.toLowerCase().includes(query)
        ? hit.preview : hit.content;
      const start = Math.max(0, text.toLowerCase().indexOf(query) - 24);
      const end = start + 82;
      const sample = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
      highlight(snippet, sample, query);
      a.append(title, snippet);
      results.append(a);
    }
    results.scrollTop = 0;
  }

  async function openSearch() {
    search.showModal();
    input.select();
    if (!items && !loading) {
      loading = true;
      status.textContent = '正在加载文章…';
      try {
        const response = await fetch('/search.json');
        if (!response.ok) throw Error('index');
        items = (await response.json()).map(item => {
          const content = item.content.replace(/<\/?[a-zA-Z][^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          const preview = content.replace(/\$\$[^$]*\$\$|\$([^$]+)\$/g, (_, expr) =>
            expr && /^[a-z0-9]{1,6}$/i.test(expr.trim()) ? expr.trim() : '…'
          ).replace(/(?:…\s*){2,}/g, '…');
          return { title: item.title, url: item.url, content, preview, key: (item.title + '\n' + content).toLowerCase() };
        });
      } catch {
        status.textContent = '无法加载文章，重新打开搜索可重试。';
      } finally {
        loading = false;
      }
    }
    showHits();
  }

  $('#open-search').onclick = openSearch;
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.isComposing ||
        event.target.closest('input, textarea, [contenteditable]') || $('dialog[open]')) return;
    event.preventDefault();
    openSearch();
  });
  input.oninput = showHits;
  $('#search form').onsubmit = e => {
    e.preventDefault();
    results.querySelector('a')?.click();
  };

  async function copy(button, value) {
    const old = [...button.childNodes];
    button.disabled = true;
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = '已复制';
    } catch {
      button.textContent = '复制失败';
    }
    setTimeout(() => {
      button.replaceChildren(...old);
      button.disabled = false;
    }, 1400);
  }
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(b, b.dataset.copy));
  const content = $('.post-content');
  function codeBlocks() {
    if (!content) return;
    content.querySelectorAll('figure.highlight, :scope > pre').forEach(block => {
      if (block.parentElement.classList.contains('code-block')) return;
      const wrap = document.createElement('div');
      wrap.className = 'code-block';
      const bar = document.createElement('div');
      bar.className = 'code-toolbar';
      const button = document.createElement('button');
      button.textContent = '复制代码';
      // Only the code column is copied. Hexo uses <br> to separate its lines.
      const code = block.querySelector('.code pre') || block;
      button.onclick = () => copy(button, code.innerText.replace(/\n+$/, ''));
      const language = (block.classList[1] || '').replace(/^cpp$/i, 'C++').toUpperCase();
      bar.append(language, button);
      block.before(wrap);
      wrap.append(bar, block);
    });
  }
  codeBlocks();

  // A long, unbreakable formula gets its own scroll area. Short inline math stays on its baseline.
  function fitMath() {
    const equations = document.querySelectorAll('.post-content mjx-container:not([display]), .excerpt mjx-container');
    if (!equations.length) return;
    for (const eq of equations) {
      eq.classList.remove('wide-math');
      eq.style.removeProperty('font-size');
    }
    const changes = [];
    for (const eq of equations) {
      const line = eq.parentElement;
      const max = line.clientWidth || line.closest('p,li,td,div')?.clientWidth;
      if (!max) continue;
      const room = max - (line.matches('.excerpt') ? 33 : 12);
      const ratio = room / eq.getBoundingClientRect().width;
      if (ratio >= 1) continue;
      if (ratio >= .79 || line.matches('.excerpt')) {
        changes.push([eq, Math.max(.73, ratio) * parseFloat(getComputedStyle(eq).fontSize)]);
      } else {
        changes.push([eq, 0]);
      }
    }
    for (const [eq, size] of changes) {
      if (size) eq.style.setProperty('font-size', size + 'px', 'important');
      else eq.classList.add('wide-math');
    }
  }
  if (document.querySelector('#MathJax-script')) {
    const afterMath = () => window.MathJax?.startup?.promise.then(() => document.fonts.ready).then(fitMath);
    if (document.readyState === 'complete') afterMath();
    else window.addEventListener('load', afterMath, { once: true });
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(fitMath, 120);
    });
    window.addEventListener('hexo-blog-decrypt', async () => {
      codeBlocks();
      const mj = window.MathJax;
      if (mj?.startup) {
        await mj.startup.promise;
        await mj.typesetPromise([content]);
        fitMath();
      }
    });
  }

  // Music is opt-in. Preserve the existing site's playlist and per-tab playback state.
  const player = $('#player');
  $('#open-player').onclick = () => player.showModal();
  const hexoRoot = '/';
  const playlist = [
      { name: "01. 生命流「熠曲丰碑」-2025音律联觉ver.", src: hexoRoot + "music/生命流「熠曲丰碑」-2025音律联觉.mp3" },
      { name: "02. 櫂", src: hexoRoot + "music/ヨルシカ - 櫂.mp3" },
      { name: "03. ヰ世界の宝石譚", src: hexoRoot + "music/ヰ世界の宝石譚.mp3" },
      { name: "04. KAWAIIめたもる交響曲", src: hexoRoot + "music/KAWAIIめたもる交響曲.mp3" }
  ];
  const audio = new Audio();
  audio.preload = 'none';
  const volume = $('#volume');
  const play = $('#play');
  const seek = $('.seek input');
  const [position, duration] = document.querySelectorAll('.seek time');
  const message = $('#player [role="status"]');
  const list = $('#tracks');
  let current = 0, offset = 0, resume = false, lastSaved = 0;
  try {
    current = Number(sessionStorage.getItem('prts-mp-idx'));
    offset = Number(sessionStorage.getItem('prts-mp-time')) || 0;
    resume = sessionStorage.getItem('prts-mp-playing') === '1';
    volume.value = localStorage.getItem('prts-mp-volume') ?? volume.value;
  } catch {}
  if (!playlist[current]) current = 0;
  audio.volume = Number(volume.value);
  volume.oninput = () => {
    audio.volume = Number(volume.value);
    remember('prts-mp-volume', volume.value);
  };
  seek.disabled = true;
  seek.oninput = () => { audio.currentTime = Number(seek.value); };
  function clock(seconds) {
    const s = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
    return [Math.floor(s / 60), s % 60].map(v => String(v).padStart(2, '0')).join(':');
  }
  function save() {
    try {
      sessionStorage.setItem('prts-mp-idx', current);
      sessionStorage.setItem('prts-mp-time', audio.currentTime || offset);
      sessionStorage.setItem('prts-mp-playing', audio.paused && !resume ? '0' : '1');
    } catch {}
  }
  function feedback() {
    play.setAttribute('aria-label', audio.paused ? '播放' : '暂停');
    $('#open-player').classList.toggle('playing', !audio.paused);
    save();
  }
  function markTrack() {
    [...list.children].forEach((li, i) => {
      if (i === current) li.firstChild.setAttribute('aria-current', 'true');
      else li.firstChild.removeAttribute('aria-current');
    });
  }
  function start() {
    message.textContent = '';
    if (!audio.src) audio.src = playlist[current].src;
    audio.play().then(() => { resume = false; }).catch(error => {
      if (error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        message.textContent = '点播放继续收听。';
      } else {
        resume = false;
        message.textContent = '这首歌暂时无法播放。';
      }
      feedback();
    });
  }
  function select(i) {
    current = (i + playlist.length) % playlist.length;
    offset = 0;
    resume = false;
    audio.src = playlist[current].src;
    markTrack();
    seek.value = 0;
    seek.disabled = true;
    duration.textContent = position.textContent = '00:00';
    start();
  }
  playlist.forEach((track, i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = track.name;
    button.onclick = () => select(i);
    li.append(button);
    list.append(li);
  });
  markTrack();
  position.textContent = clock(offset);
  play.onclick = () => {
    resume = false;
    if (audio.paused) start();
    else audio.pause();
  };
  $('#next').onclick = () => select(current + 1);
  $('#prev').onclick = () => select(current - 1);
  audio.onended = () => select(current + 1);
  audio.onplay = audio.onpause = feedback;
  audio.onloadedmetadata = () => {
    seek.disabled = false;
    seek.max = audio.duration;
    duration.textContent = clock(audio.duration);
    if (offset > 0 && offset < audio.duration) audio.currentTime = offset;
    offset = 0;
  };
  audio.ontimeupdate = () => {
    position.textContent = clock(audio.currentTime);
    seek.value = audio.currentTime;
    if (Date.now() - lastSaved > 1000) {
      save();
      lastSaved = Date.now();
    }
  };
  window.addEventListener('pagehide', save);
  if (resume) {
    start();
    document.addEventListener('pointerdown', event => {
      if (resume && audio.paused && !event.target.closest('#player')) start();
    }, { once: true });
  }
})();
