(() => {
  const music = document.getElementById('site-music');
  const embed = music.querySelector('[data-music-embed]');
  const videoId = embed.dataset.musicEmbed;

  music.addEventListener('toggle', () => {
    if (!music.open) {
      embed.replaceChildren();
      return;
    }

    const playerUrl = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
    playerUrl.search = new URLSearchParams({
      autoplay: '1',
      loop: '1',
      playlist: videoId,
      playsinline: '1'
    });

    const player = document.createElement('iframe');
    player.src = playerUrl.href;
    player.title = 'Luv(sic.) pt3 by Nujabes featuring Shing02';
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    embed.replaceChildren(player);
  });
})();
