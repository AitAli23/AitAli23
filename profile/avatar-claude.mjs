// Claude Code's take on the pixel avatar: crop the face, separate the plain background
// with a flood fill from the edges, then rank-equalise the face into 6 intensity levels.
// Returns the same shape as avatar.mjs (Codex): { size, levels } with 0 = background.
import sharp from 'sharp';

export const DEFAULT_CROP = { left: 980, top: 760, width: 1500, height: 1500 };

export async function buildAvatar(photoPath, { size = 40, crop = DEFAULT_CROP } = {}) {
  const S = size * 4; // work at 4x, then average 4x4 blocks per square
  const { data } = await sharp(photoPath)
    .rotate()
    .extract(crop)
    .resize(S, S, { fit: 'fill', kernel: 'lanczos3' })
    .sharpen({ sigma: 1.2 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const lum = new Float32Array(S * S);
  const sat = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }

  // Background colour = median luminance of the top corners.
  const corner = [];
  for (let y = 0; y < S / 8; y++) for (let x = 0; x < S / 8; x++) corner.push(lum[y * S + x], lum[y * S + (S - 1 - x)]);
  corner.sort((a, b) => a - b);
  const bgLum = corner[corner.length >> 1];
  const isBgLike = (i) => Math.abs(lum[i] - bgLum) < 22 && sat[i] < 22;

  // Flood fill from the border so pale skin inside the face is not treated as background.
  const bg = new Uint8Array(S * S);
  const stack = [];
  for (let k = 0; k < S; k++) stack.push(k, (S - 1) * S + k, k * S, k * S + S - 1);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !isBgLike(i)) continue;
    bg[i] = 1;
    const x = i % S, y = (i / S) | 0;
    if (x > 0) stack.push(i - 1);
    if (x < S - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - S);
    if (y < S - 1) stack.push(i + S);
  }

  // Average every 4x4 block into one square.
  const cells = [];
  for (let cy = 0; cy < size; cy++) {
    for (let cx = 0; cx < size; cx++) {
      let sum = 0, n = 0, bgCount = 0;
      for (let y = cy * 4; y < cy * 4 + 4; y++) for (let x = cx * 4; x < cx * 4 + 4; x++) {
        const i = y * S + x;
        if (bg[i]) bgCount++; else { sum += lum[i]; n++; }
      }
      cells.push({ cx, cy, bg: bgCount >= 10, dark: n ? 255 - sum / n : 0 });
    }
  }

  // Rank equalisation: spread face squares evenly over levels 1..6 by darkness.
  const face = cells.filter((c) => !c.bg).sort((a, b) => a.dark - b.dark);
  face.forEach((c, r) => { c.level = 1 + Math.min(5, Math.floor((r / face.length) * 6)); });

  const levels = Array.from({ length: size }, () => new Array(size).fill(0));
  for (const c of cells) levels[c.cy][c.cx] = c.bg ? 0 : c.level;
  return { size, levels };
}
