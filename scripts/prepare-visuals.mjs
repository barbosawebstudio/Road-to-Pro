// Fetch public stock photography at build time. Never request it from an athlete's browser.
import { mkdir, writeFile, stat } from 'node:fs/promises';
const photos = [
  ['hero', 'https://images.pexels.com/photos/38675878/pexels-photo-38675878/free-photo-of-soccer-player-training-on-field-in-action.jpeg?auto=compress&dpr=1&h=750&w=1260'],
  ['speed', 'https://images.pexels.com/photos/41118986/pexels-photo-41118986/free-photo-of-soccer-player-training-on-field-in-daylight.jpeg?auto=compress&dpr=1&h=750&w=1260'],
  ['strength', 'https://images.pexels.com/photos/5327530/pexels-photo-5327530.jpeg?auto=compress&dpr=1&h=750&w=1260'],
  ['field', 'https://images.pexels.com/photos/3999307/pexels-photo-3999307.jpeg?auto=compress&dpr=1&h=750&w=1260']
];
await mkdir('public/visuals', { recursive: true });
await Promise.all(photos.map(async ([name, url]) => {
  const path = 'public/visuals/' + name + '.jpg';
  try {
    if ((await stat(path).catch(() => null))?.size > 1000) { console.log('Visual asset cached: ' + name); return; }
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg')) throw new Error('Photo unavailable');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 1000 || bytes.length > 4000000 || bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Unexpected image content');
    await writeFile(path, bytes);
    console.log('Visual asset ready: ' + name + ' (' + bytes.length + ' bytes)');
  } catch { console.warn('Visual asset unavailable: ' + name + '; using bundled pitch illustration.'); }
}));
