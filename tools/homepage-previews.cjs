// Optional offline export, run with Node and sharp. Pages serves these files as-is.
const sharp = require('sharp');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { writeFile } = require('node:fs/promises');

const site = path.resolve(__dirname, '../site');
const open = src => sharp(path.join(site, src));

async function save(image, dest) {
  const data = await image.toBuffer();
  await writeFile(path.join(site, dest), data);
  const version = createHash('sha256').update(data).digest('hex').slice(0, 12);
  console.log(dest + '?v=' + version, data.length);
}

async function previews() {
  // Only the top of each screenshot fits the homepage frame. Keep the full PNGs
  // for sharing and for browsers that select the fallback.
  const demo = 'assets/demos/digital-biology-course-';
  for (const [layout, ratio, widths] of [
    ['desktop', 680 / 310, [680, 1440]], ['mobile', 1.15, [390]]
  ]) {
    const image = open(demo + layout + '.png');
    const { width } = await image.metadata();
    const crop = { left: 0, top: 0, width, height: Math.ceil(width / ratio) };
    for (const w of widths) {
      await save(image.clone().extract(crop).resize(w)
        .avif({ quality: 82, chromaSubsampling: '4:4:4' }), demo + w + '.avif');
    }
  }

  for (const [base, widths] of [
    ['coffee/coffee-setup', [480, 800, 1080]],
    ['assets/kilauea', [480, 800, 1080]],
    ['assets/gallery/tennis-practice', [480, 800, 1080]],
    ['assets/gallery/liede-cafe-exterior', [320, 560, 800]],
    ['assets/gallery/liede-cafe-table', [320, 560, 800]],
    ...['welcome', 'guitarist', 'characters'].map(id =>
      ['assets/gallery/guangzhou-drones-' + id, [360, 600, 840]])
  ]) {
    for (const width of widths) {
      await save(open(base + '.jpg').resize(width)
        .avif({ quality: 56, chromaSubsampling: '4:2:0' }), base + '-' + width + '.avif');
    }
  }

  for (const [base, width] of [
    ['assets/demos/rfd4-poster-preview', 800],
    ['assets/demos/cupotential-poster-preview', 800],
    ['assets/gallery/a-few-songs-i-sang-poster', 736],
    ['assets/gallery/a-few-songs-i-sang-more-poster', 736],
    ['assets/gallery/saturn-poster', 560],
    ['assets/gallery/liede-cafe-poster', 560]
  ]) {
    await save(open(base + '.jpg').resize(width).webp({ quality: 78, effort: 5 }), base + '.webp');
  }

  for (const logo of ['philips-wordmark.png', 'gtja-investment-group-wordmark.jpg', 'neusoft-medical.png']) {
    const src = 'assets/career/' + logo;
    await save(open(src).webp({ lossless: true, effort: 6 }), src.replace(/\.\w+$/, '.webp'));
  }
}

previews().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
