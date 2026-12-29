// Makes the app's icons (public/icons/) from the 3D logo in scripts/logo/, which render.py draws.
// public/favicon.svg is separate: a flat drawing, since the 3D one is too detailed for a browser tab.
//   node scripts/make-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const src = (f) => `data:image/png;base64,${fs.readFileSync(path.join(__dirname, 'logo', f)).toString('base64')}`;
const LOGO = src('logo.png');
const MASKABLE = src('logo-maskable.png'); // more room around it: Android may cut icons to a circle

// Rounded where nothing else rounds it. iOS and maskable icons must fill the whole square.
const jobs = [
  ['icon-192.png', 192, LOGO, true],
  ['icon-512.png', 512, LOGO, true],
  ['maskable-512.png', 512, MASKABLE, false],
  ['apple-touch-icon.png', 180, LOGO, false],
  ['logo.webp', 136, LOGO, true], // beside the name on the home page
];

(async () => {
  const br = await chromium.launch();
  const p = await br.newPage();
  for (const [name, size, from, rounded] of jobs) {
    const url = await p.evaluate(async ([from, size, rounded, type]) => {
      const img = new Image();
      img.src = from;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      if (rounded) { g.roundRect(0, 0, size, size, size * 0.225); g.clip(); }
      g.drawImage(img, 0, 0, size, size);
      return c.toDataURL(type, 0.92);
    }, [from, size, rounded, name.endsWith('webp') ? 'image/webp' : 'image/png']);
    const data = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(__dirname, '../public/icons', name), data);
    console.log('wrote', name, Math.round(data.length / 1024) + ' KB');
  }
  await br.close();
})();
