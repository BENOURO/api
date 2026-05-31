/*
  Fake MJPEG camera stream server (offline).

  Endpoints:
    - http://localhost:8090/stream       -> multipart/x-mixed-replace MJPEG stream
    - http://localhost:8090/single.jpg   -> single JPEG

  Options:
    - PORT env var (default 8090)
    - /stream?fps=2&label=Hello
*/

const http = require('http');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 8090);

// Minimal 1x1 JPEG (valid file) as base64.
// Source: generated programmatically; stored inline to keep repo self-contained.
const JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGoAP/EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAQUCIf/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8BIf/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8BIf/EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEABj8CIf/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8hIf/Z';

function makeJpegBuffer(label) {
  // For simplicity we keep a constant image; label is ignored.
  // (It is still useful to test streaming + JPEG extraction.)
  return Buffer.from(JPEG_BASE64, 'base64');
}

function writeIndex(res) {
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Fake MJPEG Camera</title>
  <style>
    body{font-family:system-ui,Segoe UI,Arial;margin:24px;line-height:1.4}
    code{background:#f3f3f3;padding:2px 6px;border-radius:6px}
    img{border:1px solid #ddd;border-radius:12px;max-width:520px}
  </style>
</head>
<body>
  <h1>Fake MJPEG Camera</h1>
  <p>Stream URL: <code>/stream</code></p>
  <p>Single JPEG: <code>/single.jpg</code></p>
  <h2>Preview</h2>
  <img src="/stream" alt="Fake stream" />
</body>
</html>`;

  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function streamMjpeg(req, res, opts) {
  const boundary = 'frame';
  res.writeHead(200, {
    'Content-Type': `multipart/x-mixed-replace; boundary=${boundary}`,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
    Connection: 'keep-alive',
  });

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const fps = Math.max(0.1, Math.min(30, Number(opts.fps) || 2));
  const intervalMs = Math.round(1000 / fps);

  const timer = setInterval(() => {
    if (closed) {
      clearInterval(timer);
      return;
    }

    const jpeg = makeJpegBuffer(opts.label);

    res.write(`--${boundary}\r\n`);
    res.write('Content-Type: image/jpeg\r\n');
    res.write(`Content-Length: ${jpeg.length}\r\n`);
    res.write('\r\n');
    res.write(jpeg);
    res.write('\r\n');
  }, intervalMs);
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/' || url.pathname === '/index.html') {
      return writeIndex(res);
    }

    if (url.pathname === '/single.jpg') {
      const jpeg = makeJpegBuffer(url.searchParams.get('label') || 'single');
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'no-store',
        'Content-Length': jpeg.length,
      });
      return res.end(jpeg);
    }

    if (url.pathname === '/stream') {
      return streamMjpeg(req, res, {
        fps: url.searchParams.get('fps') || '2',
        label: url.searchParams.get('label') || 'fake',
      });
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(err?.message || err));
  }
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[fake-mjpeg] listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`[fake-mjpeg] stream:   http://localhost:${PORT}/stream`);
  // eslint-disable-next-line no-console
  console.log(`[fake-mjpeg] single:   http://localhost:${PORT}/single.jpg`);
});
