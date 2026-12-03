// Keep true shares on the data items; only the first drawing split can be widened.
const remainderSpace = 0.30;

export function treemapLayout(values, width, height) {
  const items = values.filter(item => Number.isFinite(item.share) && item.share > 0)
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.share - a.item.share || a.index - b.index);
  const tiles = [];
  let adjusted = false;
  if (!(width > 0 && height > 0) || !items.length) return { tiles, adjusted };

  function split(entries, x, y, w, h, depth, previous) {
    if (entries.length === 1) {
      tiles.push({ ...entries[0], x, y, width: w, height: h });
      return;
    }
    const total = entries.reduce((sum, entry) => sum + entry.item.share, 0);
    let count = 1;
    let prefix = entries[0].item.share;
    while (count < entries.length - 1 &&
           Math.abs(total / 2 - prefix - entries[count].item.share) < Math.abs(total / 2 - prefix)) {
      prefix += entries[count].item.share;
      count++;
    }
    let share = prefix / total;
    let leftRight = true;
    if (depth === 0 && count === 1 && share > 1 - remainderSpace + 1e-10) {
      share = 1 - remainderSpace;
      adjusted = true;
    }
    if (depth > 0) {
      // Alternate in near-square blocks, but split across the long dimension of thin rectangles.
      leftRight = w > h * 1.6 || (h <= w * 1.6 && previous === "vertical");
    }
    const a = entries.slice(0, count);
    const b = entries.slice(count);
    if (leftRight) {
      const cut = w * share;
      split(a, x, y, cut, h, depth + 1, "horizontal");
      split(b, x + cut, y, w - cut, h, depth + 1, "horizontal");
    } else {
      const cut = h * share;
      split(a, x, y, w, cut, depth + 1, "vertical");
      split(b, x, y + cut, w, h - cut, depth + 1, "vertical");
    }
  }

  split(items, 0, 0, width, height, 0);
  return { tiles, adjusted };
}
