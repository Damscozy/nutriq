import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { api, hasSession, signOut, whenSignedOut } from './api';
import { BottomSheet } from './BottomSheet';
import { words } from './format';
import { LookContext, type Look } from './look';
import { Activity } from './pages/Activity';
import { Analytics } from './pages/Analytics';
import { Experiments } from './pages/Experiments';
import { Features } from './pages/Features';
import { Feedback } from './pages/Feedback';
import { Foods } from './pages/Foods';
import { Messages } from './pages/Messages';
import { Overview } from './pages/Overview';
import { People } from './pages/People';
import { Plans } from './pages/Plans';
import { Prices } from './pages/Prices';
import { Health } from './pages/Health';
import { Regions } from './pages/Regions';
import { Revenue } from './pages/Revenue';
import { Screens } from './pages/Screens';
import { ResetPassword, SignIn } from './pages/SignIn';
import { Rodo, Scene, Stage, Sticker } from './Rodo';
import type { Me, Role } from './types';
import { setDark, useDark } from './theme';
import { Badge, Switch } from './ui';

type Item = Look & { path: string; title: string; roles: Role[]; page: (me: Me, id?: string) => ReactNode };

const ADMIN: Role[] = ['admin'];
const NAV: { group: string; items: Item[] }[] = [
  {
    group: '',
    items: [
      { path: 'overview', title: 'Overview', field: 'yolk', sticker: 'house', roles: ADMIN, page: (me) => <Overview me={me} /> },
      { path: 'health', title: 'Live health', field: 'leaf', sticker: 'heart', roles: ADMIN, page: () => <Health /> },
    ],
  },
  {
    group: 'The app',
    items: [
      { path: 'features', title: 'App features', field: 'leaf', sticker: 'phone', roles: ADMIN, page: () => <Features /> },
      { path: 'experiments', title: 'Experiments', field: 'lilac', sticker: 'target', roles: ADMIN, page: () => <Experiments /> },
      { path: 'regions', title: 'Countries', field: 'sky', sticker: 'globe', roles: ADMIN, page: () => <Regions /> },
      { path: 'foods', title: 'Foods', field: 'peach', sticker: 'pot', roles: ['admin', 'nutrition_data_manager'], page: (_, id) => <Foods id={id} /> },
    ],
  },
  {
    group: 'Money',
    items: [
      { path: 'prices', title: 'Prices', field: 'yolk', sticker: 'wallet', roles: ADMIN, page: (me) => <Prices me={me} /> },
      { path: 'plans', title: 'Plans', field: 'leaf', sticker: 'calendar', roles: ADMIN, page: () => <Plans /> },
      { path: 'revenue', title: 'Revenue', field: 'sky', sticker: 'chart', roles: ADMIN, page: () => <Revenue /> },
    ],
  },
  {
    group: 'People',
    items: [
      { path: 'users', title: 'Users', field: 'peach', sticker: 'person', roles: ADMIN, page: (me, id) => <People me={me} id={id} /> },
      { path: 'messages', title: 'Messages', field: 'leaf', sticker: 'bell', roles: ADMIN, page: (me) => <Messages me={me} /> },
      { path: 'feedback', title: 'Feedback', field: 'lilac', sticker: 'chat', roles: ['admin', 'nutrition_data_manager'], page: (_, id) => <Feedback id={id} /> },
      { path: 'analytics', title: 'Analytics', field: 'sky', sticker: 'search', roles: ['admin', 'analyst'], page: () => <Analytics /> },
      { path: 'screens', title: 'Screens', field: 'peach', sticker: 'flame', roles: ['admin', 'analyst'], page: () => <Screens /> },
      { path: 'activity', title: 'Activity log', field: 'yolk', sticker: 'clock', roles: ADMIN, page: () => <Activity /> },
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
  const [notice, setNotice] = useState('');
  // The link in a reset email. The token leaves the address bar as soon as it is read.
  const linked = /^#\/reset-password\?token=([\w-]+)$/.exec(useHash())?.[1];
  const [reset, setReset] = useState(linked);
  if (linked && linked !== reset) setReset(linked);
  useEffect(() => {
    if (linked) history.replaceState(null, '', '#/');
  }, [linked]);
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
  if (reset) {
    const leave = (said: string) => {
      setNotice(said);
      setReset(undefined);
    };
    return <ResetPassword token={reset} onDone={() => leave('Your password is changed. Sign in with the new one.')} onLeave={() => leave('')} />;
  }
  return signedIn ? <Shell /> : <SignIn notice={notice} onDone={() => { setNotice(''); setSignedIn(true); }} />;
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
    const refused = 'status' in me.error && me.error.status === 403;
    return (
      <Stage
        title={refused ? 'This account cannot open the dashboard' : 'The dashboard could not open'}
        intro={refused ? 'An admin has to give it a staff role first.' : me.error.message}
        scene={<Scene says="Not yet" left="lock" right="alert" mood="calm" />}>
        <button className="button large" onClick={() => void me.refetch()}>
          Try again
        </button>
        <button className="button quiet large" onClick={() => void signOut()}>
          Sign out
        </button>
      </Stage>
    );
  }
  if (!me.data || !current) {
    return (
      <main className="opening" role="status">
        <Rodo size={120} />
        Opening the dashboard…
      </main>
    );
  }

  const pages = (
    <Nav groups={allowed} current={current} me={me.data} onPick={() => setMenu(false)} />
  );
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        Skip to the page
      </a>
      <aside>
        <div className="brand">
          <Rodo size={44} reactTo={current.path} />
          <span>NutriQ Admin</span>
          <button className="button quiet menu" aria-haspopup="dialog" onClick={() => setMenu(true)}>
            Menu
          </button>
        </div>
        {pages}
      </aside>
      <LookContext value={current}>
        <main id="main" tabIndex={-1} key={current.path}>
          {current.page(me.data, id)}
        </main>
        {menu ? (
          <BottomSheet title="Pages" mood="happy" onClose={() => setMenu(false)}>
            {pages}
          </BottomSheet>
        ) : null}
      </LookContext>
    </div>
  );
}

/** Every page this role may open. Beside the page on a wide screen, in a sheet on a phone. */
function Nav({ groups, current, me, onPick }: { groups: { group: string; items: Item[] }[]; current: Item; me: Me; onPick: () => void }) {
  const dark = useDark();
  return (
    <nav aria-label="Pages">
      {groups.map((g) => (
        <div key={g.group}>
          {g.group ? <h2>{g.group}</h2> : null}
          {g.items.map((i) => (
            <a key={i.path} href={`#/${i.path}`} className={i === current ? i.field : undefined} aria-current={i === current ? 'page' : undefined} onClick={onPick}>
              <Sticker name={i.sticker} size={28} />
              {i.title}
            </a>
          ))}
        </div>
      ))}
      <div className="dark-mode">
        <span aria-hidden="true">Dark mode</span>
        <Switch label="Dark mode" checked={dark} onChange={setDark} />
      </div>
      <div className="who">
        <span>{me.email}</span>
        <small>
          {words(me.role)} <Badge>{words(me.setup.environment)}</Badge>
        </small>
        <button className="link" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </nav>
  );
}
