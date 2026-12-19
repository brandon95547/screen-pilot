import { describe, expect, it } from 'vitest';
import { pictureSize, toPage, zoomSize } from '../extension/browser/geometry.js';

describe('pictures of the page', () => {
  it('keeps a small page at its own size and shrinks a large one within the limits', () => {
    expect(pictureSize(1000, 800)).toEqual({ width: 1000, height: 800 });
    const large = pictureSize(2560, 1300);
    expect(large.width).toBeLessThanOrEqual(1568);
    expect(large.width * large.height).toBeLessThanOrEqual(1_150_000);
  });

  it('maps a point in the picture back to the page', () => {
    expect(toPage({ x: 500, y: 250 }, { width: 1000, height: 500 }, { width: 2000, height: 1000 })).toEqual({
      x: 1000,
      y: 500,
    });
    expect(() => toPage({ x: 1001, y: 0 }, { width: 1000, height: 500 }, { width: 2000, height: 1000 })).toThrow(
      'outside',
    );
  });

  it('enlarges an area to fill the frame without changing its shape', () => {
    expect(zoomSize({ width: 100, height: 50 }, { width: 1000, height: 800 })).toEqual({ width: 1000, height: 500 });
  });
});
