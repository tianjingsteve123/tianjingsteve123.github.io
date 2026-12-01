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
  // Input a browser may count as the visitor's first interaction; a click alone misses the keyboard.
  const activationEvents = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
  let widgetApi;
  let releaseControls;
  let apiFailed = false;
  let stallRetries = 0;

  function loadWidgetApi() {
    if (widgetApi) return widgetApi;

    widgetApi = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      // A slow network is not a failure: without the API there is no loop and no start on first input.
      const timeout = setTimeout(fail, 12000);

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

  async function enablePlaybackControls(player, playerUrl, resuming) {
    const startup = new AbortController();
    const controls = new AbortController();
    let play;
    let showHintIfRefused;
    let unbindControls;
    let repeatTimer;
    let stallTimer;
    let hintDue = false;
    const hintTimer = setTimeout(() => {
      hintDue = true;
      showHintIfRefused?.();
    }, 2500);

    function stopPendingStart() {
      startup.abort();
      clearTimeout(hintTimer);
      hint.hidden = true;
    }

    function replaceIfStalled() {
      // A frame that fails to load or to play again gives no signal; start over with a new one.
      clearTimeout(stallTimer);
      stallTimer = setTimeout(replacePlayer, 30000);
    }

    function playOnActivation(event) {
      if (!event.isTrusted || !music.open || music.contains(event.target)) return;
      // Audio can start only after input the browser counts as activation.
      if (navigator.userActivation?.hasBeenActive === false) return;
      play?.();
    }

    for (const type of activationEvents) {
      document.addEventListener(type, playOnActivation, { capture: true, signal: startup.signal });
    }
    document.addEventListener('visibilitychange', () => {
      // A tab opened in the background gets its attempt when it is first shown.
      if (!document.hidden && music.open) play?.();
    }, { signal: startup.signal });

    releaseControls = () => {
      stopPendingStart();
      controls.abort();
      clearTimeout(repeatTimer);
      clearTimeout(stallTimer);
      unbindControls?.();
    };
    if (resuming) replaceIfStalled();

    try {
      const Widget = await loadWidgetApi();
      apiFailed = false;
      if (!player.isConnected) return;

      // Install the API's message listener before the frame can send READY.
      player.src = playerUrl;
      const widget = Widget(player);
      const { READY, PLAY, PAUSE, PLAY_PROGRESS, FINISH, ERROR } = Widget.Events;
      let playing = false;
      let leftPlaying = false;

      function playerIsOpen() {
        return music.open && player.isConnected;
      }

      function confirmPlayback({ currentPosition }) {
        if (!(currentPosition > 0)) return;
        stallRetries = 0;
        stopPendingStart();
        clearTimeout(stallTimer);
        widget.unbind(PLAY_PROGRESS);
      }

      function resumeAfterFinish() {
        if (!playerIsOpen()) return;
        widget.bind(PLAY_PROGRESS, confirmPlayback);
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

      widget.bind(PLAY_PROGRESS, confirmPlayback);
      widget.bind(PLAY, () => { playing = true; });
      widget.bind(PAUSE, () => {
        playing = false;
        showHintIfRefused?.();
      });
      widget.bind(FINISH, () => {
        if (!playerIsOpen()) return;
        replaceIfStalled();
        // A single-track widget resets its position as it finishes.
        repeatTimer = setTimeout(resumeAfterFinish, 300);
      });
      widget.bind(ERROR, () => {
        // SoundCloud could not load the track; do not promise that a tap or Play will start it.
        clearTimeout(hintTimer);
        hintDue = false;
        hint.hidden = true;
      });
      widget.bind(READY, () => {
        clearTimeout(stallTimer);
        if (startup.signal.aborted || !playerIsOpen()) return;
        let asking = false;
        play = () => {
          if (asking) return;
          asking = true;
          // Pressing Play again would interrupt a start that is already under way.
          widget.isPaused(paused => {
            asking = false;
            if (paused && !startup.signal.aborted && playerIsOpen()) widget.play();
          });
        };
        showHintIfRefused = () => {
          if (!hintDue || startup.signal.aborted) return;
          // The widget stays paused only once the browser has refused to start it.
          widget.isPaused(paused => {
            if (paused && hintDue && !startup.signal.aborted) hint.hidden = false;
          });
        };
        // Try once when the widget is ready, using any activation the browser already granted.
        if (!document.hidden) widget.play();
      });

      // A browser pauses the audio of a page it keeps for Back; resume what the visitor left playing.
      window.addEventListener('pagehide', () => { leftPlaying = playing; }, { signal: controls.signal });
      window.addEventListener('pageshow', event => {
        if (event.persisted && leftPlaying && playerIsOpen()) widget.play();
      }, { signal: controls.signal });

      unbindControls = () => {
        widget.unbind(READY);
        widget.unbind(PLAY);
        widget.unbind(PAUSE);
        widget.unbind(PLAY_PROGRESS);
        widget.unbind(FINISH);
        widget.unbind(ERROR);
      };
    } catch {
      widgetApi = undefined;
      if (!player.isConnected) return;
      stopPendingStart();
      if (player.hasAttribute('src')) return;
      if (apiFailed) {
        // The visitor opened the bar again: show SoundCloud's own player and its controls.
        player.src = playerUrl;
      } else {
        // The API and the player share a host, so the frame would not load either: fold the bar away.
        apiFailed = true;
        music.open = false;
      }
    }
  }

  function updatePlayer(resuming) {
    if (!music.open) {
      releaseControls?.();
      releaseControls = undefined;
      embed.replaceChildren();
      return;
    }

    if (embed.firstElementChild) return;
    // The toggle event arrives as the argument too; only replacePlayer passes true.
    if (resuming !== true) stallRetries = 0;

    const playerUrl = new URL('https://w.soundcloud.com/player/');
    playerUrl.search = new URLSearchParams({ url: track, ...playerOptions });

    const player = document.createElement('iframe');
    player.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    player.allow = 'autoplay';
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    embed.replaceChildren(player);
    enablePlaybackControls(player, playerUrl.href, resuming === true);
  }

  function replacePlayer() {
    // Give up after a few silent replacements; opening the bar again starts over.
    if (!music.open || ++stallRetries > 5) return;
    releaseControls?.();
    embed.replaceChildren();
    updatePlayer(true);
  }

  music.addEventListener('toggle', updatePlayer);
  updatePlayer();
})();
