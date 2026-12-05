import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import electron from 'electron';
let foreignRequests=0,child,done;
const foreign=createServer((_req,res)=>{foreignRequests++;res.end('unexpected');});
foreign.listen(0,'127.0.0.1');await once(foreign,'listening');
const foreignUrl='http://127.0.0.1:'+foreign.address().port;
const server=createServer((req,res)=>{
 if(req.url==='/result'&&req.method==='POST'){
  let data='';req.on('data',x=>{data+=x;});req.on('end',()=>{res.end('ok');try{const result=JSON.parse(data);assert.equal(result.node,false);assert.equal(result.blocked,true);assert.equal(foreignRequests,0);done.resolve();}catch(e){done.reject(e);}});return;
 }
 res.setHeader('Content-Type','text/html');
 if(req.url==='/second')return res.end('<html><script>fetch("/result",{method:"POST",body:JSON.stringify({node:typeof require!=="undefined"||typeof process!=="undefined",blocked:sessionStorage.getItem("blocked")==="yes"})})</script></html>');
 if(req.url==='/')return res.end('<html><script>(async()=>{try{await fetch('+JSON.stringify(foreignUrl)+',{mode:"no-cors"});sessionStorage.setItem("blocked","no")}catch{sessionStorage.setItem("blocked","yes")}location.href="/second"})()</script></html>');
 res.end('ok');
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
let timeout;try{
 const finished=new Promise((resolve,reject)=>{done={resolve,reject};timeout=setTimeout(()=>reject(Error('Desktop runtime smoke timeout')),30000);});
 child=spawn(electron,['.'],{env:{...process.env,VIEWLY_DESKTOP_ORIGIN:origin},stdio:'inherit'});
 child.once('error',done.reject);child.once('exit',code=>done.reject(Error('Electron exited early: '+code)));
 await finished;console.log('Desktop runtime smoke passed');
}finally{clearTimeout(timeout);child?.kill();server.closeAllConnections();foreign.closeAllConnections();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>foreign.close(r))]);}
