// The sun of הנחתי, moving.
//
// Every movement is one picture that holds all its frames, standing on one
// ground line; this file decides which frame shows, where, and how high he
// jumps. He is only ever in one place at a time: when he steps out of the
// phone, the hill on its screen is left empty until he goes back.
//
// Nothing is fetched until it is close to the screen, nothing is drawn while it
// is out of sight, and a reader who asked for less motion (or for less data)
// keeps the still pictures.
(function () {
  'use strict';
  var saving = navigator.connection && navigator.connection.saveData;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var still = reduced || saving || !('IntersectionObserver' in window) || !document.createElement('canvas').getContext;
  var reel = document.getElementById('reel');
  if (still) { if (reel) reel.classList.add('reel-still'); return; }

  var COUNT = { walk: 24, idle: 40, jump: 40, laugh: 32, sleep: 30 }, COLS = 8;
  var FPS = { walk: 24, idle: 8, laugh: 8, sleep: 6 };
  var small = Math.min(window.innerWidth, window.innerHeight) < 700 ? '-s' : '';
  var sheets = {};
  function sheet(name) {
    if (!sheets[name]) {
      var im = sheets[name] = new Image();
      im.decoding = 'async';
      im.onload = function () { im.ready = true; };
      im.src = '/sun/' + name + small + '.webp';
    }
    return sheets[name];
  }
  // Draws one frame; false while its picture is still on the way.
  function draw(canvas, name, frame) {
    var im = sheet(name);
    if (!im.ready) return false;
    var tw = im.width / COLS, th = tw * 384 / 360, key = name + frame;
    if (canvas.shown === key) return true;
    canvas.shown = key;
    if (canvas.width !== tw) { canvas.width = tw; canvas.height = th; }
    var c = canvas.getContext('2d');
    c.clearRect(0, 0, tw, th);
    c.drawImage(im, frame % COLS * tw, Math.floor(frame / COLS) * th, tw, th, 0, 0, tw, th);
    return true;
  }
  function loop(name, t) { return Math.floor(t / 1000 * FPS[name]) % COUNT[name]; }
  function clamp(v) { return Math.min(1, Math.max(0, v)); }
  function ramp(v, a, b) { return clamp((v - a) / (b - a)); }
  function mix(a, b, u) { return a + (b - a) * u; }
  function soft(u) { return u * u * (3 - 2 * u); }

  // One jump, from 0 to 1: he crouches, leaves the ground at .26, lands at .78, settles.
  function jump(u) {
    var f = u < 0.26 ? mix(0, 8, u / 0.26) : u < 0.36 ? mix(8, 14, (u - 0.26) / 0.1)
      : u < 0.7 ? mix(14, 22, (u - 0.36) / 0.34) : u < 0.78 ? mix(22, 27, (u - 0.7) / 0.08) : mix(28, 39, (u - 0.78) / 0.22);
    var go = ramp(u, 0.26, 0.78);
    return { frame: Math.min(39, Math.floor(f)), go: go, lift: 4 * go * (1 - go) };
  }

  // Runs step(time) every frame while the element is in sight.
  function whileSeen(el, step, margin) {
    var on = false;
    function tick(t) { if (!on) return; step(t); requestAnimationFrame(tick); }
    new IntersectionObserver(function (e) {
      var now = e[e.length - 1].isIntersecting;
      if (now && !on) { on = true; requestAnimationFrame(tick); } else if (!now) on = false;
    }, { rootMargin: margin || '0px' }).observe(el);
  }
  function near(el, then) {
    var o = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { o.disconnect(); then(); } }, { rootMargin: '900px 0px' });
    o.observe(el);
  }
  function puppet(parent) {
    var c = document.createElement('canvas');
    c.className = 'puppet'; c.width = c.height = 1; c.setAttribute('aria-hidden', 'true');
    parent.appendChild(c);
    return c;
  }

  // ---------------------------------------------------------- the first screen
  // home.js decides what he feels (the classes on .sun-one); here he moves.
  window.addEventListener('load', function () {
    var sky = document.getElementById('sky'), one = sky && sky.querySelector('.sun-one');
    if (!one) return;
    var body = one.querySelector('.body'), c = puppet(body), from = 0, was = '';
    whileSeen(one, function (t) {
      var phase = sky.dataset.phase, joy = one.classList.contains('is-joy');
      var mood = joy ? 'jump' : one.classList.contains('is-woken') || phase === 'dawn' ? '' : phase === 'night' ? 'sleep' : 'idle';
      if (mood !== was) { was = mood; from = t; }
      var ok = false, up = 0;
      if (mood === 'jump') {
        var j = jump(((t - from) / 1150) % 1);
        ok = draw(c, 'jump', j.frame); up = j.lift * 18;
      } else if (mood) ok = draw(c, mood, loop(mood, t - from));
      c.style.transform = up ? 'translateY(' + -up + '%)' : '';
      one.classList.toggle('moves', ok);
    });
  });

  // ------------------------------------------------------------ down the page
  var walker = document.querySelector('.walker');
  if (walker) {
    var wc = puppet(walker), last = 0, still0 = 0, dist = 0, side = 1;
    whileSeen(walker, function (t) {
      var y = window.scrollY, d = y - last; last = y;
      if (Math.abs(d) > 0.5 && Math.abs(d) < 400) { dist += d; still0 = t; side = d < 0 ? -1 : 1; }
      var pose = walker.dataset.pose, going = t - still0 < 160, ok;
      if (pose === 'asleep') ok = draw(wc, 'sleep', loop('sleep', t));
      else if (going) ok = draw(wc, 'walk', ((Math.floor(Math.abs(dist) / 9) % 24) + 24) % 24);
      else ok = draw(wc, pose === 'joy' ? 'laugh' : 'idle', loop(pose === 'joy' ? 'laugh' : 'idle', t));
      wc.style.transform = going && side < 0 ? 'scaleX(-1)' : '';
      walker.classList.toggle('moves', ok);
    }, '600px 0px');
  }
  var bed = document.querySelector('.closing-bed');
  if (bed) {
    var bc = puppet(bed);
    whileSeen(bed, function (t) { bed.classList.toggle('moves', draw(bc, 'sleep', loop('sleep', t))); }, '400px 0px');
  }

  // --------------------------------------------------------- how it works
  if (!reel) return;
  var room = reel.querySelector('.room'), slab = reel.querySelector('.slab'), air = reel.querySelector('.air');
  var steps = reel.querySelectorAll('.reel-steps li'), beads = reel.querySelectorAll('.reel-beads i');
  var lamp = reel.querySelector('.lamp'), shade = reel.querySelector('.shade'), him = puppet(room);
  var shots = {};
  ['morning', 'morning-empty', 'done-empty', 'done'].forEach(function (n) { shots[n] = slab.querySelector('[data-shot="' + n + '"]'); });
  var tall = matchMedia('(max-aspect-ratio: 1/1)');
  // Places in the room, in the picture's own units (1600 by 900, or 506 by 900
  // upright): the screen, the table, the spot he lands on, the phone's foot.
  var WIDE = { w: 1600, screen: [356, 201, 270], size: 246, floor: 748, land: 890, side: 716, foot: [500, 688], rest: 800, hop: 250, cup: [290, 482], light: [500, 930, 170, 600] };
  var TALL = { w: 506.25, screen: [57.5, 293, 205], size: 142, floor: 708, land: 352, side: 292, foot: [160, 664], rest: 340, hop: 120, cup: [46, 532], light: [70, 315, 260, 600] };
  // Where he stands inside the app, in its own picture: feet (x, y) and size.
  var IN = { morning: [834 / 1080, 812 / 1920, 0.18], done: [775 / 1080, 934 / 1920, 0.312] };

  var AT = { out: 0.12, landed: 0.3, walk: 0.4, there: 0.49, press: 0.5, hit: 0.578, off: 0.64, sat: 0.72, back: 0.84, home: 0.97 };
  var marks = [0, 0.38, 0.62];
  var head = -1, seen = false, buzzed = false, tufts = [], lastT = 0, puffs = [], motes = [];
  for (var i = 0; i < 12; i++) puffs.push({ a: i / 12, s: Math.random() * 6 });
  for (i = 0; i < 34; i++) motes.push({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.1, v: 0.2 + Math.random() * 0.8, s: Math.random() * 6 });

  function inside(R, which) {
    var s = R.screen, q = IN[which];
    return { x: s[0] + q[0] * s[2], y: s[1] + q[1] * s[2] * 16 / 9, size: s[2] * q[2] };
  }
  // The whole story as one function of the scroll: where he is and what he does.
  function story(p, t, R) {
    var j, a, b, u;
    if (p < AT.out) { a = inside(R, 'morning'); return { at: 'morning', x: a.x, y: a.y, size: a.size }; }
    if (p < AT.landed) {
      u = ramp(p, AT.out, AT.landed); j = jump(u); a = inside(R, 'morning');
      return { x: mix(a.x, R.land, j.go), y: mix(a.y, R.floor, j.go) - j.lift * R.hop * 0.8, size: mix(a.size, R.size, soft(j.go)), clip: 'jump', frame: j.frame, high: j.lift };
    }
    if (p < AT.walk) return { x: R.land, y: R.floor, size: R.size, clip: 'idle', frame: loop('idle', t) };
    if (p < AT.there) {
      u = ramp(p, AT.walk, AT.there); a = (R.land - R.side) * u;
      return { x: R.land - a, y: R.floor, size: R.size, clip: 'walk', frame: Math.floor(a / R.size * 40) % 24 };
    }
    if (p < AT.hit) {
      u = ramp(p, AT.press, AT.hit) * 0.78; j = jump(u);
      return { x: mix(R.side, R.foot[0], j.go), y: mix(R.floor, R.foot[1], j.go) - j.lift * R.hop * 0.7, size: R.size, clip: 'jump', frame: j.frame, high: j.lift };
    }
    if (p < AT.off) {
      u = 0.78 + 0.22 * ramp(p, AT.hit, AT.off); j = jump(u);
      return { x: R.foot[0], y: R.foot[1], size: R.size, clip: 'jump', frame: j.frame };
    }
    if (p < AT.sat) {
      u = ramp(p, AT.off, AT.sat); j = jump(u);
      return { x: mix(R.foot[0], R.rest, j.go), y: mix(R.foot[1], R.floor, j.go) - j.lift * R.hop * 0.6, size: R.size, clip: 'jump', frame: j.frame, high: j.lift };
    }
    if (p < AT.back) return { x: R.rest, y: R.floor + R.size * 0.03, size: R.size, clip: 'laugh', frame: loop('laugh', t) };
    if (p < AT.home) {
      u = ramp(p, AT.back, AT.home); j = jump(u); b = inside(R, 'done');
      return { x: mix(R.rest, b.x, j.go), y: mix(R.floor, b.y, j.go) - j.lift * R.hop, size: mix(R.size, b.size, soft(j.go)), clip: 'jump', frame: j.frame, high: j.lift };
    }
    b = inside(R, 'done');
    return { at: 'done', x: b.x, y: b.y, size: b.size };
  }

  var wool = new Image();
  // Little balls of golden wool: they fly up from the button and come to rest on the table.
  function burst(R) {
    for (var n = 0; n < 30; n++) {
      var g = -Math.PI * (0.06 + 0.88 * Math.random()), v = R.size * (0.7 + Math.random() * 1.6);
      tufts.push({ x: R.foot[0] + (Math.random() - 0.5) * R.size * 0.9, y: R.foot[1] - 6, vx: Math.cos(g) * v, vy: Math.sin(g) * v, r: R.size * (0.008 + Math.random() * Math.random() * 0.034), low: R.floor + (Math.random() - 0.35) * R.size * 0.18, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 7, age: 0, life: 2 + Math.random() * 2.4 });
    }
  }
  function paintAir(t, dt, R) {
    var w = room.clientWidth, h = room.clientHeight, dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (air.width !== Math.round(w * dpr)) { air.width = Math.round(w * dpr); air.height = Math.round(h * dpr); }
    var c = air.getContext('2d'), k = air.width / R.w, s = t / 1000;
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, R.w, 900);
    // The coffee is hot.
    puffs.forEach(function (q) {
      var a = (q.a + s * 0.085) % 1, z = R.size / 246, x = R.cup[0] + Math.sin(s * 0.7 + q.s + a * 4) * 26 * a * z, y = R.cup[1] - a * 210 * z, r = (12 + 46 * a) * z;
      var g = c.createRadialGradient(x, y, 0, x, y, r), o = 0.085 * Math.sin(Math.PI * Math.min(1, a * 1.15));
      if (o <= 0) return;
      g.addColorStop(0, 'rgba(240,226,204,' + o + ')'); g.addColorStop(1, 'rgba(240,226,204,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    });
    // Dust, only where the light falls.
    motes.forEach(function (q) {
      var L = R.light, x = L[0] + ((q.x + s * 0.004 * q.v + Math.sin(s * 0.3 + q.s) * 0.02) % 1) * (L[1] - L[0]), y = L[3] - ((q.y + s * 0.012 * q.v) % 1) * (L[3] - L[2]);
      c.fillStyle = 'rgba(255,226,170,' + (0.16 + 0.22 * Math.sin(s * 0.8 * q.v + q.s)) + ')';
      c.beginPath(); c.arc(x, y, q.r, 0, 7); c.fill();
    });
    tufts = tufts.filter(function (q) {
      q.age += dt; if (q.age > q.life) return false;
      q.vy += R.size * 2.6 * dt; q.vx *= 1 - 1.3 * dt; q.vy *= 1 - 0.9 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.y > q.low && q.vy > 0) { q.y = q.low; q.vy *= -0.28; q.vx *= 0.5; q.spin *= 0.4; }
      q.turn += q.spin * dt;
      c.save(); c.translate(q.x, q.y); c.rotate(q.turn); c.globalAlpha = Math.min(1, (q.life - q.age) * 1.6);
      if (wool.width) c.drawImage(wool, -q.r, -q.r, q.r * 2, q.r * 2);
      c.restore();
      return true;
    });
  }

  function scene(t) {
    var R = tall.matches ? TALL : WIDE, gap = Math.min(0.4, (t - lastT) / 1000), dt = Math.min(0.05, gap); lastT = t;
    var box = reel.getBoundingClientRect(), travel = reel.offsetHeight - window.innerHeight, target = clamp(-box.top / travel);
    var before = head;
    head = head < 0 || Math.abs(target - head) < 0.0002 ? target : head + (target - head) * (1 - Math.pow(0.0009, gap));
    var p = head, me = story(p, t, R), out = !me.at;
    if (out && !draw(him, me.clip, me.frame) && !him.shown) out = false;
    him.style.opacity = out ? 1 : 0;
    him.style.width = me.size / R.w * 100 + '%';
    // The tile's ground line is 98.3% of the way down it.
    him.style.left = (me.x - me.size / 2) / R.w * 100 + '%';
    him.style.top = (me.y - me.size * 384 / 360 * 0.983) / 9 + '%';
    var full = me.size / R.size, up = me.high || 0;
    lamp.style.left = me.x / R.w * 100 + '%'; lamp.style.top = (me.y - me.size * 0.45) / 9 + '%';
    lamp.style.opacity = out ? 0.25 + 0.75 * full : 0;
    shade.style.left = me.x / R.w * 100 + '%'; shade.style.top = (me.at ? 0 : (p > AT.press && p < AT.off ? R.foot[1] : R.floor)) / 9 + '%';
    shade.style.opacity = out ? full * full * (1 - up * 0.75) : 0;
    shade.style.transform = 'translate(-50%,-50%) scale(' + (1 - up * 0.35) + ')';

    // What the phone shows. The hill is empty for exactly as long as he is out.
    var laid = p >= AT.hit, show = laid ? (out ? 'done-empty' : p >= AT.home ? 'done' : 'done-empty') : (out ? 'morning-empty' : 'morning');
    for (var n in shots) shots[n].classList.toggle('on', n === show);
    slab.classList.toggle('pressed', p >= AT.hit - 0.004 && p < AT.hit + 0.03);
    if (before >= 0 && before < AT.hit && p >= AT.hit) burst(R);
    var note = Math.min(ramp(p, 0.015, 0.05), 1 - ramp(p, AT.out + 0.05, AT.out + 0.1));
    slab.style.setProperty('--note', note.toFixed(3));
    if (note > 0.5 && !buzzed && p < AT.out) { buzzed = true; slab.classList.add('buzz'); setTimeout(function () { slab.classList.remove('buzz'); }, 900); }
    if (p < 0.01) buzzed = false;

    reel.style.setProperty('--reel', p.toFixed(4));
    for (var s = 0; s < steps.length; s++) {
      var on = p >= marks[s] && p < (s + 1 < marks.length ? marks[s + 1] : 2);
      steps[s].classList.toggle('on', on);
      steps[s].classList.toggle('past', !on && p >= marks[s]);
      if (beads[s]) beads[s].classList.toggle('on', p >= (s ? [0, AT.hit, AT.sat][s] : 0.03));
    }
    paintAir(t, dt, R);
  }

  near(reel, function () {
    reel.classList.add('live');
    wool.src = '/scene/ball-gold.webp';
    ['jump', 'idle', 'walk', 'laugh'].forEach(sheet);
    [].forEach.call(slab.querySelectorAll('img[data-src]'), function (im) { im.src = im.getAttribute('data-src'); });
    whileSeen(reel, scene, '200px 0px');
  });
})();
