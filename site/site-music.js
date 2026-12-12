(() => {
  const music = document.getElementById('site-music');
  if (!music) return;
  const playButton = music.querySelector('[data-music-play]');
  const closeButton = music.querySelector('[data-music-close]');
  const reopenButton = music.querySelector('[data-music-reopen]');
  const status = music.querySelector('[data-music-status]');
  const recordings = document.querySelectorAll('[data-gallery-recording]');
  const native = music.querySelector('[data-music-embed]');
  if (!native || !playButton || !closeButton || !reopenButton || !status) return;
  const widgetOrigin = 'https://w.soundcloud.com';
  const track = `https://api.soundcloud.com/tracks/${native.dataset.musicEmbed}`;
  const preferenceKey = 'background-music';
  const playerOptions = {
    visual: false,
    hide_related: true,
    show_comments: false,
    show_teaser: false,
    color: '#a4482c'
  };
  let instance;
  let checkingAutoplay = false;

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

  function startPlayer(player, explicit) {
    if (!player.ready || !wantsPlayback) return;
    if (explicit) {
      clearTimeout(player.startTimer);
      player.startTimer = setTimeout(() => {
        if (instance !== player || !wantsPlayback) return;
        setPlaying(false);
        setStatus('Press play in the SoundCloud player.');
        showNative(true);
      }, 1800);
    }
    command(player, 'play');
  }

  function mountPlayer(explicit = false) {
    const frame = document.createElement('iframe');
    frame.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    frame.allow = 'autoplay';
    frame.referrerPolicy = 'origin';
    frame.tabIndex = -1;
    const url = new URL('/player/', widgetOrigin);
    url.search = new URLSearchParams({ url: track, ...playerOptions, auto_play: wantsPlayback && !document.hidden });
    frame.src = url.href;
    const player = { frame, explicit, ready: false, hasPlayed: false, duration: 0 };
    instance = player;
    showNative(false);
    native.replaceChildren(frame);
    if (explicit) setStatus('Loading music…');
    player.readyTimer = setTimeout(() => playerUnavailable(player), 12000);
  }

  function repeat(player) {
    if (!wantsPlayback || player.replayPending) return;
    player.replayPending = true;
    command(player, 'seekTo', 0);
    command(player, 'play');
    // Some streams finish before the seek arrives. Reopen the same track once.
    player.repeatTimer = setTimeout(() => {
      if (instance !== player || !wantsPlayback) return;
      removePlayer();
      mountPlayer(true);
    }, 4000);
  }

  function onProgress(player, position) {
    if (!wantsPlayback || !Number.isFinite(position) || position <= 0) return;
    player.hasPlayed = true;
    clearTimeout(player.startTimer);
    if (!playButton.hasAttribute('data-playing')) setPlaying(true);
    if (!status.hidden) setStatus();
    if (native.hasAttribute('data-visible')) showNative(false);
    if (player.duration && position >= player.duration - 450) repeat(player);
    else if (player.replayPending) cancelReplay(player);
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
        if (!document.hidden || player.explicit) startPlayer(player, player.explicit);
        break;
      case 'getDuration':
        if (Number.isFinite(value) && value > 0) player.duration = value;
        break;
      case 'play':
        if (!wantsPlayback) command(player, 'pause');
        break;
      case 'playProgress':
        onProgress(player, value?.currentPosition);
        break;
      case 'pause':
        if (!player.replayPending) setPlaying(false);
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
    wantsPlayback = false;
    if (rememberPreference) savePreference('paused');
    if (instance) {
      clearTimeout(instance.startTimer);
      cancelReplay(instance);
      command(instance, 'pause');
    }
    showNative(false);
    setPlaying(false);
    setStatus();
  }

  playButton.addEventListener('click', () => {
    if (playButton.hasAttribute('data-playing')) {
      pause();
      return;
    }

    recordings.forEach(recording => recording.pause());
    wantsPlayback = true;
    savePreference('enabled');
    if (!instance) {
      mountPlayer(true);
      return;
    }

    instance.explicit = true;
    if (native.hasAttribute('data-visible')) {
      instance.frame.focus({ preventScroll: true });
      return;
    }
    setStatus(instance.ready ? 'Starting music…' : 'Loading music…');
    startPlayer(instance, true);
  });

  recordings.forEach(recording => {
    const disclosure = recording.closest('details');
    disclosure?.addEventListener('toggle', () => {
      if (!disclosure.open) recording.pause();
    });
    recording.addEventListener('play', () => {
      if (wantsPlayback) pause(false);
      recordings.forEach(other => {
        if (other !== recording) other.pause();
      });
    });
  });

  closeButton.addEventListener('click', () => {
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
        if (navigator.getAutoplayPolicy('mediaelement') !== 'allowed') return;
      } else {
        // Ten milliseconds of local silence, unmuted so the browser applies its
        // audible autoplay policy before we make a third-party connection.
        const probe = new Audio('data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==');
        try { await probe.play(); }
        catch (error) { if (error.name === 'NotAllowedError') return; }
        finally { probe.pause(); }
      }
      if (wantsPlayback && !instance && !document.hidden) mountPlayer();
    } finally {
      checkingAutoplay = false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (!instance) tryAutoplay();
    else if (instance.ready && !instance.hasPlayed) startPlayer(instance, instance.explicit);
  });

  playButton.hidden = false;
  closeButton.hidden = false;
  reopenButton.hidden = false;
  music.toggleAttribute('data-closed', preference === 'closed');
  showNative(false);
  setPlaying(false);
  tryAutoplay();
})();
