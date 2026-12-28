import { words } from './format';

/** What the app calls its screens (apps/mobile/src/services/analytics/screens.ts), in the words people see. */
const SCREENS: Record<string, string> = {
  assistant: 'Assistant',
  'assistant.id': 'Assistant chat',
  feedback: 'Send feedback',
  'feedback.food.id': 'Report a food',
  foods: 'Foods',
  'foods.category.slug': 'Food category',
  'foods.favourites': 'Favourite foods',
  'foods.id': 'One food',
  'foods.search': 'Food search',
  home: 'Home',
  household: 'Household',
  'household.food.id': 'Food for the household',
  hydration: 'Water',
  'meal.id': 'One meal',
  onboarding: 'Onboarding',
  plan: 'Meal plan',
  'plan.generate': 'Make a plan',
  'plan.id': 'One plan',
  profile: 'Profile',
  'profile.section': 'Edit profile',
  progress: 'Progress',
  recommendations: 'For you',
  'recommendations.preferences': 'For you: choices',
  'secure-account': 'Secure my account',
  'settings.app-icon': 'App icon',
  'settings.change-password': 'Change password',
  'settings.region': 'Country and units',
  'settings.reminders': 'Reminders',
  'subscriptions.manage': 'Manage subscription',
  'subscriptions.paywall': 'Paywall',
  'subscriptions.success': 'Subscription started',
  'verify-email': 'Confirm email',
};

export const screenName = (s: string) => SCREENS[s] ?? words(s.replace(/-/g, ' '));

/** The steps of the app's onboarding, in order. */
export const ONBOARDING = ['About you', 'Body measurements', 'Your goals', 'Activity level', 'Food preferences', 'Restrictions and allergies', 'Meal routine', 'Food budget', 'Review'];
