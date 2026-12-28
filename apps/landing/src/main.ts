import { FOODS, START, total } from './foods';

const all = <T extends Element>(q: string) => [...document.querySelectorAll<T>(q)];
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Rodo hops and laughs, as in the app. */
function hop(rodo: Element) {
  rodo.classList.remove('hop');
  rodo.getBoundingClientRect(); // restarts the animation
  rodo.classList.add('hop', 'laugh');
  clearTimeout(timers.get(rodo));
  timers.set(rodo, window.setTimeout(() => rodo.classList.remove('hop', 'laugh'), 1100));
}
const timers = new Map<Element, number>();

for (const rodo of all('.rodo')) {
  rodo.addEventListener('click', () => hop(rodo));
  const blink = () => {
    if (!still.matches) {
      rodo.classList.add('blink');
      setTimeout(() => rodo.classList.remove('blink'), 130);
    }
    setTimeout(blink, 2200 + Math.random() * 3200);
  };
  setTimeout(blink, 1500 + Math.random() * 3000);
}

// The demo plays while it is on screen, unless the person paused it or prefers less motion.
const video = document.querySelector('video')!;
const play = document.querySelector<HTMLButtonElement>('.play')!;
const parts = all<HTMLButtonElement>('[data-at]');
let wanted = !still.matches;
video.controls = false;
video.muted = true; // browsers only start silent videos by themselves
play.hidden = false;

// Cloudflare's static files don't answer range requests, which Safari needs to play a video and every browser needs
// to jump within one. So the whole clip (under 1 MB) is fetched the first time it is wanted.
let clip: Promise<void> | undefined;
const load = () =>
  (clip ??= fetch(video.src)
    .then(async (r) => {
      if (!r.ok) throw new Error(`demo: ${r.status}`);
      video.src = URL.createObjectURL(await r.blob());
    })
    .catch(() => {
      clip = undefined; // try again next time
    }));

let onScreen = false;
async function start(at?: number) {
  await load();
  if (at !== undefined) video.currentTime = at;
  // A browser may refuse, for example in low power mode. The button then still says "Play".
  if (wanted && onScreen) await video.play().catch(() => {});
}
const label = () => (play.textContent = video.paused ? 'Play the demo' : 'Pause the demo');
video.addEventListener('play', label);
video.addEventListener('pause', label);

function progress() {
  const now = video.currentTime;
  parts.forEach((b, i) => {
    const from = Number(b.dataset.at);
    const to = Number(parts[i + 1]?.dataset.at ?? (video.duration || Infinity));
    const on = now >= from && now < to;
    b.toggleAttribute('aria-current', on);
    b.style.setProperty('--done', String(on ? (now - from) / (to - from) : 0));
  });
  if (!video.paused) requestAnimationFrame(progress);
}
video.addEventListener('play', progress);
video.addEventListener('seeked', progress);
progress();

play.addEventListener('click', () => {
  wanted = video.paused;
  if (wanted) void start();
  else video.pause();
});
for (const b of parts)
  b.addEventListener('click', () => {
    wanted = true;
    void start(Number(b.dataset.at));
  });
new IntersectionObserver(([seen]) => {
  onScreen = seen!.isIntersecting;
  if (!onScreen) video.pause();
  else if (wanted) void start();
}, { threshold: 0.1 }).observe(document.querySelector('.demo')!);

// Build a plate.
const plate = new Set(START);
const peanut = document.querySelector<HTMLInputElement>('#peanut')!;
const note = document.querySelector('#note')!;
const chef = document.querySelector('.tally .rodo')!;

function draw() {
  const sums = total(plate);
  for (const el of all<HTMLElement>('[data-sum]')) {
    const text = sums[el.dataset.sum as keyof typeof sums];
    if (el.textContent === text) continue;
    el.textContent = text;
    el.classList.remove('roll');
    el.getBoundingClientRect();
    el.classList.add('roll');
  }
  for (const el of all<HTMLElement>('[data-on]')) el.hidden = !plate.has(el.dataset.on!);
  for (const b of all<HTMLButtonElement>('.food')) {
    const out = peanut.checked && b.dataset.peanut === 'true';
    const small = b.querySelector('small')!;
    b.disabled = out;
    b.setAttribute('aria-pressed', String(plate.has(b.dataset.food!)));
    small.textContent = out ? 'Has groundnut' : small.dataset.was!;
  }
  note.textContent = peanut.checked ? 'Suya is off the list. Its spice usually has groundnut in it.' : '';
}

for (const b of all<HTMLButtonElement>('.food'))
  b.addEventListener('click', () => {
    const id = b.dataset.food!;
    if (!plate.delete(id)) plate.add(id);
    draw();
    hop(chef);
  });
peanut.addEventListener('change', () => {
  if (peanut.checked) for (const f of FOODS) if (f.peanut) plate.delete(f.id);
  draw();
});
draw(); // a reloaded page can keep the switch on
