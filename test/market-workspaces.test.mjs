import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';

test('workspace preferences, search, published order and structured offers',async()=>{
 const data=await mkdtemp(path.join(os.tmpdir(),'talown-market-'));
 const sock=net.createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const origin='http://127.0.0.1:'+port,child=spawn(process.execPath,['server.mjs'],{env:{...process.env,DATABASE_URL:'',VIEWLY_DATA:data,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),VIEWLY_ORIGIN:origin},stdio:'inherit'});
 try{
  let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(origin+'/api/health')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
  async function create(role){
   const r=await fetch(origin+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',password:randomUUID(),role})});
   assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];
   return async(p,method='GET',body,status=200)=>{const response=await fetch(origin+p,{method,headers:{Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});const result=await response.json();assert.equal(response.status,status,JSON.stringify(result));return result;};
  }
  const customer=await create('customer'),worker=await create('specialist');
  assert.equal((await customer('/api/me')).preferred_role,'customer');
  assert.equal((await worker('/api/me')).preferred_role,'specialist');
  await worker('/api/account/workspace','PUT',{role:'customer'});
  assert.equal((await worker('/api/me')).preferred_role,'customer');
  await worker('/api/account/workspace','PUT',{role:'specialist'});
  const rules=await customer('/api/market/rules');
  await customer('/api/market/profile','PUT',{name:'Заказчик',specialty:'other',bio:'',available:false,accept:true,version:rules.version});
  await worker('/api/market/profile','PUT',{name:'Анна Дизайнер',specialty:'design',bio:'Фирменный стиль и иллюстрация',available:true,accept:true,version:rules.version});
  const people=await customer('/api/market/profiles?q='+encodeURIComponent('АННА стиль')+'&availability=available');
  assert.equal(people.length,1);assert.equal(people[0].name,'Анна Дизайнер');
  const order=await customer('/api/market/orders','POST',{title:'Логотип для кофейни',description:'Новая айдентика',specialty:'design',task:'logo',currency:'RUB',budget:1500000,deadline:'2099-12-01',images:[]},201);
  assert.ok((await customer('/api/market/orders?mine=1&role=customer')).some(x=>x.id===order.id));
  assert.ok(!(await customer('/api/market/orders?role=specialist')).some(x=>x.id===order.id));
  assert.ok((await worker('/api/market/orders?role=specialist&q='+encodeURIComponent('ЛОГОТИП кофейни'))).some(x=>x.id===order.id));
  const templates=[{name:'Логотип',message:'Готов разработать концепцию',price:'12000',currency:'RUB'}];
  await worker('/api/market/offer-templates','PUT',{templates});
  assert.deepEqual((await worker('/api/market/offer-templates')).templates,templates);
  assert.deepEqual((await customer('/api/market/offer-templates')).templates,[]);
  const pack={id:randomUUID(),title:'Айдентика',description:'Два варианта',price:1300000,currency:'RUB',days:7,revisions:2,includes:['Логотип','Палитра'],published:true};
  const draft={...pack,id:randomUUID(),title:'Черновик',published:false};
  await worker('/api/market/service-packages','PUT',{packages:[pack,draft]});
  assert.deepEqual((await worker('/api/market/service-packages')).packages,[pack,draft]);
  assert.deepEqual((await customer('/api/market/service-packages')).packages,[]);
  const workerId=(await worker('/api/me')).id;
  const publicPack=(await customer('/api/market/profiles/'+workerId)).packages;
  assert.equal(publicPack.length,1);assert.equal(publicPack[0].id,pack.id);
  const profile=await customer('/api/market/profiles/'+workerId);assert.equal(profile.completedCount,0);assert.equal(profile.workerReviewCount,0);assert.equal(profile.customerReviewCount,0);
  const catalog=await customer('/api/market/profiles?q='+encodeURIComponent('АННА'));assert.equal(catalog[0].packageCount,1);assert.equal(catalog[0].completedCount,0);
  const url='/api/market/orders/'+order.id;
  await worker(url+'/offer','POST',{message:'Предложение',price:1200000,deadline:'2099-11-25',package_id:randomUUID()},400);
  await worker(url+'/offer','POST',{message:'Предложение',price:1200000,deadline:'2099-11-25',package_id:pack.id});
  const detail=await customer(url);assert.equal(Number(detail.offers[0].price),1200000);assert.equal(detail.offers[0].deadline,'2099-11-25');
  assert.equal(detail.offers[0].package.title,pack.title);assert.equal(detail.offers[0].package.price,1300000);assert.equal((await worker(url)).my_offer.price,1200000);
  await worker('/api/market/service-packages','PUT',{packages:[]});
  assert.equal((await customer(url)).offers[0].package.title,pack.title);
  await customer(url+'/assign','POST',{worker:detail.offers[0].worker});
  const assigned=await customer(url);assert.equal(assigned.budget,1200000);assert.equal(assigned.deadline,'2099-11-25');assert.equal(assigned.offers[0].package.title,pack.title);
  await customer(url+'/complete','POST',{});await customer(url+'/review','POST',{rating:5,message:'Отличная работа'});await worker(url+'/review','POST',{rating:4,message:'Хорошее сотрудничество'});
  const reviewed=await customer('/api/market/profiles/'+workerId);assert.equal(reviewed.completedCount,1);assert.equal(reviewed.workerReviewCount,1);assert.equal(reviewed.workerRating,5);assert.equal(reviewed.customerReviewCount,0);
  const customerId=(await customer('/api/me')).id;const customerProfile=await worker('/api/market/profiles/'+customerId);assert.equal(customerProfile.customerRating,4);assert.equal(customerProfile.workerReviewCount,0);
 }finally{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}await rm(data,{recursive:true,force:true});}
});
