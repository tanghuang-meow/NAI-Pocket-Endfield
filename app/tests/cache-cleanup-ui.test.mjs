import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makePngFixture } from '../../tests/png-metadata-fixtures.mjs';

export async function runCacheCleanupChecks({ page, db, dataRoot }) {
  const png = makePngFixture({ width: 32, height: 32, rgba: Buffer.alloc(32 * 32 * 4, 255) });
  const keep = ['originals/cache-fixture.png', 'thumbnails/cache-fixture.webp', 'input-assets/reference.png',
    'vibe-cache/paid-encoding.bin', 'artist-resources/catalog.json'];
  const discard = ['previews/cache-fixture.webp', 'input-thumbnails/reference.webp'];
  const codexFile = 'codex-cache/NONE@1.json';
  for (const name of [...keep, ...discard, codexFile]) {
    const target = path.join(dataRoot, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, png);
  }
  const now = Date.now();
  db.prepare("INSERT INTO jobs (id,batch_id,position,status,request_json,seed,initiated_at,created_at) VALUES ('cache-job','cache-batch',1,'completed','{}',1,?,?)").run(now, now);
  db.prepare(`INSERT INTO images
    (id,job_id,batch_id,original_name,thumb_name,preview_name,mime,width,height,bytes,thumb_bytes,preview_bytes,prompt,negative_prompt,seed,params_json,created_at)
    VALUES ('cache-fixture','cache-job','cache-batch','cache-fixture.png','cache-fixture.webp','cache-fixture.webp','image/png',32,32,?,?,?,'','',1,'{}',?)`).run(png.length,png.length,png.length,now);
  await page.locator('#appView[aria-busy="false"]').waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator('[data-tab="codex"]').click();
  await page.locator('.booru-card img.is-loaded').first().waitFor();
  await page.locator('#openSettingsButton').click();
  const storage = page.locator('.native-storage');
  const clear = storage.getByRole('button', { name: '清理缓存', exact: true });
  const artist = storage.getByRole('checkbox', { name: '画师例图缓存' });
  const preview = storage.getByRole('checkbox', { name: '图库预览缓存' });
  const thumbnail = storage.getByRole('checkbox', { name: '素材缩略图缓存' });
  const memory = storage.getByRole('checkbox', { name: 'Danbooru 临时图片（内存）' });
  const includeCodex = storage.getByRole('checkbox', { name: '法典离线缓存' });
  const usage = () => page.evaluate(async () => (await fetch('/api/storage/usage')).json());
  await storage.getByRole('status').getByText(/本机共占用/).waitFor();
  assert.equal(await includeCodex.isChecked(), false);
  assert.equal(await preview.isChecked(), true);
  await artist.uncheck();
  await thumbnail.uncheck();
  await memory.uncheck();
  await preview.uncheck();
  assert.equal(await clear.isDisabled(), true, 'nothing selected cannot start a cleanup');
  await preview.check();
  await clear.click();
  await storage.getByRole('status').getByText(/已释放/).waitFor();
  assert.equal(await clear.isDisabled(), true);
  for (const name of [...keep, codexFile, discard[1]]) assert.deepEqual(await fs.readFile(path.join(dataRoot, name)), png);
  await assert.rejects(fs.stat(path.join(dataRoot, discard[0])), { code: 'ENOENT' });
  assert.equal((await usage()).folders['artist-cache'], 40 * 1024 ** 2);
  assert.ok((await usage()).booruMemoryBytes > 0, 'disk-only cleanup retains Danbooru memory');

  await memory.check();
  await clear.click();
  await storage.getByRole('status').getByText(/已清理 .*图片内存缓存/).waitFor();
  assert.equal((await usage()).booruMemoryBytes, 0);
  await fs.access(path.join(dataRoot, discard[1]));

  await includeCodex.check();
  await clear.click();
  await page.waitForFunction(() =>
    document.querySelector('.native-storage p[role="status"]').textContent.startsWith('已释放')
      && !document.querySelector('[data-cache-category="codex-cache"]').checked);
  await assert.rejects(fs.stat(path.join(dataRoot, codexFile)), { code: 'ENOENT' });
  await fs.access(path.join(dataRoot, discard[1]));
  assert.equal((await usage()).folders['artist-cache'], 40 * 1024 ** 2);

  const invalid = await page.evaluate(async () => (await fetch('/api/storage/clear-cache', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categories: ['input-thumbnails', 'originals'] })
  })).status);
  assert.equal(invalid, 400, 'invalid categories cannot trigger partial cleanup');
  await fs.access(path.join(dataRoot, discard[1]));
  await page.locator('#closeSettingsButton').click();
  assert.equal(await page.evaluate(async () => (await fetch('/api/images/cache-fixture/preview')).status), 200);
  await fs.access(path.join(dataRoot, discard[0]));
  console.log('PASS disk, memory and Codex can be cleared separately, unselected data is retained, and invalid selections are rejected');
}
