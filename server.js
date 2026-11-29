import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 3840;
const ROOT = path.resolve(import.meta.dirname);
const DEMO_SONG_PATH = 'C:/Program Files/Renoise 2.8.0/Songs/DemoSong - Sunjammer - I Understand Now.xrns';

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.xrns': 'application/octet-stream'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch (e) {
    pathname = url.pathname;
  }

  if (pathname === '/api/demo-song') {
    if (fs.existsSync(DEMO_SONG_PATH)) {
      const stat = fs.statSync(DEMO_SONG_PATH);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="Sunjammer.xrns"'
      });
      fs.createReadStream(DEMO_SONG_PATH).pipe(res);
      return;
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Demo song not found');
      return;
    }
  }

  if (pathname === '/' || pathname === '') {
    pathname = '/web/index.html';
  } else if (pathname === '/dist' || pathname === '/dist/') {
    pathname = '/dist/index.html';
  } else if (pathname === '/chiptunes.json' || pathname.startsWith('/chiptunes/')) {
    pathname = '/dist' + pathname;
  } else if (pathname.startsWith('/js/')) {
    pathname = '/dist' + pathname;
  } else if (!pathname.startsWith('/web/') && !pathname.startsWith('/src/') && !pathname.startsWith('/dist/')) {
    pathname = '/web' + pathname;
  }

  const filePath = path.join(ROOT, pathname);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Renoise Web Tracker server running at http://localhost:${PORT}/`);
});
