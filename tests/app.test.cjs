const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('script.js', 'utf8');

// A small DOM/Canvas substitute tests application flow without a browser.
// Glyph rasterization itself is supplied by the browser at runtime.
function environment({ width = 950, height = 435, reduced = false, paths = [] } = {}) {
  const frames = new Map();
  let nextFrame = 1;
  const elements = new Map();
  const masks = [];
  class Element {
    constructor(id = '') {
      this.id = id; this.children = []; this.events = {}; this.style = {};
      this.dataset = {}; this.hidden = false; this.width = 300; this.height = 150;
      const classes = new Set();
      this.classList = {
        add: x => classes.add(x), remove: x => classes.delete(x),
        contains: x => classes.has(x),
        toggle: (x, force) => force ? classes.add(x) : classes.delete(x)
      };
    }
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
    setAttribute(name, value) { this[name] = value; }
    fire(name, event = {}) { (this.events[name] || []).forEach(fn => fn(event)); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    getBoundingClientRect() { return { width, height }; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    getContext() {
      if (this.context) return this.context;
      const canvas = this;
      const rects = [];
      this.context = {
        font: '10px serif', draws: 0,
        setTransform() {}, clearRect() {}, fillRect() {}, save() {}, restore() {},
        translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {},
        lineTo() {}, closePath() {},
        createLinearGradient() { return { addColorStop() {} }; },
        drawImage() { this.draws++; },
        measureText(s) { return { width: s.length * (parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 10) * .65 }; },
        fillText(s, x, y) {
          const size = parseFloat(this.font.match(/[\d.]+px/)?.[0]) || 10;
          rects.push({ s, x, y, w: this.measureText(s).width, h: size * .7 });
        },
        getImageData(_x, _y, w, h) {
          masks.push(rects.map(r => r.s));
          const data = new Uint8ClampedArray(w * h * 4);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (rects.some(r => Math.abs(x-r.x) < r.w/2 && Math.abs(y-r.y) < r.h/2)) data[(y*w+x)*4+3] = 255;
          }
          return { data };
        }
      };
      return this.context;
    }
  }
  const get = id => { if (!elements.has(id)) elements.set(id, new Element(id)); return elements.get(id); };
  const steps = [0,1,2].map(i => { const e = new Element(); e.dataset.step = String(i); return e; });
  const backs = ['intro','gallery'].map(id => { const e = new Element(); e.dataset.back = id; return e; });
  const document = {
    hidden: false, getElementById: get, createElement: () => new Element(),
    querySelectorAll: s => s === '.step' ? steps : backs,
    addEventListener() {}, documentElement: { style: { setProperty() {} } }
  };
  const window = {
    PHOTO_PATHS: paths, GREETING: { title: 'Лера, с Новым годом!', paragraphs: ['Текст'] },
    matchMedia: () => ({ matches: reduced }), devicePixelRatio: 1, innerWidth: width,
    innerHeight: height, addEventListener() {}, scrollTo() {}
  };
  class Image {
    constructor() { this.naturalWidth = 900; this.naturalHeight = 600; }
    set src(value) { queueMicrotask(() => value.includes('missing') ? this.onerror() : this.onload()); }
  }
  const context = {
    document, window, Image, navigator: { hardwareConcurrency: 8 },
    requestAnimationFrame: fn => { const id = nextFrame++; frames.set(id, fn); return id; },
    cancelAnimationFrame: id => frames.delete(id), setTimeout, clearTimeout, console
  };
  vm.runInNewContext(source, context);
  function tick(time) {
    const pending = [...frames.values()]; frames.clear();
    pending.forEach(fn => fn(time));
  }
  return { get, backs, masks, tick, steps, frames, settle: () => new Promise(resolve => setImmediate(resolve)) };
}

test('intro forms both lines, then navigation and lightbox work', async () => {
  const app = environment();
  await app.settle();
  assert.deepEqual(app.masks[0], ['С НОВЫМ', 'ГОДОМ!']);
  assert.equal(app.get('photo-grid').children.length, 36);
  app.tick(100); app.tick(4100);
  assert.equal(app.get('intro-bottom').classList.contains('ready'), true);
  app.get('continue').fire('click');
  assert.equal(app.get('gallery').hidden, false);
  app.get('photo-grid').children[0].fire('click');
  assert.equal(app.get('lightbox').open, true);
  app.get('close-lightbox').fire('click');
  assert.equal(app.get('lightbox').open, false);
  app.get('to-greeting').fire('click');
  assert.equal(app.get('greeting').hidden, false);
  assert.equal(app.get('greeting-title').textContent, 'Лера, с Новым годом!');
  app.get('replay').fire('click');
  assert.equal(app.get('intro').hidden, false);
});

test('mobile reduced-motion mode completes immediately and skips missing files', async () => {
  const app = environment({ width: 340, height: 243, reduced: true, paths: ['assets/photos/a.jpg', 'missing.png', 'assets/photos/b.webp'] });
  await app.settle();
  assert.equal(app.get('intro-bottom').classList.contains('ready'), true);
  assert.equal(app.get('photo-grid').children.length, 2);
  assert.deepEqual(app.masks[0], ['С НОВЫМ', 'ГОДОМ!']);
});
