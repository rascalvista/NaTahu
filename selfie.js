'use strict';
// Animal hoods keep the silhouette visible around the user's circular crop.
const Selfie = (() => {
  const $ = (s) => document.getElementById(s);
  const heads = [
    // ears, ruffs, feathers, and other features lie behind the rim
    '<path d="M56 108Q20 62 37 2Q82 12 104 48L127 48Q168 9 199 4Q207 65 173 110Z M56 92Q35 118 18 105Q25 124 40 127L19 129Q35 153 68 152M174 98Q195 117 213 102L198 126L216 125Q203 152 165 152"/><path fill="#27033f" d="M52 24L87 50L59 73ZM183 24L147 50L179 71Z"/>',
    '<path d="M72 71Q25 51 35 3Q44 28 99 24M159 68Q209 42 195 1Q184 25 139 24M56 86Q35 116 11 109Q19 122 39 127L20 137Q55 152 76 139M174 86Q195 116 219 109Q211 122 191 127L210 137Q175 152 154 139"/>',
    '<circle cx="52" cy="50" r="36"/><circle cx="178" cy="50" r="36"/><g fill="#27033f"><circle cx="52" cy="50" r="20"/><circle cx="178" cy="50" r="20"/></g>',
    '<path d="M72 71Q7 -10 49 1Q71 -4 101 55M158 71Q223 -10 181 1Q159 -4 129 55"/><path fill="white" d="M73 56Q23 -16 83 46M157 56Q207 -16 147 46"/>',
    '<path d="M49 85Q25 51 41 2Q83 14 107 51M181 85Q205 51 189 2Q147 14 123 51"/><path fill="#27033f" d="M50 20L82 39L55 65M180 20L148 39L175 65"/>',
    '<path d="M112 17Q151 -10 162 25Q207 11 200 59Q237 76 206 108Q229 151 184 151Q177 190 139 175Q111 204 81 173Q38 188 42 146Q0 143 26 111Q-4 74 31 63Q18 19 67 25Q83 0 112 17Z"/><circle cx="58" cy="54" r="20" fill="#27033f"/><circle cx="172" cy="54" r="20" fill="#27033f"/>',
    '<circle cx="53" cy="46" r="35"/><circle cx="177" cy="46" r="35"/><g fill="white"><circle cx="53" cy="46" r="24"/><circle cx="177" cy="46" r="24"/></g><g fill="#27033f"><circle cx="47" cy="43" r="12"/><circle cx="171" cy="43" r="12"/></g>',
    '<path d="M72 54Q107 24 72 9Q105 -2 117 23L112 2Q151 12 150 56M55 76L14 150Q36 154 69 132M175 76L216 150Q194 154 161 132"/>',
    '<path d="M85 54Q45 0 6 36Q10 80 61 80M145 54Q185 0 224 36Q220 80 169 80"/><path fill="#27033f" d="M54 68L23 40Q41 29 66 44M176 68L207 40Q189 29 164 44"/>',
    '<path d="M62 149L12 122L37 103L5 71L49 76L21 23L78 45L70 4L115 33L156 1L153 31L202 20L184 67L225 55L196 100L224 118L168 145"/>',
  ];
  function hood(i, body) {
    const y = i === 3 ? 113 : 103,
      r = i === 3 ? 60 : 65;
    const whisker = [0, 3, 4].includes(i)
      ? '<path stroke="currentColor" fill="none" stroke-width="5" stroke-linecap="round" d="M48 120L12 114M51 130L9 137M57 141L26 157M182 120L218 114M179 130L221 137M173 141L204 157"/>'
      : '';
    const base =
      '<svg aria-hidden="true" viewBox="0 0 230 190" fill="currentColor">' +
      heads[i] +
      '<circle cx="115" cy="' +
      y +
      '" r="' +
      (r + 14) +
      '"/>' +
      whisker +
      '</svg>';
    return (
      '<span class="face hood" style="color:' +
      palette[i] +
      '">' +
      base +
      '<span class="portrait" style="left:' +
      (115 - r) / 2.3 +
      '%;top:' +
      (y - r) / 1.9 +
      '%;width:' +
      (2 * r) / 2.3 +
      '%">' +
      body +
      '</span></span>'
    );
  }
  function icon(i, src, mood = '') {
    return src ? hood(i, '<img alt="" draggable="false" src="' + src + '">') : portrait(i, mood);
  }
  const box = $('photoBox'),
    zoom = $('zoom');
  let generation = 0,
    canvas,
    img,
    x,
    y,
    z,
    base,
    finish,
    animal;
  const contacts = new Map();
  function draw() {
    const c = canvas.getContext('2d'),
      n = canvas.width;
    const w = img.width * base * z,
      h = img.height * base * z;
    const clamp = (b, v) => Math.min((b - n) / 2, Math.max((n - b) / 2, v));
    x = clamp(w, x);
    y = clamp(h, y);
    c.fillStyle = ink;
    c.fillRect(0, 0, n, n);
    c.drawImage(img, (n - w) / 2 + x, (n - h) / 2 + y, w, h);
  }
  function crop() {
    // Re-encode just the visible circle, removing the original background and EXIF metadata.
    const out = document.createElement('canvas'),
      s = 180;
    out.width = out.height = s;
    const c = out.getContext('2d');
    c.fillStyle = ink;
    c.fillRect(0, 0, s, s);
    c.beginPath();
    c.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
    c.clip();
    c.drawImage(canvas, 0, 0, s, s);
    for (const quality of [0.82, 0.68, 0.5, 0.38]) {
      const uri = out.toDataURL('image/jpeg', quality);
      if (uri.length < 29500) return uri;
    }
    return null;
  }
  function gesture() {
    const pts = Array.from(contacts.values());
    if (pts.length < 2) return { ...pts[0], distance: 0 };
    const [a, b] = pts;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  function editor() {
    $('preview').innerHTML = hood(animal, '<canvas width="540" height="540"></canvas>');
    canvas = $('preview').querySelector('canvas');
    x = y = 0;
    z = 1;
    zoom.value = 1;
    base = 540 / Math.min(img.width, img.height);
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    canvas.onpointermove = (e) => {
      if (!contacts.has(e.pointerId)) return;
      const before = gesture();
      contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = gesture();
      const k = 540 / canvas.getBoundingClientRect().width;
      x += (after.x - before.x) * k;
      y += (after.y - before.y) * k;
      if (before.distance > 0 && after.distance > 0) {
        const prev = z;
        z = Math.min(4, Math.max(1, (z * after.distance) / before.distance));
        zoom.value = z;
        x *= z / prev;
        y *= z / prev;
      }
      draw();
    };
    canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
        (e) => contacts.delete(e.pointerId);
    zoom.oninput = () => {
      const prev = z;
      z = Number(zoom.value);
      x *= z / prev;
      y *= z / prev;
      draw();
    };
    draw();
    box.returnValue = '';
    box.showModal();
  }
  function choose(source, i, callback) {
    const input = $(source),
      id = ++generation;
    input.value = '';
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const url = URL.createObjectURL(file),
        picture = new Image();
      try {
        picture.src = url;
        await picture.decode();
        if (generation !== id) return;
        // Avoid resampling a full camera frame on every drag and pinch.
        const scale = 1536 / Math.max(picture.naturalWidth, picture.naturalHeight);
        if (scale < 1) {
          img = document.createElement('canvas');
          img.width = Math.max(1, Math.round(picture.naturalWidth * scale));
          img.height = Math.max(1, Math.round(picture.naturalHeight * scale));
          img.getContext('2d').drawImage(picture, 0, 0, img.width, img.height);
        } else img = picture;
        finish = callback;
        animal = i;
        editor();
      } catch (e) {
        if (generation === id) callback(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    input.click();
  }
  // The TV only draws portraits and has no photo dialog.
  if (box) box.onclose = () => {
    const send = finish,
      result = box.returnValue === 'save' && canvas ? crop() : undefined;
    contacts.clear();
    $('preview').textContent = '';
    img = canvas = finish = null;
    if (send && result !== undefined) send(result);
  };
  function cancel() {
    generation++;
    finish = null;
    if (box.open) box.close();
  }
  return { choose, icon, cancel };
})();
