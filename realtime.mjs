// Optional Pusher Channels transport. Only invalidation signals leave TALOWN.
import {createHash,createHmac} from 'node:crypto';
export function createRealtime(env=process.env,transport=fetch){
 const app=env.PUSHER_APP_ID||'',key=env.PUSHER_KEY||'',secret=env.PUSHER_SECRET||'',cluster=env.PUSHER_CLUSTER||'';
 const enabled=/^\d+$/.test(app)&&/^[a-zA-Z0-9_-]+$/.test(key)&&!!secret&&/^[a-z0-9]+$/.test(cluster);
 const sign=value=>createHmac('sha256',secret).update(value).digest('hex');
 const orders='private-talown-orders',personal=id=>'private-talown-user-'+id;
 function authorize(user,socket,channel){
  if(!enabled||typeof socket!=='string'||!/^\d{1,20}\.\d{1,20}$/.test(socket)||![orders,personal(user)].includes(channel))return null;
  return {auth:key+':'+sign(socket+':'+channel)};
 }
 async function publish(channels,event){
  if(!enabled)return false;
  const targets=[...new Set(channels.filter(Boolean))];if(!targets.length)return false;
  const path='/apps/'+app+'/events',body=JSON.stringify({name:event,channels:targets,data:'{}'});
  const params='auth_key='+key+'&auth_timestamp='+Math.floor(Date.now()/1000)+'&auth_version=1.0&body_md5='+createHash('md5').update(body).digest('hex');
  try{const response=await transport('https://api-'+cluster+'.pusher.com'+path+'?'+params+'&auth_signature='+sign('POST\n'+path+'\n'+params),{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(2500)});if(!response.ok)throw Error('HTTP '+response.status);return true;}catch{console.warn('TALOWN realtime delivery unavailable');return false;}
 }
 return {enabled,config:enabled?{enabled:true,key,cluster}:{enabled:false},orders,personal,authorize,publish};
}
