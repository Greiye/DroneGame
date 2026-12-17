// Hit reactions: a shot shoves a machine back (through the character controller), flinches its torso,
// and a heavy hit staggers it. A Siegebreaker barely moves under the same hit.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  const shove = (type) => page.evaluate(async (type) => {
    const g = window.__game, E = g.enemies;
    const e = E.list.find((x) => x.alive && x.type === type && !x.proxy) || E.spawn(type, g.human.position.clone().setX(g.human.position.x + 12).setY(g.human.position.y + 0.3));
    if (!e) return null;
    e.staggerT = 6; // freeze its own stride so only the shove moves it
    await new Promise((r) => setTimeout(r, 1500)); // settle onto the ground
    const p0 = e.position.clone(), hp0 = e.hp;
    const dir = e.position.clone().set(1, 0, 0);
    for (let i = 0; i < 4; i++) E.damage(e, 22, dir.clone().multiplyScalar(1.1), e.center.clone());
    const flinched = !!e.fl && Math.abs(e.fl.x) + Math.abs(e.fl.z) > 0.05;
    await new Promise((r) => setTimeout(r, 2500));
    const moved = e.position.x - p0.x;
    e.staggerT = 0; e.reactT = 0; e.hp = Math.max(e.hp, 500); // survive the heavy hit so the stagger can be read
    E.damage(e, 60, dir.clone(), e.center.clone());
    return { moved: +moved.toFixed(2), flinched, stagger: +e.staggerT.toFixed(2), hpLost: hp0 - e.hp, alive: e.alive };
  }, type);
  const w = await shove('walker');
  t.log('walker', w);
  t.check(w && w.flinched, 'a hit flinches the torso', w);
  t.check(w.moved > 0.15, 'four rifle hits shove an Ironclad back', w);
  t.check(w.alive && w.stagger > 0.2, 'a 60-damage hit staggers an Ironclad', w);
  const h = await shove('heavy');
  t.log('heavy', h);
  t.check(h && h.moved < w.moved * 0.6, 'a Siegebreaker gives far less ground', { heavy: h?.moved, walker: w.moved });
  t.noErrors(errors);
};
module.exports.timeout = 240;
