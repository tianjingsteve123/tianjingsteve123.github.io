(() => {
  const music = document.getElementById('site-music');
  const embed = music.querySelector('[data-music-embed]');
  const hint = music.querySelector('[data-music-hint]');
  const track = `https://api.soundcloud.com/tracks/${embed.dataset.musicEmbed}`;
  const playerOptions = {
    visual: false,
    show_comments: false,
    show_teaser: false,
    color: '#a4482c'
  };
  let widgetApi;
  let releaseControls;
  let panelWasToggled = false;

  async function allowsAudibleAutoplay() {
    if (typeof navigator.getAutoplayPolicy === 'function') {
      try {
        return navigator.getAutoplayPolicy('mediaelement') === 'allowed';
      } catch {
        // Some browsers only support querying policy for a specific element.
      }
    }

    // Four milliseconds of silent PCM with muting left off tests the media policy locally.
    const silentWave = 'UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const probe = new Audio(`data:audio/wav;base64,${silentWave}`);
    try {
      await probe.play();
      return true;
    } catch {
      return false;
    } finally {
      probe.pause();
    }
  }

  function loadWidgetApi() {
    if (widgetApi) return widgetApi;

    widgetApi = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      const timeout = setTimeout(fail, 3500);

      function fail() {
        clearTimeout(timeout);
        script.remove();
        reject(new Error('SoundCloud widget controls could not load'));
      }

      script.onload = () => {
        clearTimeout(timeout);
        resolve(window.SC?.Widget);
      };
      script.onerror = fail;
      document.head.append(script);
    });

    return widgetApi;
  }

  async function enablePlaybackControls(player, playerUrl, autoplay) {
    let unbindControls;
    let repeatTimer;
    const hintTimer = setTimeout(() => { hint.hidden = false; }, 2500);

    function hideHint() {
      clearTimeout(hintTimer);
      hint.hidden = true;
    }

    function playerIsOpen() {
      return music.open && player.isConnected;
    }

    releaseControls = () => {
      hideHint();
      clearTimeout(repeatTimer);
      unbindControls?.();
    };

    try {
      const Widget = await loadWidgetApi();
      if (!playerIsOpen()) return;

      // Install the API's message listener before the frame can send READY.
      player.src = playerUrl;
      const widget = Widget(player);
      const { READY, PLAY_PROGRESS, FINISH } = Widget.Events;

      function resumeAfterFinish() {
        if (!playerIsOpen()) return;
        widget.play();

        repeatTimer = setTimeout(() => {
          if (!playerIsOpen()) return;
          widget.getPosition(position => {
            if (position !== 0 || !playerIsOpen()) return;
            widget.isPaused(paused => {
              if (!paused || !playerIsOpen() || document.hidden) return;
              // Reinitializing the track recovers a player left paused at zero.
              widget.load(track, {
                ...playerOptions,
                auto_play: true,
                callback: () => {
                  if (playerIsOpen()) widget.play();
                }
              });
            });
          });
        }, 1600);
      }

      widget.bind(PLAY_PROGRESS, ({ currentPosition }) => {
        if (!(currentPosition > 0)) return;
        hideHint();
        widget.unbind(PLAY_PROGRESS);
      });
      widget.bind(FINISH, () => {
        // A single-track widget resets its position as it finishes.
        if (playerIsOpen()) repeatTimer = setTimeout(resumeAfterFinish, 300);
      });
      if (autoplay) {
        widget.bind(READY, () => {
          if (playerIsOpen() && !document.hidden) widget.play();
        });
      }

      unbindControls = () => {
        widget.unbind(READY);
        widget.unbind(PLAY_PROGRESS);
        widget.unbind(FINISH);
      };
    } catch {
      // The native SoundCloud controls remain available.
      if (playerIsOpen()) {
        if (!player.hasAttribute('src')) player.src = playerUrl;
      }
      widgetApi = undefined;
    }
  }

  function updatePlayer(autoplay = false) {
    if (!music.open) {
      releaseControls?.();
      releaseControls = undefined;
      embed.replaceChildren();
      return;
    }

    if (embed.firstElementChild) return;

    const playerUrl = new URL('https://w.soundcloud.com/player/');
    playerUrl.search = new URLSearchParams({ url: track, ...playerOptions, auto_play: autoplay });

    const player = document.createElement('iframe');
    player.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    player.allow = 'autoplay';
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    embed.replaceChildren(player);
    enablePlaybackControls(player, playerUrl.href, autoplay);
  }

  music.addEventListener('toggle', () => {
    panelWasToggled = true;
    updatePlayer();
  });

  async function openForDesktopAutoplay() {
    const desktop = matchMedia('(min-width: 901px) and (pointer: fine)');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!desktop.matches || reducedMotion.matches || document.hidden) return;
    if (!(await allowsAudibleAutoplay()) || panelWasToggled || music.open || document.hidden) return;
    if (!desktop.matches || reducedMotion.matches) return;

    music.open = true;
    updatePlayer(true);
  }

  openForDesktopAutoplay();
})();
