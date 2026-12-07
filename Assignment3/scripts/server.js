/* 极简静态服务器 · 零依赖
   用法：
     node scripts/server.js
     node scripts/server.js 8080
   然后访问 http://localhost:5173

   注意：必须支持 Range 请求，否则 <video> 在 Chromium 系浏览器里
   拿不到 Content-Length、无法 seek，表现为「点了播放没反应」。
*/

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2]) || 5173;
const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.mjs':  'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif':  'image/gif',
  '.ico':  'image/x-icon',
  '.mp4':  'video/mp4',
  '.webm': 'video/webm',
  '.vtt':  'text/vtt; charset=utf-8',
  '.woff2':'font/woff2',
  '.woff': 'font/woff',
  '.txt':  'text/plain; charset=utf-8',
  '.md':   'text/markdown; charset=utf-8'
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.join(ROOT, urlPath);

  /* 防目录穿越 */
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h1>404</h1><p>找不到 ${urlPath}</p>`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const size = st.size;
    const range = req.headers.range;

    /* —— Range：分段读取，视频 seek 的前提 —— */
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m) {
        let start = m[1] === '' ? null : Number(m[1]);
        let end = m[2] === '' ? null : Number(m[2]);

        if (start === null && end === null) {
          /* 语法合法但不指定范围，忽略 */
        } else if (start === null) {
          /* bytes=-N：最后 N 字节 */
          start = Math.max(0, size - end);
          end = size - 1;
        } else {
          if (end === null || end >= size) end = size - 1;
        }

        if (start !== null) {
          if (start >= size || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${size}` });
            res.end();
            return;
          }
          res.writeHead(206, {
            'Content-Type': type,
            'Content-Length': end - start + 1,
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-cache'
          });
          if (req.method === 'HEAD') { res.end(); return; }
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    /* —— 完整响应：也要带 Content-Length —— */
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`\n  观测者星图 · 本地预览\n  → http://localhost:${PORT}\n  (Ctrl+C 停止)\n`);
});
