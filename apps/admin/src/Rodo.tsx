/** Rodo and the stickers, drawn for the web from the same shapes as the app. Decorative: words always carry the meaning. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { mitt, MOUTHS, OPEN, PEPPER_PATH, SHUT, SMILING, STICKERS, UNDERSIDE, type Mood, type Shape, type StickerName } from '../../mobile/src/components/ui/stickerShapes';
import { stickerColors as k } from '../../mobile/src/theme/tokens';

export type { Mood, StickerName };

function Shapes({ shapes }: { shapes: Shape[] }) {
  const line = { strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <>
      {shapes.map((p, i) => (
        <path key={`e${i}`} d={p.d} fill={p.f ? k.white : 'none'} stroke={k.white} strokeWidth={(p.w ?? 0) + 10} {...line} />
      ))}
      {shapes.map((p, i) => (
        <path key={i} d={p.d} fill={p.f ?? 'none'} stroke={p.s} strokeWidth={p.w} {...line} />
      ))}
    </>
  );
}

export function Sticker({ name, size = 48, className }: { name: StickerName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <Shapes shapes={STICKERS[name]} />
    </svg>
  );
}

/** Rodo blinks now and then, and hops and laughs when `reactTo` changes. */
export function Rodo({ size = 96, mood = 'happy', reactTo }: { size?: number; mood?: Mood; reactTo?: string | number }) {
  const clip = useId();
  const [blink, setBlink] = useState(false);
  const [hops, setHops] = useState(0);
  const [laughing, setLaughing] = useState(false);
  const last = useRef(reactTo);
  const face = laughing ? 'laugh' : mood;

  useEffect(() => {
    if (last.current === reactTo) return;
    last.current = reactTo;
    setHops((n) => n + 1);
    setLaughing(true);
  }, [reactTo]);
  useEffect(() => {
    if (!laughing) return;
    const t = setTimeout(() => setLaughing(false), 1100);
    return () => clearTimeout(t);
  }, [laughing, hops]);
  useEffect(() => {
    if ((face !== 'calm' && face !== 'happy') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(() => setBlink(!blink), blink ? 130 : 2200 + Math.random() * 3200);
    return () => clearTimeout(t);
  }, [blink, face]);

  const shut = (blink && (face === 'calm' || face === 'happy')) || face === 'asleep' || face === 'peek';
  const eyes = face === 'laugh' ? SMILING : shut ? SHUT : OPEN;
  const line = { stroke: k.ink, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg key={hops} width={size} height={size} viewBox="0 0 100 100" aria-hidden className={hops ? 'rodo hop' : 'rodo'}>
      <clipPath id={clip}>
        <path d={PEPPER_PATH} />
      </clipPath>
      <Shapes shapes={STICKERS.pepper} />
      <path d={UNDERSIDE} fill={k.tomatoDeep} clipPath={`url(#${clip})`} />
      <path d={eyes} strokeWidth={eyes === OPEN ? 7.5 : 4} fill="none" {...line} />
      <path d="M27 62h3M70 62h3" stroke={k.blush} strokeWidth={6} strokeLinecap="round" />
      <path d={MOUTHS[face]} strokeWidth={4} fill={face === 'happy' || face === 'laugh' ? k.white : 'none'} {...line} />
      {[38, 62].map((x) => (
        <g key={x} className="mitt" data-up={face === 'peek' || face === 'sneak' ? (face === 'sneak' && x === 62 ? 'half' : 'yes') : undefined}>
          <path d={mitt(x).hand} fill={k.coral} stroke={k.white} strokeWidth={3} />
          <path d={mitt(x).fingers} stroke={k.white} strokeWidth={2} strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

/** Rodo on stage: a soft circle behind, props either side, a speech bubble of five words or fewer. */
export function Scene({ says, left, right, mood, reactTo }: { says: string; left: StickerName; right: StickerName; mood?: Mood; reactTo?: string | number }) {
  return (
    <div className="scene" aria-hidden>
      <span key={says} className="bubble">
        {says}
      </span>
      <Sticker name={left} size={68} className="prop left" />
      <Rodo size={136} mood={mood} reactTo={reactTo} />
      <Sticker name={right} size={76} className="prop right" />
    </div>
  );
}

/** A page of its own: Rodo on a field of colour, and the controls on a sheet below. */
export function Stage({ title, intro, scene, children }: { title: string; intro: string; scene: ReactNode; children: ReactNode }) {
  return (
    <main className="stage">
      <header>
        <h1>
          <Words>{title}</Words>
        </h1>
        <p>{intro}</p>
      </header>
      {scene}
      <div className="stage-sheet">{children}</div>
    </main>
  );
}

/** A title that arrives word by word. */
export const Words = ({ children }: { children: string }) =>
  children.split(' ').map((w, i) => (
    <span key={`${children}${i}`}>
      {i ? ' ' : ''}
      <span className="word" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
        {w}
      </span>
    </span>
  ));

/** A figure whose changed digits roll: up from below when it grows, down from above when it falls. */
export function Rolling({ children }: { children: string }) {
  const amount = (s: string) => Number(s.replace(/[^\d.-]/g, '')) || 0;
  const [shown, setShown] = useState({ text: children, grew: true });
  if (shown.text !== children) setShown({ text: children, grew: amount(children) > amount(shown.text) });
  const chars = [...children];
  return (
    <>
      <span className="hidden">{children}</span>
      <span aria-hidden className={shown.grew ? 'roll' : 'roll down'}>
        {chars.map((c, i) => {
          // Counted from the right, so the units keep their place when a digit is added in front.
          const place = chars.length - i;
          return (
            <span key={`${place}${c}`} style={{ animationDelay: `${Math.min(place, 5) * 25}ms` }}>
              {c}
            </span>
          );
        })}
      </span>
    </>
  );
}
