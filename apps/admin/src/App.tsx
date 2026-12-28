import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { api, hasSession, signOut, whenSignedOut } from './api';
import { words } from './format';
import { Activity } from './pages/Activity';
import { Analytics } from './pages/Analytics';
import { Experiments } from './pages/Experiments';
import { Features } from './pages/Features';
import { Feedback } from './pages/Feedback';
import { Foods } from './pages/Foods';
import { Overview } from './pages/Overview';
import { People } from './pages/People';
import { Plans } from './pages/Plans';
import { Prices } from './pages/Prices';
import { Regions } from './pages/Regions';
import { Revenue } from './pages/Revenue';
import { SignIn } from './pages/SignIn';
import type { Me, Role } from './types';
import { Badge } from './ui';

type Item = { path: string; title: string; roles: Role[]; page: (me: Me, id?: string) => ReactNode };

const ADMIN: Role[] = ['admin'];
const NAV: { group: string; items: Item[] }[] = [
  {
    group: '',
    items: [{ path: 'overview', title: 'Overview', roles: ADMIN, page: (me) => <Overview me={me} /> }],
  },
  {
    group: 'The app',
    items: [
      { path: 'features', title: 'App features', roles: ADMIN, page: () => <Features /> },
      { path: 'experiments', title: 'Experiments', roles: ADMIN, page: () => <Experiments /> },
      { path: 'regions', title: 'Countries', roles: ADMIN, page: () => <Regions /> },
      { path: 'foods', title: 'Foods', roles: ['admin', 'nutrition_data_manager'], page: (_, id) => <Foods id={id} /> },
    ],
  },
  {
    group: 'Money',
    items: [
      { path: 'prices', title: 'Prices', roles: ADMIN, page: (me) => <Prices me={me} /> },
      { path: 'plans', title: 'Plans', roles: ADMIN, page: () => <Plans /> },
      { path: 'revenue', title: 'Revenue', roles: ADMIN, page: () => <Revenue /> },
    ],
  },
  {
    group: 'People',
    items: [
      { path: 'users', title: 'Users', roles: ADMIN, page: (me, id) => <People me={me} id={id} /> },
      { path: 'feedback', title: 'Feedback', roles: ['admin', 'nutrition_data_manager'], page: (_, id) => <Feedback id={id} /> },
      { path: 'analytics', title: 'Analytics', roles: ['admin', 'analyst'], page: () => <Analytics /> },
      { path: 'activity', title: 'Activity log', roles: ADMIN, page: () => <Activity /> },
    ],
  },
];

const IDLE_MS = 30 * 60_000;

const useHash = () =>
  useSyncExternalStore(
    (fn) => {
      addEventListener('hashchange', fn);
      return () => removeEventListener('hashchange', fn);
    },
    () => location.hash,
  );

/** Signs out after half an hour without a click or a key, for a computer that was left open. */
function useIdleSignOut(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const t = setInterval(() => {
      if (Date.now() - last > IDLE_MS) void signOut();
    }, 30_000);
    addEventListener('pointerdown', touch);
    addEventListener('keydown', touch);
    return () => {
      clearInterval(t);
      removeEventListener('pointerdown', touch);
      removeEventListener('keydown', touch);
    };
  }, [active]);
}

export function App() {
  const [signedIn, setSignedIn] = useState(hasSession);
  const qc = useQueryClient();
  useEffect(
    () =>
      whenSignedOut(() => {
        setSignedIn(false);
        qc.clear(); // the next person at this computer sees nothing of the last one
      }),
    [qc],
  );
  useIdleSignOut(signedIn);
  return signedIn ? <Shell /> : <SignIn onDone={() => setSignedIn(true)} />;
}

function Shell() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/admin/me') });
  const hash = useHash();
  const [menu, setMenu] = useState(false);
  const [path, id] = hash.replace(/^#\/?/, '').split('/');
  const role = me.data?.role;
  const allowed = NAV.map((g) => ({ ...g, items: g.items.filter((i) => role && i.roles.includes(role)) })).filter((g) => g.items.length);
  const items = allowed.flatMap((g) => g.items);
  const current = items.find((i) => i.path === path) ?? items[0];
  useEffect(() => {
    if (current) document.title = `${current.title} · NutriQ Admin`;
  }, [current]);

  if (me.error && !me.data) {
    return (
      <main className="gate">
        <h1>{'status' in me.error && me.error.status === 403 ? 'This account cannot open the dashboard' : 'The dashboard could not open'}</h1>
        <p>{'status' in me.error && me.error.status === 403 ? 'An admin has to give it a staff role first.' : me.error.message}</p>
        <div className="row">
          <button className="button" onClick={() => void me.refetch()}>
            Try again
          </button>
          <button className="button quiet" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </main>
    );
  }
  if (!me.data || !current) return <main className="gate" role="status">Opening the dashboard…</main>;

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        Skip to the page
      </a>
      <aside>
        <div className="brand">
          <img src="/email/rodo.png" alt="" width={36} height={36} />
          <span>NutriQ Admin</span>
          <button className="button quiet menu" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>
            Menu
          </button>
        </div>
        <nav id="nav" className={menu ? 'open' : undefined} aria-label="Pages">
          {allowed.map((g) => (
            <div key={g.group}>
              {g.group ? <h2>{g.group}</h2> : null}
              {g.items.map((i) => (
                <a key={i.path} href={`#/${i.path}`} aria-current={i === current ? 'page' : undefined} onClick={() => setMenu(false)}>
                  {i.title}
                </a>
              ))}
            </div>
          ))}
          <div className="who">
            <span>{me.data.email}</span>
            <small>
              {words(me.data.role)} <Badge>{words(me.data.setup.environment)}</Badge>
            </small>
            <button className="link" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </nav>
      </aside>
      <main id="main" tabIndex={-1} key={current.path}>
        {current.page(me.data, id)}
      </main>
    </div>
  );
}
