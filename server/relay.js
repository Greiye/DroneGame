/* Minimal WebSocket room relay for Iron Sparrow.
 *   cd server && npm install ws && node relay.js        (PORT env var, default 8787)
 * Then in the game: Settings -> Network -> WebSocket, URL ws://localhost:8787 (wss:// when deployed).
 */
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const rooms = new Map(); // code -> { host, clients: Map<id, ws> }
let next = 1;

const wss = new WebSocketServer({ port: PORT });
const send = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://x');
  const code = (url.searchParams.get('room') || '').toUpperCase().slice(0, 12);
  const role = url.searchParams.get('role');
  const id = 'p' + next++;
  let room = rooms.get(code);
  if (!code) return send(ws, { sys: 'error', message: 'Missing room code.' }), ws.close();
  if (role === 'host') {
    if (room) return send(ws, { sys: 'error', message: 'That room code is already in use.' }), ws.close();
    room = { host: id, clients: new Map() };
    rooms.set(code, room);
  } else if (!room) return send(ws, { sys: 'error', message: 'Room not found.' }), ws.close();

  const others = [...room.clients.keys()];
  room.clients.set(id, ws);
  send(ws, { sys: 'welcome', id, host: room.host, peers: others });
  for (const [pid, c] of room.clients) if (pid !== id) send(c, { sys: 'join', id });

  ws.on('message', (data) => {
    let env; try { env = JSON.parse(data); } catch (e) { return; }
    const out = { from: id, msg: env.msg };
    if (env.to) { const c = room.clients.get(env.to); if (c) send(c, out); return; }
    for (const [pid, c] of room.clients) if (pid !== id) send(c, out);
  });
  ws.on('close', () => {
    room.clients.delete(id);
    for (const c of room.clients.values()) send(c, { sys: 'leave', id, host: id === room.host });
    if (id === room.host || room.clients.size === 0) {
      for (const c of room.clients.values()) c.close();
      rooms.delete(code);
    }
  });
});

console.log(`Iron Sparrow relay listening on :${PORT}`);
