import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const demoArg = args.find((arg) => arg.startsWith('--demo='));
const demo = demoArg ? demoArg.slice('--demo='.length) : '';
const positional = args.find((arg) => !arg.startsWith('--'));
const defaultOut = demo === 'ho05' ? 'offline/nine-shows-demo-ho05.html' : 'offline/nine-shows-p03-r1.html';
const output = positional ? resolve(positional) : fileURLToPath(new URL(defaultOut, root));
const entryPoint = demo === 'ho05' ? 'src/entry-ho05.mjs' : 'src/entry-tech.mjs';
const lf = text => text.replace(/\r\n/g, '\n');
const [rawTemplate, rawCss, font, rawLicense, bundle] = await Promise.all([
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('src/styles.css', root), 'utf8'),
  readFile(new URL('src/inter.woff2', root)),
  readFile(new URL('src/inter-license.txt', root), 'utf8'),
  build({ absWorkingDir: fileURLToPath(root), entryPoints: [entryPoint], format: 'iife', bundle: true, write: false, target: 'es2022' }),
]);
const rawUxCss = await readFile(new URL('src/ux01.css', root), 'utf8');
const rawUx3Css = await readFile(new URL('src/ux03b.css', root), 'utf8');
const rawUx4Css = await readFile(new URL('src/ux04.css', root), 'utf8');
const [template, css, uxCss, ux3Css, ux4Css, license] = [rawTemplate, rawCss, rawUxCss, rawUx3Css, rawUx4Css, rawLicense].map(lf);
const inlineStyles = css.replace('inter.woff2', 'data:font/woff2;base64,' + font.toString('base64')) + '\n' + uxCss + '\n' + ux3Css + '\n' + ux4Css;
const inlineScript = lf(bundle.outputFiles[0].text).replace(/<\/script/gi, '<\\/script');
const htmlAttrs = demo ? `lang="pt-BR" data-offline data-demo="${demo}"` : 'lang="pt-BR" data-offline';
let html = template
  .replace('<html lang="pt-BR">', `<html ${htmlAttrs}>`)
  .replace(/^ *<link rel="stylesheet" href="\.\/src\/ux01\.css">\r?\n/m, '')
  .replace(/^ *<link rel="stylesheet" href="\.\/src\/ux03b\.css">\r?\n/m, '')
  .replace(/^ *<link rel="stylesheet" href="\.\/src\/ux04\.css">\r?\n/m, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>\n' + inlineStyles + '\n</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () =>
    '<script type="text/plain" id="inter-license">\n' + license + '\n</script>\n<script>\n' + inlineScript + '\n</script>');
if (demo === 'ho05') {
  html = html.replace(/<title>[^<]*<\/title>/, '<title>Nine Shows · Demonstração interna (dados de ensaio HO05)</title>');
} else {
  const forbidden = ['DJ Aimi', 'DJ Alexia', 'DJ Keevin', 'Guilherme Duarte', 'Bruno Cardoso', 'Matheus Alves', 'GP da ZL', 'nine-shows-demo-ho05', 'Baile Horizonte'];
  const leaked = forbidden.filter((token) => html.includes(token));
  if (leaked.length) {
    throw new Error('Build técnico contaminado com dados nominais HO05: ' + leaked.join(', '));
  }
}
if (/<link\s+rel="stylesheet"/i.test(html) || /<script\s+type="module"/i.test(html)) {
  throw new Error('Build offline inconsistente: referência externa residual encontrada no HTML gerado.');
}
await mkdir(dirname(output), { recursive: true });
await writeFile(output, html, 'utf8');
console.log(output);
