/* WebRTC peer-to-peer rooms via PeerJS. The host owns the room id and relays between clients. */
import Peer from 'peerjs';
import { Transport } from '../transport.js';

const PREFIX = 'skydrone-room-';

export class PeerJsTransport extends Transport {
  constructor(options = {}) {
    super();
    this.options = options.peerOptions || {}; // e.g. { host, port, path } for a self-hosted PeerServer
    this.conns = new Map();
    this.hostConn = null;
  }

  get peers() { return this.isHost ? [...this.conns.keys()] : [...this.knownPeers || []]; }

  host(code) {
    this.isHost = true;
    this.roomCode = code;
    return new Promise((resolve, reject) => {
      const peer = new Peer(PREFIX + code, this.options);
      this.peer = peer;
      peer.on('open', (id) => { this.selfId = id; resolve(code); });
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id') reject(new Error('That room code is already in use.'));
        else if (!this.selfId) reject(new Error('Could not reach the P2P service: ' + e.type));
        else this.emit('error', e);
      });
      peer.on('connection', (conn) => this.attach(conn));
      peer.on('disconnected', () => peer.reconnect());
    });
  }

  join(code) {
    this.isHost = false;
    this.roomCode = code;
    return new Promise((resolve, reject) => {
      const peer = new Peer(undefined, this.options);
      this.peer = peer;
      const timer = setTimeout(() => reject(new Error('Room not found (timed out).')), 12000);
      peer.on('error', (e) => {
        clearTimeout(timer);
        reject(new Error(e.type === 'peer-unavailable' ? 'Room not found.' : 'P2P error: ' + e.type));
      });
      peer.on('open', (id) => {
        this.selfId = id;
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        conn.on('open', () => { clearTimeout(timer); this.hostConn = conn; this.attach(conn); resolve(code); });
      });
    });
  }

  attach(conn) {
    const id = conn.peer;
    this.conns.set(id, conn);
    if (this.isHost) this.emit('peer-join', id);
    conn.on('data', (env) => {
      if (!env || typeof env !== 'object') return;
      if (this.isHost) {
        // Relay client messages.
        const from = id;
        if (env.to && env.to !== this.selfId) { this.conns.get(env.to)?.send({ from, msg: env.msg }); return; }
        if (!env.to) for (const [pid, c] of this.conns) if (pid !== from) c.send({ from, msg: env.msg });
        this.emit('message', from, env.msg);
      } else {
        if (env.sys === 'leave') { this.emit('peer-leave', env.id); return; }
        if (env.sys === 'join') { this.emit('peer-join', env.id); return; }
        this.emit('message', env.from, env.msg);
      }
    });
    conn.on('close', () => {
      this.conns.delete(id);
      if (this.isHost) {
        this.emit('peer-leave', id);
        for (const c of this.conns.values()) c.send({ sys: 'leave', id });
      } else this.emit('close', 'Host left the room.');
    });
    if (this.isHost) for (const [pid, c] of this.conns) if (pid !== id) c.send({ sys: 'join', id });
  }

  broadcast(msg) {
    if (this.isHost) for (const c of this.conns.values()) { if (c.open) c.send({ from: this.selfId, msg }); }
    else if (this.hostConn?.open) this.hostConn.send({ msg });
  }

  sendTo(peerId, msg) {
    if (this.isHost) { const c = this.conns.get(peerId); if (c?.open) c.send({ from: this.selfId, msg }); }
    else if (this.hostConn?.open) this.hostConn.send({ to: peerId, msg });
  }

  close() {
    try { this.peer?.destroy(); } catch (e) { /* ignore */ }
    this.conns.clear();
  }
}
