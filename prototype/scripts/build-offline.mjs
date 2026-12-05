import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('offline/nine-shows-p03-r1.html', root));
const [template, css, font, license, bundle] = await Promise.all([
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('src/styles.css', root), 'utf8'),
  readFile(new URL('src/inter.woff2', root)),
  readFile(new URL('src/inter-license.txt', root), 'utf8'),
  build({ absWorkingDir: fileURLToPath(root), entryPoints: ['src/app.mjs'], format: 'iife', bundle: true, write: false, target: 'es2022' }),
]);
const uxCss = await readFile(new URL('src/ux01.css',root),'utf8');
const inlineStyles = css.replace('inter.woff2', 'data:font/woff2;base64,' + font.toString('base64')) + '\n' + uxCss;
const inlineScript = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = template
  .replace('<html lang="pt-BR">','<html lang="pt-BR" data-offline>')
  .replace(/^ *<link rel="stylesheet" href="\.\/src\/ux01\.css">\n/m, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>\n' + inlineStyles + '\n</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () =>
    '<script type="text/plain" id="inter-license">\n' + license + '\n</script>\n<script>\n' + inlineScript + '\n</script>');
await mkdir(dirname(output), { recursive: true });
await writeFile(output, html);
console.log(output);
