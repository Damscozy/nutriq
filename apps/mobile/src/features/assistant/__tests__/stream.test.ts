import { SSEParser } from '../data/datasources/assistantStream';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

describe('SSEParser', () => {
  it('parses events split across chunks', () => {
    const p = new SSEParser();
    expect(p.push('event: delta\ndata: {"text":"Hel')).toEqual([]);
    const evs = p.push('lo"}\n\nevent: tool\r\ndata: {"name":"search_food_database","status":"running"}\r\n\r\nevent: done\n');
    expect(evs).toEqual([
      { event: 'delta', data: { text: 'Hello' } },
      { event: 'tool', data: { name: 'search_food_database', status: 'running' } },
    ]);
    expect(p.push('data: {"id":"m1"}\n\n')).toEqual([{ event: 'done', data: { id: 'm1' } }]);
  });

  it('skips malformed data', () => {
    const p = new SSEParser();
    expect(p.push('event: delta\ndata: not json\n\nevent: delta\ndata: {"text":"ok"}\n\n')).toEqual([{ event: 'delta', data: { text: 'ok' } }]);
  });
});
