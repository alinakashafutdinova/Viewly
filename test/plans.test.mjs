import test from 'node:test';
import assert from 'node:assert/strict';
import {plans,effectivePlan} from '../plans.mjs';
test('plan expiry, invalid plans, global storage ceiling',()=>{
  const at=1000;
  assert.equal(effectivePlan(null,at).id,'free');
  assert.equal(effectivePlan({plan:'pro',expires:at},at).id,'free');
  assert.equal(effectivePlan({plan:'unknown',expires:at+1},at).id,'free');
  assert.equal(effectivePlan({plan:'__proto__',expires:at+1},at).id,'free');
  assert.equal(effectivePlan({plan:'business',expires:String(at+1)},at).projects,150);
  assert.equal(effectivePlan({plan:'pro',expires:at+1},at,1024).storageBytes,1024);
  assert.equal(effectivePlan(null,at,Infinity).storageBytes,plans.free.storageBytes);
});
