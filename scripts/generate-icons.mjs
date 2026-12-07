
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const output = process.argv[2] || 'www/icons';

const artwork = `
<svg xmlns="http://www.w3.org/2000/svg"
     width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#16433d"/>
      <stop offset="1" stop-color="#091b22"/>
    </linearGradient>
  </defs>

  <rect width="512" height="512" rx="100" fill="url(#sky)"/>
  <circle cx="355" cy="145" r="76" fill="#f5ca78"/>

  <path d="M0 320 Q130 275 250 325 T512 310 V512 H0Z"
        fill="#176b70"/>
  <path d="M0 380 Q150 330 270 375 T512 360 V512 H0Z"
        fill="#0d4852"/>

  <path d="M65 390 Q180 290 310 350
           Q380 380 450 405 Q260 460 65 390Z"
        fill="#d8b777"/>

  <path d="M220 355 Q225 270 214 175"
        stroke="#60432c" stroke-width="18"
        fill="none" stroke-linecap="round"/>

  <path d="M215 190 Q125 102 82 158
           Q142 164 207 207
           Q128 177 116 224
           Q176 210 217 217
           Q171 229 163 270
           Q210 244 229 220
           Q249 264 286 270
           Q279 220 239 207
           Q304 224 343 190
           Q286 166 229 190
           Q294 139 279 105
           Q233 126 215 190Z"
        fill="#398452"/>

  <text x="256" y="478"
        text-anchor="middle"
        font-family="Arial,sans-serif"
        font-size="37"
        font-weight="bold"
        letter-spacing="7"
        fill="#f3d49a">STRANDED</text>
</svg>`;

async function makeIcon(size, file) {
  await sharp(Buffer.from(artwork))
    .resize(size, size)
    .png()
    .toFile(file);
}

await fs.mkdir(output, { recursive: true });

if (output.includes('src/main/res')) {
  const densities = {
    mdpi: 48,
    hdpi: 72,
    xhdpi: 96,
    xxhdpi: 144,
    xxxhdpi: 192
  };

  for (const [density, size] of Object.entries(densities)) {
    const folder = path.join(output, `mipmap-${density}`);
    await fs.mkdir(folder, { recursive: true });

    await makeIcon(size, path.join(folder, 'ic_launcher.png'));
    await makeIcon(size, path.join(folder, 'ic_launcher_round.png'));
  }

  const adaptive = path.join(output, 'mipmap-anydpi-v26');
  await fs.mkdir(adaptive, { recursive: true });

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/ic_launcher_background"/>
  <foreground android:drawable="@mipmap/ic_launcher"/>
</adaptive-icon>`;

  await fs.writeFile(path.join(adaptive, 'ic_launcher.xml'), xml);
  await fs.writeFile(path.join(adaptive, 'ic_launcher_round.xml'), xml);

  const values = path.join(output, 'values');
  await fs.mkdir(values, { recursive: true });

  await fs.writeFile(
    path.join(values, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">#10251f</color>
</resources>`
  );
} else {
  await makeIcon(192, path.join(output, 'icon-192.png'));
  await makeIcon(512, path.join(output, 'icon-512.png'));
}

console.log('STRANDED icons generated!');
