// The 20-minute freeze: something removed a Rapier body and then kept using the handle in the same
// update. In the wasm build that is a panic ("unreachable"), and the panic leaves the world borrowed,
// so every later world.step() throws "recursive use of an object…" and the game stops moving.
// Each case below kills a physics object from inside its own update and then steps the world again.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { initPhysics, createWorld, phys, R, removeBody } from '../../src/core/physics.js';
import { Enemies } from '../../src/enemies/enemies.js';
import { Bot } from '../../src/bots/bot.js';
import { PRESETS } from '../../src/bots/parts.js';

await initPhysics();
const noop = () => {};

function freshWorld() {
  createWorld();
  phys.world.createCollider(R.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
}

function worldStillSteps() {
  assert.doesNotThrow(() => { for (let i = 0; i < 3; i++) phys.world.step(phys.events); });
}

test('an enemy killed by its own hard landing leaves the physics world usable', () => {
  freshWorld();
  const game = { scene: new THREE.Scene(), thermal: { add: noop, remove: noop, setHeat: noop },
    world: { groundAt: () => 0, waterLevelAt: () => -100 }, combat: { spawnDebris: noop, explosionFx: noop }, onEnemyKilled: noop };
  const mgr = new Enemies(game, true, { weapons: {}, types: {}, maxCount: 10 });
  const e = mgr.spawn('crawler', new THREE.Vector3(0, 0.05, 0));
  phys.world.step(phys.events);
  e.think = () => ({ goal: null, run: false, face: null, crouch: false });
  e.hp = 5; e.vy = -20; // landing at 20 m/s does (20-8)*12 = 144 damage
  assert.doesNotThrow(() => e.update(1 / 30));
  assert.equal(e.alive, false);
  worldStillSteps();
});

test('a drone destroyed by flooding leaves the physics world usable', () => {
  freshWorld();
  const game = { selfId: 'me', scene: new THREE.Scene(), thermal: { add: noop, remove: noop, setHeat: noop },
    world: { groundAt: () => 0, waterLevelAt: () => 50, buildings: [], trees: [] },
    combat: { spawnDebris: noop, explosionFx: noop }, hud: { toast: noop }, upg: new Set(), strays: [],
    operatorPos: () => new THREE.Vector3(), supplyPoints: () => [], camera: { position: new THREE.Vector3() },
    lastPos: new THREE.Vector3(), stats: {}, bb: {},
    onBotDestroyed(bot) { bot.dispose(); if (game.bot === bot) game.bot = null; } };
  const bot = new Bot(game, PRESETS[0].design || PRESETS[0], { pos: new THREE.Vector3(0, 2, 0), yaw: 0 });
  game.bot = bot;
  bot.stats = { ...bot.stats, sealed: false };
  bot.hp = 0.1; bot.wetT = 2; // fully under, already past the 1.2 s grace
  phys.world.step(phys.events);
  assert.doesNotThrow(() => bot.step(1 / 60, null));
  assert.equal(bot.alive, false);
  worldStillSteps();
});

test('removing the same body twice is a no-op', () => {
  freshWorld();
  const b = phys.world.createRigidBody(R.RigidBodyDesc.dynamic());
  phys.world.createCollider(R.ColliderDesc.ball(0.5), b);
  removeBody(b);
  assert.doesNotThrow(() => removeBody(b));
  worldStillSteps();
});
