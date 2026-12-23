// Bundles src/ into one self-contained HTML file. No dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`./src/${f}`, import.meta.url), 'utf8');
const core = read('core.js').replace(/^export\s+/gm, '');
const app = read('app.js').replace(/^import\s*\{[\s\S]*?\}\s*from\s*'\.\/core\.js';\s*/m, '');
if (/^\s*(import|export)\s/m.test(core + app)) throw new Error('Unbundled import/export left in output');
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`;
const page = (withCsp) => read('index.template.html')
  .replace('<!--CSP-->', () => (withCsp ? csp : ''))
  .replace('/*CSS*/', () => read('styles.css'))
  .replace('/*JS*/', () => `${core}\n${app}`);
mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('./dist/plain-money.html', import.meta.url), page(true));   // run this one: blocks all network access
writeFileSync(new URL('./dist/preview.html', import.meta.url), page(false));     // same app without the CSP tag, for hosted previews
console.log('Built dist/plain-money.html');
