const assert = require('node:assert/strict');
const fs = require('node:fs');
const {loadImage} = require('@napi-rs/canvas');
const {shell} = require('../tools/pwa.cjs');

// Link unfurlers need the tags in the initial HTML, before any scripts run.
const head = fs.readFileSync('dist/index.html', 'utf8').split('</head>')[0];
const meta = Object.fromEntries(Array.from(
  head.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g),
  ([, name, value]) => [name, value]
));
const url = 'https://cubemage.natn.io/';
assert.ok(head.includes(`<link rel="canonical" href="${url}">`));
assert.equal(meta['og:url'], url);
assert.equal(meta['og:type'], 'website');
assert.equal(meta['og:site_name'], 'CubeMage');
assert.match(meta['og:title'], /^CubeMage .*\bAR\b/);
assert.match(meta['og:description'], /\bAR\b/);
assert.match(meta['og:image:alt'], /clockwise arrow on the top layer/);
assert.equal(meta['og:description'], meta.description);
assert.equal(meta['twitter:card'], 'summary_large_image');
for (const key of ['title', 'description', 'image', 'image:alt']) {
  assert.ok(meta['og:' + key], 'Missing og:' + key);
  assert.equal(meta['twitter:' + key], meta['og:' + key]);
}

const file = 'cubemage-share.jpg';
assert.equal(meta['og:image'], url + file + '?v=2');
assert.equal(meta['og:image:type'], 'image/jpeg');
assert.ok(!shell().paths.includes(file), 'Social image should not delay offline installation');
const jpeg = fs.readFileSync('dist/' + file);
assert.equal(jpeg.readUInt16BE(0), 0xffd8);
loadImage(jpeg).then(({width, height}) => {
  assert.deepEqual([width, height], [1200, 630]);
  assert.equal(meta['og:image:width'], String(width));
  assert.equal(meta['og:image:height'], String(height));
}).catch(error => { console.error(error); process.exitCode = 1; });
