// Lance roles: each role's gear and effects land, marks travel, hand-offs pay.
module.exports = async (t) => {
  const got = {};
  for (const role of ['falconer', 'cunning', 'sapper']) {
    const { page, errors } = await t.open();
    await t.startGame(page, { before: `window.__game.loadout.role = '${role}'` });
    got[role] = await page.evaluate(() => {
      const g = window.__game, h = g.human, e = g.enemies.list.find((x) => x.alive);
      let emp; const o = g.enemies.emp; g.enemies.emp = (p, r, s) => { emp = [r, s]; }; g.empMachines(e.center.clone(), 10, 2); g.enemies.emp = o;
      const e2 = g.enemies.list.filter((x) => x.alive)[1]; e2.spottedT = 0; g.onMarks({ ids: [e2.id], s: 9, r: 'falconer', n: 'Wren' }, 'peer');
      const m0 = g.money; g.onHandoff(10, 'Wren');
      return { role: g.role, grenades: h.maxGrenades, regen: h.deckRegenK, emp, recv: e2.spottedT, markBy: e2.markBy, handoff: g.money - m0, handoffs: g.stats.handoffs };
    });
    if (role === 'falconer') {
      // Hood-glass: a stunned machine 15 m dead ahead while aiming down sights gets marked.
      got.glass = await page.evaluate(async () => {
        const g = window.__game, cam = g.camera, d = cam.position.clone();
        const e = g.enemies.list.find((x) => x.alive && !x.T.boss && x.T.kind === 'humanoid') || g.enemies.list.find((x) => x.alive && !x.T.boss);
        cam.getWorldDirection(d); const p = cam.position.clone().addScaledVector(d, 15);
        e.stunT = 99; e.vel?.set(0, 0, 0); e.spottedT = 0;
        const place = () => { cam.getWorldDirection(d); const q = cam.position.clone().addScaledVector(d, 15); e.body?.setTranslation?.({ x: q.x, y: q.y - 1, z: q.z }, true); e.position.set(q.x, q.y - 1, q.z); };
        place();
        window.__input.aimToggle = true;
        const t0 = performance.now(); while (performance.now() - t0 < 12000 && !(e.spottedT > 0)) { e.stunT = 99; place(); await new Promise((r) => setTimeout(r, 100)); }
        window.__input.aimToggle = false;
        const to = e.center.sub(cam.position); cam.getWorldDirection(d); return { spotted: +(e.spottedT || 0).toFixed(1), markBy: e.markBy, ads: +g.human.ads.toFixed(2), mode: g.controlMode, dist: +to.length().toFixed(1), ang: +(to.normalize().angleTo(d) * 57.3).toFixed(1), type: e.type, glassE: g.glassE === e, alive: e.alive };
      });
    }
    t.noErrors(errors, role);
  }
  t.log(JSON.stringify(got));
  const { falconer: f, cunning: c, sapper: s } = got;
  t.check(f.role === 'falconer' && c.role === 'cunning' && s.role === 'sapper', 'roles applied from the loadout', got);
  t.check(s.grenades === f.grenades + 2, 'Sapper satchel: +2 grenade capacity', [s.grenades, f.grenades]);
  t.check(c.regen === f.regen * 2, 'Cunning-man spare cell: deck regen x2', [c.regen, f.regen]);
  t.check(Math.abs(s.emp[0] - 12.5) < 0.01 && Math.abs(s.emp[1] - 2.8) < 0.01 && f.emp[0] === 10 && f.emp[1] === 2, 'Sapper EMP radius x1.25 and stun x1.4', [s.emp, f.emp]);
  t.check(f.recv === 9 && f.markBy === 'peer', 'a lance mark sets the machine marked, remembering the caller', f);
  t.check(f.handoff === 10 && f.handoffs === 1, 'a hand-off pays 10 silver and counts', f);
  t.check(got.glass.spotted > 0 && got.glass.markBy === 'local', 'Falconer hood-glass marks what you aim at', got.glass);
};
module.exports.timeout = 600;
