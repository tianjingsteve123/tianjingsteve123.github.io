(() => {
  const music = document.getElementById('site-music');
  const playerSlot = music.querySelector('[data-spotify-player]');
  const track = new URL(music.querySelector('[data-spotify-track]').href);
  track.searchParams.set('theme', '0');
  const fullTrackDuration = 336_866;
  const endWindow = 2_000;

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

      function playOnFirstNavigation(event) {
        if (!event.isTrusted || !event.target.closest?.('a[href^="#"]')) return;
        document.removeEventListener('click', playOnFirstNavigation);
        if (music.open && !document.hidden) player.play();
      }

      function pauseWhenClosed() {
        if (music.open) return;
        document.removeEventListener('click', playOnFirstNavigation);
        player.pause();
      }

      player.addListener('ready', async () => {
        if (!music.open || document.hidden) return;
        const autoplayAllowed = await allowsAudibleAutoplay();
        if (!music.open || document.hidden) return;
        if (autoplayAllowed) {
          player.play();
        } else {
          document.addEventListener('click', playOnFirstNavigation);
        }
      });

      player.addListener('playback_update', ({ data: update }) => {
        const previous = previousUpdate;
        previousUpdate = update;
        if (!previous || previous.isPaused || update.isBuffering) return;
        if (!music.open || document.hidden) return;

        // The iFrame API reports progress instead of a dedicated ended event.
        const duration = update.duration || previous.duration;
        if (duration < fullTrackDuration - endWindow || previous.position >= duration) return;
        const reachedEnd = update.position >= duration;
        const resetAtEnd = update.isPaused && update.position === 0 && previous.position >= duration - endWindow;
        if (reachedEnd || resetAtEnd) player.restart();
      });
      player.addListener('playback_started', () => {
        document.removeEventListener('click', playOnFirstNavigation);
        pauseWhenClosed();
      });
      music.addEventListener('toggle', pauseWhenClosed);
    });
  };

  const script = document.createElement('script');
  script.src = 'https://open.spotify.com/embed/iframe-api/v1';
  script.async = true;
  document.head.append(script);
})();
