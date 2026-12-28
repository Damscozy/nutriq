import { useContext, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

import { LookContext } from './look';
import { Rodo, Sticker, type Mood } from './Rodo';

const LEAVE_MS = 200;

/**
 * The dashboard's bottom sheet. Every dialog, form and menu uses it. It closes by its Close button, Escape, a click
 * outside or a pull down on its top. Once something was typed, a click outside or a pull no longer closes it.
 */
export function BottomSheet({ title, onClose, children, wide, mood }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Rodo stands on the sheet's edge, for a question. Otherwise the page's own picture does. */
  mood?: Mood;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { sticker } = useContext(LookContext);
  const typed = useRef(false);
  const pull = useRef<{ from: number; at: number } | null>(null);
  const [y, setY] = useState(0);
  const [pulling, setPulling] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Runs before the sheet leaves the page: closing it is what gives the focus back to the button that opened it.
  useLayoutEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => {
      clearTimeout(timer.current);
      el?.close();
    };
  }, []);

  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    timer.current = setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LEAVE_MS);
  };
  const drag = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as Element).closest('button')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pull.current = { from: e.clientY, at: e.timeStamp };
      setPulling(true);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!pull.current) return;
      const d = Math.max(0, e.clientY - pull.current.from);
      setY(typed.current ? d / 5 : d); // a form with typed text gives a little, then springs back
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      if (!pull.current) return;
      const d = e.clientY - pull.current.from;
      const flick = d > 30 && d / (e.timeStamp - pull.current.at) > 0.9;
      pull.current = null;
      setPulling(false);
      if (!typed.current && (d > 90 || flick)) leave();
      else setY(0);
    },
    onPointerCancel: () => {
      pull.current = null;
      setPulling(false);
      setY(0);
    },
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={`bottom-sheet${wide ? ' wide' : ''}${leaving ? ' leaving' : ''}`}
      onInput={() => {
        typed.current = true;
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // a file picker inside was closed
        e.preventDefault();
        leave();
      }}
      onPointerDown={(e) => {
        // Only the empty space around the sheet is the dialog itself. Pressing there, not releasing there, closes it, so
        // selecting text and letting go outside does nothing.
        if (e.target === e.currentTarget && !typed.current) leave();
      }}>
      <div className={pulling ? 'bottom-sheet-body pulling' : 'bottom-sheet-body'} style={y ? { transform: `translateY(${y}px)` } : undefined}>
        <div className="stands">{mood ? <Rodo size={104} mood={mood} /> : <Sticker name={sticker} size={88} className="pop" />}</div>
        <div className="bottom-sheet-paper">
          <header {...drag}>
            <span className="grabber" />
            <h2 id={id}>{title}</h2>
            <button type="button" className="button quiet small" onClick={leave}>
              Close
            </button>
          </header>
          <div className="bottom-sheet-content">{children}</div>
        </div>
      </div>
    </dialog>
  );
}
