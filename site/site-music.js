(() => {
  const music = document.getElementById('site-music');
  const playerSlot = music.querySelector('[data-spotify-player]');
  const track = new URL(music.querySelector('[data-spotify-track]').href);
  track.searchParams.set('theme', '0');

  window.onSpotifyIframeApiReady = api => {
    api.createController(playerSlot, { url: track.href, height: 80 }, player => {
      music.querySelector('iframe').title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';

      function pauseWhenClosed() {
        if (!music.open) player.pause();
      }

      player.addListener('ready', () => {
        if (music.open && !document.hidden) player.play();
      });
      player.addListener('playback_started', pauseWhenClosed);
      music.addEventListener('toggle', pauseWhenClosed);
    });
  };

  const script = document.createElement('script');
  script.src = 'https://open.spotify.com/embed/iframe-api/v1';
  script.async = true;
  document.head.append(script);
})();
