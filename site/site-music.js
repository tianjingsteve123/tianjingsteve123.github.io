(() => {
  const music = document.getElementById('site-music');
  if (!music || window.self !== window.top) return;
  music.hidden = false;
  const playButton = music.querySelector('[data-music-play]');
  const closeButton = music.querySelector('[data-music-close]');
  const reopenButton = music.querySelector('[data-music-reopen]');
  const status = music.querySelector('[data-music-status]');
  const recordings = document.querySelectorAll('video:not([data-demo-video]), audio');
  const native = music.querySelector('[data-music-embed]');
  if (!native || !playButton || !closeButton || !reopenButton || !status) return;
  const widgetOrigin = 'https://w.soundcloud.com';
  const track = `https://api.soundcloud.com/tracks/${native.dataset.musicEmbed}`;
  const preferenceKey = 'background-music';
  const positionKey = preferenceKey + ':' + native.dataset.musicEmbed;
  const playerOptions = {
    visual: false,
    hide_related: true,
    show_comments: false,
    show_teaser: false,
    color: '#a4482c'
  };
  let instance;
  let checkingAutoplay = false;

  // Keep the cursor in this tab only. Widget positions are milliseconds.
  function readPosition() {
    try {
      const ms = Number(sessionStorage.getItem(positionKey));
      if (Number.isSafeInteger(ms) && ms > 0 && ms < 86400000) return ms;
    } catch { /* Private browsing may disable storage. */ }
    return 0;
  }

  function savePosition() {
    if (!instance?.hasPlayed || instance.position === instance.saved) return;
    try {
      sessionStorage.setItem(positionKey, String(instance.position));
      instance.saved = instance.position;
    } catch { /* Playback is still available on the current page. */ }
  }

  function getPreference() {
    try {
      return sessionStorage.getItem(preferenceKey);
    } catch {
      return null;
    }
  }

  function savePreference(value) {
    try {
      sessionStorage.setItem(preferenceKey, value);
    } catch {
      // Playback also works when the browser blocks storage.
    }
  }

  const preference = getPreference();
  let wantsPlayback = preference !== 'paused' && preference !== 'closed';
  let gesturePending = wantsPlayback;
  let resumeAfter = null;

  // Set the native player position in the same gesture as Play. No playlist
  // or recording is requested while a reader browses the song titles.
  for (const picker of document.querySelectorAll('.song-picker')) {
    const video = picker.parentElement.querySelector('video');
    const select = picker.querySelector('select');
    const button = picker.querySelector('button');
    const hint = picker.querySelector('[role="status"]');
    const starts = Array.from(select.options, option => Number(option.value));
    let choosing = false;
    picker.hidden = false;
    select.addEventListener('change', () => { choosing = true; });
    video.addEventListener('timeupdate', () => {
      if (choosing || video.seeking || document.activeElement === select) return;
      const next = starts.findIndex(t => t > video.currentTime);
      select.selectedIndex = next < 0 ? starts.length - 1 : Math.max(0, next - 1);
    });
    button.addEventListener('click', () => {
      hint.textContent = '';
      const start = Number(select.value);
      choosing = false;
      // Some native HLS players keep fetching every intervening segment
      // after a seek. Start a fresh seek only when the song isn't buffered.
      if (video.currentSrc.includes('.m3u8') && video.readyState > 0) {
        const ranges = video.buffered;
        let buffered = false;
        for (let i = 0; i < ranges.length; i++) {
          if (ranges.start(i) <= start && start < ranges.end(i)) buffered = true;
        }
        if (!buffered) video.load();
      }
      video.currentTime = start;
      video.play().catch(error => {
        if (error.name !== 'AbortError') hint.textContent = 'Use the video controls to play this recording.';
      });
    });
  }

  function setStatus(message = '') {
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
  }

  function setPlaying(playing) {
    playButton.toggleAttribute('data-playing', playing);
    playButton.setAttribute('aria-label', playing ? 'Pause background music' : 'Play background music');
  }

  function showNative(visible) {
    const frame = instance?.frame;
    if (!visible && frame && document.activeElement === frame) playButton.focus({ preventScroll: true });
    native.toggleAttribute('data-visible', visible);
    native.toggleAttribute('inert', !visible);
    if (visible) native.removeAttribute('aria-hidden');
    else native.setAttribute('aria-hidden', 'true');
    if (frame) frame.tabIndex = visible ? 0 : -1;
  }

  // SoundCloud's player exchanges JSON messages with its embedding window.
  // All provider code runs inside its own cross-origin frame.
  function command(player, method, value = null) {
    player.frame.contentWindow?.postMessage(JSON.stringify({ method, value }), widgetOrigin);
  }

  function cancelReplay(player) {
    player.replayPending = false;
    clearTimeout(player.repeatTimer);
  }

  function removePlayer() {
    if (!instance) return;
    const player = instance;
    savePosition();
    clearTimeout(player.readyTimer);
    clearTimeout(player.startTimer);
    cancelReplay(player);
    showNative(false);
    instance = undefined;
    native.replaceChildren();
    setPlaying(false);
  }

  function playerUnavailable(player) {
    if (instance !== player) return;
    removePlayer();
    setStatus('Player unavailable. Try SoundCloud.');
  }

  function requestNativePlay(explicit) {
    setPlaying(false);
    setStatus(explicit ? 'Tap play in SoundCloud.' : '');
    if (explicit) showNative(true);
  }

  function startPlayer(player, explicit) {
    if (!player.ready || !wantsPlayback) return;
    if (document.hidden) {
      player.resumeOnVisible = true;
      return;
    }
    clearTimeout(player.startTimer);
    player.startTimer = setTimeout(() => {
      if (instance !== player || !wantsPlayback) return;
      requestNativePlay(explicit);
    }, 5000);
    command(player, 'play');
  }

  function mountPlayer(explicit = false) {
    if (instance || !wantsPlayback || document.hidden) return;
    const frame = document.createElement('iframe');
    frame.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    frame.allow = 'autoplay';
    frame.referrerPolicy = 'origin';
    frame.tabIndex = -1;
    const url = new URL('/player/', widgetOrigin);
    const position = readPosition();
    // On return, cue the saved point before asking the widget to play.
    url.search = new URLSearchParams({ url: track, ...playerOptions, auto_play: !position });
    frame.src = url.href;
    const player = { frame, explicit, ready: false, hasPlayed: false, duration: 0, position };
    instance = player;
    showNative(false);
    native.replaceChildren(frame);
    setStatus('Loading music…');
    player.readyTimer = setTimeout(() => playerUnavailable(player), 12000);
  }

  function repeat(player) {
    if (!wantsPlayback || player.replayPending) return;
    player.replayPending = true;
    player.position = 0;
    savePosition();
    // Finish the whole track. A seek acknowledgement alone does not
    // establish that the stream is advancing again.
    command(player, 'seekTo', 0);
    command(player, 'play');
    player.repeatTimer = setTimeout(() => {
      if (instance !== player || !wantsPlayback) return;
      removePlayer();
      mountPlayer(true);
    }, 3000);
  }

  function onProgress(player, position) {
    if (!wantsPlayback || !Number.isFinite(position) || position <= 0) return;
    if (player.replayPending) {
      if (position < 250 || (player.duration && position >= player.duration / 2)) return;
      cancelReplay(player);
    }
    player.position = Math.round(position);
    const first = !player.hasPlayed;
    player.hasPlayed = true;
    // WebKit can make the next page's storage snapshot before pagehide.
    // Persist progress as it arrives, including a seek just before navigation.
    if (first || Math.abs(position - player.saved) >= 250) savePosition();
    if (first) savePreference('enabled');
    clearTimeout(player.startTimer);
    if (!playButton.hasAttribute('data-playing')) setPlaying(true);
    if (!status.hidden) setStatus();
    if (native.hasAttribute('data-visible')) showNative(false);
    gesturePending = false;
  }

  window.addEventListener('message', event => {
    const player = instance;
    if (!player || event.origin !== widgetOrigin || event.source !== player.frame.contentWindow) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message || typeof message.method !== 'string') return;
    const { method, value } = message;
    switch (method) {
      case 'ready':
        if (player.ready) return;
        player.ready = true;
        clearTimeout(player.readyTimer);
        for (const name of ['play', 'pause', 'playProgress', 'finish', 'error']) command(player, 'addEventListener', name);
        command(player, 'getDuration');
        if (player.position) command(player, 'seekTo', player.position);
        if (wantsPlayback) startPlayer(player, player.explicit);
        else command(player, 'pause');
        break;
      case 'getDuration':
        if (Number.isFinite(value) && value > 0) player.duration = value;
        break;
      case 'play':
        if (!wantsPlayback) command(player, 'pause');
        else player.playRequested = true;
        break;
      case 'playProgress':
        onProgress(player, value?.currentPosition);
        break;
      case 'pause':
        if (!player.replayPending) setPlaying(false);
        // WebKit can accept the widget command and then deny playback inside
        // the frame. Let the next tap reach the actual provider control.
        if (wantsPlayback && player.playRequested && !player.hasPlayed && !document.hidden) {
          clearTimeout(player.startTimer);
          requestNativePlay(player.explicit);
        }
        break;
      case 'finish':
        repeat(player);
        break;
      case 'error':
        playerUnavailable(player);
        break;
    }
  });

  function pause(rememberPreference = true) {
    savePosition();
    gesturePending = false;
    wantsPlayback = false;
    if (rememberPreference) {
      resumeAfter = null;
      savePreference('paused');
    }
    if (instance && !instance.hasPlayed) removePlayer();
    if (instance) {
      instance.resumeOnVisible = false;
      clearTimeout(instance.startTimer);
      cancelReplay(instance);
      command(instance, 'pause');
    }
    showNative(false);
    setPlaying(false);
    setStatus();
  }

  // The second reading track uses a site asset when one is published. In
  // preview mode, a user-selected file stays in this document's memory.
  function setupReadingTrack() {
    const panel = music.querySelector('[data-reading-track]');
    if (!panel) return;
    const button = panel.querySelector('[data-local-play]');
    const file = panel.querySelector('[data-local-file]');
    const hint = panel.querySelector('[data-local-hint]');
    const feedback = panel.querySelector('[data-local-status]');
    const source = button.dataset.trackSrc;
    if (!source && new URLSearchParams(location.search).get('local-music') !== '1') return;
    let audio;
    let objectURL;

    function render(playing = false, message = '') {
      const picking = !source && !audio;
      button.toggleAttribute('data-pick', picking);
      button.toggleAttribute('data-playing', playing);
      button.setAttribute('aria-label', picking ? '选择《感官过载》的本机音频，仅在此页播放' :
        (playing ? '暂停' : '播放') + '《感官过载》 · 残像音阶 / M3mo');
      hint.hidden = !picking || !!message;
      feedback.textContent = message;
      feedback.hidden = !message;
    }

    function stop() {
      audio?.pause();
      render();
    }

    function release() {
      stop();
      audio = undefined;
      if (objectURL) URL.revokeObjectURL(objectURL);
      objectURL = undefined;
    }

    function failed(current) {
      if (current !== audio) return;
      release();
      render(false, file ? '请更换文件' : '播放失败，重试');
    }

    function start() {
      pause();
      removePlayer();
      recordings.forEach(recording => recording.pause());
      if (!audio) {
        audio = new Audio(source || objectURL);
        audio.loop = true;
        const current = audio;
        current.addEventListener('playing', () => {
          if (current === audio && !current.paused) render(true);
        });
        current.addEventListener('pause', () => {
          if (current === audio && current.paused) render();
        });
        current.addEventListener('error', () => failed(current));
      }
      const current = audio;
      render(false, '加载中…');
      current.play().catch(error => {
        if (current !== audio || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') return render(false, '再点一次播放');
        failed(current);
      });
    }

    file?.addEventListener('change', () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      release();
      objectURL = URL.createObjectURL(selected);
      start();
    });
    button.addEventListener('click', () => {
      if (file && !audio) return file.click();
      if (audio && !audio.paused) stop();
      else start();
    });
    playButton.addEventListener('click', stop);
    closeButton.addEventListener('click', stop);
    music.querySelectorAll('a').forEach(link => link.addEventListener('click', stop));
    recordings.forEach(recording => recording.addEventListener('play', stop));
    window.addEventListener('pagehide', event => {
      if (event.persisted) stop();
      else release();
    });
    render();
    panel.hidden = false;
  }

  setupReadingTrack();
  playButton.addEventListener('click', () => {
    if (playButton.hasAttribute('data-playing')) {
      pause();
      return;
    }

    resumeAfter = null;
    gesturePending = false;
    recordings.forEach(recording => recording.pause());
    wantsPlayback = true;
    savePreference('enabled');
    if (!instance) {
      mountPlayer(true);
      return;
    }

    instance.explicit = true;
    if (native.hasAttribute('data-visible')) {
      command(instance, 'play');
      instance.frame.focus({ preventScroll: true });
      return;
    }
    setStatus(instance.ready ? 'Starting music…' : 'Loading music…');
    startPlayer(instance, true);
  });

  // Opening a track outside the page must not leave two songs playing.
  music.querySelectorAll('a').forEach(link => link.addEventListener('click', () => pause()));

  // A native HLS player can wait indefinitely on a single missing segment.
  // Retry the small rendition before requesting an MP4 over the same link.
  function recoverStream(video) {
    const backup = video.querySelector('source[type="video/mp4"]');
    const master = video.querySelector('source[type="application/vnd.apple.mpegurl"]');
    if (!backup || !master) return;
    const small = new URL('low/quick.m3u8', master.src).href;
    let timer;
    const cancel = () => { clearTimeout(timer); timer = undefined; };
    const watch = () => {
      if (timer || video.paused || video.ended || video.src === backup.src) return;
      timer = setTimeout(() => {
        cancel();
        if (video.paused || video.ended || video.readyState >= 3 || document.hidden ||
            !video.currentSrc.includes('.m3u8') || !video.getClientRects().length) return;
        const cursor = video.currentTime;
        video.src = video.currentSrc === small ? backup.src : small;
        video.currentTime = cursor;
        video.play().catch(error => {
          if (error.name === 'AbortError') return;
          const hint = video.parentElement.querySelector('.song-picker [role="status"]');
          if (hint) hint.textContent = 'Press play on the video or open the HD recording.';
        });
      }, video.src === small ? 12000 : 6000);
    };
    for (const event of ['waiting', 'play', 'seeking']) video.addEventListener(event, watch);
    for (const event of ['pause', 'ended', 'playing']) video.addEventListener(event, cancel);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancel();
      else if (video.readyState < 3) watch();
    });
  }

  recordings.forEach(recording => {
    recoverStream(recording);
    recording.addEventListener('play', () => {
      if (resumeAfter || playButton.hasAttribute('data-playing')) resumeAfter = recording;
      if (wantsPlayback) pause(false);
      recordings.forEach(other => {
        if (other === recording || other.paused) return;
        other.pause();
        // Paused native streams can keep downloading minutes of footage.
        // Release the old buffer, preserving its resume point.
        if (other.currentSrc.includes('.m3u8') && other.networkState === 2) {
          const cursor = other.currentTime;
          other.load();
          other.currentTime = cursor;
        }
      });
    });
    recording.addEventListener('ended', () => {
      if (resumeAfter !== recording) return;
      resumeAfter = null;
      wantsPlayback = true;
      if (instance) startPlayer(instance, false);
      else tryAutoplay();
    });
  });

  closeButton.addEventListener('click', () => {
    gesturePending = false;
    resumeAfter = null;
    wantsPlayback = false;
    savePreference('closed');
    removePlayer();
    setStatus();
    music.toggleAttribute('data-closed', true);
    reopenButton.focus({ preventScroll: true });
  });

  reopenButton.addEventListener('click', () => {
    savePreference('paused');
    music.toggleAttribute('data-closed', false);
    playButton.focus({ preventScroll: true });
  });

  async function tryAutoplay() {
    if (!wantsPlayback || instance || checkingAutoplay || document.hidden) return;
    checkingAutoplay = true;
    try {
      if (navigator.getAutoplayPolicy) {
        if (navigator.getAutoplayPolicy('mediaelement') !== 'allowed') return setStatus('Tap play for music.');
      } else {
        // Ten milliseconds of local silence, unmuted so the browser applies its
        // audible autoplay policy before we make a third-party connection.
        const probe = new Audio('data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==');
        try { await probe.play(); }
        catch { if (wantsPlayback && !instance) setStatus('Tap play for music.'); return; }
        finally { probe.pause(); }
      }
      if (wantsPlayback && !instance && !document.hidden) mountPlayer();
    } catch {
      // Some embedded browsers expose the API but reject policy queries.
      // Keep the one interaction retry and the explicit control available.
    } finally {
      checkingAutoplay = false;
    }
  }

  // A real tap on the reading surface gives the browser another opportunity
  // to authorize playback. Scrolling, links, controls and key presses do not.
  function retryOnTap(event) {
    if (!gesturePending || !wantsPlayback || document.hidden || !event.isTrusted ||
        event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || window.getSelection()?.isCollapsed === false) return;
    if (event.type === 'pointerup' && (event.pointerType !== 'touch' || !event.isPrimary)) return;
    if (event.type === 'click' && !event.detail) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('main') || target.closest(
      'a, button, input, textarea, select, label, video, audio, summary, dialog, [contenteditable], [role="button"]'
    )) return;

    gesturePending = false;
    if (!instance) mountPlayer(true);
    else if (!instance.hasPlayed) {
      instance.explicit = true;
      startPlayer(instance, true);
    }
  }

  document.addEventListener('click', retryOnTap);
  document.addEventListener('pointerup', retryOnTap, { passive: true });

  function onVisible() {
    if (document.hidden) {
      savePosition();
      return;
    }
    if (!wantsPlayback) return;
    if (!instance) tryAutoplay();
    else if (instance.ready && (!instance.hasPlayed || instance.resumeOnVisible)) {
      instance.resumeOnVisible = false;
      startPlayer(instance, instance.explicit);
    }
  }
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pagehide', () => {
    // The previous document may remain alive in the back/forward cache.
    wantsPlayback = false;
    removePlayer();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    const saved = getPreference();
    music.toggleAttribute('data-closed', saved === 'closed');
    wantsPlayback = saved !== 'paused' && saved !== 'closed';
    gesturePending = wantsPlayback;
    resumeAfter = null;
    setStatus();
    onVisible();
  });

  playButton.hidden = false;
  closeButton.hidden = false;
  reopenButton.hidden = false;
  music.toggleAttribute('data-closed', preference === 'closed');
  showNative(false);
  setPlaying(false);
  tryAutoplay();
})();
