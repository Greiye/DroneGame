# The 20-minute freeze

**Project:** Iron Sparrow (Three.js + Rapier 3D, ~23k lines of JS)
**Symptom:** after roughly 20 minutes of play the game stopped moving. Rendering kept going, the pause menu still worked, but nothing in the world moved again.
**Root cause:** two code paths removed a physics body and then touched it again in the same frame.
**Fix:** stop as soon as the object is dead, make body removal idempotent, and add tests plus a nightly soak in CI.

## What I saw

The freeze never happened on demand. It took long sessions, and my hang-hunter tool (a headless Chromium soak that crosses a ward every few loops) only caught it once in 60 wards. That one time, the log showed:

```
RuntimeError: unreachable
recursive use of an object detected which would lead to unsafe aliasing in rust
recursive use of an object detected which would lead to unsafe aliasing in rust
...
```

The first line is a Rust panic inside Rapier's WebAssembly build. Every line after it is the same error from every later physics call. Wasm memory was flat at 14–20 MB, so it was not memory exhaustion.

My first response was a safety net: catch these errors, save the run, reload the page and drop the player back into the same ward. That made the freeze survivable, but it hid the bug instead of fixing it.

## Why one panic freezes everything

Rapier's JS bindings hold the physics world inside a Rust `RefCell`. Each call borrows it. When Rust panics in wasm it compiles to an `unreachable` trap, and the trap skips the code that would release the borrow. The world stays borrowed for good, so every later call (including `world.step()`) fails the borrow check with "recursive use of an object". One bad call poisons the whole world, and the game loop keeps running against a world that will never step again.

So the real question was what makes Rapier panic. I tested the obvious candidate in Node against Rapier 0.21:

| Call on a handle that was already removed | Result |
| --- | --- |
| `world.getRigidBody(handle)` | returns `null`, safe |
| `world.removeCollider(collider)` twice | safe |
| `body.translation()`, `body.applyImpulse()`, `body.numColliders()` | **panic** |
| `world.removeRigidBody(body)` twice | **panic** |
| `body.isValid()` | returns `false`, safe |

Using a stale `RigidBody` handle is the panic. The freeze meant something in the game removed a body and kept using it.

## Finding the stale handle

I went through every place that removes a body (`removeBody` is called from eight modules) and looked for an object that could die inside its own update and then keep going. Two did.

**1. Enemies killed by their own landing** (`src/enemies/enemies.js`). The character controller reports when an enemy lands. A hard landing applies fall damage, and that damage can kill it. Killing an enemy removes its body. The very next line was:

```js
if (ctl.computedGrounded()) {
  if (this.vy < -10 && this.mgr.isHost) this.mgr.damage(this, (-this.vy - 8) * 12, ...); // can kill
  this.vy = 0;
}
const tr = this.body.translation(); // body already removed -> panic
```

A crawler with 5 HP landing at 20 m/s reproduces it every time. It needs an enemy to fall far enough to die on landing, which is rare on flat ground. The ward generator now places multi-floor buildings, stairs and ramps, which makes it more likely, and that fits a freeze that shows up after a long session.

**2. Drones destroyed by flooding** (`src/bots/bot.js`). An unsealed drone that stays fully under water takes "Flooded" damage each step. When that damage destroys it, the destroy handler disposes the drone and removes its body, but `Bot.step` kept going: it applied air drag with `b.applyImpulse(...)` and ran the locomotion update on the removed body.

Both reproduce in Node in a few lines. The first physics call after the kill throws `unreachable`, and the next `world.step()` throws "recursive use of an object", which is exactly the production log.

## The fix

- `Enemy.update` returns right after the landing damage if the enemy is dead.
- `Bot.step` returns right after the flood damage if the drone is dead.
- `removeBody` checks `body.isValid()` first, so removing a body twice is a no-op instead of a panic.
- When the world does fault, the first error's message and stack are now saved (`window.__physFault`, session storage and the console) before the reload. The first stack names the code that touched the dead body. Every error after it only says "recursive use".

The save-and-reload safety net stays, but it should not fire any more.

## Keeping it fixed

- `tests/unit/stale-bodies.test.mjs` kills an enemy by landing, floods a drone, and removes a body twice. Each test then checks that the world still steps. All three fail on the old code and pass on the new.
- A nightly GitHub Actions job builds the game, plays it headless for 75 minutes, then crosses 6 wards with the hang hunter. The runner has no GPU and draws 1–2 FPS, so game time runs at about a third of wall time. 75 minutes of wall time covers 20–25 minutes of play, past the old freeze point. The soak now reports game time as well, so the coverage is measured instead of assumed. The tools exit with code 4 and print the first stack on any physics fault, or code 3 if frames stop being drawn. The logs are kept as a build artifact.

## What I'd take from it

- A freeze that only shows up after a long time is often a rare event that happens to land in a long session, not a slow leak. Measuring memory first ruled out the leak.
- In wasm-backed libraries, a panic can leave shared state locked. The first error is the one worth keeping, so log it before anything else happens.
- "Kill inside your own update" is a pattern worth searching for in any game loop. After any call that can destroy `this`, check whether you are still alive before touching your own resources again.
