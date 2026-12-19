// The model is sent a picture no larger than this, and answers in that picture's pixels.
const MAX_EDGE = 1568;
const MAX_PIXELS = 1_150_000;

/** The size of the picture for a page area of this size in CSS pixels. It is never enlarged. */
export function pictureSize(width, height) {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

/** The size that fills the picture's frame with a part of the page, keeping the part's shape. */
export function zoomSize(region, frame) {
  const scale = Math.min(frame.width / region.width, frame.height / region.height);
  return {
    width: Math.max(1, Math.floor(region.width * scale)),
    height: Math.max(1, Math.floor(region.height * scale)),
  };
}

/** A point in the picture, as a point on the page. */
export function toPage({ x, y }, picture, viewport) {
  if (x < 0 || y < 0 || x > picture.width || y > picture.height) {
    throw new Error(`(${x}, ${y}) is outside the screenshot, which is ${picture.width} by ${picture.height}.`);
  }
  return { x: (x * viewport.width) / picture.width, y: (y * viewport.height) / picture.height };
}
