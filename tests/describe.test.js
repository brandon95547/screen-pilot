import { expect, it } from 'vitest';
import { describeList } from '../extension/agent/describe.js';

it('names the options of a drop-down list, and counts those it leaves out', () => {
  expect(describeList(['Send refund', 'Cancel order'])).toContain('"Send refund", "Cancel order".');
  expect(describeList(Array.from({ length: 75 }, (_, index) => `Option ${index}`))).toContain('and 15 more.');
});
