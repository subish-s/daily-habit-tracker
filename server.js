const { createServer } = require('http');
const next = require('next');

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT) || 3000;
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || `localhost:${port}`}`);
    const parsedUrl = {
      pathname: reqUrl.pathname,
      query: Object.fromEntries(reqUrl.searchParams.entries()),
    };
    handle(req, res, parsedUrl);
  });

  server.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });

  const shutdown = (signal) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error('[server] Forced exit after graceful shutdown timeout.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close((err) => {
      if (err) {
        console.error('[server] Close error:', err);
        process.exit(1);
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
});
