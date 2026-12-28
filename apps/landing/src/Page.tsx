import { APPLE, PLAY, Rodo, Sticker } from './art';
import { FOODS, START, total } from './foods';
import { site as live, type Site } from './site';

const NAV = [
  ['#demo', 'Demo'],
  ['#plate', 'Build a plate'],
  ['#features', 'What it does'],
  ['#plans', 'Prices'],
  ['#questions', 'Questions'],
] as const;

/** Where each part of src/img/demo.mp4 starts, in seconds. */
const DEMO = [
  [0, 'See what’s left today', 'Calories, protein, carbs and fat.'],
  [1.8, 'Tick off lunch', 'One tap, and the numbers move.'],
  [4.4, 'Log some water', 'The card fills as you drink.'],
  [7.7, 'Look ahead', 'Every day of the week is planned.'],
  [11.3, 'Open a meal', 'Grams, cost and why it was picked.'],
] as const;

const PLANS = [
  { name: 'Free', price: '₦0', per: 'for as long as you like', more: 'No card needed.', field: 'plain', has: ['Daily and weekly meal plans', 'Food search and allergy checks', 'Meal, water and weight tracking', '5 assistant messages a day'] },
  { name: 'Plus', price: '₦2,000', per: 'a month', more: 'Or ₦1,000 for 7 days, ₦5,000 for 3 months.', field: 'leaf', has: ['Everything in Free', 'Month-long and AI-built plans', 'AI notes on your progress', '30 assistant messages a day'] },
  { name: 'Premium', price: '₦3,000', per: 'a month', more: 'Or ₦7,500 for 3 months.', field: 'yolk', has: ['Everything in Plus', 'Monthly progress reports', '100 assistant messages a day'] },
];

const QUESTIONS = [
  ['Where do the calorie numbers come from?', 'Plain foods use USDA FoodData Central. Nigerian dishes such as efo riro and moi moi are our own estimates from typical home recipes, and the app labels them “Estimate”.'],
  ['Can I rely on it for a serious allergy?', 'NutriQ hides foods that list your allergens and asks you to check when it can’t be sure. Recipes vary, so always check the ingredients yourself.'],
  ['Do I have to follow the plan exactly?', 'No. You accept or change each meal before the plan starts. After that you can swap a food, skip a meal or make a new plan.'],
  ['What happens after the free trial?', 'Plus and Premium start with 3 free days, once per person. The plan then renews through your app store until you cancel it there. Free keeps working either way.'],
  ['Is this medical advice?', 'No. Targets are general estimates. If you are pregnant, breastfeeding, managing a condition or have a history of disordered eating, speak to a doctor or registered dietitian first.'],
] as const;

function Store({ name, action, soon, icon, href }: { name: string; action: string; soon: string; icon: string; href: string }) {
  const inside = (
    <>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} fill="currentColor" />
      </svg>
      <span>
        <small>{href ? action : soon}</small> {name}
      </span>
    </>
  );
  return href ? (
    <a className="store" href={href}>
      {inside}
    </a>
  ) : (
    <span className="store soon">{inside}</span>
  );
}

const Stores = ({ site }: { site: Site }) => (
  <div className="stores">
    <Store name="App Store" action="Download on the" soon="Coming soon to the" icon={APPLE} href={site.appStoreUrl} />
    <Store name="Google Play" action="Get it on" soon="Coming soon to" icon={PLAY} href={site.playStoreUrl} />
  </div>
);

const Phone = ({ shot, alt, className = '', eager }: { shot: string; alt: string; className?: string; eager?: boolean }) => (
  <div className={`phone ${className}`}>
    <img src={`/src/img/${shot}.webp`} width={780} height={1688} alt={alt} loading={eager ? undefined : 'lazy'} />
  </div>
);

