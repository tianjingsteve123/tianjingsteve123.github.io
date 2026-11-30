(() => {
  const music = document.getElementById('site-music');
  const embed = music.querySelector('[data-music-embed]');
  let widgetApi;
  let releaseControls;

  function loadWidgetApi() {
    if (widgetApi) return widgetApi;

    widgetApi = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://w.soundcloud.com/player/api.js';
      script.onload = () => resolve(window.SC.Widget);
      script.onerror = () => {
        script.remove();
        reject(new Error('SoundCloud widget controls could not load'));
      };
      document.head.append(script);
    });

    return widgetApi;
  }

  async function enablePlaybackControls(player) {
    try {
      const Widget = await loadWidgetApi();
      if (!player.isConnected) return;

      const widget = Widget(player);

      function stopGestureFallback() {
        document.removeEventListener('click', startOnNavigation);
      }

      function startOnNavigation(event) {
        if (!event.isTrusted || !event.target.closest?.('a[href^="#"]')) return;
        stopGestureFallback();
        if (music.open && player.isConnected) widget.play();
      }

      document.addEventListener('click', startOnNavigation);
      widget.bind(Widget.Events.PLAY, stopGestureFallback);
      widget.bind(Widget.Events.FINISH, () => {
        if (!music.open || !player.isConnected) return;
        widget.seekTo(0);
        widget.play();
      });

      releaseControls = () => {
        stopGestureFallback();
        widget.unbind(Widget.Events.PLAY);
        widget.unbind(Widget.Events.FINISH);
      };
    } catch {
      // The native SoundCloud controls remain available.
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
    playerUrl.search = new URLSearchParams({
      url: `https://api.soundcloud.com/tracks/${embed.dataset.musicEmbed}`,
      auto_play: 'true',
      visual: 'false',
      show_comments: 'false',
      show_teaser: 'false',
      color: '#a4482c'
    });

    const player = document.createElement('iframe');
    player.src = playerUrl.href;
    player.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    player.allow = 'autoplay';
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    embed.replaceChildren(player);
    enablePlaybackControls(player);
  }

  music.addEventListener('toggle', updatePlayer);
  updatePlayer();
})();
