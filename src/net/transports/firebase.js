/* Firebase Realtime Database transport — stub.
 *
 * To implement later:
 *   1. npm install firebase, then import { initializeApp } from 'firebase/app' and the database functions.
 *   2. host(code): write rooms/{code}/meta { host: selfId, created }, fail if it already exists.
 *   3. join(code): read rooms/{code}/meta, then add rooms/{code}/peers/{selfId}.
 *   4. broadcast(msg): push to rooms/{code}/inbox/all { from, msg };
 *      sendTo(id, msg): push to rooms/{code}/inbox/{id}.
 *   5. Listen with onChildAdded on inbox/all and inbox/{selfId}; emit('message', from, msg)
 *      (skip your own); remove delivered children; use onDisconnect() to clean up peers.
 *   6. Emit 'peer-join' / 'peer-leave' from onChildAdded/onChildRemoved on rooms/{code}/peers.
 * The rest of the game needs no changes.
 */
import { Transport } from '../transport.js';

export class FirebaseTransport extends Transport {
  constructor(config) { super(); this.config = config; }
  async host() { throw new Error('Firebase transport is not set up yet. Use P2P or WebSocket.'); }
  async join() { throw new Error('Firebase transport is not set up yet. Use P2P or WebSocket.'); }
  broadcast() {}
  sendTo() {}
}
