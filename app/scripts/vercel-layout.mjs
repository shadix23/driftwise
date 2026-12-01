// После vite build раскладывает страницы под Vercel: лендинг на "/", приложение на "/app".
// Vercel сначала отдаёт существующий файл и только потом применяет rewrites,
// поэтому "/" -> landing.html через rewrite не сработает, пока в dist лежит index.html.
// Ассеты собраны с абсолютными путями (/assets, /demo), перенос HTML их не ломает.
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve(import.meta.dirname, '..', 'dist');
const landing = path.join(dist, 'landing.html');
const app = path.join(dist, 'index.html');

if (!existsSync(app)) throw new Error('dist/index.html не найден: сначала npm run build');
if (!existsSync(landing)) {
  console.log('vercel-layout: landing.html нет, приложение остаётся на "/"');
} else {
  mkdirSync(path.join(dist, 'app'), { recursive: true });
  renameSync(app, path.join(dist, 'app', 'index.html'));
  renameSync(landing, app);
  console.log('vercel-layout: "/" = лендинг, "/app" = приложение');
}
