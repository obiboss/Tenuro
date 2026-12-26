import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import assert from 'node:assert/strict';import ts from 'typescript';import * as zod from 'zod';
const cache=new Map(),calls=[],activity=[];let fail=false,ignored=false,duplicate=false;
const mocks={
 'server-only':{},'zod':zod,
 'next/cache':{revalidatePath:p=>calls.push(['invalidate',p]),refresh:()=>calls.push(['refresh'])},
 'next/headers':{headers:async()=>new Headers({'user-agent':'Synthetic demo unit test'})},
 '@/server/services/demo-request.service':{
  buildDemoRequestFingerprint:()=> 'synthetic-fingerprint',
  submitPublicDemoRequest:async({input})=>{calls.push(['save',input]);if(fail)throw Error('Never log synthetic@example.invalid');return{requestId:ignored?undefined:input.requestToken,duplicate,ignored}},
  savePlatformAdminDemoAppointment:async input=>{calls.push(['appointment',input]);if(fail)throw Error('Synthetic save failure');return{updated_at:'2027-01-02T14:20:00.000Z'}},
  changePlatformAdminDemoRequestStatus:async()=>({updated_at:'2027-01-02T14:20:00.000Z'}),
 },
 '@/server/services/activity.service':{getActivityErrorDetails:()=>({code:'TEST_ERROR',message:'Do not copy synthetic@example.invalid'}),recordActivityEventSafely:async e=>activity.push(e)},
 '@/server/errors/result':{errorResult:e=>({ok:false,message:'Please check or retry.',fieldErrors:e.flatten?.().fieldErrors})},
};
function load(file){const full=path.resolve(file);if(cache.has(full))return cache.get(full).exports;const m={exports:{}};cache.set(full,m);const code=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;const req=name=>{if(Object.hasOwn(mocks,name))return mocks[name];if(name.startsWith('@/'))return load('src/'+name.slice(2)+'.ts');throw Error('Unmocked dependency '+name)};vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:full})(req,m,m.exports);return m.exports}
const actions=load('src/actions/demo-request.actions.ts'),schema=load('src/server/validators/demo-request.schema.ts'),readers=load('src/lib/demo-appointment.ts');
const data={requestToken:'11111111-1111-4111-8111-111111111111',workspaceType:'developer',fullName:'Synthetic Requester',companyName:'Synthetic Company',workEmail:'synthetic@example.invalid',phoneNumber:'08010000000',preferredDate:'2027-01-02',preferredTimeWindow:'afternoon',meetingMode:'online',cityArea:'Do not retain this hidden area',message:'Synthetic focus',website:''};
const form=v=>{const f=new FormData();for(const[k,x]of Object.entries(v))f.set(k,x);return f};
for(const value of[null,[],17,'legacy',{}]){assert.equal(readers.readDemoMeetingPreference(value),null);assert.equal(readers.readDemoAppointment(value),null)}
assert.equal(schema.submitDemoRequestSchema.safeParse({...data,meetingMode:'office_visit',cityArea:''}).success,false);
assert.equal(schema.submitDemoRequestSchema.parse(data).cityArea,undefined);
let r=await actions.submitDemoRequestAction({ok:false,message:''},form(data));assert.equal(r.ok,true);assert.equal(r.workspaceType,'developer');assert.equal(r.message,'Demo request received. We’ll confirm your time and how we’ll meet.');assert.equal(calls.find(x=>x[0]==='save')[1].cityArea,undefined);
ignored=true;r=await actions.submitDemoRequestAction({ok:false,message:''},form(data));assert.equal(r.ok,false);ignored=false;
fail=true;r=await actions.submitDemoRequestAction({ok:false,message:''},form(data));assert.equal(r.ok,false);assert.ok(!JSON.stringify(activity).includes('synthetic@example.invalid'));fail=false;
duplicate=true;r=await actions.submitDemoRequestAction({ok:false,message:''},form(data));assert.equal(r.ok,true);assert.equal(r.duplicate,true);duplicate=false;
const appointment={requestId:data.requestToken,date:'2027-01-02',time:'15:20',representative:'Synthetic Representative',meetingMode:'online',meetingLink:'https://example.invalid/meeting',location:'',confirmed:'yes'};
assert.equal(schema.saveDemoAppointmentSchema.safeParse({...appointment,meetingLink:'javascript:alert(1)'}).success,false);assert.equal(schema.saveDemoAppointmentSchema.safeParse({...appointment,confirmed:''}).success,false);
calls.length=0;r=await actions.saveDemoAppointmentAction({ok:false,message:''},form(appointment));assert.equal(r.ok,true);assert.equal(r.updatedAt,'2027-01-02T14:20:00.000Z');assert.ok(calls.some(x=>x[0]==='invalidate'&&x[1]==='/admin/demo-requests'));
fail=true;calls.length=0;r=await actions.saveDemoAppointmentAction({ok:false,message:''},form(appointment));assert.equal(r.ok,false);assert.ok(!calls.some(x=>x[0]==='refresh'));
console.log('PASS: demo action contracts: persistence/ignored/error/duplicate outcomes, conditional preference validation and privacy, legacy metadata readers, agreed-appointment confirmation/HTTPS validation, saved-version Admin refresh contract and no refresh on failure. All transport and persistence mocked; SQL/browser tests are separate.');