export function Page({ site = live }: { site?: Site }) {
  const start = total(START);
  return (
    <>
      <div className="hero">
        <header className="wrap top">
          <a className="brand" href="#top" id="top">
            <Rodo id="r1" />
            NutriQ
          </a>
          <nav aria-label="Page">
            {NAV.map(([href, label]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        </header>
        <div className="wrap stage">
          <div className="pitch">
            <h1>
              {'A meal plan that starts with jollof.'.split(' ').map((w, i) => (
                <span key={i}>
                  {i ? ' ' : ''}
                  <span className="word">{w}</span>
                </span>
              ))}
            </h1>
            <p>NutriQ plans your week around the food you already eat, the money you want to spend and anything you can’t have.</p>
            <Stores site={site} />
          </div>
          <div className="show">
            <Sticker name="plantain" className="s1" />
            <Sticker name="fish" className="s2" />
            <Sticker name="egg" className="s3" />
            <Phone shot="home" eager alt="NutriQ’s home screen: 1,565 calories left today, and dinner is jollof rice with akara and moi moi at 7:30 PM for about ₦1,418." />
            <Rodo id="r2" className="lead" />
            <Sticker name="rice" className="s4" />
          </div>
        </div>
      </div>

      <main>
        <section className="wrap" id="demo">
          <div className="demo">
            <div className="phone">
              <video src="/src/img/demo.mp4" poster="/src/img/demo.webp" width={720} height={1558} muted loop playsInline controls preload="none" aria-label="Screen recording of NutriQ: marking lunch as eaten, logging water, then opening tomorrow’s lunch in the plan. No sound." />
            </div>
            <div>
              <h2>Watch lunch get logged</h2>
              <ol className="parts">
                {DEMO.map(([at, title, text]) => (
                  <li key={at}>
                    <button type="button" data-at={at}>
                      <b>{title}</b>
                      <span>{text}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <button type="button" className="play" hidden>
                Play the demo
              </button>
            </div>
          </div>
        </section>

        <section className="wrap" id="plate">
          <h2>Build a plate</h2>
          <p className="intro">Tap what you’d eat. These are the servings, calories and usual prices the app plans with.</p>
          <div className="builder">
            <div className="foods">
              {FOODS.map((f) => (
                <button key={f.id} type="button" className="food" data-food={f.id} data-peanut={f.peanut} aria-pressed={START.includes(f.id)}>
                  <Sticker name={f.sticker} />
                  <span>
                    <b>{f.name}</b>
                    <small data-was={f.serving}>{f.serving}</small>
                  </span>
                </button>
              ))}
              <label className="allergy">
                <input type="checkbox" id="peanut" />
                <span className="switch" />
                <span>I’m allergic to peanuts</span>
              </label>
            </div>
            <div className="tally">
              <div className="plate" aria-hidden="true">
                {FOODS.map((f) => (
                  <span key={f.id} data-on={f.id} hidden={!START.includes(f.id)}>
                    <Sticker name={f.sticker} />
                  </span>
                ))}
              </div>
              <div className="sums" role="status">
                <p className="big">
                  <strong data-sum="kcal">{start.kcal}</strong> kcal
                </p>
                <p>
                  <b data-sum="protein">{start.protein}</b> protein
                </p>
                <p>
                  about <b data-sum="naira">{start.naira}</b>
                </p>
                <p id="note" />
              </div>
              <Rodo id="r3" />
            </div>
          </div>
        </section>

        <section className="wrap" id="features">
          <h2>Then let it plan the week</h2>
          <div className="panels">
            <article className="leaf wide">
              <div>
                <h3>Nothing goes live until you say yes</h3>
                <p>Answer a few questions about your goal, routine, budget and allergies. NutriQ drafts the week, and you accept or change each meal.</p>
                <p>Every meal shows its foods in grams, its calories and roughly what it costs.</p>
              </div>
              <Phone shot="plan" alt="My meals: a weekly plan with plantain and akara for breakfast, and amala with efo riro and catfish for lunch." />
              <Phone shot="meal" className="second" alt="Dinner in detail: 165 g jollof rice, 115 g akara and 85 g moi moi, 714 calories, about ₦1,418." />
            </article>
            <article className="peach">
              <div>
                <h3>A nudge before each meal</h3>
                <p>Reminders for meals and water, at the times you eat. Quiet hours stay quiet, and your phone can read them out.</p>
              </div>
              <Phone shot="reminders" alt="Reminder settings: a reminder 10 minutes before each meal." />
            </article>
            <article className="sky">
              <div>
                <h3>Progress without the telling-off</h3>
                <p>Meals, water and weight on one page. No red numbers for eating more and no praise for eating less.</p>
              </div>
              <Phone shot="progress" alt="Progress: average water 1.9 litres, with a bar for each day of the week." />
            </article>
            <article className="lilac">
              <div>
                <h3>Stuck? Ask</h3>
                <p>The assistant knows your profile and only suggests foods that fit it. It can draft a plan, but only you can start one.</p>
              </div>
              <ul className="asks">
                <li>What should I eat for dinner tonight?</li>
                <li>Give me ideas for a balanced lunch</li>
                <li>How much water should I drink each day?</li>
              </ul>
            </article>
            <article className="card">
              <div>
                <h3>Cooking for the house?</h3>
                <p>Link accounts and see which foods suit everyone. Each person keeps their own plan and chooses what to share.</p>
              </div>
              <div className="house">
                <Sticker name="person" />
                <Sticker name="house" />
                <Sticker name="person" />
              </div>
            </article>
          </div>
        </section>

        <section className="wrap" id="plans">
          <h2>Start free, stay free if you like</h2>
          <p className="intro">Plus and Premium begin with a 3-day free trial.</p>
          <div className="plans">
            {PLANS.map((p) => (
              <article key={p.name} className={p.field}>
                <h3>{p.name}</h3>
                <p className="price">
                  <strong>{p.price}</strong> {p.per}
                </p>
                <p>{p.more}</p>
                <ul>
                  {p.has.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <p className="fine">Prices for Nigeria. Your app store shows the exact price in your country before you pay.</p>
        </section>

        <section className="wrap" id="questions">
          <h2>Good questions</h2>
          <div className="questions">
            {QUESTIONS.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap end">
          <div>
            <h2>What’s for dinner?</h2>
            <p>Get NutriQ and have the whole week answered.</p>
            <Stores site={site} />
          </div>
          <Rodo id="r4" className="lead" />
        </div>
        <div className="base">
          <div className="wrap">
            <span>© 2026 NutriQ</span>
            {site.termsUrl && <a href={site.termsUrl}>Terms</a>}
            {site.privacyUrl && <a href={site.privacyUrl}>Privacy</a>}
          </div>
        </div>
      </footer>
    </>
  );
}
