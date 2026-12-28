import type { FoodCategory } from '@/types/api';
import { recommendedCategories } from '../domain/usecases/recommend';
import { foodUseCases } from '../di';
import { addViewed, catalogueRequest, RECENTLY_VIEWED_MAX } from '../domain/usecases/foods';

const cat = (slug: string, count: number, parent: string | null = null): FoodCategory => ({
  slug,
  name: slug,
  parent,
  sort_order: 0,
  description: '',
  image_url: null,
  is_active: true,
  count,
});

describe('recommendedCategories', () => {
  const cats = [cat('soups_stews', 10), cat('swallows', 0), cat('fish_seafood', 8), cat('vegetables', 20), cat('jollof_rice', 30, 'rice_grains')];

  it('follows preferences, skipping empty categories and duplicates', () => {
    const r = recommendedCategories(cats, ['nigerian', 'african', 'seafood']);
    expect(r.fromPreferences).toBe(true);
    expect(r.items.map((c) => c.slug)).toEqual(['soups_stews', 'fish_seafood']);
  });

  it('falls back to the largest top-level categories', () => {
    const r = recommendedCategories(cats, [], 2);
    expect(r.fromPreferences).toBe(false);
    expect(r.items.map((c) => c.slug)).toEqual(['vegetables', 'soups_stews']);
  });
});

describe('recently viewed', () => {
  it('moves a re-viewed food to the front and caps the list', () => {
    let list = addViewed([], { id: 'a', name: 'A' });
    list = addViewed(list, { id: 'b', name: 'B' });
    list = addViewed(list, { id: 'a', name: 'A' });
    expect(list.map((f) => f.id)).toEqual(['a', 'b']);
    for (let i = 0; i < 20; i++) list = addViewed(list, { id: `x${i}`, name: 'X' });
    expect(list).toHaveLength(RECENTLY_VIEWED_MAX);
    expect(list[0]?.id).toBe('x19');
  });

  it('persists on the device', async () => {
    await foodUseCases.recordViewed({ id: 'a', name: 'Amala' });
    expect((await foodUseCases.recentlyViewed()).map((f) => f.name)).toEqual(['Amala']);
  });
});

describe('catalogue request', () => {
  it('searches only when the trimmed term is long enough', () => {
    expect(catalogueRequest({ q: '  jollof ' })).toMatchObject({ q: 'jollof', for_me: true });
    expect(catalogueRequest({ q: ' j ' }).q).toBeUndefined();
  });
});
