(() => {
  const music = document.getElementById('site-music');
  const playButton = music.querySelector('[data-music-play]');
  const closeButton = music.querySelector('[data-music-close]');
  const reopenButton = music.querySelector('[data-music-reopen]');
  const status = music.querySelector('[data-music-status]');
  const recordings = document.querySelectorAll('[data-gallery-recording]');
  const native = music.querySelector('[data-music-embed]');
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
  let widgetApi;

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

  function loadWidgetApi() {
    if (window.SC?.Widget) return Promise.resolve(window.SC.Widget);
    if (widgetApi) return widgetApi;

    widgetApi = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(fail, 8000);

      function fail() {
        clearTimeout(timer);
        script.remove();
        reject(new Error('SoundCloud widget API is unavailable'));
      }

      script.src = 'https://w.soundcloud.com/player/api.js';
      script.onload = () => {
        if (!window.SC?.Widget) {
          fail();
          return;
        }
        clearTimeout(timer);
        resolve(window.SC.Widget);
      };
      script.onerror = fail;
      document.head.append(script);
    }).catch(error => {
      widgetApi = undefined;
      throw error;
    });
    return widgetApi;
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
    player.events?.forEach(event => player.widget.unbind(event));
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
        player.playing = false;
        setPlaying(false);
        setStatus('Press play in the SoundCloud player.');
        showNative(true);
      }, 1800);
    }
    player.widget.play();
  }

  function mountPlayer(explicit = false) {
    const frame = document.createElement('iframe');
    frame.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    frame.allow = 'autoplay';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.tabIndex = -1;

    const player = { frame, explicit, ready: false, playing: false, hasPlayed: false };
    instance = player;
    showNative(false);
    native.replaceChildren(frame);
    if (explicit) setStatus('Loading music…');

    loadWidgetApi().then(Widget => {
      if (instance !== player) return;
      const playerUrl = new URL('https://w.soundcloud.com/player/');
      playerUrl.search = new URLSearchParams({
        url: track,
        ...playerOptions,
        auto_play: wantsPlayback && !document.hidden
      });

      const { READY, PLAY, PAUSE, PLAY_PROGRESS, FINISH, ERROR } = Widget.Events;
      frame.src = playerUrl.href;
      const widget = Widget(frame);
      player.widget = widget;
      player.events = [READY, PLAY, PAUSE, PLAY_PROGRESS, FINISH, ERROR];
      let duration = 0;

      function canContinue() {
        return instance === player && wantsPlayback;
      }

      function recoverReplay() {
        player.repeatTimer = setTimeout(() => {
          if (!canContinue() || !player.replayPending) return;
          player.playing = false;
          widget.load(track, {
            ...playerOptions,
            auto_play: true,
            callback: () => {
              if (canContinue() && player.replayPending) widget.play();
            }
          });
          player.repeatTimer = setTimeout(() => {
            if (!canContinue() || !player.replayPending) return;
            cancelReplay(player);
            setPlaying(false);
            setStatus('Press play to resume.');
          }, 6000);
        }, 4000);
      }

      player.readyTimer = setTimeout(() => playerUnavailable(player), 8000);
      widget.bind(READY, () => {
        if (instance !== player || player.ready) return;
        clearTimeout(player.readyTimer);
        player.ready = true;
        widget.getDuration(value => { duration = value; });
        if (!document.hidden || player.explicit) startPlayer(player, player.explicit);
      });

      widget.bind(PLAY, () => {
        if (instance !== player) return;
        if (!wantsPlayback) {
          widget.pause();
          return;
        }
        player.playing = true;
      });

      widget.bind(PLAY_PROGRESS, ({ currentPosition }) => {
        if (!canContinue() || !player.playing || !(currentPosition > 0)) return;
        player.hasPlayed = true;
        clearTimeout(player.startTimer);
        if (!playButton.hasAttribute('data-playing')) setPlaying(true);
        if (!status.hidden) setStatus();
        if (native.hasAttribute('data-visible')) showNative(false);

        // Rewind just before END to keep the already-authorized stream playing.
        if (duration > 0 && currentPosition >= duration - 450) {
          if (!player.replayPending) {
            player.replayPending = true;
            widget.seekTo(0);
            recoverReplay();
          }
          return;
        }
        if (player.replayPending) cancelReplay(player);
      });

      widget.bind(PAUSE, () => {
        if (instance !== player) return;
        player.playing = false;
        if (!player.replayPending) setPlaying(false);
      });

      widget.bind(FINISH, () => {
        if (!canContinue()) return;
        player.playing = false;
        player.replayPending = true;
        clearTimeout(player.repeatTimer);
        // A throttled progress event can miss the early rewind.
        player.repeatTimer = setTimeout(() => {
          if (!canContinue() || !player.replayPending) return;
          widget.seekTo(0);
          widget.play();
          recoverReplay();
        }, 900);
      });

      widget.bind(ERROR, () => playerUnavailable(player));
    }).catch(() => playerUnavailable(player));
  }

  function pause(rememberPreference = true) {
    wantsPlayback = false;
    if (rememberPreference) savePreference('paused');
    if (instance) {
      clearTimeout(instance.startTimer);
      cancelReplay(instance);
      instance.playing = false;
      instance.widget?.pause();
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

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && instance?.ready && !instance.hasPlayed) startPlayer(instance, instance.explicit);
  });

  playButton.hidden = false;
  closeButton.hidden = false;
  reopenButton.hidden = false;
  music.toggleAttribute('data-closed', preference === 'closed');
  showNative(false);
  setPlaying(false);
  if (wantsPlayback) mountPlayer();
})();
