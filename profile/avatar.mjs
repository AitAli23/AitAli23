import sharp from 'sharp';

const portraitCrop = { left: 950, top: 763, width: 1560, height: 1560 };

export async function buildAvatar(photoPath, { size = 40, crop = null } = {}) {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Expected a positive integer size');

  // Segment at four samples per axis so edge cells retain a clean silhouette.
  const side = size * 4;
  const rgb = await sharp(photoPath)
    .extract(crop ?? portraitCrop)
    .resize(side, side, { fit: 'fill' })
    .removeAlpha().toColourspace('srgb').raw().toBuffer();

  // The lower corners can include shoulders. Sample the two upper corners.
  const background = [0, 0, 0];
  const patch = Math.max(1, Math.round(side / 16));
  for (let y = 0; y < patch; y++) {
    for (let x = 0; x < patch; x++) {
      for (let c = 0; c < 3; c++) {
        background[c] += (rgb[3 * (y * side + x) + c] +
          rgb[3 * (y * side + side - 1 - x) + c]) / (2 * patch ** 2);
      }
    }
  }

  // Only remove near-background colours reachable from the frame.
  const empty = new Uint8Array(side ** 2);
  const queue = [];
  function visit(i) {
    if (empty[i]) return;
    const distance = background.reduce((sum, value, c) => sum + (rgb[3 * i + c] - value) ** 2, 0);
    if (distance < 48 ** 2) {
      empty[i] = 1;
      queue.push(i);
    }
  }
  for (let i = 0; i < side; i++) {
    visit(i);
    visit(side ** 2 - 1 - i);
    visit(i * side);
    visit(i * side + side - 1);
  }
  for (const i of queue) {
    if (i % side) visit(i - 1);
    if (i % side < side - 1) visit(i + 1);
    if (i >= side) visit(i - side);
    if (i < side ** 2 - side) visit(i + side);
  }

  const grid = Array.from({ length: size ** 2 }, (_, i) => {
    const start = 4 * (Math.floor(i / size) * side + i % size);
    let sum = 0, count = 0;
    for (let j = 0; j < 16; j++) {
      const p = start + Math.floor(j / 4) * side + j % 4;
      if (empty[p]) continue;
      sum += 0.25 * rgb[3 * p] + 0.65 * rgb[3 * p + 1] + 0.1 * rgb[3 * p + 2];
      count++;
    }
    return count >= 8 ? sum / count : null;
  });

  // Unsharp mask using only nearby portrait cells, avoiding a halo at the hairline.
  const tones = grid.map((value, i) => {
    if (value === null) return null;
    const x = i % size, y = Math.floor(i / size);
    let sum = 0, count = 0;
    for (let row = Math.max(0, y - 1); row <= Math.min(size - 1, y + 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(size - 1, x + 1); col++) {
        const neighbour = grid[row * size + col];
        if (neighbour !== null) {
          sum += neighbour;
          count++;
        }
      }
    }
    return value + 3.6 * (value - sum / count);
  });

  const sorted = tones.filter(v => v !== null).sort((a, b) => a - b);
  const cuts = [0.19, 0.29, 0.39, 0.65, 0.86].map(q => sorted[Math.floor(q * sorted.length)]);
  const levels = Array.from({ length: size }, (_, y) =>
    tones.slice(y * size, (y + 1) * size).map(v =>
      v === null ? 0 : 1 + cuts.filter(cut => v < cut).length));
  return { size, levels };
}
