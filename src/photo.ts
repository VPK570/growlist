/** Copies a frame of the farm and writes a caption along the bottom, in the planner's colours. */
export function withCaption(frame: HTMLCanvasElement, caption: string, place: string): HTMLCanvasElement {
  // Phones draw the farm small, so the copy is made large enough for clear letters.
  const k = Math.max(1, Math.min(3, 1080 / Math.min(frame.width, frame.height))), c = document.createElement('canvas'); c.width = Math.round(frame.width * k); c.height = Math.round(frame.height * k);
  const x = c.getContext('2d'); if (!x) return frame; const W = c.width, H = c.height, css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim();
  x.imageSmoothingQuality = 'high'; x.drawImage(frame, 0, 0, W, H);
  const pad = Math.min(W, H) * 0.05, room = W - pad * 4; let big = Math.min(W * 0.075, H * 0.07); const title = (n: number) => `700 ${n}px ${v('--title')}`; x.font = title(big); big *= Math.min(1, room / x.measureText(caption).width);
  let small = big * 0.55; const text = (n: number) => `500 ${n}px ${v('--text')}`; x.font = text(small); small *= Math.min(1, room / x.measureText(place).width);
  x.font = title(big); const w1 = x.measureText(caption).width; x.font = text(small); const w = Math.max(w1, x.measureText(place).width) + pad * 1.6, h = big * 1.15 + small * 1.5 + pad * 0.9, top = H - pad - h;
  x.fillStyle = v('--panel'); x.globalAlpha = 0.88; x.beginPath(); x.roundRect(pad, top, w, h, pad * 0.5); x.fill(); x.globalAlpha = 1;
  x.textBaseline = 'middle'; x.fillStyle = v('--ink'); x.font = title(big); x.fillText(caption, pad * 1.8, top + pad * 0.45 + big * 0.62);
  x.fillStyle = v('--soft'); x.font = text(small); x.fillText(place, pad * 1.8, top + pad * 0.45 + big * 1.15 + small * 0.75);
  return c;
}
