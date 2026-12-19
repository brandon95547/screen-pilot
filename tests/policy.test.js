import { expect, it } from 'vitest';
import { refusePressing, refuseTyping } from '../extension/agent/policy.js';

it('leaves passwords, codes, cards and CAPTCHAs to the user', () => {
  expect(refuseTyping('secret')).toMatch(/Passwords/);
  expect(refusePressing('captcha')).toMatch(/CAPTCHA/);
});

it('lets everything else go ahead', () => {
  expect(refuseTyping('other')).toBeNull();
  expect(refusePressing('other')).toBeNull();
  expect(refusePressing('secret')).toBeNull();
});
