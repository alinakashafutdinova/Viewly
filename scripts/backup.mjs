// Offline backup: stop the server, Telegram and notifications workers before running.
import {cp,mkdtemp,readdir,stat,realpath,mkdir,rename,rm,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function walk(dir,base=dir){const rows=[];for(const entry of await readdir(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);if(entry.isDirectory())rows.push(...await walk(full,base));else if(entry.isFile()){const hash=createHash('sha256');for await(const chunk of createReadStream(full))hash.update(chunk);rows.push({path:path.relative(base,full).split(path.sep).join('/'),bytes:(await stat(full)).size,sha256:hash.digest('hex')});}else throw Error('Unsupported file in data directory: '+path.relative(base,full));}return rows.sort((a,b)=>a.path.localeCompare(b.path));}
function inside(parent,child){const rel=path.relative(parent,child);return !rel||!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);}
function checkDatabase(dir,normalize=false){const db=new DatabaseSync(path.join(dir,'viewly.sqlite'),{readOnly:!normalize});try{if(normalize){db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;');}const rows=db.prepare('PRAGMA quick_check').all();if(rows.length!==1||Object.values(rows[0])[0]!=='ok')throw Error('SQLite integrity check failed');}finally{db.close();}}
export async function backup(source,destination){
 const src=await realpath(source);if(inside(src,path.resolve(destination))||inside(path.resolve(destination),src))throw Error('Backup directory must be separate from data directory');await mkdir(destination,{recursive:true,mode:0o700});const dest=await realpath(destination);if(inside(src,dest)||inside(dest,src))throw Error('Backup directory must be separate from data directory');
 if(!(await stat(path.join(src,'viewly.sqlite'))).isFile())throw Error('SQLite database not found');
 const before=await walk(src),tmp=await mkdtemp(path.join(dest,'.talown-'));
 try{const copy=path.join(tmp,'data');await cp(src,copy,{recursive:true,errorOnExist:true,force:false});const after=await walk(src),copied=await walk(copy);if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(before)!==JSON.stringify(copied))throw Error('Source changed during backup; stop every writer and retry');
 checkDatabase(copy,true);
 // Normalize the copied database only; hash the final, self-contained snapshot.
 const files=await walk(copy);await writeFile(path.join(tmp,'manifest.json'),JSON.stringify({format:1,created:new Date().toISOString(),files},null,2),{mode:0o600});const name='talown-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+path.basename(tmp).slice(-6),final=path.join(dest,name);await rename(tmp,final);return final;
 }catch(e){await rm(tmp,{recursive:true,force:true});throw e;}
}
export async function verify(directory){const {readFile}=await import('node:fs/promises'),base=await realpath(directory),manifest=JSON.parse(await readFile(path.join(base,'manifest.json'),'utf8'));if(manifest.format!==1||!Array.isArray(manifest.files))throw Error('Unsupported manifest');const actual=await walk(path.join(base,'data'));if(JSON.stringify(manifest.files)!==JSON.stringify(actual))throw Error('Backup files differ from manifest');checkDatabase(path.join(base,'data'));return actual.length;}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){try{const [mode,first,second,flag]=process.argv.slice(2);if(mode==='create'&&first&&second&&flag==='--stopped'){if(process.env.DATABASE_URL)throw Error('MySQL requires its own database dump; this tool is SQLite only');console.log('Backup: '+await backup(path.resolve(first),path.resolve(second)));}else if(mode==='verify'&&first){console.log('Verified files: '+await verify(path.resolve(first)));}else{console.log('Usage: node scripts/backup.mjs create <data> <backup-directory> --stopped\n       node scripts/backup.mjs verify <backup-directory>');process.exitCode=1;}}catch(e){console.error('Backup failed: '+e.message);process.exitCode=1;}}
