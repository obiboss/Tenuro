import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import assert from 'node:assert/strict';import crypto from 'node:crypto';import ts from 'typescript';import * as zod from 'zod';
let state;const calls=[];
function reset(overrides={}) {calls.length=0;state={count:50,ready:true,countError:false,activationError:false,owner:true,sub:{id:'subscription',workspace_type:'manager',manager_organization_id:'org',owner_profile_id:'owner',status:'expired',billing_interval:null,trial_started_at:'2026-01-01T00:00:00Z',trial_expires_at:'2026-03-01T00:00:00Z',metadata:{},current_period_end:null,paystack_subscription_code:null,paystack_plan_code:null},pending:null,...overrides};}
const repo={
 getBusinessSubscriptionByWorkspace:async()=>state.sub,
 getBusinessSubscriptionById:async()=>state.sub,
 getBusinessSubscriptionByPaystackCode:async(_db,code)=>code===state.sub.paystack_subscription_code?state.sub:null,
 getBusinessSubscriptionPaymentByReference:async(_db,ref)=>state.pending?.payment_reference===ref?state.pending:null,
 getLatestBusinessSubscriptionPaymentForPaystackMatch:async()=>state.pending,
 registerBusinessSubscriptionWebhookEvent:async()=>({duplicate:!!state.duplicate,event:{id:'event',status:'processed',updated_at:new Date().toISOString()}}),
 updateBusinessSubscriptionWebhookEvent:async(_db,id,values)=>calls.push(['webhook-result',values]),
 getLatestBusinessSubscriptionPayment:async()=>state.pending,
 createBusinessSubscription:async(_db,p)=>{calls.push(['trial-repair',p]);state.sub={...p,id:'repaired',status:'trialing',metadata:{trial_source:p.trialSource},trial_expires_at:p.trialExpiresAt};return state.sub;},
 createBusinessSubscriptionPayment:async(_db,p)=>{calls.push(['create-payment',p]);return state.pending={id:'payment',business_subscription_id:p.businessSubscriptionId,owner_profile_id:p.ownerProfileId,payment_reference:p.paymentReference,billing_interval:p.billingInterval,expected_amount_kobo:p.expectedAmountKobo,paystack_plan_code:p.paystackPlanCode,currency_code:'NGN',metadata:p.metadata,status:'initialized',created_at:new Date().toISOString()};},
 updateBusinessSubscription:async(_db,id,p)=>{calls.push(['update-subscription',p]);Object.assign(state.sub,p);return state.sub;},
 updateBusinessSubscriptionPayment:async(_db,id,p)=>{calls.push(['update-payment',p]);Object.assign(state.pending,p);return state.pending;},
 upsertPaidBusinessSubscriptionPayment:async(_db,p)=>{calls.push(['legacy-paid-upsert',p]);return p;},
};
const db={from:table=>({select:(_columns,options)=>({eq:async(key,value)=>{calls.push(['count',table,key,value,options]);return {count:state.count,error:state.countError?{message:'unavailable'}:null};}})}),rpc:async(name,args)=>{
 calls.push(['rpc',name,args]);if(name==='manager_starter_plan_readiness')return {data:state.ready?1:0,error:null};
 if(name==='claim_manager_plan_checkout'){if(state.claimExisting)return {data:state.claimExisting,error:null};return {data:await repo.createBusinessSubscriptionPayment(null,{businessSubscriptionId:args.p_subscription_id,ownerProfileId:args.p_owner_profile_id,paymentReference:args.p_reference,billingInterval:args.p_interval,expectedAmountKobo:args.p_tier==='starter'?2000000:args.p_interval==='annual'?60000000:7000000,paystackPlanCode:args.p_plan_code,metadata:args.p_metadata}),error:null};}
 if(name==='record_manager_plan_renewal'){if(state.renewalError)return {data:null,error:{message:'synthetic atomic failure'}};state.sub={...state.sub,status:'active',amount_kobo:args.p_amount};return {data:state.sub,error:null};}
 if(name==='activate_manager_plan_payment') {if(state.activationError)return {data:null,error:{message:'synthetic SQL rejection'}};state.sub={...state.sub,status:'active',metadata:{...state.sub.metadata,manager_plan_version:1,manager_plan_tier:state.pending.metadata.manager_plan_tier}};state.pending.status='paid';return {data:state.sub,error:null};}
 throw Error('Unexpected RPC '+name);
}};
const cache=new Map();function load(file){const full=path.resolve(file);if(cache.has(full))return cache.get(full).exports;const loaded={exports:{}};cache.set(full,loaded);const source=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const requireLocal=name=>{
  if(name==='server-only')return{};
  if(name==='@/server/supabase/admin')return{createSupabaseAdminClient:()=>db};
  if(name==='@/server/repositories/business-subscription.repository')return repo;
  if(name==='@/server/repositories/manager.repository')return{getManagerOrganizationAccessForCurrentUser:async()=>({isOwner:state.owner,organization:{id:'org',owner_profile_id:'owner',organization_name:'Synthetic Firm',organization_email:'owner@invalid.example',status:'active'}})};
  if(name==='@/server/repositories/developer.repository')return{getDeveloperAccountByOwnerProfileId:async()=>({id:'developer-account',owner_profile_id:'owner',company_name:'Synthetic Developer',company_email:'developer@invalid.example',status:'active'}),getDeveloperAccountByProfileId:async()=>null};
  if(name==='@/server/services/paystack.service')return{verifyPaystackTransaction:async()=>{calls.push(['provider-verify']);return state.verifiedTransaction;},getPaystackBusinessSubscriptionPlan:async code=>{calls.push(['provider-plan',code]);return {plan_code:code,amount:code==='PLN_QA_STARTER'?2000000:code.endsWith('YEAR')?60000000:7000000,currency:'NGN',interval:code.endsWith('YEAR')?'annually':'monthly',...state.providerPlan};},initializePaystackSubscriptionTransaction:async p=>{calls.push(['provider-initialize',p]);return {authorization_url:'https://checkout.invalid.example/SYNTHETIC',access_code:'fixture',reference:p.reference};},disablePaystackSubscription:async p=>calls.push(['provider-disable',p])};
  if(name.startsWith('@/'))return load('src/'+name.slice(2)+'.ts');if(name.startsWith('.'))return load(path.resolve(path.dirname(full),name+'.ts'));if(name==='node:crypto')return crypto;if(name==='zod')return zod;throw Error('Unmocked module '+name);
 };vm.runInThisContext('(function(require,module,exports){'+source+'\n})',{filename:full})(requireLocal,loaded,loaded.exports);return loaded.exports;
}
const env={BOPA_MANAGER_STARTER_CHECKOUT_ENABLED:'true',PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE:'PLN_QA_STARTER',PAYSTACK_MANAGER_MONTHLY_PLAN_CODE:'PLN_QA_MANAGER_MONTH',PAYSTACK_MANAGER_ANNUAL_PLAN_CODE:'PLN_QA_MANAGER_YEAR',PAYSTACK_DEVELOPER_MONTHLY_PLAN_CODE:'PLN_QA_DEVELOPER_MONTH',PAYSTACK_DEVELOPER_ANNUAL_PLAN_CODE:'PLN_QA_DEVELOPER_YEAR',NEXT_PUBLIC_APP_URL:'http://localhost:3150'};
for(const [k,v]of Object.entries(env))process.env[k]=v;
(async()=>{
 reset();const service=load('src/server/services/business-subscription.service.ts'),helper=load('src/server/services/manager-subscription-plan.service.ts'),{managerSubscriptionTier}=load('src/constants/manager-subscription.ts'),{businessSubscriptionCheckoutSchema:schema}=load('src/server/validators/subscription.schema.ts');
 if (process.argv.includes('--starter-rollout-gate')) {
  const input={profileId:'owner',workspaceType:'manager',billingInterval:'monthly',managerPlanTier:'starter',billingEmail:'owner@invalid.example'};
  for (const flag of [undefined,'false','TRUE',' true','1']) {
   if(flag===undefined)delete process.env.BOPA_MANAGER_STARTER_CHECKOUT_ENABLED;
   else process.env.BOPA_MANAGER_STARTER_CHECKOUT_ENABLED=flag;
   reset();
   const page=await service.getBusinessSubscriptionPageData({profileId:'owner',workspaceType:'manager',profileEmail:input.billingEmail});
   assert.equal(page.managerPlan.starterAvailable,false);
   await assert.rejects(service.initializeBusinessSubscriptionCheckout(input),e=>e.code==='MANAGER_STARTER_CHECKOUT_DISABLED');
   assert.equal(state.pending,null);assert.ok(!calls.some(c=>c[0].startsWith('provider')||c[0]==='create-payment'));
  }
  process.env.BOPA_MANAGER_STARTER_CHECKOUT_ENABLED='false';
  for(const workspaceType of ['manager','developer'])for(const billingInterval of ['monthly','annual']) {
   reset();if(workspaceType==='developer')state.sub={...state.sub,workspace_type:'developer',manager_organization_id:null,developer_account_id:'developer-account'};
   await service.initializeBusinessSubscriptionCheckout({...input,workspaceType,billingInterval,managerPlanTier:workspaceType==='manager'?'premium':undefined});
   assert.equal(state.pending.expected_amount_kobo,billingInterval==='annual'?60000000:7000000);
   assert.equal(calls.filter(c=>c[0]==='provider-initialize').length,1);
  }
  for(const via of ['callback','webhook']) {
   process.env.BOPA_MANAGER_STARTER_CHECKOUT_ENABLED='true';reset();
   assert.equal((await service.getBusinessSubscriptionPageData({profileId:'owner',workspaceType:'manager',profileEmail:input.billingEmail})).managerPlan.starterAvailable,true);
   await service.initializeBusinessSubscriptionCheckout(input);
   state.verifiedTransaction={id:101,reference:state.pending.payment_reference,amount:2000000,currency:'NGN',status:'success',plan:'PLN_QA_STARTER',paid_at:new Date().toISOString(),customer:{customer_code:'CUS_QA'},metadata:structuredClone(state.pending.metadata)};
   process.env.BOPA_MANAGER_STARTER_CHECKOUT_ENABLED='false';
   if(via==='callback')await service.verifyBusinessSubscriptionPayment({profileId:'owner',workspaceType:'manager',paymentReference:state.pending.payment_reference});
   else {
    const hook=load('src/server/services/business-subscription-webhook.service.ts');
    assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify({event:'charge.success',data:{reference:state.pending.payment_reference,metadata:state.pending.metadata}}))).status,'processed');
   }
   assert.equal(state.sub.status,'active');assert.equal(state.pending.status,'paid');
   assert.ok(calls.some(c=>c[0]==='rpc'&&c[1]==='activate_manager_plan_payment'));
   state.sub={...state.sub,paystack_plan_code:'PLN_QA_STARTER',paystack_subscription_code:'SUB_QA',paystack_customer_code:'CUS_QA'};
   await service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,plan:service.getBusinessSubscriptionPlan({workspaceType:'manager',billingInterval:'monthly',managerPlanTier:'starter'}),transaction:{...state.verifiedTransaction,reference:'QA-RENEWAL'}});
   assert.ok(calls.some(c=>c[0]==='rpc'&&c[1]==='record_manager_plan_renewal'));
  }
  console.log('PASS: targeted Starter opt-in: configured synthetic plan with flag absent/false/non-exact values rejects direct checkout and hides availability, zero provider calls/payment rows; exact true enables eligible new checkout; Manager Premium and Developer monthly/annual unchanged; flag=false preserves actual callback, webhook service routing and recurring entitlement processing. Provider/database transport mocked; no real provider call.');
  return;
 }
 for(const value of [null,undefined,[],"legacy",42])assert.equal(managerSubscriptionTier(value),null);assert.equal(managerSubscriptionTier({}),null);assert.equal(managerSubscriptionTier({manager_plan_tier:'starter'}),null);
 assert.equal(service.getBusinessSubscriptionPlan({workspaceType:'manager',billingInterval:'monthly',managerPlanTier:'starter'}).amountKobo,2000000);
 assert.equal(service.getBusinessSubscriptionPlan({workspaceType:'manager',billingInterval:'monthly'}).amountKobo,7000000);
 assert.equal(service.getBusinessSubscriptionPlan({workspaceType:'manager',billingInterval:'annual'}).amountKobo,60000000);
 assert.equal(service.getBusinessSubscriptionPlan({workspaceType:'developer',billingInterval:'monthly'}).amountKobo,7000000);
 assert.equal(service.findBusinessSubscriptionPlanByCode('PLN_QA_STARTER').managerPlanTier,'starter');
 for(const workspaceType of ['manager','developer'])assert.equal(schema.safeParse({workspaceType,billingInterval:'annual',managerPlanTier:'starter',billingEmail:'a@invalid.example'}).success,false);
 process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE=env.PAYSTACK_MANAGER_MONTHLY_PLAN_CODE;assert.throws(()=>service.getBusinessSubscriptionPlan({workspaceType:'manager',billingInterval:'monthly'}),/different Paystack plan code/);process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE=env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE;
 for(const count of [0,49,50]) {reset({count});assert.equal(await helper.assertManagerStarterUnitCount('org'),count);assert.ok(calls.some(c=>c[0]==='count'&&c[2]==='organization_id'&&c[3]==='org'&&c[4].head));}
 reset({count:51});await assert.rejects(helper.assertManagerStarterUnitCount('org'),e=>e.status===409);
 for(const count of [null,-1,1.5]){reset({count});await assert.rejects(helper.assertManagerStarterUnitCount('org'),e=>e.status===503);}
 const input={profileId:'owner',workspaceType:'manager',billingInterval:'monthly',managerPlanTier:'starter',billingEmail:'owner@invalid.example'};
 for(const overrides of [{ready:false},{countError:true},{count:51},{owner:false}]){reset(overrides);await assert.rejects(service.initializeBusinessSubscriptionCheckout(input));assert.ok(!calls.some(c=>c[0].startsWith('provider')||c[0]==='create-payment'));}
 for(const providerPlan of [{amount:1},{currency:'USD'},{interval:'annually'},{plan_code:'wrong'},{is_deleted:true}]) {reset({providerPlan});await assert.rejects(service.initializeBusinessSubscriptionCheckout(input),e=>e.code==='MANAGER_PROVIDER_PLAN_MISMATCH');assert.ok(!calls.some(c=>['provider-initialize','provider-disable','create-payment'].includes(c[0])));}
 delete process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE;reset();await assert.rejects(service.initializeBusinessSubscriptionCheckout(input));assert.equal(calls.filter(c=>c[0].startsWith('provider')).length,0);process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE=env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE;
 for(const tier of [null,'starter']) {reset();state.sub={...state.sub,status:'active',current_period_end:'2099-01-01',metadata:tier?{manager_plan_version:1,manager_plan_tier:tier}:{}};await assert.rejects(service.initializeBusinessSubscriptionCheckout({...input,managerPlanTier:'premium'}),e=>e.code==='BUSINESS_SUBSCRIPTION_ALREADY_ACTIVE');assert.equal(calls.filter(c=>c[0].startsWith('provider')).length,0);}
 reset();await service.initializeBusinessSubscriptionCheckout(input);const payment=structuredClone(state.pending);assert.equal(payment.expected_amount_kobo,2000000);assert.equal(payment.metadata.manager_plan_tier,'starter');assert.equal(managerSubscriptionTier(state.sub.metadata),null,'Pending checkout cannot change current entitlement');assert.equal(calls.find(c=>c[0]==='provider-initialize')[1].amountKobo,2000000);
 const tx={id:101,reference:payment.payment_reference,amount:2000000,currency:'NGN',status:'success',plan:'PLN_QA_STARTER',paid_at:new Date().toISOString(),customer:{customer_code:'CUS_QA'},metadata:structuredClone(payment.metadata)};
 for(const mutate of [t=>t.amount=1,t=>t.currency='USD',t=>t.status='failed',t=>t.reference='wrong',t=>t.plan='PLN_QA_MANAGER_MONTH',t=>t.metadata.workspace_id='other-firm',t=>t.metadata.owner_profile_id='other-owner',t=>t.metadata.manager_plan_tier='premium',t=>t.paid_at='bad date',t=>t.paid_at=null,t=>t.paid_at='2099-01-01']){const bad=structuredClone(tx);mutate(bad);await assert.rejects(service.activateBusinessSubscriptionPayment({payment,transaction:bad}));assert.ok(!calls.some(c=>c[0]==='rpc'&&c[1]==='activate_manager_plan_payment'));}
 state.activationError=true;await assert.rejects(service.activateBusinessSubscriptionPayment({payment,transaction:tx}),e=>e.code==='MANAGER_PLAN_ACTIVATION_FAILED');assert.equal(state.pending.status,'initialized');assert.ok(!calls.some(c=>c[0]==='legacy-paid-upsert'));
 state.activationError=false;const activated=await service.activateBusinessSubscriptionPayment({payment,transaction:tx});assert.equal(managerSubscriptionTier(activated.metadata),'starter');assert.equal(state.pending.status,'paid');assert.ok(calls.some(c=>c[0]==='rpc'&&c[1]==='activate_manager_plan_payment'));
 const oldPayment={...payment,status:'initialized',expected_amount_kobo:7000000,paystack_plan_code:'PLN_QA_MANAGER_MONTH',metadata:{...payment.metadata}};oldPayment.metadata.paystack_plan_code='PLN_QA_MANAGER_MONTH';oldPayment.metadata.expected_amount_kobo=7000000;delete oldPayment.metadata.manager_plan_tier;delete oldPayment.metadata.manager_plan_version;await assert.rejects(service.activateBusinessSubscriptionPayment({payment:oldPayment,transaction:{...tx,amount:7000000,plan:'PLN_QA_MANAGER_MONTH',metadata:oldPayment.metadata}}),e=>e.code==='MANAGER_LEGACY_PAYMENT_REVIEW_REQUIRED');
 const repeatCalls=calls.length;await service.activateBusinessSubscriptionPayment({payment:state.pending,transaction:tx});assert.equal(calls.length,repeatCalls,'Paid callback is idempotent');
 reset();await service.initializeBusinessSubscriptionCheckout({...input,managerPlanTier:'premium'});assert.equal(state.pending.expected_amount_kobo,7000000);assert.equal(state.pending.metadata.manager_plan_tier,'premium','Explicit Premium checkout stays uncapped');
 delete process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE;reset();await service.initializeBusinessSubscriptionCheckout({...input,managerPlanTier:'premium'});assert.equal(state.pending.metadata.manager_plan_tier,undefined,'Legacy Premium checkout remains unchanged when Starter is not configured');process.env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE=env.PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE;
 reset();state.sub.metadata={manager_plan_version:1,manager_plan_tier:'starter'};await service.initializeBusinessSubscriptionCheckout({...input,managerPlanTier:'premium',billingInterval:'annual'});assert.equal(state.pending.expected_amount_kobo,60000000);assert.equal(state.pending.metadata.manager_plan_tier,'premium','Expired Starter can explicitly switch to existing annual Premium');
 reset({claimExisting:{...payment,payment_reference:'other-checkout',authorization_url:null}});await assert.rejects(service.initializeBusinessSubscriptionCheckout(input),e=>e.code==='MANAGER_CHECKOUT_IN_PROGRESS');assert.ok(!calls.some(c=>c[0]==='provider-initialize'));
 reset({claimExisting:{...payment,payment_reference:'old-premium',paystack_plan_code:'PLN_QA_MANAGER_MONTH',expected_amount_kobo:7000000,metadata:{},authorization_url:'https://checkout.invalid.example/old'}});state.sub.metadata={manager_plan_version:1,manager_plan_tier:'starter'};state.pending=state.claimExisting;await assert.rejects(service.initializeBusinessSubscriptionCheckout({...input,managerPlanTier:'premium'}),e=>e.code==='MANAGER_CHECKOUT_IN_PROGRESS');assert.ok(!calls.some(c=>c[0]==='provider-initialize'));
 const plan=service.findBusinessSubscriptionPlanByCode('PLN_QA_STARTER');reset();await assert.rejects(service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,transaction:tx,plan}),e=>e.code==='MANAGER_STARTER_ENROLLMENT_REQUIRED');
 reset();state.sub={...state.sub,metadata:{manager_plan_version:1,manager_plan_tier:'starter'},paystack_plan_code:'PLN_QA_STARTER',paystack_subscription_code:'SUB_QA_CURRENT',paystack_customer_code:'CUS_QA'};
 await assert.rejects(service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,transaction:{...tx,amount:7000000},plan}),e=>e.code==='SUBSCRIPTION_RENEWAL_MISMATCH');
 await assert.rejects(service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,transaction:{...tx,plan:'wrong'},plan}),e=>e.code==='MANAGER_RENEWAL_PLAN_MISMATCH');
 state.renewalError=true;await assert.rejects(service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,transaction:tx,plan}),e=>e.code==='MANAGER_RENEWAL_REVIEW_REQUIRED');assert.ok(!calls.some(c=>c[0]==='legacy-paid-upsert'));state.renewalError=false;
 await service.recordRecurringBusinessSubscriptionPayment({subscription:state.sub,transaction:tx,plan});assert.equal(state.sub.amount_kobo,2000000);assert.equal(managerSubscriptionTier(state.sub.metadata),'starter');
 reset();state.sub={...state.sub,status:'trialing',trial_expires_at:'2099-01-01'};await assert.rejects(service.initializeBusinessSubscriptionCheckout(input),e=>e.code==='MANAGER_TRIAL_STILL_ACTIVE');assert.ok(!calls.some(c=>c[0]==='provider-initialize'));
 const trial={status:'trialing',trial_expires_at:'2026-03-01T00:00:00Z'};assert.equal(service.businessSubscriptionHasAccess(trial,new Date('2026-02-28T23:59:59Z')),true);assert.equal(service.businessSubscriptionHasAccess(trial,new Date('2026-03-01T00:00:00Z')),false);
 assert.equal(service.businessSubscriptionHasAccess({status:'cancelled',current_period_end:'2026-03-01'},new Date('2026-02-28')),true);
 for(const billingInterval of ['monthly','annual']) {reset();state.sub={...state.sub,workspace_type:'developer',manager_organization_id:null,developer_account_id:'developer-account'};await service.initializeBusinessSubscriptionCheckout({profileId:'owner',workspaceType:'developer',billingInterval,billingEmail:'developer@invalid.example'});assert.equal(state.pending.expected_amount_kobo,billingInterval==='annual'?60000000:7000000);assert.equal(state.pending.metadata.manager_plan_tier,undefined);assert.ok(!calls.some(c=>c[0]==='count'||c[0]==='rpc'));}
 const hook=load('src/server/services/business-subscription-webhook.service.ts');
 reset();await service.initializeBusinessSubscriptionCheckout(input);state.verifiedTransaction={...tx,reference:state.pending.payment_reference,metadata:structuredClone(state.pending.metadata),paid_at:new Date().toISOString()};
 let event={event:'charge.success',data:{reference:state.pending.payment_reference,metadata:state.pending.metadata}};
 assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'processed');assert.equal(managerSubscriptionTier(state.sub.metadata),'starter');
 state.duplicate=true;const beforeVerify=calls.filter(c=>c[0]==='provider-verify').length;assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'duplicate');assert.equal(calls.filter(c=>c[0]==='provider-verify').length,beforeVerify);
 reset();await service.initializeBusinessSubscriptionCheckout(input);state.verifiedTransaction={...tx,reference:state.pending.payment_reference,metadata:state.pending.metadata,amount:1};event={event:'charge.success',data:{reference:state.pending.payment_reference,metadata:state.pending.metadata}};
 assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'failed');assert.equal(state.pending.status,'initialized');assert.equal(managerSubscriptionTier(state.sub.metadata),null);
 reset();await service.initializeBusinessSubscriptionCheckout(input);event={event:'subscription.create',data:{subscription_code:'SUB_QA_CURRENT',plan:'PLN_QA_STARTER',metadata:{business_subscription_id:state.sub.id}}};
 assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'processed');assert.equal(state.sub.status,'expired','Subscription.create alone must not grant paid access');
 state.sub.metadata={manager_plan_version:1,manager_plan_tier:'starter'};
 event={event:'subscription.create',data:{subscription_code:'SUB_QA_OTHER',plan:'PLN_QA_MANAGER_MONTH',metadata:{business_subscription_id:state.sub.id}}};assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'failed');assert.equal(state.sub.paystack_plan_code,'PLN_QA_STARTER');
 event={event:'subscription.disable',data:{subscription_code:'SUB_QA_OLD',metadata:{business_subscription_id:state.sub.id}}};assert.equal((await hook.processBusinessSubscriptionPaystackWebhook(JSON.stringify(event))).status,'failed');assert.equal(state.sub.status,'expired','Old subscription events cannot cancel the current tiered subscription');
 console.log('PASS: actual service source tests: prices/plan identity, legacy and developer preservation, trial expiry, scoped all-unit counts 0/49/50/51, missing configuration/readiness, staff denial, active-period protection, checkout metadata, verified amount/currency/company/owner/plan/date binding, atomic-RPC handoff and retry, expired Starter-to-Premium, renewal guards, actual webhook verified-charge routing, duplicate delivery, wrong-amount rejection, create-without-activation and stale subscription events. All provider/database calls mocked; SQL execution tested separately.');
})().catch(e=>{console.error(e);process.exitCode=1;});
