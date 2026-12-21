// Run node tools/share.cjs to refresh the link preview after a branding change.
// Use the same renderer, puzzle model, font and logo as the practice screen.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createCanvas, GlobalFonts, Path2D} = require('@napi-rs/canvas');
const dist = file => path.join(__dirname, '../dist', file);
const read = file => fs.readFileSync(dist(file), 'utf8');
const width = 1200, height = 630, density = 3;
const art = createCanvas(width * density, height * density);
const ctx = art.getContext('2d');
ctx.scale(density, density);

function backdrop() {
  const sky = ctx.createRadialGradient(600, 302, 70, 600, 302, 700);
  sky.addColorStop(0, '#ffffff');
  sky.addColorStop(.5, '#f0edff');
  sky.addColorStop(1, '#b6a0ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff65';
  ctx.fill(new Path2D('M600 -520 Q640 280 1550 320 Q640 360 600 1160 Q560 360 -350 320 Q560 280 600 -520Z'));
  ctx.fillStyle = '#6642eb24';
  for (let x = 12; x < width; x += 24) for (let y = 15; y < height; y += 24) {
    if (Math.abs(x - 600) < 280) continue;
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, 2 * Math.PI);
    ctx.fill();
  }
}

function wordmark() {
  GlobalFonts.registerFromPath(dist('vendor/manrope.woff2'), 'Manrope');
  ctx.font = '800 82px Manrope';
  ctx.letterSpacing = '-4px';
  const left = (width - ctx.measureText('CubeMage').width - 102) / 2;
  ctx.save();
  ctx.translate(left, 42);
  ctx.scale(2.1, 2.1);
  for (const [, color, d] of read('logo.svg').matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
  ctx.fillStyle = '#16132f';
  ctx.fillText('CubeMage', left + 102, 113);
}

function puzzle() {
  const layer = createCanvas(art.width, art.height);
  layer.getContext('2d').scale(density, density);
  const context = vm.createContext({Path2D});
  for (const file of ['vendor/cube.js', 'coach.js', 'view.js']) vm.runInContext(read(file), context);
  const {Cube, CubeView} = vm.runInContext('({Cube, CubeView})', context);
  const state = new Cube().move("R U R' U' F2 R U' L2");
  const view = new CubeView(layer, () => state.asString(), () => ({letters:false}), true);
  Object.assign(view, {w:width, h:height, centerY:354, scale:84, spin:{m:'U', a:-.39}});
  view.draw();
  ctx.save();
  ctx.translate(600, 565);
  ctx.scale(1, .15);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 200);
  shadow.addColorStop(0, '#28166344');
  shadow.addColorStop(1, '#452d8c00');
  ctx.fillStyle = shadow;
  ctx.fillRect(-200, -200, 400, 400);
  ctx.restore();
  ctx.drawImage(layer, 0, 0, width, height);
}

function finder() {
  ctx.strokeStyle = '#7446ff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    ctx.save();
    ctx.translate(600 + sx * 246, 363 + sy * 184);
    ctx.scale(sx, sy);
    ctx.stroke(new Path2D('M-54 0H-24Q0 0 0 -24V-54'));
    ctx.restore();
  }
}

function sparkle(x, y, radius, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius, radius);
  ctx.fillStyle = color;
  ctx.fill(new Path2D('M0 -1 Q.1 -.1 .88 0 Q.1 .1 0 1 Q-.1 .1 -.88 0 Q-.1 -.1 0 -1Z'));
  ctx.restore();
}

backdrop();
finder();
puzzle();
wordmark();
sparkle(937, 246, 44, '#7345ff');
sparkle(986, 200, 21, '#a48aff');
sparkle(251, 414, 33, '#7546ff');
sparkle(214, 373, 14, '#a48aff');

// JPEG is deliberately outside the offline app's precache list.
const card = createCanvas(width, height);
const out = card.getContext('2d');
out.imageSmoothingQuality = 'high';
out.drawImage(art, 0, 0, width, height);
fs.writeFileSync(dist('cubemage-share.jpg'), card.toBuffer('image/jpeg', 92));
