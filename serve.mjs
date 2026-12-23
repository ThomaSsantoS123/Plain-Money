// Tiny static server so phones on the same Wi-Fi can open the app: node serve.mjs
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const port = Number(process.env.PORT) || 5173;
createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(readFileSync(new URL('./dist/plain-money.html', import.meta.url)));
}).listen(port, () => console.log(`Plain Money: http://localhost:${port}`));
