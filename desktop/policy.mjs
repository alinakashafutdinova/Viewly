// The origin is fixed at build time. Plain HTTP is permitted only for local testing.
export function serverOrigin(value='http://127.0.0.1:3000'){
 const url=new URL(value);
 const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||url.protocol==='http:'&&local))throw Error('Use an HTTPS origin or a loopback test server');
 return url.origin;
}
export function trustedUrl(value,origin){
 try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.origin===origin;}catch{return false;}
}
export function externalUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
