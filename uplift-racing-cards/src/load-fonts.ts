import { loadFont } from '@remotion/fonts';
import { staticFile } from 'remotion';

// Fonts ship with the project (public/fonts, from @fontsource), so renders
// never depend on a network font service.
const fonts = [
  { family: 'Anton', file: 'anton-latin-400-normal.woff2', weight: '400' },
  { family: 'Inter', file: 'inter-latin-400-normal.woff2', weight: '400' },
  { family: 'Inter', file: 'inter-latin-500-normal.woff2', weight: '500' },
  { family: 'Inter', file: 'inter-latin-600-normal.woff2', weight: '600' },
  { family: 'Playfair Display', file: 'playfair-display-latin-900-normal.woff2', weight: '900' },
];

for (const f of fonts) {
  loadFont({ family: f.family, url: staticFile(`fonts/${f.file}`), weight: f.weight, style: 'normal' });
}
