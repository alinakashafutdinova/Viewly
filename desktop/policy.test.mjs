import test from 'node:test';import assert from 'node:assert/strict';import {serverOrigin,trustedUrl,externalUrl} from './policy.mjs';
test('fixed server origin and safe links',()=>{
 const origin=serverOrigin('https://viewly.example');assert.equal(origin,'https://viewly.example');
 assert.equal(serverOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
 for(const url of ['http://example.com','https://user@example.com','https://example.com/path','https://example.com/?x=1','file:///tmp','javascript:alert(1)'])assert.throws(()=>serverOrigin(url));
 assert.ok(trustedUrl(origin+'/p/demo',origin));assert.ok(!trustedUrl(origin+'.evil.test',origin));assert.ok(!trustedUrl('https://user@viewly.example',origin));assert.ok(!trustedUrl('file:///etc/passwd',origin));
 assert.equal(externalUrl('https://example.com/path'),'https://example.com/path');for(const url of ['file:///tmp','javascript:alert(1)','http://example.com','https://user@example.com'])assert.equal(externalUrl(url),null);
});
