import { assistantApi, mealsApi } from '../endpoints';
import { api } from '../instance';

// A link such as nutriq://meal/..%2Fme puts its text in the id, so an id must never reach another endpoint.
it('keeps an id from a link inside its own place in the address', async () => {
  const get = jest.spyOn(api, 'get').mockResolvedValue({});
  const post = jest.spyOn(api, 'post').mockResolvedValue({});
  const del = jest.spyOn(api, 'delete').mockResolvedValue(undefined);
  await mealsApi.get('../me?x=1');
  await mealsApi.skip('a/../../b', { client_id: 'c', occurred_at: 'now' });
  await assistantApi.deleteConversation('../../me');
  expect(get.mock.calls[0]?.[0]).toBe('/meals/..%2Fme%3Fx%3D1');
  expect(post.mock.calls[0]?.[0]).toBe('/meals/a%2F..%2F..%2Fb/skip');
  expect(del.mock.calls[0]?.[0]).toBe('/assistant/conversations/..%2F..%2Fme');
});
