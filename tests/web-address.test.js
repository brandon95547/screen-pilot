import { expect, it } from 'vitest';
import { webAddress } from '../extension/browser/tabs.js';

it('opens web pages and nothing else', () => {
  expect(webAddress('x.com')).toBe('https://x.com/');
  expect(webAddress('localhost:3000/a')).toBe('https://localhost:3000/a');
  expect(webAddress('http://example.com')).toBe('http://example.com/');
  for (const address of ['file:///etc/passwd', 'javascript:alert(1)', 'chrome://settings', 'data:text/html,hi']) {
    expect(() => webAddress(address)).toThrow('Only web pages');
  }
});
