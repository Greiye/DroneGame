// Forgeworks: each Demon Forge has four shops round its hall. Breaking a shop weakens that forge's
// machines at once (in the field too); breaking the hall stops them rearming there.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  const layout = await page.evaluate(() => {
    const w = window.__game.warfront;
    return w?.works?.map((f) => ({ shops: f.shops.map((s) => s.id), core: f.core.hp })) || null;
  });
  t.log('forges', layout);
  t.check(layout && layout.length >= 1, 'the ward has a forge compound', layout);
  t.check(layout.every((f) => f.shops.join() === 'frame,optics,armour,weapons'), 'every forge has its four shops', layout);

  const r = await page.evaluate(async () => {
    const g = window.__game, W = g.warfront, E = g.enemies;
    const at = W.works[0].pos;
    const e = E.spawn('walker', at.clone().setX(at.x + 40).setY(at.y + 0.5));
    const before = { forge: e.forge, max: e.maxHp, hp: e.hp, fk: e.fk, ammo: e.weapons.map((w) => w.full) };
    const kill = (id) => { const s = W.shopOf(0, id); W.hitShop(s, s.max + 1); return s.dead; };
    const frameDown = kill('frame'), opticsDown = kill('optics'), armourDown = kill('armour'), weaponsDown = kill('weapons');
    const after = { max: e.maxHp, hp: e.hp, detect: e.fk?.detect, spread: e.fk?.spread, speed: e.fk?.speed, taken: e.fk?.taken, ammo: e.weapons.map((w) => w.full) };
    const fresh = E.spawn('walker', at.clone().setX(at.x - 40).setY(at.y + 0.5));
    const hp0 = fresh.hp; E.damage(fresh, 10, null, fresh.center.clone());
    const coreDown = kill('core');
    const door = W.rearmDoor(e);
    const boss = E.spawn('commander', at.clone().setZ(at.z + 60).setY(at.y + 0.5));
    return { before, after, frameDown, opticsDown, armourDown, weaponsDown, freshMax: fresh.maxHp, freshLost: hp0 - fresh.hp, coreDown, door: !!door, forges: W.works.length, boss: { fk: boss.fk || null, forge: boss.forge ?? null }, down: [...W.works[0].down] };
  });
  t.log('forgeworks', r);
  t.check(r.before.forge === 0 && !r.before.fk, 'a machine by the first forge belongs to it and starts unweakened', r.before);
  t.check(r.frameDown && r.opticsDown && r.armourDown && r.weaponsDown && r.coreDown, 'every shop and the hall can be destroyed', r);
  t.check(Math.abs(r.after.max - r.before.max * 0.75) < 0.01, 'Bone-yard down: machines in the field lose a quarter of their hp', r);
  t.check(r.after.detect === 0.6 && r.after.spread > 1, 'Eye-house down: they see less and aim worse', r.after);
  t.check(r.after.taken > 1, 'Plate-shop down: they take more from every hit', r.after);
  t.check(r.after.ammo[0] < r.before.ammo[0], 'Shot-foundry down: they carry less shot', r);
  t.check(Math.abs(r.freshLost - 16) < 0.01, 'a new machine of a weakened forge takes the Plate-shop penalty (10 × 1.6)', r.freshLost);
  if (r.forges === 1) t.check(!r.door, 'with the only hall slain there is nowhere to rearm', r);
  t.check(!r.boss.fk && r.boss.forge === null, 'the Iron Margrave answers to no ward forge', r.boss);

  t.noErrors(errors);
};
module.exports.timeout = 240;
