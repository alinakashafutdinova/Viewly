import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,stat} from 'node:fs/promises';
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
  const adminOutput=execFileSync(process.execPath,[...args,'--admin'],{env}).toString();assert.match(adminOutput,/DEMO ADMIN: admin@viewly\.demo\.invalid \/ [A-Za-z0-9_-]+/);
  const db=new DatabaseSync(path.join(dir,'viewly.sqlite'));
  try{
   assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM market_orders WHERE title LIKE '%DEMO'").get().n),35);
   assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM market_profiles WHERE available=1').get().n),16);
   assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM market_orders WHERE status='open'").get().n),16);
   assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM portfolios WHERE published IS NOT NULL').get().n),16);
   assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM market_reviews').get().n),32);
   assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM admins').get().n),1);assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM support_tickets').get().n),1);assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM market_reports').get().n),1);
   const linked=db.prepare('SELECT * FROM market_workspaces').get();assert.equal(Number(linked.review_enabled),1);const file=db.prepare('SELECT id FROM files WHERE project=?').get(linked.project_id);assert.ok((await stat(path.join(dir,file.id,'1.jpg'))).size>0);assert.equal(Number(db.prepare('SELECT paid_minor FROM portfolio_leads WHERE id=?').get(linked.lead_id).paid_minor),0);
   const chatImage=db.prepare('SELECT message_id,bytes FROM market_chat_images').get();assert.ok(chatImage);assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM market_chat_images').get().n),1);assert.equal((await stat(path.join(dir,chatImage.message_id,'cover.jpg'))).size,Number(chatImage.bytes));
   const image=db.prepare('SELECT id,bytes FROM portfolio_images LIMIT 1').get();assert.equal((await stat(path.join(dir,image.id,'cover.jpg'))).size,Number(image.bytes));
   const user=db.prepare('SELECT password FROM users WHERE email=?').get('customer@viewly.demo.invalid');
   const [salt,hash]=user.password.split(':');assert.equal(scryptSync('ViewlyDemo2026!',salt,64).toString('hex'),hash);
   const other=db.prepare('SELECT password FROM users WHERE email=?').get('worker0@viewly.demo.invalid');
   const [otherSalt,otherHash]=other.password.split(':');assert.notEqual(scryptSync('ViewlyDemo2026!',otherSalt,64).toString('hex'),otherHash);
  }finally{db.close();}
  execFileSync(process.execPath,args,{env});const after=new DatabaseSync(path.join(dir,'viewly.sqlite'));try{assert.equal(Number(after.prepare('SELECT COUNT(*) n FROM admins').get().n),0);}finally{after.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
