// Realtime server: Socket.IO for browsers + POST /internal/emit for server code.
import { createServer } from 'node:http';
import { Server } from 'socket.io';

const INTERNAL_SECRET = () => process.env.INTERNAL_SECRET || 'dev-only-internal-secret';
const MAX_BODY = 64 * 1024;

export function startRealtime() {
  const port = Number(process.env.REALTIME_PORT ?? 4001);
  const origins = [process.env.APP_BASE_URL?.trim().replace(/\/+$/, '') || 'http://localhost:3000', 'http://localhost:3000'];

  const httpServer = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      return;
    }
    if (req.method === 'POST' && req.url === '/internal/emit') {
      if (req.headers['x-internal-secret'] !== INTERNAL_SECRET()) {
        res.writeHead(401).end();
        return;
      }
      let body = '';
      req.on('data', (c: Buffer) => {
        body += c;
        if (body.length > MAX_BODY) req.destroy();
      });
      req.on('end', () => {
        try {
          const { room, event, payload } = JSON.parse(body) as { room?: unknown; event?: unknown; payload?: unknown };
          if (typeof room !== 'string' || typeof event !== 'string') throw new Error('room and event required');
          io.to(room).emit(event, payload);
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } catch {
          res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"BAD_REQUEST"}');
        }
      });
      return;
    }
    // Socket.IO handles its own /socket.io/ path; everything else is 404.
    if (!req.url?.startsWith('/socket.io/')) res.writeHead(404).end();
  });

  const io = new Server(httpServer, { cors: { origin: origins } });
  io.on('connection', (socket) => {
    // Demo: trust the room name. TODO: verify the session JWT in the handshake before joining.
    socket.on('join', (room: unknown) => {
      if (typeof room === 'string' && room.length < 200) void socket.join(room);
    });
  });

  httpServer.listen(port, () => console.log(`[worker] realtime listening on :${port}`));
  return io;
}
