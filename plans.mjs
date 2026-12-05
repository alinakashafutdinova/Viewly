// All quotas are evaluated on the server. Prices are proposed monthly prices, not charges.
const GiB=1024**3,MiB=1024**2;
export const plans=Object.freeze({
  free:Object.freeze({id:'free',name:'Free',priceRub:0,projects:3,storageBytes:100*MiB,filesPerProject:20,leads:30}),
  pro:Object.freeze({id:'pro',name:'Pro',priceRub:399,projects:30,storageBytes:10*GiB,filesPerProject:40,leads:200}),
  business:Object.freeze({id:'business',name:'Business',priceRub:899,projects:150,storageBytes:50*GiB,filesPerProject:60,leads:200})
});
export function effectivePlan(subscription,at=Date.now(),cap=Infinity){
  const valid=subscription&&Object.hasOwn(plans,subscription.plan)&&subscription.plan!=='free'&&Number(subscription.expires)>at;
  const plan=plans[valid?subscription.plan:'free'];
  return {...plan,storageBytes:Math.min(plan.storageBytes,cap),expires:valid?Number(subscription.expires):null};
}
