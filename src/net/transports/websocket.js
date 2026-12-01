/* WebSocket transport for a self-hosted relay server (see /server/relay.js). */
import { Transport } from '../transport.js';

export class WebSocketTransport extends Transport {
  constructor(url) {
    super();
    if (!url) throw new Error('Set a WebSocket server URL in Settings (e.g. wss://your-server.example).');
    this.url = url;
    this.peerSet = new Set();
  }
  get peers() { return [...this.peerSet]; }

  connect(code, role) {
    this.roomCode = code;
    this.isHost = role === 'host';
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${this.url.replace(/\/$/, '')}/?room=${encodeURIComponent(code)}&role=${role}`);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('Server did not answer.')), 10000);
      ws.onmessage = (ev) => {
        let env; try { env = JSON.parse(ev.data); } catch (e) { return; }
        if (env.sys === 'welcome') { clearTimeout(timer); this.selfId = env.id; env.peers.forEach((p) => this.peerSet.add(p)); resolve(code); return; }
        if (env.sys === 'error') { clearTimeout(timer); reject(new Error(env.message)); return; }
        if (env.sys === 'join') { this.peerSet.add(env.id); this.emit('peer-join', env.id); return; }
        if (env.sys === 'leave') { this.peerSet.delete(env.id); this.emit('peer-leave', env.id); if (env.host) this.emit('close', 'Host left the room.'); return; }
        this.emit('message', env.from, env.msg);
      };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('Could not connect to ' + this.url)); };
      ws.onclose = () => this.emit('close', 'Disconnected from server.');
    });
  }
  host(code) { return this.connect(code, 'host'); }
  join(code) { return this.connect(code, 'join'); }
  broadcast(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ msg })); }
  sendTo(peerId, msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ to: peerId, msg })); }
  close() { this.ws?.close(); }
}
