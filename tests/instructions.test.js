import { expect, it } from 'vitest';
import { describeTabs, shortAddress } from '../server/providers/instructions.js';

it('keeps an address that says something and drops a long tail', () => {
  const video = 'https://video.example.com/watch?v=abc123';
  expect(shortAddress(video)).toBe(video);
  expect(shortAddress(`https://www.example.com/search?q=dogs&track=${'x'.repeat(300)}`)).toBe(
    'https://www.example.com/search',
  );
  expect(shortAddress(`https://www.example.com/${'a'.repeat(300)}`)).toHaveLength(150);
});

it('lists the tabs, one to a line', () => {
  const tab = { title: 'Inbox', url: 'https://mail.example.com/' };
  expect(
    describeTabs([
      { ...tab, id: '1', active: true },
      { ...tab, id: '2', active: false },
    ]).split('\n'),
  ).toEqual([
    '- tab_id 1: "Inbox" (https://mail.example.com/) (current)',
    '- tab_id 2: "Inbox" (https://mail.example.com/)',
  ]);
});
