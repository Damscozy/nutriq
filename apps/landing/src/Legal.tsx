import type { ReactNode } from 'react';

import { Rodo } from './art';
import { site as live, type Site } from './site';

/** The date both pages show. Keep TERMS_VERSION and PRIVACY_VERSION on the server the same: sign-up records them. */
export const LEGAL_VERSION = '2026-12-28';

interface Doc {
  title: string;
  lead: string;
  field: string;
  short: string[];
  parts: { id: string; title: string; body: ReactNode }[];
}

const List = ({ of }: { of: ReactNode[] }) => (
  <ul>
    {of.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

const Pairs = ({ of }: { of: [string, ReactNode][] }) => (
  <dl>
    {of.map(([name, text]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);

const Contact = ({ site }: { site: Site }) => (
  <p>
    In the app, open Profile, then Help and feedback.
    {site.contactEmail && (
      <>
        {' '}
        Or email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
      </>
    )}{' '}
    {site.company && `NutriQ is run by ${site.company}.`}
  </p>
);

const privacy = (site: Site): Doc => ({
  title: 'Privacy Policy',
  lead: `What NutriQ${site.company && `, run by ${site.company},`} knows about you, why it needs it, who else handles it and how to take it back.`,
  field: 'lilac',
  short: [
    'We use your details to plan your meals. We don’t sell them, and the app has no ads.',
    'Your weight, allergies and meals are never part of our usage statistics.',
    'You can download everything or delete your account in the app at any time.',
  ],
  parts: [
    {
      id: 'collect',
      title: 'What we collect',
      body: (
        <>
          <p>Almost all of it is what you type in. You can leave optional questions blank.</p>
          <Pairs
            of={[
              ['Your account', 'Name, email address and a scrambled (hashed) password we can’t read. If you sign in with Google, your Google account ID instead of a password.'],
              ['Your body and goals', 'Date of birth, sex, height, weight, target weight, goals and activity level.'],
              ['Your food', 'Diet, allergies and intolerances, foods you like or avoid, food searches, meal plans, and the meals and water you log.'],
              ['Your routine', 'Meal, wake and sleep times, work routine, food budget, country, region, currency, language and time zone.'],
              ['What you write to us', 'Assistant chats, feedback and ratings, with your app version and phone type.'],
              ['Your subscription', 'Which plan you have, when it renews and the store’s transaction numbers. We never see your card details.'],
              ['What news you want', 'Whether you said yes to news notifications or newsletters.'],
              ['Your device', 'Its name when you sign in, its notification address and time zone, and your IP address. We use the IP address to block abuse and show it in the email that tells you about a new sign-in.'],
              ['How you use the app', 'Which screens and features you use, with your country and plan, under a random ID. Never your health or food data.'],
            ]}
          />
          <p>Your allergies, diet, weight and similar details are health data, so we take extra care with them.</p>
        </>
      ),
    },
    {
      id: 'use',
      title: 'Why we use it',
      body: (
        <>
          <Pairs
            of={[
              ['To give you the service', 'Setting targets, planning meals, keeping your log, running your subscription and sending account emails. We need this to keep our agreement with you.'],
              ['To use your health data', 'Fitting plans to your body, diet and allergies. We do this because you agree to it. You can withdraw by removing those details or deleting your account.'],
              ['To keep NutriQ safe', 'Limiting repeated sign-in attempts and warning you about new sign-ins. We have a legitimate interest in protecting accounts.'],
              ['To send you news', 'Food ideas, news and offers by notification or email, only if you say yes. You can stop at any time under Profile, or with the link in every newsletter.'],
              ['To make it better', 'Counting which features are used and reading your feedback. We have a legitimate interest in improving the app, and you can switch usage data off.'],
            ]}
          />
          <p>
            Meal plans, calorie targets and food suggestions are worked out automatically from your answers. They are suggestions: you
            accept, change or ignore them.
          </p>
        </>
      ),
    },
    {
      id: 'share',
      title: 'Who else handles it',
      body: (
        <>
          <p>We don’t sell or rent your data. These companies handle parts of it so NutriQ can work:</p>
          <Pairs
            of={[
              ['Cloudflare', 'Runs our servers and this website. Everything you send passes through it.'],
              ['Neon', 'Stores our database, in Germany.'],
              ['Ensend', 'Delivers our emails, newsletters included. Gets your name, your address and the email.'],
              ['Apple, Google and RevenueCat', 'Take payment and tell us which plan you have. RevenueCat gets your NutriQ ID, not your name or meals.'],
              ['OpenAI', 'Writes the assistant’s replies, AI meal plans and AI progress notes, when you use them. It gets your messages, first name, age and the details needed to answer, which can include weight, allergies, plans and progress. It does not get your email or date of birth.'],
              ['Google', 'Confirms who you are, if you choose to sign in with Google.'],
              ['Expo, Google Firebase and Apple', 'Deliver app updates and notifications. They get basic device details, your notification address and the text of the notification.'],
            ]}
          />
          <p>
            Some of them work outside Nigeria, including in the European Union and the United States, so your data is handled there too.
            That is needed to give you the service you signed up for.
          </p>
          <p>
            If you join a household, its members see your name and role. They see your allergies and diet only if you turn that on, and
            never your weight, goals or meals.
          </p>
          <p>Our own team can see account details when needed to run NutriQ or help you. We also share data when the law requires it.</p>
        </>
      ),
    },
    {
      id: 'keep',
      title: 'How long we keep it',
      body: (
        <List
          of={[
            'Your account, plans and logs: until you delete them or your account. Pausing your account deletes nothing.',
            'Usage data: up to 13 months, or until you turn it off.',
            'Sign-in sessions: removed about a week after they expire. Email codes and reset links: about a day.',
            'Records of store purchases: these can stay after you delete your account. They carry an ID and transaction numbers, not your name or email.',
            'Backups can hold deleted data for a limited time before they are overwritten.',
          ]}
        />
      ),
    },
    {
      id: 'delete',
      title: 'Delete your account',
      body: (
        <>
          <ol>
            <li>Cancel any paid plan in the App Store or Google Play first. Deleting your account does not cancel it.</li>
            <li>In the app, open Profile and tap Delete account.</li>
            <li>Confirm. Your profile, plans, logs, chats and usage data are deleted straight away and can’t be brought back.</li>
          </ol>
          <p>
            No longer have the app? <a href="/delete-account">Delete your account on this website</a>.
          </p>
        </>
      ),
    },
    {
      id: 'choices',
      title: 'Your rights and choices',
      body: (
        <>
          <List
            of={[
              <>
                <b>See it and take it with you.</b> Profile, then Download my data.
              </>,
              <>
                <b>Correct it.</b> Change any answer in Profile.
              </>,
              <>
                <b>Stop usage data.</b> Profile, then switch off Share usage data. What was collected is deleted.
              </>,
              <>
                <b>Object, limit or withdraw consent.</b> Contact us. Withdrawing doesn’t undo what was already done.
              </>,
              <>
                <b>Notifications.</b> Switch them off in the app or in your phone’s settings.
              </>,
            ]}
          />
          <p>
            You can also complain to the regulator where you live. In Nigeria that is the{' '}
            <a href="https://ndpc.gov.ng">Nigeria Data Protection Commission</a>.
          </p>
        </>
      ),
    },
    {
      id: 'safe',
      title: 'Keeping it safe',
      body: (
        <p>
          Data travels over encrypted connections, passwords are hashed, and your phone keeps your sign-in in its secure storage. Face or
          fingerprint unlock is checked by your phone; we never receive it. No system is perfect. If a breach puts you at risk, we will
          tell you and the regulator as the law requires.
        </p>
      ),
    },
    {
      id: 'children',
      title: 'Children',
      body: <p>NutriQ is not for anyone under 13. If you are under 18, a parent or guardian must agree to you using it. If a child has signed up without that, tell us and we will delete the account.</p>,
    },
    { id: 'website', title: 'This website', body: <p>These public pages set no cookies and load nothing from advertisers or trackers.</p> },
    {
      id: 'changes',
      title: 'Changes to this policy',
      body: <p>The date at the top shows the latest version. If a change affects how we use your data, we will tell you in the app or by email before it starts.</p>,
    },
    { id: 'contact', title: 'Contact us', body: <Contact site={site} /> },
  ],
});

const terms = (site: Site): Doc => ({
  title: 'Terms of Service',
  lead: `The agreement between you and ${site.company || 'NutriQ'} when you use the NutriQ app.`,
  field: 'sky',
  short: [
    'NutriQ gives food guidance, not medical advice.',
    'Always check ingredients yourself if you have an allergy.',
    'Paid plans renew until you cancel them in your app store.',
  ],
  parts: [
    {
      id: 'agree',
      title: 'Agreeing to these terms',
      body: (
        <p>
          By creating an account you agree to these terms and confirm you have read our <a href="/privacy">Privacy Policy</a>. If you don’t
          agree, please don’t use NutriQ.
        </p>
      ),
    },
    {
      id: 'who',
      title: 'Who can use NutriQ',
      body: <p>You must be at least 13. If you are under 18, a parent or guardian must agree to these terms for you and to any purchase you make.</p>,
    },
    {
      id: 'health',
      title: 'Not medical advice',
      body: (
        <>
          <p>
            NutriQ is not a medical device. It does not diagnose, treat, cure or prevent any condition, and it does not replace a doctor or
            registered dietitian.
          </p>
          <p>
            Speak to one before changing how you eat if you are pregnant or breastfeeding, have a health condition, take medicine that food
            can affect, or have or have had an eating disorder. If you feel unwell, get medical help.
          </p>
        </>
      ),
    },
    {
      id: 'allergies',
      title: 'Allergies',
      body: (
        <p>
          NutriQ leaves out foods that list your allergens and asks you to check when it isn’t sure. It can’t know what went into your pot, a
          restaurant’s kitchen or a packet. <b>Always read labels and ask what is in your food.</b> Don’t rely on NutriQ alone to avoid an
          allergic reaction.
        </p>
      ),
    },
    {
      id: 'numbers',
      title: 'Numbers and AI answers',
      body: (
        <p>
          Calories, nutrients, prices and targets are estimates. Recipes, portions and markets vary. Answers from the assistant and AI-built
          plans are written by a computer and can be wrong, so check anything that matters to your health.
        </p>
      ),
    },
    {
      id: 'account',
      title: 'Your account',
      body: <p>Give accurate details, keep your password to yourself and tell us if you think someone else has used your account. Wrong answers about allergies or your body give you wrong plans.</p>,
    },
    {
      id: 'paid',
      title: 'Paid plans',
      body: (
        <>
          <p>Free costs nothing. Plus and Premium are subscriptions bought through the App Store or Google Play.</p>
          <List
            of={[
              <>
                <b>Price.</b> The store shows the full price and billing period before you pay, and charges your store account.
              </>,
              <>
                <b>Free trial.</b> New subscribers get 3 days free, once per person. Unless you cancel at least 24 hours before it ends, the plan starts and you
                are charged.
              </>,
              <>
                <b>Renewal.</b> Your plan renews at the end of each period unless you cancel at least 24 hours before then.
              </>,
              <>
                <b>Cancelling.</b> Cancel in your App Store or Google Play subscription settings. You keep the plan until the period you
                paid for ends. Deleting the app or your account does not cancel it.
              </>,
              <>
                <b>Refunds.</b> Apple and Google handle refunds under their own rules. Any refund rights the law gives you still apply.
              </>,
              <>
                <b>Price changes.</b> The store tells you before a new price applies to you, and asks you to agree where it must.
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: 'households',
      title: 'Households',
      body: <p>Invite only people you know. Anyone you invite can see the names in your household. Share your own allergies or diet only if you are happy for every member to see them.</p>,
    },
    {
      id: 'rules',
      title: 'Fair use',
      body: (
        <>
          <p>Please don’t:</p>
          <List
            of={[
              'break the law or harm anyone with NutriQ',
              'try to get into other people’s accounts or our systems',
              'copy our food data in bulk, or overload the service',
              'send abusive content through the assistant, feedback or households',
            ]}
          />
        </>
      ),
    },
    {
      id: 'content',
      title: 'What belongs to whom',
      body: <p>What you enter stays yours. You let us store and use it to run NutriQ for you, as the Privacy Policy explains. The app, its artwork and its name are ours. If you send an idea or a food correction, we may use it without payment.</p>,
    },
    {
      id: 'ending',
      title: 'Stopping',
      body: (
        <p>
          You can stop at any time and <a href="/delete-account">delete your account</a>. We may suspend an account that breaks these terms or
          puts others at risk, and will tell you why unless the law stops us. If we ever close NutriQ, we will give you notice and time to
          download your data.
        </p>
      ),
    },
    {
      id: 'liability',
      title: 'Our responsibility',
      body: (
        <>
          <p>
            We work to keep NutriQ accurate and available, but we can’t promise it will always be either. As far as the law allows, we are not
            responsible for losses we could not reasonably have foreseen, or that come from relying on estimates without checking them.
          </p>
          <p>Nothing here limits responsibility that the law doesn’t let us limit, or takes away your rights as a consumer.</p>
        </>
      ),
    },
    {
      id: 'law',
      title: 'Law and changes',
      body: (
        <>
          <p>
            These terms follow the laws of the Federal Republic of Nigeria. If you live elsewhere, you keep the consumer protections of your
            own country. Please contact us first, so we can try to put things right.
          </p>
          <p>We may update these terms. The date at the top shows the latest version, and we will tell you before an important change starts.</p>
        </>
      ),
    },
    { id: 'contact', title: 'Contact us', body: <Contact site={site} /> },
  ],
});

/** The strip at the bottom of every page. */
export const Base = () => (
  <div className="base">
    <div className="wrap">
      <span>© 2026 NutriQ</span>
      <a href="/terms">Terms</a>
      <a href="/privacy">Privacy</a>
    </div>
  </div>
);

/** A coloured field with the title, above the white page. */
const Head = ({ title, field, children }: { title: string; field: string; children: ReactNode }) => (
  <div className={`hero small ${field}`}>
    <header className="wrap top">
      <a className="brand" href="/">
        <Rodo id="r1" />
        NutriQ
      </a>
    </header>
    <div className="wrap head">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      <Rodo id="r2" />
    </div>
  </div>
);

export function Legal({ doc, site = live }: { doc: 'privacy' | 'terms'; site?: Site }) {
  const { title, lead, field, short, parts } = (doc === 'privacy' ? privacy : terms)(site);
  const date = new Date(LEGAL_VERSION).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <>
      <Head title={title} field={field}>
        <p>{lead}</p>
        <p className="date">
          Last updated <time dateTime={LEGAL_VERSION}>{date}</time>
        </p>
      </Head>
      <main className="wrap legal">
        <nav aria-label="On this page">
          {parts.map((p) => (
            <a key={p.id} href={`#${p.id}`}>
              {p.title}
            </a>
          ))}
        </nav>
        <div>
          <div className="short">
            <h2>In short</h2>
            <List of={short} />
          </div>
          {parts.map((p) => (
            <section key={p.id} id={p.id}>
              <h2>{p.title}</h2>
              {p.body}
            </section>
          ))}
        </div>
      </main>
      <Base />
    </>
  );
}

/** Google Play requires a way to delete an account without the app. src/delete.ts runs the form. */
export const DeleteAccount = ({ site = live }: { site?: Site }) => (
  <>
    <Head title="Delete your account" field="peach">
      <p>This removes your NutriQ profile, meal plans, logs and chats for good.</p>
    </Head>
    <main className="wrap leave">
      <div>
        <h2>Before you go</h2>
        <List
          of={[
            'Cancel any paid plan in the App Store or Google Play first. Deleting your account does not cancel it.',
            'To keep a copy, open Profile in the app and tap Download my data.',
            'Store purchase records can stay, without your name or email.',
          ]}
        />
        <p>
          <a href="/privacy#keep">What we keep and for how long</a>
        </p>
        {site.contactEmail && (
          <p>
            Can’t sign in? Email <a href={`mailto:${site.contactEmail}?subject=Delete%20my%20NutriQ%20account`}>{site.contactEmail}</a> from
            the address you signed up with.
          </p>
        )}
      </div>
      <form method="post">
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <label className="sure">
          <input name="sure" type="checkbox" required />I understand this can’t be undone.
        </label>
        <p role="alert" />
        <button>Delete my account</button>
      </form>
      <div className="short" id="gone" tabIndex={-1} hidden>
        <h2>Your account is deleted</h2>
        <p>We have sent an email to confirm it. Thank you for eating with us.</p>
      </div>
    </main>
    <Base />
  </>
);
