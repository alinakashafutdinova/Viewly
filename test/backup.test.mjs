import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import os from 'node:os';
import {backup,verify} from '../scripts/backup.mjs';
test('offline backup preserves database and attachments and detects changed files',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'talown-backup-'));
 try{
  const data=path.join(root,'data'),out=path.join(root,'backups');await mkdir(data);
  const db=new DatabaseSync(path.join(data,'viewly.sqlite'));db.exec("PRAGMA journal_mode=WAL; CREATE TABLE example(value TEXT); INSERT INTO example VALUES ('test')");db.close();
  await writeFile(path.join(data,'attachment.txt'),'original');
  const copy=await backup(data,out);assert.equal(await verify(copy),2);assert.equal(await verify(copy),2);
  assert.equal(await readFile(path.join(copy,'data','attachment.txt'),'utf8'),'original');
  const restored=new DatabaseSync(path.join(copy,'data','viewly.sqlite'),{readOnly:true});assert.equal(restored.prepare('SELECT value FROM example').get().value,'test');restored.close();
  await writeFile(path.join(copy,'data','attachment.txt'),'modified');await assert.rejects(verify(copy),/differ/);
  await assert.rejects(backup(data,root),/separate/);
 }finally{await rm(root,{recursive:true,force:true});}
});
