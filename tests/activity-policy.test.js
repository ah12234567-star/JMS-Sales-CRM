import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../activity-policy.js';
import {proof} from './field-proof.js';
import {executePlan} from '../lib/ai-engine.js';
const row={...proof,customer_id:'c',rep_id:'r',date:'2026-09-23'};
const A=globalThis.JMSActivity;
test('only completed GPS visits count, including daily routes',()=>{
  assert.equal(A.completed(row),true);
  const p={lat:21.5,lng:39.2,accuracy:10};
  assert.ok(A.completed({...row,activity_type:null,source:'daily_route',arrival_gps:p,checkout_gps:p}));
  for(const patch of [{checkin_lat:null},{checkout_lng:''},{checkout_lat:91},{checkout_accuracy:150},{checkin_accuracy:0},
    {checkout_at:row.checkin_at},{checkout_at:null},{checkin_at:null},{checkout_lng:40},{customer_site:{lat:22,lng:39}},
    {activity_type:'phone_followup'},{activity_type:'customer_update'},{activity_type:'future_kind'},{status:'cancelled'},
    {activity_type:null,smart:true,checkin_lat:null,checkout_lat:null,activity_class:'field_visit'}])
    assert.equal(A.completed({...row,...patch}),false,JSON.stringify(patch));
});
test('report, AI and counts agree and retain unverified history',()=>{
  const visits=[row,...['phone_followup','customer_update','future_kind'].map(activity_type=>({...row,activity_type})),
    {...row,checkout_at:null},{...row,checkin_lat:null}];
  const counts=A.counts(visits);
  assert.deepEqual(counts,{field_visit:1,phone_followup:1,customer_update:1,other:1,unverified:1,open:1});
  const data={visits,reps:[{id:'r',name:'rep'}],customers:[],orders:[],collections:[],quotes:[]};
  const r=executePlan({action:'rep_activity'},data,{role:'admin'},new Date('2026-09-23T10:00Z'));
  assert.deepEqual(r.metrics.activity[0].counts,counts);
  assert.equal(r.metrics.activity[0].visits,1);
  assert.equal(data.visits.length,6);
});
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('sync binds GPS to the stored customer site and cannot relabel a saved call',async()=>{
  let saved=[];
  const ctx={JMSActivity,console,json:(_,code,body)=>({code,body}),authFromRequest:()=>({role:'rep',id:'r'}),readBody:r=>r.body,
    supabase:async(path,opts)=>{
      if(path.startsWith('jms_users'))return [{id:'r',data:{role:'rep',name:'Tester'}}];
      if(path.startsWith('jms_customers'))return [{id:'c',data:{rep_id:'r',lat:23,lng:39}}];
      if(opts?.method==='POST'){saved=JSON.parse(opts.body);return []}
      return [{id:'call',data:{...row,id:'call',activity_type:'phone_followup'}}];
    }};
  vm.runInNewContext(readFileSync('api/data-sync.js','utf8').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
  const visits=[{...row,id:'call'},{...row,id:'far',customer_site:null,activity_class:'field_visit'}];
  const res=await ctx.handler({method:'POST',body:{data:{visits}}},{});
  assert.equal(res.code,200);
  assert.equal(saved.length,1);
  assert.equal(saved[0].data.activity_class,'unverified');
  assert.equal(saved[0].id,'far');
});
