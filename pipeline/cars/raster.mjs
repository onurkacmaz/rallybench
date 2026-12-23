// Pictures that the cars need, in BUILD_DIR/cars/tex:   node pipeline/cars/raster.mjs hoshi|kobold|names
// hoshi, kobold: the livery drawn by livery.py in four tiles of 4096 px (textures.py puts them together). names: the crew for the quarter windows, white on nothing.
import fs from 'fs'; import path from 'path'; import puppeteer from 'puppeteer-core';
const what = process.argv[2], work = path.join(process.env.BUILD_DIR, 'cars'), tex = f => path.join(work, 'tex', f), b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] }), p = await b.newPage();
const draw = async html => { await p.setContent(html); await p.evaluate(() => document.fonts.ready); await new Promise(r => setTimeout(r, 200)); };
if (what === 'names') {
  const font = fs.readFileSync(path.join(work, 'node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2')).toString('base64'); await p.setViewport({ width: 1024, height: 280 });
  await draw(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}body{margin:0;background:transparent;font:118px/134px B;color:#f4f5f2;padding:6px 20px;letter-spacing:4px}</style>T. HAUGMO<br>E. SAARNI`); await p.screenshot({ path: tex('names.png'), omitBackground: true });
} else {
  const svg = fs.readFileSync(tex(what + '.svg'), 'utf8'); await p.setViewport({ width: 4096, height: 4096 });
  for (const [i, x, y] of [[0, 0, 0], [1, 4096, 0], [2, 0, 4096], [3, 4096, 4096]]) { await draw(`<body style="margin:0;overflow:hidden"><div style="position:absolute;left:${-x}px;top:${-y}px">${svg}</div></body>`); await p.screenshot({ path: tex(`${what}_t${i}.png`) }); }
}
await b.close();
