// The first screen: the sky over Jerusalem at this minute.
//
// The sun is a clock. It stands where the real one stands, it sets when the
// real one sets, and at night it sleeps on the hill. Nothing is replayed or
// sped up. Sunrise and sunset are worked out here, at sea level, as the app does.
(function () {
  'use strict';
  var sky = document.getElementById('sky');
  if (!sky) return;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LAT = 31.778, LON = 35.235, ZONE = 'Asia/Jerusalem';
  var MIN = 60000, DAY = 86400000, RAD = Math.PI / 180;

  // The NOAA equations; good to well under a minute at this latitude.
  function sunAt(noonUtc, angle, rising) {
    var at = noonUtc;
    for (var k = 0; k < 3; k++) {
      var T = (at / DAY + 2440587.5 - 2451545) / 36525;
      var L = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
      var M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
      var e = 0.016708634 - T * 0.000042037;
      var C = Math.sin(M * RAD) * (1.914602 - T * 0.004817) + Math.sin(2 * M * RAD) * 0.019993 + Math.sin(3 * M * RAD) * 0.000289;
      var lam = L + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * RAD);
      var eps = 23.4393 - 0.0130 * T + 0.00256 * Math.cos((125.04 - 1934.136 * T) * RAD);
      var dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lam * RAD));
      var y = Math.pow(Math.tan(eps * RAD / 2), 2);
      var eq = 4 / RAD * (y * Math.sin(2 * L * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L * RAD) - y * y / 2 * Math.sin(4 * L * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
      var H = Math.acos(Math.cos(angle * RAD) / (Math.cos(LAT * RAD) * Math.cos(dec)) - Math.tan(LAT * RAD) * Math.tan(dec)) / RAD;
      at = Math.floor(noonUtc / DAY) * DAY + (720 - 4 * (LON + (rising ? H : -H)) - eq) * MIN;
    }
    return at;
  }
  function day(ms) {
    // The date in Jerusalem, as a noon in UTC: the same calendar day all the way round.
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(ms).split('-');
    var noon = Date.UTC(+p[0], p[1] - 1, +p[2], 12);
    return { light: sunAt(noon, 100.2, true), up: sunAt(noon, 90.833, true), down: sunAt(noon, 90.833, false) };
  }
  var clock = new Intl.DateTimeFormat('he-IL', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function hm(ms) { return '<bdi>' + clock.format(ms) + '</bdi>'; }

  // The colours of the app's own sky (DawnBackdrop.kt), by how far the day has gone.
  var STOPS = [[0, 138, 61, 26], [0.08, 212, 116, 31], [0.22, 232, 169, 62], [0.5, 242, 204, 122], [0.78, 227, 154, 60], [0.92, 212, 95, 42], [1, 138, 46, 24]];
  function horizon(t) {
    for (var i = 1; STOPS[i][0] < t; i++);
    var a = STOPS[i - 1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * f); }).join(' ');
  }

  // Right to left, as the app has it: the day starts on the right.
  // An even arch, so that it passes beside the phone and over it, never across its face.
  function place(t) { return { x: 0.53 + 0.39 * Math.cos(Math.PI * t), y: Math.sin(Math.PI * t) }; }

  var path = '';
  for (var s = 0; s <= 60; s++) {
    var q = place(s / 60);
    path += (s ? 'L' : 'M') + (q.x * 100).toFixed(2) + ' ' + (100 - q.y * 100).toFixed(2);
  }
  sky.querySelector('.path path').setAttribute('d', path);

  function left(ms) {
    var m = Math.max(1, Math.round(ms / MIN)), h = Math.floor(m / 60); m %= 60;
    var hours = h === 0 ? '' : h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : h + ' שעות';
    var mins = m === 0 ? '' : m === 1 ? 'דקה' : m + ' דקות';
    return hours && mins ? hours + ' ו' + (m === 1 ? 'דקה' : '־' + mins) : hours || mins;
  }

  var now = document.getElementById('now');
  function paint() {
    var ms = Date.now(), d = day(ms), phase, line, t = (ms - d.up) / (d.down - d.up);
    if (ms >= d.up && ms < d.down) {
      phase = 'day';
      line = (left(d.down - ms) === 'דקה' ? 'נשארה ' : /^(שעה|דקה)/.test(left(d.down - ms)) ? 'נשארה ' : 'נשארו ') + left(d.down - ms) + ' עד השקיעה, ב־' + hm(d.down) + '.';
    } else if (ms >= d.light && ms < d.up) {
      phase = 'dawn'; t = 0;
      // Below the hill until the real sunrise, a little less every minute.
      sky.style.setProperty('--sunk', (0.44 * (d.up - ms) / (d.up - d.light)).toFixed(3));
      line = 'השמש מתעוררת. הזריחה ב־' + hm(d.up) + '.';
    } else {
      phase = 'night';
      var next = ms < d.light ? d.up : day(ms + DAY).up;
      t = 1;
      line = (ms >= d.down ? 'השקיעה הייתה ב־' + hm(d.down) + '. השמש ישנה עד הזריחה, ' : 'לילה. השמש ישנה עד הזריחה, ') + 'ב־' + hm(next) + '.';
    }
    var p = place(Math.min(1, Math.max(0, t)));
    sky.dataset.phase = phase;
    sky.style.setProperty('--x', p.x.toFixed(4));
    sky.style.setProperty('--y', p.y.toFixed(4));
    sky.style.setProperty('--glow', phase === 'night' ? '58 74 122' : horizon(Math.min(1, Math.max(0, t))));
    now.innerHTML = '<b>עכשיו ' + hm(ms) + ' בירושלים.</b> ' + line;
  }
  paint();
  setInterval(paint, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) paint(); });

  // A touch: awake, it jumps; asleep, it opens one eye and goes back to sleep.
  var sun = sky.querySelector('.sun-one'), timer = 0;
  function feel(what, ms) {
    clearTimeout(timer);
    sun.classList.remove('is-joy', 'is-woken');
    void sun.offsetWidth;
    sun.classList.add(what);
    timer = setTimeout(function () { sun.classList.remove(what); }, ms);
  }
  sun.addEventListener('click', function () {
    if (sky.dataset.phase === 'day') feel('is-joy', 1500); else feel('is-woken', 2200);
  });

  // The app's own two screens, before and after one press.
  var phone = document.getElementById('try'), press = phone.querySelector('.press'), undo = phone.querySelector('.undo');
  function mark(done, focus) {
    phone.classList.toggle('done', done);
    press.hidden = done; undo.hidden = !done;
    if (focus) (done ? undo : press).focus({ preventScroll: true });
    if (done) feel('is-joy', 1800);
  }
  press.addEventListener('click', function (e) { mark(true, e.detail === 0); });
  undo.addEventListener('click', function (e) { mark(false, e.detail === 0); });

  // Now and then it blinks.
  if (!reduced) (function blink() {
    setTimeout(function () {
      sun.classList.add('is-blink');
      setTimeout(function () { sun.classList.remove('is-blink'); blink(); }, 130);
    }, 2600 + Math.random() * 3600);
  })();

  // Down the page: the walker takes the face of the hour it stands beside.
  var walker = document.querySelector('.walker'), stops = document.querySelectorAll('.stop');
  if (walker && 'IntersectionObserver' in window) {
    var watch = new IntersectionObserver(function (seen) {
      seen.forEach(function (e) {
        e.target.classList.toggle('here', e.isIntersecting);
        if (e.isIntersecting) walker.dataset.pose = e.target.dataset.pose;
      });
    }, { rootMargin: '-48% 0px -48% 0px' });
    for (var i = 0; i < stops.length; i++) watch.observe(stops[i]);
  }
})();
