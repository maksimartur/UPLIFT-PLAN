// Renders the portrait cards: an MP4 and a GIF per plan, the all-plans MP4,
// and a transparent PNG of each finished card. Output goes to ./out.
//
//   npm run render                          placeholders
//   npm run render -- member.json           a real member (see member.example.json)
//   npm run render -- --horizontal          also the first, horizontal version

import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const memberFile = args.find((a) => a.endsWith('.json'));
const withHorizontal = args.includes('--horizontal');
const member = memberFile ? JSON.parse(readFileSync(memberFile, 'utf8')) : undefined;

const outDir = path.resolve('out');
mkdirSync(outDir, { recursive: true });

console.log('Bundling…');
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });

const load = async (id) => {
  const base = await selectComposition({ serveUrl, id, inputProps: {} });
  const inputProps = member ? { ...base.defaultProps, member: { ...base.defaultProps.member, ...member } } : base.defaultProps;
  const composition = await selectComposition({ serveUrl, id, inputProps });
  return { composition, inputProps };
};

const video = async (id, file, { gif = false } = {}) => {
  const { composition, inputProps } = await load(id);
  console.log(`${id}: MP4`);
  await renderMedia({ serveUrl, composition, inputProps, codec: 'h264', crf: 18, outputLocation: path.join(outDir, `${file}.mp4`) });
  if (gif) {
    console.log(`${id}: GIF`);
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: 'gif',
      everyNthFrame: 2, // 15 fps keeps the file small
      scale: 0.5,
      outputLocation: path.join(outDir, `${file}.gif`),
    });
  }
};

const still = async (id, file) => {
  const { composition, inputProps } = await load(id);
  console.log(`${id}: PNG`);
  await renderStill({ serveUrl, composition, inputProps, imageFormat: 'png', output: path.join(outDir, `${file}.png`) });
};

for (const id of ['Solo', 'Buddies', 'Founders']) {
  const name = id.toLowerCase();
  await video(id, name, { gif: true });
  await still(`${id}-Card`, `${name}-card`);
  if (withHorizontal) {
    await video(`${id}-Horizontal`, `${name}-horizontal`, { gif: true });
    await still(`${id}-Card-Horizontal`, `${name}-card-horizontal`);
  }
}
await video('AllPlans', 'allplans');
if (withHorizontal) await video('AllPlans-Horizontal', 'allplans-horizontal');

console.log(`Done. Files are in ${outDir}`);
