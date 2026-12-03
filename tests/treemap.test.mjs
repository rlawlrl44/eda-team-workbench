import { test } from "node:test";
import assert from "node:assert/strict";
import { treemapLayout } from "../frontend/treemap.mjs";

test("트리맵은 좌우 및 상하로 나뉘고, 왜곡되는 경우 실제 비중을 보존한다", () => {
  const groups = [[.5013,.4163,.0792,.0032],[.7,.2,.09,.01],[.8,.1,.08,.02],[.9,.06,.035,.005],[.999,.00099,.00001]];
  for (const width of [230,320,683,1000]) for (const shares of groups) {
    const height = width > 520 ? 330 : 285;
    const values = shares.map((share, index) => ({ share, label: String(index) }));
    const { tiles, adjusted } = treemapLayout(values, width, height);
    assert.equal(tiles.length, shares.length);
    assert.equal(adjusted, shares[0] > .7);
    assert.ok(tiles[0].width <= width * .701);
    assert.ok(tiles.slice(1).every(tile => tile.x >= width * .5 - 1));
    assert.ok(tiles.slice(1).some(tile => tile.y > 0));
    assert.ok(Math.abs(tiles.reduce((sum, tile) => sum + tile.width * tile.height, 0) - width * height) < 1e-8);
    for (const [i, t] of tiles.entries()) {
      assert.ok(t.width > 0 && t.height > 0 && t.x + t.width <= width + 1e-7 && t.y + t.height <= height + 1e-7);
      assert.equal(t.item.share, shares[i]);
      for (const u of tiles.slice(i + 1)) assert.ok(
        Math.min(t.x + t.width, u.x + u.width) - Math.max(t.x, u.x) < 1e-7 ||
        Math.min(t.y + t.height, u.y + u.height) - Math.max(t.y, u.y) < 1e-7);
    }
  }
});

test("비중이 0인 항목은 칸을 만들지 않는다", () => {
  const { tiles, adjusted } = treemapLayout([{ share: 1 }, { share: 0 }], 320, 285);
  assert.equal(tiles.length, 1);
  assert.equal(tiles[0].width, 320);
  assert.equal(adjusted, false);
});
