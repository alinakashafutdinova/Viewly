import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';

const dir=await mkdtemp(path.join(os.tmpdir(),'viewly-office-'));
const sock=net.createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
const origin='http://127.0.0.1:'+port,python=process.env.PYTHON||path.resolve('.venv/bin/python');
const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,DATABASE_URL:'',VIEWLY_DATA:dir,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),VIEWLY_RENDER_DOCKER:'1',PYTHON:python},stdio:'inherit'});
try{
  let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(origin+'/api/health')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready);
  execFileSync(python,['-c',`import sys
from pathlib import Path
from docx import Document
from pptx import Presentation
from zipfile import ZipFile
p=Path(sys.argv[1])
d=Document();d.add_heading("Viewly document",0);d.add_paragraph("First page");d.save(p/"sample.docx")
r=Presentation();slide=r.slides.add_slide(r.slide_layouts[0]);slide.shapes.title.text="Viewly slide";slide.placeholders[1].text="Demo";r.save(p/"sample.pptx")
with ZipFile(p/"invalid.docx","w") as z:z.writestr("not-office.txt","invalid")
`,dir]);
  const api=async(p,expected,method='GET',data,headers={})=>{const r=await fetch(origin+p,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})});assert.equal(r.status,expected,r.status===expected?p:await r.text());return r;};
  const user=await api('/api/register',200,'POST',{email:'office@example.test',password:'Office-password-123'});const owner={Cookie:user.headers.get('set-cookie').split(';')[0]};
  assert.equal((await(await api('/api/capabilities',200)).json()).office,true);
  const p=await(await api('/api/projects',201,'POST',{title:'Office',client:'Client'},owner)).json();
  const base='/api/projects/'+p.id;
  const upload=async(name,expected)=>{const bytes=await readFile(path.join(dir,name));const r=await fetch(origin+base+'/files',{method:'POST',headers:{...owner,'X-File-Name':name,'Content-Type':'application/octet-stream'},body:bytes});assert.equal(r.status,expected,r.status===expected?name:await r.text());return {meta:await r.json(),bytes};};
  const doc=await upload('sample.docx',201),ppt=await upload('sample.pptx',201);await upload('invalid.docx',422);
  const token=(await(await api(base+'/share',200,'POST',{hours:1},owner)).json()).token,sh={'X-Viewly-Share':token};
  for(const f of [doc,ppt]){
    assert.equal(f.meta.pages,1);const b='/api/shared/files/'+f.meta.id;
    const r=await api(b+'/preview/1',200,'GET',undefined,sh);assert.equal(r.headers.get('content-type'),'image/jpeg');const jpg=Buffer.from(await r.arrayBuffer());assert.equal(jpg[0],255);assert.equal(jpg[1],216);
    await api(b+'/original',403,'GET',undefined,sh);
  }
  await api(base+'/release',200,'POST',{released:true},owner);
  for(const f of [doc,ppt])assert.deepEqual(Buffer.from(await(await api('/api/shared/files/'+f.meta.id+'/original',200,'GET',undefined,sh)).arrayBuffer()),f.bytes);
  await api(base,200,'DELETE',undefined,owner);console.log('Office smoke: DOCX, PPTX, malformed document rejection, protected JPEG, original release');
}finally{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}await rm(dir,{recursive:true,force:true});}
