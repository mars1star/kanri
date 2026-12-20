create or replace function public.festival_change(p_request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 member public.festival_members%rowtype; state public.festival_inventory%rowtype;
 previous_request public.festival_activity%rowtype;
 request_id uuid; expected bigint; change jsonb; kind text; actor text;
 item jsonb; source jsonb; destination jsonb; entry jsonb; items jsonb; places jsonb; counts jsonb; targets jsonb;
 quantity integer; old_count integer; target_count integer; changed_count integer; note text; name text; unit text; floor text; operation text; detail jsonb;
 presets jsonb; preset jsonb; preset_counts jsonb; preset_index integer; preset_id text;
 place_ids text[]; item_ids text[]; place_count integer; scope_label text;
begin
 if auth.uid() is null then raise sqlstate 'PT401' using message='ログインしてください。'; end if;
 member=public.festival_google_member();
 if p_request is null or jsonb_typeof(p_request)<>'object' or
    octet_length(p_request::text) > (case when p_request#>>'{change,type}'='preset_save' then 550000 else 12000 end) then
  raise sqlstate 'PT400' using message='入力形式が正しくありません。'; end if;
 begin request_id=(p_request->>'id')::uuid; expected=(p_request->>'revision')::bigint;
 exception when others then raise sqlstate 'PT400' using message='登録IDまたは更新番号が正しくありません。'; end;
 if request_id is null or expected is null or expected<0 or jsonb_typeof(p_request->'revision') is distinct from 'number' then
  raise sqlstate 'PT400' using message='更新番号を確認してください。'; end if;
 if coalesce(auth.jwt()->'amr' @> '[{"method":"oauth"}]'::jsonb,false) then
  -- Google identity verified by festival_google_member(); never trust a client-supplied name.
  actor=member.display_name;
 elsif coalesce(auth.jwt()->'amr' @> '[{"method":"password"}]'::jsonb,false) then
  actor=btrim(coalesce(p_request->>'actor',''));
  if jsonb_typeof(p_request->'actor') is distinct from 'string' or length(actor) not between 1 and 40 then
   raise sqlstate 'PT400' using message='履歴に表示する名前を40文字以内で入力してください。';
  end if;
  actor=actor||'（非常用）';
 else
  raise sqlstate 'PT403' using message='許可された方法でログインし直してください。';
 end if;
 change=p_request->'change'; kind=change->>'type';
 if jsonb_typeof(change) is distinct from 'object' or kind is null or kind not in ('item','place','bulk_add','adjust','transfer','batch','target','targets','delete_place','delete_item','place_floor','reorder_place','reorder_item','preset_save','preset_apply','preset_delete') then
  raise sqlstate 'PT400' using message='操作が正しくありません。'; end if;
 -- 行ロックで同時操作を直列化。個数の更新と履歴保存は同一トランザクション。
 select * into strict state from public.festival_inventory where id=1 for update;
 select * into previous_request from public.festival_activity where id=request_id;
 if found then
  if previous_request.actor_id<>auth.uid() or previous_request.request<>p_request then
   raise sqlstate 'PT409' using message='登録IDが重複しています。画面を開き直してください。'; end if;
  return jsonb_build_object('ok',true,'repeated',true);
 end if;
 if state.revision<>expected then raise sqlstate 'PT409' using message='ほかの人が更新しました。最新の個数を確認して再度登録してください。'; end if;
 items=state.data->'items'; places=state.data->'places'; counts=state.data->'counts'; targets=coalesce(state.data->'targets','{}'::jsonb);
 presets=coalesce(state.data->'presets','[]'::jsonb);
 if kind in ('preset_save','preset_apply','preset_delete') then
  -- Only a save with no presetId creates a plan. A stale edit must never recreate a deleted plan.
  if kind='preset_save' and not (change ? 'presetId') then
   if jsonb_array_length(presets)>=20 then
    raise sqlstate 'PT400' using message='事前設定は20件まで保存できます。'; end if;
   preset_id=request_id::text;
   if exists(select 1 from jsonb_array_elements(presets) v where v->>'id'=preset_id) then
    raise sqlstate 'PT409' using message='登録IDが重複しています。画面を開き直してください。'; end if;
  else
   preset_id=change->>'presetId';
   select v,ord-1 into preset,preset_index from jsonb_array_elements(presets) with ordinality a(v,ord)
    where v->>'id'=preset_id;
   if jsonb_typeof(change->'presetId') is distinct from 'string' or preset is null then
    raise sqlstate 'PT400' using message='事前設定が見つかりません。'; end if;
   name=preset->>'name';
   preset_counts=preset->'counts';
  end if;

  if kind='preset_save' then
   name=regexp_replace(change->>'name','^[[:space:]　]+|[[:space:]　]+$','','g');
   if jsonb_typeof(change->'name') is distinct from 'string' or length(name) not between 1 and 30 then
    raise sqlstate 'PT400' using message='事前設定の名前を30文字以内で入力してください。'; end if;
   if exists(select 1 from jsonb_array_elements(presets) v where v->>'id'<>preset_id and normalize(v->>'name',NFKC)=normalize(name,NFKC)) then
    raise sqlstate 'PT400' using message='同じ名前の事前設定があります。'; end if;
   preset_counts=change->'counts';
   if jsonb_typeof(preset_counts) is distinct from 'object' then
    raise sqlstate 'PT400' using message='事前設定の個数を確認してください。'; end if;
   place_ids=array(select v->>'id' from jsonb_array_elements(places) v);
   item_ids=array(select v->>'id' from jsonb_array_elements(items) v);
   if exists(select 1 from jsonb_each(preset_counts) p where p.key<>all(place_ids) or jsonb_typeof(p.value)<>'object') then
    raise sqlstate 'PT400' using message='事前設定の場所を確認してください。'; end if;
   if exists(select 1 from jsonb_each(preset_counts) p cross join lateral jsonb_each(p.value) i
     where i.key<>all(item_ids) or jsonb_typeof(i.value)<>'number' or i.value::text !~ '^[0-9]{1,5}$') then
    raise sqlstate 'PT400' using message='備品と個数（0〜99,999の整数）を確認してください。'; end if;
   -- Empty rows are omitted. An explicit zero is a real setting.
   select jsonb_object_agg(p.key,p.value) into preset_counts from jsonb_each(preset_counts) p where p.value<>'{}'::jsonb;
   if preset_counts is null then
    raise sqlstate 'PT400' using message='事前設定に個数を1つ以上入力してください。'; end if;
   preset=jsonb_build_object('id',preset_id,'name',name,'counts',preset_counts);
   if preset_index is null then
    presets=presets||jsonb_build_array(preset);
   else
    presets=jsonb_set(presets,array[preset_index::text],preset,false);
   end if;
  elsif kind='preset_delete' then
   presets=presets-preset_index;
  end if;

  if kind='preset_apply' then
   -- Apply the stored values at the checked revision, never client-supplied replacements.
   if change ? 'from' then
    select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
    if jsonb_typeof(change->'from') is distinct from 'string' or source is null or not (preset_counts ? (source->>'id')) then
     raise sqlstate 'PT400' using message='この事前設定に含まれる場所を選んでください。'; end if;
    preset_counts=jsonb_build_object(source->>'id',preset_counts->(source->>'id'));
   end if;
   -- Merge just the changed cells, leaving unconfigured items and other places untouched.
   with diffs as (
    select p.key as place_id,jsonb_object_agg(i.key,i.value) as delta,count(*) as cells
    from jsonb_each(preset_counts) p cross join lateral jsonb_each(p.value) i
    where coalesce(counts#>array[p.key,i.key],'0'::jsonb)<>i.value group by p.key
   )
   select counts||coalesce(jsonb_object_agg(d.place_id,coalesce(counts->d.place_id,'{}'::jsonb)||d.delta),'{}'::jsonb),
          count(*),coalesce(sum(d.cells),0) into counts,place_count,changed_count from diffs d;
   if changed_count=0 then raise sqlstate 'PT400' using message='変更する個数がありません。'; end if;
   scope_label=case when source is null then '全体（'||place_count||'か所）' else source->>'name' end;
   detail=jsonb_build_object('type',kind,'title','「'||name||'」を適用','description',scope_label||'の現在数を'||changed_count||'件変更しました');
  else
   select count(distinct p.key),count(*) into place_count,changed_count
    from jsonb_each(preset_counts) p cross join lateral jsonb_each(p.value) i;
   detail=jsonb_build_object('type',kind,'title','事前設定「'||name||'」を'||case when kind='preset_delete' then '削除' else '保存' end,
    'description',place_count||'か所・'||changed_count||'件の設定。現在数は変わりません');
  end if;
 elsif kind='bulk_add' then
  operation=change->>'category';
  if operation not in ('place','item') or jsonb_typeof(change->'additions') is distinct from 'array' or jsonb_array_length(change->'additions') not between 1 and 50 then raise sqlstate 'PT400' using message='追加する一覧を確認してください。'; end if;
  if (case when operation='place' then jsonb_array_length(places) else jsonb_array_length(items) end)+jsonb_array_length(change->'additions')>100 then raise sqlstate 'PT400' using message='登録できる数は100件までです。'; end if;
  changed_count=0;
  for entry in select value from jsonb_array_elements(change->'additions') loop
   name=btrim(coalesce(entry->>'name','')); unit=btrim(coalesce(entry->>'unit',''));
   if length(name) not between 1 and 30 or (operation='item' and length(unit) not between 1 and 5) then raise sqlstate 'PT400' using message='名前と単位を確認してください。'; end if;
   if operation='place' then if exists(select 1 from jsonb_array_elements(places) v where normalize(v->>'name',NFKC)=normalize(name,NFKC)) then raise sqlstate 'PT400' using message=name||'は登録済みです。'; end if; places=places||jsonb_build_array(jsonb_build_object('id',(md5(request_id::text||':'||changed_count))::uuid::text,'name',name));
   else if exists(select 1 from jsonb_array_elements(items) v where normalize(v->>'name',NFKC)=normalize(name,NFKC)) then raise sqlstate 'PT400' using message=name||'は登録済みです。'; end if; items=items||jsonb_build_array(jsonb_build_object('id',(md5(request_id::text||':'||changed_count))::uuid::text,'name',name,'unit',unit)); end if;
   changed_count=changed_count+1;
  end loop;
  detail=jsonb_build_object('type',operation,'title',changed_count||'件をまとめて追加','description',case when operation='place' then '場所' else '備品' end||'をまとめて追加しました');
 elsif kind='batch' then
  operation=change->>'operation'; note=btrim(coalesce(change->>'note',''));
  select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
  if operation not in ('adjust','transfer') or source is null or jsonb_typeof(change->'entries') is distinct from 'array' or jsonb_array_length(change->'entries') not between 1 and 100 or length(note)>200 then
   raise sqlstate 'PT400' using message='まとめて変更する内容を確認してください。'; end if;
  if operation='transfer' then
   select v into destination from jsonb_array_elements(places) v where v->>'id'=change->>'to';
   if destination is null or destination->>'id'=source->>'id' then raise sqlstate 'PT400' using message='移動先には別の場所を選んでください。'; end if;
  end if;
  changed_count=0;
  for entry in select value from jsonb_array_elements(change->'entries') loop
   select v into item from jsonb_array_elements(items) v where v->>'id'=entry->>'item';
   if item is null or jsonb_typeof(entry->'quantity') is distinct from 'number' or coalesce(entry->>'quantity','') !~ '^[0-9]{1,5}$' then raise sqlstate 'PT400' using message='備品と個数を確認してください。'; end if;
   quantity=(entry->>'quantity')::integer; old_count=coalesce((counts#>>array[source->>'id',item->>'id'])::integer,0);
   if operation='adjust' then
    if quantity=old_count then raise sqlstate 'PT400' using message='変更前と同じ個数が含まれています。'; end if;
    counts=counts||jsonb_build_object(source->>'id',coalesce(counts->(source->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',quantity));
   else
    if quantity<1 or old_count<quantity then raise sqlstate 'PT400' using message=(item->>'name')||'の移動元個数が不足しています。'; end if;
    target_count=coalesce((counts#>>array[destination->>'id',item->>'id'])::integer,0);
    if target_count+quantity>99999 then raise sqlstate 'PT400' using message=(item->>'name')||'の移動先個数が上限を超えます。'; end if;
    counts=counts||jsonb_build_object(source->>'id',coalesce(counts->(source->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',old_count-quantity));
    counts=counts||jsonb_build_object(destination->>'id',coalesce(counts->(destination->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',target_count+quantity));
   end if;
   changed_count=changed_count+1;
  end loop;
  detail=jsonb_build_object('type',operation,'title',changed_count||'種類の備品を'||case when operation='transfer' then 'まとめて移動' else 'まとめて個数設定' end,'description',(source->>'name')||case when operation='transfer' then ' → '||(destination->>'name') else 'の個数を更新' end||case when note='' then '' else ' ／ '||note end);
 elsif kind='targets' then
  targets=change->'targets';
  if jsonb_typeof(targets) is distinct from 'object' or octet_length(targets::text)>5000
   or exists(select 1 from jsonb_each(targets) p where not exists(select 1 from jsonb_array_elements(places) v where v->>'id'=p.key) or jsonb_typeof(p.value)<>'object')
   or exists(select 1 from jsonb_each(targets) p cross join lateral jsonb_each(p.value) i where not exists(select 1 from jsonb_array_elements(items) v where v->>'id'=i.key) or jsonb_typeof(i.value)<>'number' or i.value::text !~ '^[0-9]{1,5}$') then
   raise sqlstate 'PT400' using message='目標数の一覧を確認してください。'; end if;
  detail=jsonb_build_object('type',kind,'title','目標数をまとめて設定','description','場所ごとの目標数を更新しました');
 elsif kind='target' then
  select v into item from jsonb_array_elements(items) v where v->>'id'=change->>'item';
  select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
  if item is null or source is null or jsonb_typeof(change->'quantity') is distinct from 'number' or coalesce(change->>'quantity','') !~ '^[0-9]{1,5}$' then
   raise sqlstate 'PT400' using message='場所・備品・0〜99,999の目標数を入力してください。'; end if;
  quantity=(change->>'quantity')::integer;
  targets=targets||jsonb_build_object(source->>'id',coalesce(targets->(source->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',quantity));
  detail=jsonb_build_object('type',kind,'title',(source->>'name')||'の'||(item->>'name')||'目標を設定','description','目標：'||quantity||(item->>'unit'));
 elsif kind='place_floor' then
  select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
  floor=btrim(coalesce(change->>'floor',''));
  if source is null or jsonb_typeof(change->'floor') is distinct from 'string' or floor not in ('','1F','2F','3F','4F') then
   raise sqlstate 'PT400' using message='場所と階を確認してください。'; end if;
  select coalesce(jsonb_agg(case when v->>'id'=source->>'id' then case when floor='' then v-'floor' else v||jsonb_build_object('floor',floor) end else v end),'[]'::jsonb)
  into places from jsonb_array_elements(places) v;
  detail=jsonb_build_object('type',kind,'title',(source->>'name')||'の階を設定','description',case when floor='' then '階の設定を解除しました' else floor||'に設定しました' end);
 elsif kind in ('reorder_place','reorder_item') then
  if kind='reorder_place' then
   select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
   select v into destination from jsonb_array_elements(places) v where v->>'id'=change->>'to';
   if source is null or destination is null or source->>'id'=destination->>'id' then raise sqlstate 'PT400' using message='並び替える場所を確認してください。'; end if;
   select jsonb_agg(case when v->>'id'=source->>'id' then destination when v->>'id'=destination->>'id' then source else v end order by ord)
   into places from jsonb_array_elements(places) with ordinality a(v,ord);
   name=source->>'name';
  else
   select v into item from jsonb_array_elements(items) v where v->>'id'=change->>'from';
   select v into destination from jsonb_array_elements(items) v where v->>'id'=change->>'to';
   if item is null or destination is null or item->>'id'=destination->>'id' then raise sqlstate 'PT400' using message='並び替える備品を確認してください。'; end if;
   select jsonb_agg(case when v->>'id'=item->>'id' then destination when v->>'id'=destination->>'id' then item else v end order by ord)
   into items from jsonb_array_elements(items) with ordinality a(v,ord);
   name=item->>'name';
  end if;
  detail=jsonb_build_object('type',kind,'title','表示順を変更','description',name||'の表示順を変更しました');
 elsif kind='delete_place' then
  select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
  if source is null then raise sqlstate 'PT400' using message='場所が見つかりません。'; end if;
  select coalesce(jsonb_agg(v),'[]'::jsonb) into places from jsonb_array_elements(places) v where v->>'id'<>source->>'id';
  counts=counts-(source->>'id'); targets=targets-(source->>'id');
  select coalesce(jsonb_agg(jsonb_set(v,'{counts}',(v->'counts')-(source->>'id')) order by ord),'[]'::jsonb)
   into presets from jsonb_array_elements(presets) with ordinality a(v,ord);
  detail=jsonb_build_object('type',kind,'title',(source->>'name')||'を削除','description','場所と、その場所に登録されていた個数を削除しました');
 elsif kind='delete_item' then
  select v into item from jsonb_array_elements(items) v where v->>'id'=change->>'item';
  if item is null then raise sqlstate 'PT400' using message='備品が見つかりません。'; end if;
  if exists(select 1 from jsonb_each(counts) p where coalesce((p.value->>(item->>'id'))::integer,0)<>0) then
   raise sqlstate 'PT400' using message='個数が残っている備品は削除できません。先に0にしてください。'; end if;
  select coalesce(jsonb_agg(v),'[]'::jsonb) into items from jsonb_array_elements(items) v where v->>'id'<>item->>'id';
  select coalesce(jsonb_object_agg(e.key,e.value-(item->>'id')),'{}'::jsonb) into counts from jsonb_each(counts) e;
  select coalesce(jsonb_object_agg(e.key,e.value-(item->>'id')),'{}'::jsonb) into targets from jsonb_each(targets) e;
  select coalesce(jsonb_agg(jsonb_set(v,'{counts}',(
    select coalesce(jsonb_object_agg(e.key,e.value-(item->>'id')),'{}'::jsonb)
    from jsonb_each(v->'counts') e where e.value-(item->>'id')<>'{}'::jsonb
   )) order by ord),'[]'::jsonb)
   into presets from jsonb_array_elements(presets) with ordinality a(v,ord);
  detail=jsonb_build_object('type',kind,'title',(item->>'name')||'を削除','description','備品を削除しました');
 elsif kind in ('item','place') then
  name=btrim(coalesce(change->>'name','')); unit=btrim(coalesce(change->>'unit',''));
  if jsonb_typeof(change->'name') is distinct from 'string' or length(name) not between 1 and 30 then
   raise sqlstate 'PT400' using message='名前を30文字以内で入力してください。'; end if;
  if kind='place' then
   if jsonb_array_length(places)>=100 then raise sqlstate 'PT400' using message='場所は100件まで登録できます。'; end if;
   if exists(select 1 from jsonb_array_elements(places) v where normalize(v->>'name',NFKC)=normalize(name,NFKC)) then
    raise sqlstate 'PT400' using message='同じ名前の場所があります。'; end if;
   places=places||jsonb_build_array(jsonb_build_object('id',request_id::text,'name',name));
  else
   if jsonb_typeof(change->'unit') is distinct from 'string' or length(unit) not between 1 and 5 then raise sqlstate 'PT400' using message='単位を5文字以内で入力してください。'; end if;
   if jsonb_array_length(items)>=100 then raise sqlstate 'PT400' using message='備品は100件まで登録できます。'; end if;
   if exists(select 1 from jsonb_array_elements(items) v where normalize(v->>'name',NFKC)=normalize(name,NFKC)) then
    raise sqlstate 'PT400' using message='同じ名前の備品があります。'; end if;
   items=items||jsonb_build_array(jsonb_build_object('id',request_id::text,'name',name,'unit',unit));
  end if;
  detail=jsonb_build_object('type',kind,'title',name||'を追加','description',case when kind='place' then '管理する場所を追加しました' else '管理する備品を追加しました' end);
 else
  select v into item from jsonb_array_elements(items) v where v->>'id'=change->>'item';
  select v into source from jsonb_array_elements(places) v where v->>'id'=change->>'from';
  if item is null or source is null then raise sqlstate 'PT400' using message='備品と場所を選んでください。'; end if;
  if jsonb_typeof(change->'quantity') is distinct from 'number' or coalesce(change->>'quantity','') !~ '^[0-9]{1,5}$' then
   raise sqlstate 'PT400' using message='個数は0〜99,999の整数で入力してください。'; end if;
  quantity=(change->>'quantity')::integer;
  note=btrim(coalesce(change->>'note',''));
  if (change ? 'note' and jsonb_typeof(change->'note') is distinct from 'string') or length(note)>200 then raise sqlstate 'PT400' using message='メモは200文字以内で入力してください。'; end if;
  old_count=coalesce((counts#>>array[source->>'id',item->>'id'])::integer,0);
  unit=item->>'unit';
  if kind='adjust' then
   if quantity=old_count then raise sqlstate 'PT400' using message='現在の個数と同じです。'; end if;
   counts=counts||jsonb_build_object(source->>'id',coalesce(counts->(source->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',quantity));
   detail=jsonb_build_object('type',kind,'title',(item->>'name')||'の個数を設定','description',(source->>'name')||'：'||old_count||unit||' → '||quantity||unit||case when note='' then '' else ' ／ '||note end,'quantity',quantity,'unit',unit);
  else
   select v into destination from jsonb_array_elements(places) v where v->>'id'=change->>'to';
   if destination is null or destination->>'id'=source->>'id' then raise sqlstate 'PT400' using message='移動先には別の場所を選んでください。'; end if;
   if quantity<1 or old_count<quantity then raise sqlstate 'PT400' using message='移動元の個数が不足しているか、移動個数が0です。'; end if;
   target_count=coalesce((counts#>>array[destination->>'id',item->>'id'])::integer,0);
   if target_count+quantity>99999 then raise sqlstate 'PT400' using message='移動先の個数が上限を超えます。'; end if;
   counts=counts||jsonb_build_object(source->>'id',coalesce(counts->(source->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',old_count-quantity));
   counts=counts||jsonb_build_object(destination->>'id',coalesce(counts->(destination->>'id'),'{}'::jsonb)||jsonb_build_object(item->>'id',target_count+quantity));
   detail=jsonb_build_object('type',kind,'title',(item->>'name')||'を'||quantity||unit||'移動','description',(source->>'name')||' → '||(destination->>'name')||case when note='' then '' else ' ／ '||note end,'quantity',quantity,'unit',unit);
  end if;
 end if;
 update public.festival_inventory set data=state.data||jsonb_build_object('places',places,'items',items,'counts',counts,'targets',targets,'presets',presets),revision=revision+1 where id=1;
 insert into public.festival_activity(id,revision,actor_id,actor_name,request,details) values(request_id,state.revision+1,auth.uid(),actor,p_request,detail);
 delete from public.festival_activity where created_at < now()-interval '2 days' or revision <= state.revision-999;
 return jsonb_build_object('ok',true);
end $$;

revoke all on function public.festival_change(jsonb) from public,anon;
grant execute on function public.festival_change(jsonb) to authenticated;
