jest.mock('../instance', () => ({
  api: {
    get: jest.fn().mockResolvedValue({}),
    post: jest.fn().mockResolvedValue({}),
    put: jest.fn().mockResolvedValue({}),
    patch: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
  },
}));

import { api } from '../instance';
import {
  accountApi,
  analyticsApi,
  assistantApi,
  authApi,
  dashboardApi,
  experimentsApi,
  feedbackApi,
  foodsApi,
  householdApi,
  hydrationApi,
  mealPlansApi,
  mealsApi,
  onboardingApi,
  profileApi,
  progressApi,
  recommendationsApi,
  regionsApi,
  remindersApi,
  scheduleApi,
  subscriptionApi,
} from '../endpoints';

const mockedApi = api as unknown as Record<'get' | 'post' | 'put' | 'patch' | 'delete', jest.Mock>;

describe('API endpoint wrappers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calls authApi and accountApi routes', async () => {
    await authApi.config();
    await authApi.register({ full_name: 'A', email: 'a@b.com', password: 'Password1', confirm_password: 'Password1', accept_terms: true });
    await authApi.login({ email: 'a@b.com', password: 'Password1' });
    await authApi.google({ id_token: 'tok' });
    await authApi.refresh('ref');
    await authApi.logout('ref');
    await authApi.logoutAll();
    await authApi.changePassword({ current_password: 'a', new_password: 'b', confirm_password: 'b' });
    await authApi.verifyEmail('123456');
    await authApi.resendVerification();
    await authApi.forgotPassword('a@b.com');
    await authApi.resetPassword({ token: 't', new_password: 'Password1', confirm_password: 'Password1' });

    await accountApi.me();
    await accountApi.deleteAccount({ confirm: 'DELETE' });
    await accountApi.pause();
    await accountApi.exportData();

    expect(mockedApi.get).toHaveBeenCalledWith('/auth/config', { auth: false });
    expect(mockedApi.get).toHaveBeenCalledWith('/me', undefined);
    expect(mockedApi.delete).toHaveBeenCalledWith('/me', { confirm: 'DELETE' });
  });

  it('calls onboardingApi, profileApi, and foodsApi routes', async () => {
    await onboardingApi.get();
    await onboardingApi.progress(2, { draft: true });
    await onboardingApi.saveStep(1, { full_name: 'Ada' } as never);
    await onboardingApi.complete();

    await profileApi.get();
    await profileApi.patch({ theme: 'dark' } as never);
    await profileApi.updateSection('goals', { goal: 'maintain' } as never);
    await profileApi.getPreferences();
    await profileApi.putPreferences({} as never);
    await profileApi.targets();

    await foodsApi.list({ has_nutrition: true, for_me: true, exclude_allergens: ['peanut'], ids: ['1', '2'] });
    await foodsApi.search({ q: 'rice', cursor: null });
    await foodsApi.recentSearches();
    await foodsApi.clearRecentSearches();
    await foodsApi.popular();
    await foodsApi.categories();
    await foodsApi.category('rice grains');
    await foodsApi.get('id 1');
    await foodsApi.servings('id 1');
    await foodsApi.eligibility('id 1');
    await foodsApi.calculate([]);
    await foodsApi.calculateRecipe({ items: [], servings: 2 } as never);
    await foodsApi.favourites({ limit: 10, cursor: null });
    await foodsApi.addFavourite('f1');
    await foodsApi.removeFavourite('f1');

    expect(mockedApi.get).toHaveBeenCalledWith('/foods', {
      query: { cursor: undefined, has_nutrition: 'true', for_me: 'true', exclude_allergens: 'peanut', ids: '1,2' },
    });
    expect(mockedApi.get).toHaveBeenCalledWith('/foods/categories/rice%20grains', undefined);
  });

  it('calls mealPlansApi, mealsApi, scheduleApi, and remindersApi routes', async () => {
    await mealPlansApi.list('active');
    await mealPlansApi.active();
    await mealPlansApi.get('p1');
    await mealPlansApi.generate({ period: 'weekly', start_date: '2026-12-28', use_ai: false } as never);
    await mealPlansApi.review('p1', 'm1', 'accept');
    await mealPlansApi.replaceMeal('p1', 'm1', { reason: 'dislike' });
    await mealPlansApi.validate('p1');
    await mealPlansApi.activate('p1');
    await mealPlansApi.revalidate('p1');
    await mealPlansApi.remove('p1');

    await mealsApi.range('2026-12-01', '2026-12-07');
    await mealsApi.get('m1');
    await mealsApi.patch('m1', { is_favourite: true });
    await mealsApi.complete('m1', { client_id: 'c1', occurred_at: '2026-12-28T10:00:00Z' });
    await mealsApi.skip('m1', { client_id: 'c2', occurred_at: '2026-12-28T10:00:00Z' });
    await mealsApi.reset('m1', { client_id: 'c3', occurred_at: '2026-12-28T10:00:00Z' });
    await mealsApi.substitutes('m1', 'i1');
    await mealsApi.substitute('m1', 'i1', 'f2');
    await mealsApi.favourites();

    await scheduleApi.get();
    await scheduleApi.put([]);

    await remindersApi.getSettings();
    await remindersApi.putSettings({} as never);
    await remindersApi.registerDevice({} as never);
    await remindersApi.unregisterDevice('tok/1');

    expect(mockedApi.delete).toHaveBeenCalledWith('/devices/tok%2F1');
  });

  it('calls hydration, progress, dashboard, assistant, subscription, regions, experiments, analytics, feedback, recommendations, and household routes', async () => {
    await hydrationApi.day('2026-12-28');
    await hydrationApi.addEntry({ client_id: 'c1', amount_ml: 250, logged_at: '2026-12-28T10:00:00Z' });
    await hydrationApi.deleteEntry('h1');
    await hydrationApi.history('2026-12-01', '2026-12-28');
    await hydrationApi.recommendation();
    await hydrationApi.setTarget(2500);

    await progressApi.addWeight({ client_id: 'c1', weight_kg: 70, recorded_at: '2026-12-28T10:00:00Z' });
    await progressApi.weights('2026-12-01', '2026-12-28');
    await progressApi.deleteWeight('w1');
    await progressApi.summary('week', '2026-12-28');
    await progressApi.insights('month');

    await dashboardApi.get('2026-12-28');

    await assistantApi.status();
    await assistantApi.suggestions();
    await assistantApi.conversations();
    await assistantApi.createConversation('Lunch');
    await assistantApi.createConversation();
    await assistantApi.deleteConversation('c1');
    await assistantApi.send('c1', { client_id: 'm1', content: 'Hi' });
    await assistantApi.messages('c1');

    await subscriptionApi.get();
    await subscriptionApi.status();
    await subscriptionApi.offerings();
    await subscriptionApi.entitlements();
    await subscriptionApi.history();
    await subscriptionApi.sync();
    await subscriptionApi.restore();

    await regionsApi.list();
    await experimentsApi.evaluate();
    await experimentsApi.exposure('exp 1');
    await experimentsApi.conversion('exp 1', { metric: 'signup' } as never);

    await analyticsApi.send([]);
    await analyticsApi.consent();
    await analyticsApi.setConsent(true);

    await feedbackApi.submit({ category: 'bug', message: 'hi' } as never);
    await feedbackApi.list();

    await recommendationsApi.foods('lunch');
    await recommendationsApi.feedback({} as never);
    await recommendationsApi.preferences();
    await recommendationsApi.setPreference({ dimension: 'cuisine', key: 'ng', status: 'liked' } as never);
    await recommendationsApi.reset();

    await householdApi.get();
    await householdApi.create('Home');
    await householdApi.join('CODE');
    await householdApi.rename('New Home');
    await householdApi.updateMe({ display_name: 'Ada' });
    await householdApi.leave();
    await householdApi.remove();
    await householdApi.invites();
    await householdApi.invite('adult');
    await householdApi.revokeInvite('inv1');
    await householdApi.setRole('u1', 'member');
    await householdApi.removeMember('u1');
    await householdApi.checkFood('f1');

    expect(mockedApi.post).toHaveBeenCalledWith('/assistant/conversations', { title: 'Lunch' });
    expect(mockedApi.post).toHaveBeenCalledWith('/assistant/conversations', {});
    expect(mockedApi.delete).toHaveBeenCalledWith('/recommendations/preferences', undefined, { query: { include_feedback: 'true' } });
  });
});
