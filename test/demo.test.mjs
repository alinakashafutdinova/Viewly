import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {scryptSync} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {categories,serviceLabels,briefQuestions} from '../service-catalog.mjs';
test('all services have an accessible label and contextual brief',()=>{
 assert.equal(Object.keys(categories).length,13);
 for(const [category,tasks] of Object.entries(categories)){
  assert.ok(serviceLabels[category]);for(const task of tasks){assert.ok(serviceLabels[task]);assert.ok(briefQuestions[task]?.length);}
 }
 assert.ok(briefQuestions.presentation.some(q=>q.number&&q.min===1));
});
test('demo seed is isolated and repeatable, with usable local accounts',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'viewly-demo-test-'));
 try{
  const args=['scripts/demo.mjs','--seed-only'],env={...process.env,NODE_ENV:'test',VIEWLY_DEMO_TEST_DIR:dir};
  execFileSync(process.execPath,args,{env});execFileSync(process.execPath,args,{env});
  const db=new DatabaseSync(path.join(dir,'viewly.sqlite'));
  try{
   assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM market_orders WHERE title LIKE '%DEMO'").get().n),15);
   assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM market_profiles WHERE available=1').get().n),16);
   assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM market_orders WHERE status='open'").get().n),15);
   const user=db.prepare('SELECT password FROM users WHERE email=?').get('customer@viewly.demo.invalid');
   const [salt,hash]=user.password.split(':');assert.equal(scryptSync('ViewlyDemo2026!',salt,64).toString('hex'),hash);
   const other=db.prepare('SELECT password FROM users WHERE email=?').get('worker0@viewly.demo.invalid');
   const [otherSalt,otherHash]=other.password.split(':');assert.notEqual(scryptSync('ViewlyDemo2026!',otherSalt,64).toString('hex'),otherHash);
  }finally{db.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
