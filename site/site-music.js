(() => {
  const music = document.getElementById('site-music');
  const embed = music.querySelector('[data-music-embed]');
  const hint = music.querySelector('[data-music-hint]');
  const track = `https://api.soundcloud.com/tracks/${embed.dataset.musicEmbed}`;
  const playerOptions = {
    auto_play: true,
    visual: false,
    show_comments: false,
    show_teaser: false,
    color: '#a4482c'
  };
  let widgetApi;
  let releaseControls;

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

  async function enablePlaybackControls(player, playerUrl) {
    const startup = new AbortController();
    let play;
    let unbindControls;
    let repeatTimer;
    const hintTimer = setTimeout(() => { hint.hidden = false; }, 2500);

    function stopPendingStart() {
      startup.abort();
      clearTimeout(hintTimer);
      hint.hidden = true;
    }

    document.addEventListener('click', event => {
      if (event.isTrusted && music.open && !music.contains(event.target)) play?.();
    }, { capture: true, signal: startup.signal });

    releaseControls = () => {
      stopPendingStart();
      clearTimeout(repeatTimer);
      unbindControls?.();
    };

    try {
      const Widget = await loadWidgetApi();
      if (!player.isConnected) return;

      // Install the API's message listener before the frame can send READY.
      player.src = playerUrl;
      const widget = Widget(player);
      const { READY, PLAY_PROGRESS, FINISH } = Widget.Events;

      function playerIsOpen() {
        return music.open && player.isConnected;
      }

      function resumeAfterFinish() {
        if (!playerIsOpen()) return;
        widget.play();

        repeatTimer = setTimeout(() => {
          if (!playerIsOpen()) return;
          widget.getPosition(position => {
            if (position !== 0 || !playerIsOpen()) return;
            widget.isPaused(paused => {
              if (!paused || !playerIsOpen()) return;
              // Reinitializing the track recovers a player left paused at zero.
              widget.load(track, {
                ...playerOptions,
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
        stopPendingStart();
        widget.unbind(PLAY_PROGRESS);
      });
      widget.bind(FINISH, () => {
        // A single-track widget resets its position as it finishes.
        if (playerIsOpen()) repeatTimer = setTimeout(resumeAfterFinish, 300);
      });
      widget.bind(READY, () => {
        if (startup.signal.aborted || !playerIsOpen()) return;
        play = () => widget.play();
        // Try once when the widget is ready, using any activation the browser already granted.
        if (!document.hidden) play();
      });

      unbindControls = () => {
        widget.unbind(READY);
        widget.unbind(PLAY_PROGRESS);
        widget.unbind(FINISH);
      };
    } catch {
      // The native SoundCloud controls remain available.
      if (player.isConnected) {
        if (!player.hasAttribute('src')) player.src = playerUrl;
        stopPendingStart();
      }
      widgetApi = undefined;
    }
  }

  function updatePlayer() {
    if (!music.open) {
      releaseControls?.();
      releaseControls = undefined;
      embed.replaceChildren();
      return;
    }

    if (embed.firstElementChild) return;

    const playerUrl = new URL('https://w.soundcloud.com/player/');
    playerUrl.search = new URLSearchParams({ url: track, ...playerOptions });

    const player = document.createElement('iframe');
    player.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    player.allow = 'autoplay';
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    embed.replaceChildren(player);
    enablePlaybackControls(player, playerUrl.href);
  }

  music.addEventListener('toggle', updatePlayer);
  updatePlayer();
})();
