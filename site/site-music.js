(() => {
  const music = document.getElementById('site-music');
  const playerSlot = music.querySelector('[data-spotify-player]');
  const track = new URL(music.querySelector('[data-spotify-track]').href);
  track.searchParams.set('theme', '0');

  async function allowsAudibleAutoplay() {
    // A short silent WAV checks permission without starting the Spotify player.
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

  window.onSpotifyIframeApiReady = api => {
    api.createController(playerSlot, { url: track.href, height: 80 }, player => {
      music.querySelector('iframe').title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
      let previousUpdate;

      function pauseWhenClosed() {
        if (!music.open) player.pause();
      }

      player.addListener('ready', async () => {
        if (!music.open || document.hidden) return;
        const autoplayAllowed = await allowsAudibleAutoplay();
        if (autoplayAllowed && music.open && !document.hidden) player.play();
      });

      player.addListener('playback_update', ({ data: update }) => {
        const previous = previousUpdate;
        previousUpdate = update;
        if (!previous || previous.isPaused || !update.isPaused || update.isBuffering) return;
        if (!music.open || document.hidden) return;

        // The iFrame API reports progress instead of a dedicated ended event.
        const duration = update.duration || previous.duration;
        const reachedEnd = duration > 0 && update.position >= duration;
        const resetAtEnd = duration > 0 && update.position === 0 && previous.position >= duration - 2000;
        if (reachedEnd || resetAtEnd) player.restart();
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
