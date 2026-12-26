import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { APP_SCHEMA } from '../../service/storage/schema.js';
import { ARTIST_DANBOORU_STATS_SCHEMA } from '../../service/storage/artist-danbooru-stats.js';
import { createGalleryStore } from '../../service/storage/gallery.js';
import { createGalleryFoldersStore } from '../../service/storage/gallery-folders.js';
import { createGenerationStore } from '../../service/storage/generation.js';
import { runSteps } from '../../service/port-flow.js';
import { androidStatements, executeAndroidSql } from './android-sqlite-statements.mjs';
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

// The folder feature's migration is additive. Recreate the pre-folder schema,
// and the exact failure condition (a semicolon-newline inside a trigger body).
const legacy = APP_SCHEMA.replace(/-- Local gallery folders:[\s\S]*?(?=CREATE TABLE IF NOT EXISTS artist_preferences)/, '');
assert.notEqual(legacy, APP_SCHEMA);
const broken = APP_SCHEMA.replace('WHERE folder_id=old.id; DELETE FROM gallery_job_folders', 'WHERE folder_id=old.id;\n DELETE FROM gallery_job_folders').replace('DELETE FROM gallery_job_folders WHERE folder_id=old.id; END;', 'DELETE FROM gallery_job_folders WHERE folder_id=old.id;\nEND;');
assert.notEqual(broken, APP_SCHEMA);

// Optional check against the actual installed Android Java method, rather than
// trusting the JS fixture's port. No Android emulator or JNI is needed for this
// pure string operation, and the test uses the exact dependency source.
if (process.argv.includes('--native-parser')) {
  const javaFile = path.join(import.meta.dirname, '../node_modules/@capacitor-community/sqlite/android/src/main/java/com/getcapacitor/community/database/sqlite/SQLite/UtilsSQLite.java');
  const source = readFileSync(javaFile, 'utf8');
  const start = source.indexOf('    public String[] getStatementsArray(');
  const end = source.indexOf('    public ArrayList<Object> objectJSArrayToArrayList(', start);
  assert.ok(start >= 0 && end > start, 'Android dependency method is present');
  const temp = mkdtempSync(path.join(os.tmpdir(), 'nai-android-sql-parser-'));
  const harness = path.join(temp, 'ParserCheck.java');
  try {
    writeFileSync(harness, `import java.util.*; import java.nio.charset.StandardCharsets;\npublic class ParserCheck {\n${source.slice(start, end)}\npublic static void main(String[] args) throws Exception {\n String sql=new String(System.in.readAllBytes(), StandardCharsets.UTF_8);\n for(String cmd:new ParserCheck().getStatementsArray(sql)) System.out.println(Base64.getEncoder().encodeToString(cmd.getBytes(StandardCharsets.UTF_8)));\n}\n}`);
    const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : 'java';
    for (const sql of [legacy, broken, APP_SCHEMA]) {
      const result = spawnSync(java, [harness], { input: sql, encoding: 'utf8' });
      assert.equal(result.status, 0, result.error?.message || result.stderr);
      const commands = result.stdout.trimEnd().split(/\r?\n/).map(line => Buffer.from(line, 'base64').toString('utf8'));
      assert.deepEqual(commands, androidStatements(sql), 'fixture must match exact Android Java framing');
      const check = new DatabaseSync(':memory:');
      try {
        if (sql === broken) assert.throws(() => { for (const command of commands) check.exec(`${command};`); }, /incomplete input|syntax error/i);
        else { for (const command of commands) check.exec(`${command};`); }
      } finally { check.close(); }
    }
    console.log('PASS actual Android Java parser matches fixture; old trigger fails and repaired schema executes.');
  } finally { unlinkSync(harness); rmdirSync(temp); }
}

const fresh = new DatabaseSync(':memory:');
executeAndroidSql(fresh, APP_SCHEMA); executeAndroidSql(fresh, ARTIST_DANBOORU_STATS_SCHEMA);
assert.equal(fresh.prepare('SELECT COUNT(*) AS n FROM gallery_folders').get().n, 2);
fresh.close();

const db = new DatabaseSync(':memory:'); executeAndroidSql(db, legacy);
const tx = program => { db.exec('BEGIN'); try { const value = runSteps(program()); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } };
db.prepare("INSERT INTO jobs(id,batch_id,position,status,request_json,seed,initiated_at,created_at) VALUES ('old-job','fixture',1,'completed','{}',42,1,1)").run();
db.prepare("INSERT INTO images(id,job_id,batch_id,original_name,thumb_name,mime,bytes,thumb_bytes,prompt,negative_prompt,params_json,seed,created_at) VALUES ('old-image','old-job','fixture','image.png','thumb.webp','image/png',10,2,'synthetic fixture','','{}',42,1)").run();
const before = db.prepare('SELECT * FROM images').all();
for (let attempt = 0; attempt < 2; attempt++) assert.throws(() => executeAndroidSql(db, broken), /incomplete input|syntax error/i);
assert.deepEqual(db.prepare('SELECT * FROM images').all(), before, 'failed upgrades roll back without harming existing pictures');
executeAndroidSql(db, APP_SCHEMA);
assert.deepEqual(db.prepare('SELECT * FROM images').all(), before, 'repaired upgrade keeps old picture and parameters');
const gallery = createGalleryStore(db, tx), folders = createGalleryFoldersStore(db, tx), generation = createGenerationStore(db, tx);
assert.equal(gallery.countGalleryImages({ folder: 'unclassified' }), 1);
assert.deepEqual(folders.list().map(x => x.name), ['唯美', '涩涩']);
folders.assign(['old-image'], ['default-art', 'default-adult'], 'add');
gallery.trashGalleryImages(['old-image'], 2);
folders.remove('default-art'); gallery.restoreTrash(gallery.trashRows({ ids: ['old-image'] }));
assert.deepEqual(gallery.getFolderIds('old-image'), ['default-adult']);
const enqueue = (jobId, folderId) => generation.enqueue([{ id: jobId, batchId: 'batch', position: 1, json: '{}', seed: 2, now: 4, folderId }], 20, () => {});
const save = (id, jobId) => { db.prepare("UPDATE jobs SET status='running' WHERE id=?").run(jobId); return generation.saveImage({ id, jobId, now: 5, values: [id, jobId, 'batch', 'q.png', 'q.webp', 'q-preview.webp', 'image/png', 64, 64, 10, 2, 3, 'synthetic fixture', '', '{}', 2, 5, 'gallery'] }); };
await enqueue('queued1', 'default-adult'); assert.equal(await save('image1', 'queued1'), true);
assert.deepEqual(gallery.getFolderIds('image1'), ['default-adult']);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM gallery_job_folders').get().n, 0);
await enqueue('queued2', 'default-adult'); folders.remove('default-adult');
executeAndroidSql(db, APP_SCHEMA); assert.equal(folders.list().length, 0, 'deleted defaults do not return');
assert.equal(await save('image2', 'queued2'), true); assert.deepEqual(gallery.getFolderIds('image2'), []);
assert.equal(gallery.countGalleryImages({ folder: 'unclassified' }), 3);
db.close();
console.log('PASS new install, two failed upgrades, repaired old database, folder triggers, restore and queued image destination.');
