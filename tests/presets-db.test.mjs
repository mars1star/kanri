import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('Shared quantity presets use the inventory RPC', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email text);
    create table auth.identities(user_id uuid,provider text,identity_data jsonb);
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
    create function auth.jwt() returns jsonb language sql as $$select '{"email":"allowed@example.invalid","amr":[{"method":"oauth"}]}'::jsonb$$;
    insert into auth.users values(auth.uid(),'allowed@example.invalid');
    insert into auth.identities values(auth.uid(),'google','{"email":"allowed@example.invalid","email_verified":true,"full_name":"担当者"}');
  `);
  for (const script of ['setup','google-access','emergency-access','google-forced-actor']) {
    await db.exec(await readFile('supabase/'+script+'.sql','utf8'));
  }
  await db.exec(`
    insert into public.festival_google_allowlist values('allowed@example.invalid','運営メンバー',false);
    update public.festival_inventory set data=data||'{"other":{"key":true},"counts":{"gym":{"chair":7,"desk":3},"storage":{"chair":2}},"targets":{"gym":{"chair":9}}}';
    set role authenticated;
  `);
  const read = async () => (await db.query('select public.festival_snapshot() as s')).rows[0].s;
  const submit = async request => (await db.query('select public.festival_change($1::jsonb) as r',[JSON.stringify(request)])).rows[0].r;
  const make = (change,revision=state.revision) => ({id:crypto.randomUUID(),revision,actor:'偽名',change});
  let state, id, second;
  const run = async change => {
    const req = make(change);
    await submit(req);
    state = await read();
    assert.equal(state.revision,req.revision+1);
    assert.equal(state.history[0].actor,'担当者');
    assert.deepEqual(state.data.other,{key:true});
    return req;
  };
  const save = {type:'preset_save',name:'　設営Ａ  ',counts:{gym:{chair:0,tent:4},storage:{chair:99999}}};

  await t.test('登録メンバーだけが利用できる', async () => {
    await assert.rejects(submit(make(save,0)),{code:'PT403'});
    await assert.rejects(db.query('select * from public.festival_inventory'),{code:'42501'});
    await db.exec('reset role; update public.festival_google_allowlist set active=true; set role authenticated');
    state = await read();
  });
  await t.test('保存時に現在数と目標を変更しない。再送は重複しない', async () => {
    const before = state.data;
    const req = await run(save);
    id = req.id;
    assert.deepEqual(state.data.counts,before.counts);
    assert.deepEqual(state.data.targets,before.targets);
    assert.deepEqual(state.data.presets,[{id,name:'設営Ａ',counts:save.counts}]);
    assert.equal((await submit(req)).repeated,true);
    await assert.rejects(submit({...req,change:{...save,name:'別の設定'}}),{code:'PT409'});
    assert.deepEqual(await read(),state);
  });
  await t.test('名前・範囲・ID・空の設定を検証し、不正な変更を一括で拒否', async () => {
    const invalid = [
      ...['設営A','　 \t','a'.repeat(31),null,17].map(name=>({...save,name})),
      ...[null,[],{}, {gym:{}},{gym:{desk:3},bad:{chair:1}}, {gym:{bad:1}}, {gym:null}, {gym:[]},
         ...[-1,100000,0.1,'1',true,null].map(chair=>({gym:{chair}}))]
        .map(counts=>({...save,name:'別の設定',counts})),
      ...[null,'',crypto.randomUUID()].flatMap(presetId=>[
        {...save,name:'変更',presetId},{type:'preset_apply',presetId},{type:'preset_delete',presetId}]),
      ...['','classroom','bad',null].map(from=>({type:'preset_apply',presetId:id,from})),
      {type:'preset_apply',presetId:id,extra:'a'.repeat(12000)},
      {...save,name:'巨大',extra:'a'.repeat(550000)}
    ];
    for (const change of invalid) await assert.rejects(submit(make(change)),{code:'PT400'});
    assert.deepEqual(await read(),state);
  });
  await t.test('1か所だけを適用し、0を反映、未指定・目標・保存済みの設定は維持', async () => {
    const apply = {type:'preset_apply',presetId:id,from:'gym'};
    const before = state.data;
    const req = await run({...apply,counts:{gym:{chair:99}}});
    assert.deepEqual(state.data.counts,{gym:{chair:0,desk:3,tent:4},storage:{chair:2}});
    assert.deepEqual(state.data.targets,before.targets);
    assert.deepEqual(state.data.presets,before.presets);
    assert.match(state.history[0].detail.title,/設営Ａ/);
    assert.match(state.history[0].detail.description,/体育館.*2件/);
    assert.equal((await submit(req)).repeated,true);
    await assert.rejects(submit(make(apply)),{code:'PT400'});
    assert.deepEqual(await read(),state);
  });
  await t.test('通常の変更は設定を残し、古いプレビューを拒否。全体を1回で適用', async () => {
    const apply = {type:'preset_apply',presetId:id};
    const stale = make(apply);
    const before = state.data.presets;
    await run({type:'batch',operation:'adjust',from:'gym',entries:[{item:'chair',quantity:2}]});
    assert.deepEqual(state.data.presets,before);
    await assert.rejects(submit(stale),{code:'PT409'});
    assert.deepEqual(await read(),state);
    await run(apply);
    assert.deepEqual(state.data.counts,{gym:{chair:0,desk:3,tent:4},storage:{chair:99999}});
    assert.match(state.history[0].detail.description,/全体.*2か所.*2件/);
    await assert.rejects(submit(make(apply)),{code:'PT400'});
  });
  await t.test('編集・削除・場所や備品の整理で別の設定を消さない', async () => {
    const before = state.data.counts;
    second = (await run({...save,name:'片付け',counts:{storage:{tent:1}}})).id;
    await assert.rejects(submit(make({...save,presetId:id,name:'片付け'})),{code:'PT400'});
    await run({...save,presetId:id,name:'設営B',counts:{gym:{tent:1,desk:7},storage:{chair:1}}});
    assert.deepEqual(state.data.presets.map(p=>p.id),[id,second]);
    assert.deepEqual(state.data.counts,before);
    await run({type:'adjust',from:'gym',item:'tent',quantity:0});
    await run({type:'delete_item',item:'tent'});
    assert.deepEqual(state.data.presets.map(p=>p.counts),[{gym:{desk:7},storage:{chair:1}},{}]);
    await run({type:'delete_place',from:'storage'});
    assert.deepEqual(state.data.presets.map(p=>p.counts),[{gym:{desk:7}},{}]);
    await assert.rejects(submit(make({type:'preset_apply',presetId:second})),{code:'PT400'});
    const retained = state.data;
    await run({type:'preset_delete',presetId:id});
    assert.deepEqual(state.data,{...retained,presets:[{id:second,name:'片付け',counts:{}}]});
    await assert.rejects(submit(make({...save,presetId:id,counts:{gym:{chair:1}}})),{code:'PT400'});
    assert.deepEqual(await read(),state);
  });
  await t.test('20件の上限に達しても既存の設定は編集可能', async () => {
    const create = {type:'preset_save',counts:{gym:{chair:0}}};
    for (let i=2;i<=20;i++) await run({...create,name:'予定'+i});
    assert.equal(state.data.presets.length,20);
    await assert.rejects(submit(make({...create,name:'超過'})),{code:'PT400'});
    await run({...create,name:'再編集',presetId:second});
    assert.equal(state.data.presets.length,20);
    assert.equal(state.data.presets[0].name,'再編集');
  });
  await t.test('UUIDの場所100件×備品100件を一括保存・適用できる', async () => {
    const entries = () => Array.from({length:100},(_,i)=>({id:crypto.randomUUID(),name:String(i)}));
    const places = entries(), items = entries().map(item=>({...item,unit:'個'}));
    const counts = Object.fromEntries(places.map(p=>[p.id,Object.fromEntries(items.map(i=>[i.id,99999]))]));
    await db.exec('reset role');
    await db.query('update public.festival_inventory set data=$1::jsonb',[JSON.stringify({places,items,counts:{},other:{key:true}})]);
    await db.exec('set role authenticated');
    const req = await run({type:'preset_save',name:'全件',counts});
    await run({type:'preset_apply',presetId:req.id});
    assert.deepEqual(state.data.counts,counts);
    assert.match(state.history[0].detail.description,/10000件/);
  });
});
