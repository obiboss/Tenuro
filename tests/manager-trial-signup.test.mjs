import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import assert from 'node:assert/strict';import ts from 'typescript';import * as zod from 'zod';
let user=null,existing=null,withSession=false,organizationError=false,calls=[];const cache=new Map();
const admin={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:existing,error:null})})}),insert:async row=>{calls.push(['organization',row]);return {error:organizationError?new Error('Synthetic company failure'):null};}}),auth:{admin:{deleteUser:async id=>calls.push(['cleanup',id])}}};
function load(file){const full=path.resolve(file);if(cache.has(full))return cache.get(full).exports;const loaded={exports:{}};cache.set(full,loaded);const code=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;const req=name=>{
 if(name==='server-only')return{};
 if(name==='next/navigation')return{redirect:p=>{const error=new Error('NEXT_REDIRECT');error.destination=p;throw error;}};
 if(name==='@/server/services/auth.service')return{getSessionUser:async()=>user};
 if(name==='@/server/services/activity.service')return new Proxy({}, {get:(_t,key)=>key==='createActivityJourneyKey'?()=> 'synthetic-journey':key==='getActivityErrorDetails'?e=>({code:'QA_ERROR',message:e.message}):async()=>{}});
 if(name==='@/server/supabase/admin')return{createSupabaseAdminClient:()=>admin};
 if(name==='@/server/supabase/server')return{createSupabaseServerClient:async()=>({auth:{signUp:async input=>{calls.push(['signup',input]);return {data:{user:{id:'synthetic-user'},session:withSession?{}:null},error:null};}}})};
 if(name==='@/server/repositories/profiles.repository')return{upsertProfile:async(_db,input)=>calls.push(['profile',input])};
 if(name==='@/server/errors/result')return{errorResult:e=>({ok:false,message:e.message})};
 if(name.startsWith('@/'))return load('src/'+name.slice(2)+'.ts');if(name.startsWith('.'))return load(path.resolve(path.dirname(full),name+'.ts'));if(name==='zod')return zod;throw Error('Unmocked module '+name);
 };vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:full})(req,loaded,loaded.exports);return loaded.exports;
}
const form=()=>{const f=new FormData();for(const [k,v]of Object.entries({fullName:'Synthetic Manager',organizationName:'Synthetic Management Ltd',email:'new-manager@invalid.example',password:'Safe-Test-Only-6732!',confirmPassword:'Safe-Test-Only-6732!'}))f.set(k,v);return f;};
(async()=>{const {registerManagerAction}=load('src/actions/manager-auth.actions.ts');
 for(const role of ['manager','landlord','developer','agent']){user={id:'existing',role};calls=[];assert.equal((await registerManagerAction({},form())).ok,false);assert.deepEqual(calls,[],'Authenticated signup must not create a second account');}
 user=null;existing={id:'existing',role:'manager'};calls=[];assert.equal((await registerManagerAction({},form())).ok,false);assert.deepEqual(calls,[]);
 existing=null;calls=[];const created=await registerManagerAction({},form());assert.equal(created.ok,true);assert.match(created.message,/verify your account/);assert.equal(calls.filter(c=>c[0]==='signup').length,1);assert.equal(calls.find(c=>c[0]==='signup')[1].options.data.role,'manager');assert.equal(calls.find(c=>c[0]==='organization')[1].organization_name,'Synthetic Management Ltd');
 calls=[];withSession=true;await assert.rejects(registerManagerAction({},form()),e=>e.destination==='/manager/overview');
 calls=[];withSession=false;organizationError=true;assert.equal((await registerManagerAction({},form())).ok,false);assert.ok(calls.some(c=>c[0]==='cleanup'));
 console.log('PASS: actual Manager registration action with mocked auth/database: authenticated role guard, duplicate account denial, self-serve company creation, email-verification instruction, existing verified-session overview redirect and failed-company cleanup. No live signup, email or account used. Trial creation itself is verified by the separate SQL test of the existing trigger.');
})().catch(e=>{console.error(e);process.exitCode=1;});
