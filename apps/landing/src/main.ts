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
