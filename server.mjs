import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdir, writeFile, readdir, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const data=path.resolve(process.env.VIEWLY_DATA || path.join(root,'data'));
await mkdir(data,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(data,'viewly.sqlite'));
db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, client TEXT NOT NULL, share_hash TEXT UNIQUE, expires INTEGER NOT NULL DEFAULT 0, released INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, pages INTEGER NOT NULL, bytes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner);
CREATE INDEX IF NOT EXISTS files_project ON files(project);
`);
const now=()=>Date.now();
const token=()=>randomBytes(32).toString('base64url');
const hash=t=>createHash('sha256').update(t).digest('hex');
const query=(s,...a)=>db.prepare(s).get(...a);
const all=(s,...a)=>db.prepare(s).all(...a);
const run=(s,...a)=>db.prepare(s).run(...a);
const MAX=20*1024*1024;
const TTL=7*24*3600*1000;
const secure=process.env.NODE_ENV==='production';
if(secure && !process.env.VIEWLY_ORIGIN) throw Error('VIEWLY_ORIGIN is required in production');
const execute=promisify(execFile);
let rendering=0;
const attempts=new Map();
function limit(key,cap,window=60000){
  const t=now();
  if(attempts.size>10000){for(const [k,v] of attempts)if(v.until<t)attempts.delete(k);}
  let a=attempts.get(key);
  if(!a||a.until<t){if(attempts.size>=10000)fail(429,'Попробуйте позже');a={n:0,until:t+window};attempts.set(key,a);}
  if(++a.n>cap)fail(429,'Слишком много запросов. Попробуйте позже.');
}
function fail(status,message){throw Object.assign(new Error(message),{status});}
function text(v,max=160){if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail(400,'Проверьте заполнение полей');return v.trim();}
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
async function body(req,max=16384){
  if(Number(req.headers['content-length'])>max)fail(413,'Файл или запрос слишком большой');
  const chunks=[];let n=0;
  for await(const chunk of req){n+=chunk.length;if(n>max)fail(413,'Файл или запрос слишком большой');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
async function input(req){
  if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'Ожидается JSON');
  try{const b=JSON.parse((await body(req)).toString());if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Некорректный запрос');return b;}
  catch(e){if(e.status)throw e;fail(400,'Некорректный JSON');}
}
function password(p,salt=randomBytes(16).toString('hex')){
  return salt+':'+scryptSync(p,salt,64).toString('hex');
}
function matches(p,stored){
  const a=Buffer.from(password(p,stored.split(':')[0])),b=Buffer.from(stored);
  return a.length===b.length&&timingSafeEqual(a,b);
}
function cookie(req){return /(?:^|;\s*)viewly=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1];}
function session(res,id){
  const t=token();
  run('DELETE FROM sessions WHERE expires<?',now());
  run('INSERT INTO sessions VALUES(?,?,?)',hash(t),id,now()+TTL);
  res.setHeader('Set-Cookie','viewly='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(secure?'; Secure':''));
}
function user(req){
  const t=cookie(req);
  if(!t)fail(401,'Войдите в аккаунт');
  const u=query('SELECT users.id, email FROM sessions JOIN users ON users.id=sessions.user_id WHERE hash=? AND expires>?',hash(t),now());
  if(!u)fail(401,'Войдите в аккаунт');return u;
}
function owned(req,id){
  const u=user(req);
  const p=query('SELECT * FROM projects WHERE id=? AND owner=?',id,u.id);
  if(!p)fail(404,'Проект не найден');return p;
}
function shared(req){
  const t=req.headers['x-viewly-share'];
  if(typeof t!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(t))fail(404,'Ссылка недействительна');
  const p=query('SELECT * FROM projects WHERE share_hash=? AND expires>?',hash(t),now());
  if(!p)fail(404,'Ссылка истекла или отозвана');return p;
}
function project(p){return {id:p.id,title:p.title,client:p.client,expires:p.expires,released:!!p.released,created:p.created,files:all('SELECT id,name,pages,bytes FROM files WHERE project=?',p.id)};}
function folder(id){return path.join(data,id);}
async function send(res,file,type,disposition){
  const info=await stat(file).catch(()=>null);
  if(!info?.isFile())fail(404,'Файл не найден');
  res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,...(disposition?{'Content-Disposition':disposition}:{})});
  await pipeline(createReadStream(file),res);
}
const app=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try{
    const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
    const ip=req.socket.remoteAddress||'unknown';
    limit('all:'+ip,300);
    if(!['GET','HEAD'].includes(m)){
      const origin=process.env.VIEWLY_ORIGIN||('http://'+req.headers.host);
      if(req.headers.origin&&req.headers.origin!==origin)fail(403,'Недопустимый источник запроса');
      if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Недопустимый источник запроса');
    }
    if(m==='GET'&&p==='/')return await send(res,path.join(root,'public','index.html'),'text/html; charset=utf-8');
    if(m==='GET'&&p==='/app.js')return await send(res,path.join(root,'public','app.js'),'text/javascript; charset=utf-8');
    if(m==='GET'&&p==='/style.css')return await send(res,path.join(root,'public','style.css'),'text/css; charset=utf-8');
    if(m==='GET'&&p==='/api/health')return json(res,{ok:true});
    if(m==='POST'&&(p==='/api/register'||p==='/api/login')){
      limit('auth:'+ip,12,300000);
      const b=await input(req),email=text(b.email,254).toLowerCase(),pass=b.password;
      if(typeof pass!=='string'||pass.length>128)fail(400,'Некорректный пароль');
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pass.length<12)fail(400,'Введите email и пароль от 12 символов');
      if(p.endsWith('register')){
        if(query('SELECT id FROM users WHERE email=?',email))fail(409,'Аккаунт уже существует');
        const id=randomUUID();run('INSERT INTO users VALUES(?,?,?)',id,email,password(pass));session(res,id);
      }else{
        const u=query('SELECT * FROM users WHERE email=?',email);
        const valid=matches(pass,u?.password||('0'.repeat(32)+':'+'0'.repeat(128)));
        if(!u||!valid)fail(401,'Неверный email или пароль');session(res,u.id);
      }
      return json(res,{email});
    }
    if(m==='POST'&&p==='/api/logout'){
      const t=cookie(req);if(t)run('DELETE FROM sessions WHERE hash=?',hash(t));
      res.setHeader('Set-Cookie','viewly=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(secure?'; Secure':''));
      return json(res,{ok:true});
    }
    if(m==='GET'&&p==='/api/me')return json(res,user(req));
    if(p==='/api/projects'){
      const u=user(req);
      if(m==='GET')return json(res,all('SELECT * FROM projects WHERE owner=? ORDER BY created DESC',u.id).map(project));
      if(m==='POST'){
        const b=await input(req),id=randomUUID(),title=text(b.title),client=text(b.client);
        if(query('SELECT count(*) n FROM projects WHERE owner=?',u.id).n>=100)fail(409,'Достигнут лимит проектов');
        run('INSERT INTO projects(id,owner,title,client,created) VALUES(?,?,?,?,?)',id,u.id,title,client,now());
        return json(res,project(owned(req,id)),201);
      }
    }
    let a=/^\/api\/projects\/([a-f0-9-]{36})\/(share|release|revoke|files)$/.exec(p);
    if(a&&m==='POST'){
      const proj=owned(req,a[1]),action=a[2];
      if(action==='share'){
        const b=await input(req),hours=b.hours;
        if(!Number.isInteger(hours)||hours<1||hours>168)fail(400,'Срок ссылки: от 1 до 168 часов');
        const t=token(),expires=now()+hours*3600000;
        run('UPDATE projects SET share_hash=?,expires=?,released=0 WHERE id=?',hash(t),expires,proj.id);
        return json(res,{token:t,expires});
      }
      if(action==='revoke'){run('UPDATE projects SET share_hash=NULL,expires=0,released=0 WHERE id=?',proj.id);return json(res,{ok:true});}
      if(action==='release'){
        const b=await input(req);if(typeof b.released!=='boolean')fail(400,'Некорректный статус');
        run('UPDATE projects SET released=? WHERE id=?',Number(b.released),proj.id);return json(res,{ok:true});
      }
      if(rendering>=2)fail(503,'Обработка занята. Повторите позже.');
      if(query('SELECT count(*) n FROM files WHERE project=?',proj.id).n>=20)fail(409,'Максимум 20 файлов');
      let name;try{name=text(decodeURIComponent(String(req.headers['x-file-name']||'')),200);}catch(e){if(e.status)throw e;fail(400,'Некорректное имя файла');}
      if(/[\x00-\x1f\/\\]/.test(name))fail(400,'Недопустимое имя файла');
      const id=randomUUID(),dir=folder(id);
      rendering++;
      try{
        const bytes=await body(req,MAX);if(!bytes.length)fail(400,'Пустой файл');
        await mkdir(dir,{mode:0o700});
        await writeFile(path.join(dir,'original'),bytes,{mode:0o600});
        let pages;
        try{
          await execute(process.env.PYTHON||path.join(root,'.venv','bin','python'),[path.join(root,'renderer.py'),dir,proj.id.slice(0,8)],{timeout:45000,maxBuffer:16384});
          const rendered=(await readdir(dir)).filter(n=>/^[1-9][0-9]*\.jpg$/.test(n));
          pages=rendered.length;
          if(!Array.from({length:pages},(_,i)=>String(i+1)+'.jpg').every(n=>rendered.includes(n)))throw Error('Missing pages');
        }catch{fail(422,'Не удалось обработать файл. Поддерживаются PDF, PNG и JPEG.');}
        if(!Number.isInteger(pages)||pages<1||pages>30)fail(422,'Некорректное количество страниц');
        if(query('SELECT count(*) n FROM files WHERE project=?',proj.id).n>=20)fail(409,'Максимум 20 файлов');
        run('INSERT INTO files VALUES(?,?,?,?,?)',id,proj.id,name,pages,bytes.length);
        return json(res,{id,name,pages,bytes:bytes.length},201);
      }catch(e){await rm(dir,{recursive:true,force:true});throw e;}finally{rendering--;}
    }
    if(m==='GET'&&p==='/api/shared')return json(res,project(shared(req)));
    a=/^\/api\/(owner|shared)\/files\/([a-f0-9-]{36})\/(preview\/(\d+)|original)$/.exec(p);
    if(m==='GET'&&a){
      const f=query('SELECT * FROM files WHERE id=?',a[2]);if(!f)fail(404,'Файл не найден');
      const proj=a[1]==='owner'?owned(req,f.project):shared(req);
      if(proj.id!==f.project)fail(404,'Файл не найден');
      if(a[3]==='original'){
        if(a[1]==='shared'&&!proj.released)fail(403,'Исходник ещё не открыт');
        return await send(res,path.join(folder(f.id),'original'),'application/octet-stream',"attachment; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));
      }
      const page=Number(a[4]);if(!Number.isInteger(page)||page<1||page>f.pages)fail(404,'Страница не найдена');
      return await send(res,path.join(folder(f.id),page+'.jpg'),'image/jpeg');
    }
    fail(404,'Страница не найдена');
  }catch(e){
    if(res.headersSent){res.destroy();return;}
    if(!e.status)console.error('Request error:',e.message);
    json(res,{error:e.status?e.message:'Внутренняя ошибка'},e.status||500);
  }
});
app.requestTimeout=90000;
app.headersTimeout=15000;
app.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Viewly started'));
