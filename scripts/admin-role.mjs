// Only an operator with direct database access can grant or remove this role.
import {openDatabase} from '../db.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=path.resolve(process.env.VIEWLY_DATA||path.join(root,'data'));
const [cmd,email,...extra]=process.argv.slice(2);
if(!['grant','revoke'].includes(cmd)||!email||extra.length){console.error('Usage: npm run admin:role -- grant|revoke EMAIL');process.exit(1);}
await mkdir(data,{recursive:true,mode:0o700});
const db=await openDatabase(data);
try{
  const u=await db.query('SELECT id,email FROM users WHERE email=?',email.trim().toLowerCase());
  if(!u)throw Error('Account not found');
  await db.transaction([['DELETE FROM admins WHERE owner=?',u.id],...(cmd==='grant'?[['INSERT INTO admins(owner) VALUES(?)',u.id]]:[]),['DELETE FROM sessions WHERE user_id=?',u.id],['INSERT INTO admin_audit(id,actor,target,action,detail,created) VALUES(?,?,?,?,?,?)',randomUUID(),'CLI',u.email,'role_'+cmd,'Existing sessions revoked',Date.now()]]);
  console.log('Admin role '+cmd+': '+u.email+'; sign in again.');
}catch(e){console.error(e.message);process.exitCode=1;}finally{await db.close();}
