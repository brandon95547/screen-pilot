import { pictureSize, zoomSize } from './geometry.js';

const JPEG_QUALITY = 0.8;

export async function viewportOf(cdp) {
  const { cssVisualViewport } = await cdp.send('Page.getLayoutMetrics');
  return { width: cssVisualViewport.clientWidth, height: cssVisualViewport.clientHeight };
}

const CAPTURE = { format: 'jpeg', quality: 90 };
const HIDDEN_TIMEOUT_MS = 4_000;

/** Chrome does not always draw a tab that is behind another one. Then it has to come to the front. */
async function captureAnywhere(cdp) {
  try {
    return await cdp.send('Page.captureScreenshot', CAPTURE, { timeoutMs: HIDDEN_TIMEOUT_MS });
  } catch {
    await cdp.send('Page.bringToFront');
    return cdp.send('Page.captureScreenshot', CAPTURE);
  }
}

async function capture(cdp) {
  const { data } = await captureAnywhere(cdp);
  const response = await fetch(`data:image/jpeg;base64,${data}`);
  return createImageBitmap(await response.blob());
}

async function toImage(bitmap, source, size, mediaType) {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, source.left, source.top, source.width, source.height, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: mediaType, quality: JPEG_QUALITY });
  return { mediaType, ...size, data: new Uint8Array(await blob.arrayBuffer()).toBase64() };
}

/** The page as it looks now, as a `mediaType` picture: the kind the model takes. */
export async function screenshot(cdp, mediaType) {
  const viewport = await viewportOf(cdp);
  const bitmap = await capture(cdp);
  const whole = { left: 0, top: 0, width: bitmap.width, height: bitmap.height };
  return toImage(bitmap, whole, pictureSize(viewport.width, viewport.height), mediaType);
}

/** Part of the page, cut from the full-resolution screen. The corners are in the screenshot's pixels. */
export async function zoom(cdp, { left, top, right, bottom }, mediaType) {
  const viewport = await viewportOf(cdp);
  const frame = pictureSize(viewport.width, viewport.height);
  const inside =
    left >= 0 && top >= 0 && right <= frame.width && bottom <= frame.height && left < right && top < bottom;
  if (!inside) throw new Error(`That area is outside the screenshot, which is ${frame.width} by ${frame.height}.`);
  const bitmap = await capture(cdp);
  const scale = bitmap.width / frame.width;
  const source = {
    left: left * scale,
    top: top * scale,
    width: (right - left) * scale,
    height: (bottom - top) * scale,
  };
  return toImage(bitmap, source, zoomSize(source, frame), mediaType);
}
