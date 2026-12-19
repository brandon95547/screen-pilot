import { describe, expect, it } from 'vitest';
import { reviewClick, reviewEnter, reviewTyping } from '../extension/agent/policy.js';

const button = (label) => ({ kind: 'button', label });

describe('what waits for the user', () => {
  it.each(['Send', 'Send (⌘Enter)', 'Post', 'Delete post', 'Place order', 'Buy now', 'Accept all'])(
    'asks before %s',
    (label) => {
      expect(reviewClick(button(label))).toMatchObject({ verdict: 'ask' });
    },
  );

  it.each(['Search', 'Next', 'Compose', 'Sent', 'Close'])('lets %s through', (label) => {
    expect(reviewClick(button(label))).toBeNull();
  });

  it('lets a headline through even when it holds such a word', () => {
    expect(reviewClick({ kind: 'link', label: 'How to send a package abroad' })).toBeNull();
    expect(reviewClick({ kind: 'link', label: 'Delete' })).toMatchObject({ verdict: 'ask' });
  });

  it('asks where the page cannot be checked', () => {
    expect(reviewClick({ kind: 'frame', label: '' })).toMatchObject({ verdict: 'ask' });
  });

  it('never types into a password or card field', () => {
    expect(reviewTyping({ kind: 'secret', label: '' })).toMatchObject({ verdict: 'refuse' });
    expect(reviewTyping({ kind: 'field', label: '' })).toBeNull();
  });

  it('asks before Enter sends a message or submits a form, but not a search', () => {
    expect(reviewEnter({ kind: 'editor', label: '' })).toMatchObject({ verdict: 'ask' });
    expect(reviewEnter({ kind: 'field', label: 'Subscribe' })).toMatchObject({ verdict: 'ask' });
    expect(reviewEnter({ kind: 'field', label: 'Search' })).toBeNull();
    expect(reviewEnter({ kind: 'search', label: '' })).toBeNull();
    expect(reviewEnter(button('Send'))).toMatchObject({ verdict: 'ask' });
  });
});
