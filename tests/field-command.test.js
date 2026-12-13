import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldOverview,assignRound} from '../lib/field-command.js';
import {proof} from './field-proof.js';

test('manager dashboard counts verified activities and accepts assignment retries once',async t=>{
  const saved=new Map(),date='2026-12-13';
  const users=[{id:'r',name:'مندوب',role:'rep',status:'active',location:{lat:21.51,lng:39.2,updated_at:'2026-12-12T12:00:00Z'}}];
  const visits=[{...proof,rep_id:'r',customer_id:'c'}, {rep_id:'r',activity_type:'phone_followup'},{rep_id:'r',activity_type:'customer_update'},{rep_id:'r',smart:true}];
  const env={...process.env},original=globalThis.fetch;
  t.after(()=>{process.env=env;globalThis.fetch=original});
  process.env.SUPABASE_URL='https://database.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='test';
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(url),table=u.pathname.split('/').pop();
    let rows=[];
    if(table==='jms_users')rows=users;
    if(table==='jms_visits')rows=visits.map(data=>({data}));
    if(table==='jms_routes'){
      if(opts.method==='POST'){
        const [row]=JSON.parse(opts.body);
        if(!saved.has(row.id)){saved.set(row.id,row);rows=[row]}
      }else rows=[...saved.values()];
    }
    return {ok:true,text:async()=>JSON.stringify(rows)};
  };
  const res={setHeader(){},end(s){this.data=JSON.parse(s)}},admin={id:'boss',role:'admin'};
  await fieldOverview(res,{role:'rep'},date);assert.equal(res.statusCode,403);
  const task={id:'field-round-00000000-1111-4444-8888-999999999999',rep_id:'r',area:'الصفا',message:'سوق المرجان'};
  await assignRound(res,admin,date,task);await assignRound(res,admin,date,task);
  assert.equal(res.statusCode,200);assert.equal(saved.size,1);
  await assignRound(res,admin,date,{...task,area:'البلد'});assert.equal(res.statusCode,409);
  await fieldOverview(res,admin,date);
  const [rep]=res.data.reps;assert.equal(rep.counts.field_visit,1);assert.equal(rep.counts.phone_followup,1);assert.equal(rep.counts.customer_update,1);
  assert.equal(rep.location,null);assert.equal(rep.area,'الصفا');assert.equal(rep.acknowledged,false);
});
