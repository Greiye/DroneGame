/* Transport interface. The game only talks to this API, so the backend can be swapped:
 *   - PeerJsTransport   (default) browser-to-browser WebRTC, host relays (star topology)
 *   - WebSocketTransport          your own Node relay server (see /server/relay.js)
 *   - FirebaseTransport           stub, ready to implement with Firebase Realtime Database
 *
 * Events: 'peer-join' (peerId), 'peer-leave' (peerId), 'message' (fromId, msg), 'close' (reason)
 * Every message is a plain JSON-serialisable object.
 */
export class Transport {
  constructor() { this.handlers = {}; this.selfId = null; this.isHost = false; this.roomCode = null; }
  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); return this; }
  emit(ev, ...a) { (this.handlers[ev] || []).forEach((fn) => fn(...a)); }
  /** Create a room. Resolves with the room code. */
  async host(roomCode) { throw new Error('not implemented'); }
  /** Join an existing room. */
  async join(roomCode) { throw new Error('not implemented'); }
  /** Send to everyone else in the room. */
  broadcast(msg) { throw new Error('not implemented'); }
  /** Send to one peer. */
  sendTo(peerId, msg) { throw new Error('not implemented'); }
  /** Leave the room and release resources. */
  close() {}
  get peers() { return []; }
}

export function randomRoomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

export async function createTransport(kind, options = {}) {
  if (kind === 'websocket') {
    const { WebSocketTransport } = await import('./transports/websocket.js');
    return new WebSocketTransport(options.url);
  }
  if (kind === 'firebase') {
    const { FirebaseTransport } = await import('./transports/firebase.js');
    return new FirebaseTransport(options.config);
  }
  const { PeerJsTransport } = await import('./transports/peerjs.js');
  return new PeerJsTransport(options);
}
