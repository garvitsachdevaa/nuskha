import { createServer } from 'node:http';

// Placeholder until G5: a plain HTTP server so the worker container starts and stays up.
export function startRealtime() {
  const port = Number(process.env.REALTIME_PORT ?? 4001);
  const server = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(port, () => console.log(`[worker] realtime placeholder listening on :${port}`));
}
