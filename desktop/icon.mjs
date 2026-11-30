// Generate a deterministic 512x512 branded PNG; no external image dependencies.
import {mkdirSync,writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
const N=512,rgba=Buffer.alloc((N*4+1)*N);
const polygon=[[110,135],[196,135],[269,302],[326,194],[404,194],[268,407]];
function inside(x,y){let v=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const [a,b]=polygon[i],[c,d]=polygon[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)v=!v;}return v;}
for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*(N*4+1)+1+x*4,col=(x-360)**2+(y-139)**2<=34**2?[161,207,181]:inside(x,y)?[200,183,253]:[40,33,57];rgba.set([...col,255],i);}
function chunk(name,data){const type=Buffer.from(name),len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(data.length);let c=0xffffffff;for(const b of Buffer.concat([type,data])){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}crc.writeUInt32BE((c^0xffffffff)>>>0);return Buffer.concat([len,type,data,crc]);}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(N);ihdr.writeUInt32BE(N,4);ihdr[8]=8;ihdr[9]=6;
mkdirSync(new URL('./build/',import.meta.url),{recursive:true});writeFileSync(new URL('./build/icon.png',import.meta.url),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(rgba)),chunk('IEND',Buffer.alloc(0))]));
