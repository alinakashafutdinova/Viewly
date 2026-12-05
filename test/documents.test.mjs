import assert from 'node:assert/strict';
import test from 'node:test';
import {inflateRawSync} from 'node:zlib';
import {contractDocx} from '../documents.mjs';
test('Word export contains editable escaped Unicode paragraphs',()=>{
 const file=contractDocx('ДОГОВОР\nЗаказчик: А & Б <пример>\nСтоимость: 15 000 ₽');
 const entries=new Map();let pos=0;
 while(file.readUInt32LE(pos)===0x04034b50){const method=file.readUInt16LE(pos+8),len=file.readUInt32LE(pos+18),rawLen=file.readUInt32LE(pos+22),nameLen=file.readUInt16LE(pos+26),extra=file.readUInt16LE(pos+28),name=file.subarray(pos+30,pos+30+nameLen).toString(),start=pos+30+nameLen+extra;assert.equal(method,8);const raw=inflateRawSync(file.subarray(start,start+len));assert.equal(raw.length,rawLen);entries.set(name,raw.toString());pos=start+len;}
 assert.equal(entries.size,3);assert.ok(entries.has('[Content_Types].xml'));assert.ok(entries.has('_rels/.rels'));
 const doc=entries.get('word/document.xml');assert.match(doc,/ДОГОВОР/);assert.match(doc,/А &amp; Б &lt;пример&gt;/);assert.match(doc,/15 000 ₽/);assert.equal((doc.match(/<w:p>/g)||[]).length,3);assert.equal(file.readUInt32LE(file.length-22),0x06054b50);
 for(const value of ['',null,'а'.repeat(10001)])assert.throws(()=>contractDocx(value),{status:400});
});
