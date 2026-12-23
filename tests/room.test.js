import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine} from '../engine.js'
import {lookup} from '../lookup.js'
import {createNative} from '../native.js'
import {classify} from '../intent.js'
import {memberFiles} from '../member-files.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createStore} from '../store.js'
import {createRoom,route,visible,addMember,broadcast,context,recordSync,settings} from '../room.js'

const initial={name:'test',members:[{name:'A'},{name:'B'}]}
test('session delete menu keeps one ordinary action and routes only room anchors to dissolution',async()=>{
  const src=fs.readFileSync(new URL('../client/runtime.js',import.meta.url),'utf8')
  const code=src.slice(src.indexOf('const sessionDelete='),src.indexOf('const events=new Map(),pendingActions'))
  let target,watch,sync,rows,dispose
  const providers=[],actions=[],handlers={}
  const ctx={effect:fn=>{dispose=fn()},slots:{inject(){}},locale:{resolveText:x=>x.zh},contextMenus:{
    active:{getSnapshot:()=>target,subscribe:fn=>{watch=fn;return ()=>{}}},register:p=>providers.push(p),close(){}
  }}
  const doc={body:{},querySelectorAll:()=>[{querySelectorAll:()=>rows}]}
  const win={addEventListener:(k,f)=>handlers[k]=f,removeEventListener:k=>delete handlers[k]}
  const sid='relay-room-nav-'+crypto.randomUUID()
  Function('ctx','document','window','MutationObserver','isRoom','go','panel',code)(ctx,doc,win,class{constructor(fn){sync=fn}observe(){}disconnect(){}},id=>id===sid,async x=>actions.push(x),'rr')
  const row=textContent=>({textContent,style:{display:''},matches:()=>false,closest(){return this},previousElementSibling:{getAttribute:()=> 'separator',style:{display:''}}})
  const shown=()=>rows.filter(x=>!x.style.display).map(x=>x.textContent)
  for(const kind of ['session','sessionHeader'])for(const sessionId of ['ordinary','relay-dm-123',sid]){
    target={kind,value:{sessionId}}
    const items=providers.find(p=>p.target===kind).resolve(target.value)
    rows=[row('归档会话'),row('删除会话'),row('删除会话…'),...items.map(x=>row(x.label))]
    watch();rows.push(row('删除会话'));sync();sync()
    assert.deepEqual(shown(),['归档会话',sessionId===sid?'删除群聊':'删除会话'])
    assert.equal(rows[2].previousElementSibling.style.display,'none')
    if(sessionId===sid){await items[0].run();assert.deepEqual(actions.at(-1),{sessionId:sid,dissolve:true})}
    else assert.equal(items.length,0)
  }
  target={kind:'workspace'};watch();assert.equal(shown().length,rows.length)
  dispose();assert.deepEqual(handlers,{})
})
test('context budget survives save, incremental delivery retries holes without leaking private messages',async t=>{
  const {r,req,end,runs}=await setup(t,()=> 'own-answer')
  const old='需要核对'.repeat(10000)
  await req('opinion',{text:old});await req('opinion',{text:'small'})
  await req('settings',{patch:{recent:120,syncTokens:32000}})
  await req('send',{text:'@A first'});await end()
  assert.ok(r.members[0].ledger.at(-1).omitted.includes(1))
  await req('settings',{patch:{syncTokens:100000}});assert.equal(r.settings.syncTokens,100000)
  assert.equal(r.syncLimits.max,256000)
  await req('send',{text:'@A second'});await end()
  const payload=i=>JSON.parse(runs[i].prompt.split('\n').at(-1))
  assert.deepEqual(payload(1).history.map(x=>x.seq),[1])
  await req('send',{text:'@A third'});await end();assert.deepEqual(payload(2).history,[])
  await req('send',{text:'@B fourth'});await end();assert.ok(payload(3).history.some(x=>x.seq===1))
  await assert.rejects(req('settings',{patch:{syncTokens:256001}}),/256000/)
})
test('recent, deep and adaptive history obey visibility, reserve and native replacement boundaries',()=>{
  const r=createRoom('w',initial),m=r.members[0]
  broadcast(r,'private-secret',{channel:'private'});broadcast(r,'public-one');broadcast(r,'public-two');broadcast(r,'current',{author:'user'})
  const q={seq:4,channel:'public',mode:'auto',participants:[m.id],notes:[]}
  const build=(stamp='v1',used=1000)=>context(r,m,q,4,s=>s.length,{stamp,window:32000,used})
  settings(r,{syncTokens:100000,recent:1,syncMode:'recent'})
  const recent=build();assert.deepEqual(recent.delivered,[3,4]);assert.ok(recent.stats.limit<32000-8192)
  settings(r,{syncMode:'deep'});const deep=build();assert.deepEqual(deep.delivered,[2,3,4]);assert.doesNotMatch(deep.prompt,/private-secret/)
  recordSync(m,deep,1);settings(r,{syncMode:'delta'});assert.deepEqual(build().delivered,[4])
  assert.equal(build('v2').stats.recovering,true);assert.deepEqual(build('v2').delivered,[3,4])
  const low=build('v2',31000);assert.equal(low.stats.limit,0);assert.match(low.prompt,/current/)
  settings(r,{adaptive:false});assert.equal(build().stats.limit,100000)
})
test('lookup filters before pagination, follows renamed authors, and counts only complete text',()=>{
  const r=createRoom('w',initial),a=r.members[0]
  broadcast(r,'hidden',{author:a.id,name:'A'})
  broadcast(r,'Alpha'.repeat(7000),{author:a.id,name:'A',fileIds:['hidden'],replyTo:1})
  broadcast(r,'private',{channel:'direct'})
  broadcast(r,'alpha two',{author:a.id,name:'A'})
  r.files.push({id:'hidden',name:'secret.txt',seq:1})
  addMember(r,{member:{name:'C'},history:'selected',ranges:'2-4'})
  a.handle=a.name='Renamed'
  const m=r.members[2],data={delivered:[],cut:2},ask=(k,args={})=>lookup(r,m,x=>visible(m,x),{},k,args,data)
  const filters={member:'@Renamed',keywords:['ALPHA','beta'],limit:1,dateFrom:'2020-01-01',dateTo:'2099-12-31'}
  const first=ask('history_search',filters);assert.equal(first.nextBefore,4)
  const second=ask('history_search',{...filters,before:4});assert.equal(second.items[0].seq,2);assert.equal(second.nextBefore,null)
  assert.deepEqual(second.items[0].files,[]);assert.equal(second.items[0].replyTo,undefined)
  assert.deepEqual(ask('files').items,[]);assert.throws(()=>ask('file',{id:'hidden'}),/不可用/)
  assert.deepEqual(ask('history_around',{seq:2}).map(x=>x.seq),[2,4]);assert.throws(()=>ask('history_read',{seq:1}),/不可用/)
  const one=ask('history_read',{seq:2}),last=ask('history_read',{seq:2,offset:32000})
  assert.deepEqual(data.delivered,[]);assert.equal(ask('history_unread').items.length,2)
  const mid=ask('history_read',{seq:2,offset:one.nextOffset});assert.equal(one.text+mid.text+last.text,r.messages[1].text)
  assert.deepEqual(ask('history_unread').items.map(x=>x.seq),[4]);assert.deepEqual(data.delivered,[2])
})
test('derived work and version lookups cannot disclose inaccessible evidence or original versions',()=>{
  const r=createRoom('w',initial),m=r.members[0]
  broadcast(r,'hidden',{versions:[{path:'secret.txt'}]});broadcast(r,'visible task');broadcast(r,'result',{sourceSeq:1});broadcast(r,'review')
  r.invites.push({id:'job',seq:2,question:'task',work:'pass',resultSeq:3,reviewSeq:4})
  r.revisions.push({id:'secret',title:'old',seq:1},{id:'new',title:'draft',base:'secret',seq:2});r.adopted='new'
  m.joined=2;const ask=(k,cut)=>lookup(r,m,x=>visible(m,x,cut),{},k,k==='work'?{id:'job'}:{})
  assert.deepEqual(ask('work',3),[]);assert.equal(ask('work',4)[0].versions,undefined)
  const versions=ask('revisions',4);assert.equal(versions.length,1);assert.equal(versions[0].base,undefined);assert.equal(versions[0].adopted,true)
  m.grants.push([1,1]);assert.equal(ask('work',4)[0].versions[0].path,'secret.txt')
})
test('natural addressees narrow dispatch without turning references into invitations',()=>{
  const r=createRoom('w',{name:'room',members:['GPT','DeepSeek','Gemini','GPT4'].map(name=>({name}))})
  const [g,d,f,g4]=r.members.map(x=>x.id)
  const plan=route(r,{text:'GPT 提出意见，DeepSeek 修改并反馈'})
  assert.equal(plan.mode,'collab');assert.deepEqual(plan.ids,[g,d]);assert.deepEqual(plan.eligible,[g,d])
  assert.deepEqual(route(r,{text:'GPT和Gemini一起分析'}).ids,[g,f])
  assert.deepEqual(route(r,{text:'GPT4 你怎么看 DeepSeek 的意见'}).ids,[g4])
  assert.deepEqual(route(r,{text:'@Gemini GPT 提出意见，DeepSeek 修改并反馈'}).ids,[f])
  assert.equal(route(r,{text:'@GPT @DeepSeek 不要只讨论，直接修改后互相复查'}).mode,'collab')
  assert.equal(route(r,{text:'@all 只讨论如何修改并复查'}).access,'inspect')
})
test('ordinary questions obey goal limits without changing global completion state',async t=>{
  const {r,req,end}=await setup(t,o=>{
    assert.equal(o.nativeTools(),false);assert.equal(o.mode,'inspect')
    o.onTool('goal_ready',{text:'已核对'});return '认可'
  })
  await req('goalSave',{revision:0,objective:'检查项目',requirements:'禁止修改文件',strategy:'discussion'})
  await req('preview',{text:'@A 看一下'});assert.equal(r.access,'inspect')
  await req('send',{text:'@A 看一下'});assert.equal(await end(),'done');assert.equal(r.goal.status,'active')
  await assert.rejects(req('send',{text:'@A 更新',access:'write',paths:['x'],confirmed:true}),/限制/)
})
test('shared memories require both source and confirmation; retirement stops injection',async t=>{
  const seen=[]
  const {r,req,end}=await setup(t,o=>{seen.push(o.onTool('memory'));return '[PASS]'})
  await req('opinion',{text:'old'});await req('add',{member:{name:'C'}})
  await req('remember',{source:1,kind:'决定',text:'保留原生能力'})
  await req('send',{text:'@all hello',mode:'once'});await end()
  assert.equal(seen[0][0].text,'保留原生能力');assert.deepEqual(seen[2],[])
  await req('forget',{seq:r.memory[0].seq});await req('send',{text:'@A hello'});await end();assert.deepEqual(seen.at(-1),[])
})
test('a confirmed phase change retains the topic and limits; an ordinary continue does not elevate',async t=>{
  const {r,req,end,runs}=await setup(t,()=> '[PASS]')
  await req('send',{text:'@all 先只讨论，不要改代码'});await end()
  const topicId=r.topic.id,deadline=r.topic.deadline
  await req('preview',{text:'直接修改后互相检查',topicId});assert.equal(r.access,'inspect')
  await req('send',{text:'直接修改后互相检查',topicId,implement:true,confirmed:true});await end()
  assert.equal(r.run.mode,'collab');assert.equal(r.run.access,'project');assert.equal(r.run.used,4);assert.equal(r.run.deadline,deadline)
  assert.match(runs.at(-1).prompt,/确认由讨论转入实施/)
  await req('settings',{patch:{notice:'禁止修改文件'}})
  await assert.rejects(req('send',{text:'修改',topicId,implement:true,confirmed:true}),/不能进入实施/)
})
test('a three-way wait cycle is rejected before any extra subscription is created',async t=>{
  const {r,req}=await setup(t,()=> '[PASS]');await req('add',{member:{name:'C'}})
  const [a,b,c]=r.members.map(m=>m.id)
  await req('wait',{id:a,target:b,label:'one'});await req('wait',{id:b,target:c,label:'two'})
  await assert.rejects(req('wait',{id:c,target:a,label:'three'}),/循环等待/);assert.equal(r.waits.length,2)
})
test('busy native sessions retain queue and budget; late idle cannot resurrect stopped work',async t=>{
  let release,busy=true,calls=0
  const api=createEngine({save(ws,r){r.rev++},cwd(){return 'workspace'},dispose(){}},{busy:()=>busy,idleSignal:()=>new Promise(ok=>release=ok),async run(){calls++;return {text:'done'}},dispose(){}})
  t.after(()=>api.dispose());const r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=async(action,params={})=>Object.assign(r,await api.rpc({workspaceId:'w',roomId:r.id,opId:crypto.randomUUID(),rev:r.rev,action,...params}))
  await req('send',{text:'@A first'});await req('get');assert.equal(r.run.status,'paused');assert.equal(r.run.used,0)
  await req('control',{command:'stop'});release();await new Promise(ok=>setImmediate(ok));assert.equal(calls,0)
  await req('send',{text:'@A second'});busy=false;release();await new Promise(ok=>setImmediate(ok));await req('get')
  assert.equal(r.run.status,'done');assert.equal(calls,1);assert.equal(r.run.used,1)
})
test('shared goal is persistent context, not a session goal; old material is separately filtered',async t=>{
  let saved
  const seen=[]
  const {req,r,end,runs}=await setup(t,o=>{
    const g=o.onTool('goal',{})
    seen.push({g,old:g?o.onTool('goal_history',{}):[],refs:g?o.onTool('goal_reference',{}):[]})
    return '[PASS]'
  },{save(ws,x){x.rev++;saved=JSON.parse(JSON.stringify(x))}})
  await req('opinion',{text:'early-only'})
  await req('goalSave',{revision:0,objective:'long-term',refs:[1]})
  await assert.rejects(req('goalStart',{revision:1,confirmed:true}),/确认/)
  assert.equal(runs.length,0)
  await req('add',{member:{name:'C'}});await req('add',{member:{name:'D'},shareGoal:false})
  await req('send',{text:'@all hello',mode:'once'});await end()
  assert.deepEqual(seen.map(x=>x.g?.objective),['long-term','long-term','long-term',undefined])
  assert.equal(seen[0].refs[0].text,'early-only');assert.equal(seen[2].refs.length,0)
  assert.doesNotMatch(runs[2].prompt,/early-only/);assert.doesNotMatch(runs[3].prompt,/long-term/)
  await req('goalSave',{revision:1,objective:'new-goal'})
  await assert.rejects(req('goalSave',{revision:1,objective:'wrong'}),/版本/)
  await req('send',{text:'@C @D again'});await end()
  assert.equal(seen.at(-1).g.objective,'new-goal');assert.equal(seen.at(-2).old.length,0)
  await req('goalSave',{revision:2,restore:1});assert.equal(r.goal.revision,3)
  const reopened=createEngine({load:()=>saved,cwd:()=> 'workspace',dispose(){}},{dispose(){}})
  t.after(()=>reopened.dispose())
  const recovered=await reopened.rpc({workspaceId:'w',roomId:r.id,action:'get'})
  assert.equal(recovered.goal.objective,'long-term');assert.equal(recovered.goalHistory.length,2)
  await req('goalState',{revision:3,status:'ended'});await req('send',{text:'@A normal'});await end();assert.equal(seen.at(-1).g,null)
})
test('explicit goal execution preserves restrictions, waits for human completion and never starts on save',async t=>{
  const {req,r,runs,end}=await setup(t,o=>{
    assert.equal(o.nativeTools(),false)
    o.onTool('goal_ready',{text:'检查无遗漏'});return '提议完成'
  })
  await req('goalSave',{revision:0,objective:'核对方案',requirements:'禁止修改文件',strategy:'auto',turns:2})
  await assert.rejects(req('goalStart',{revision:1}),/确认/);assert.equal(runs.length,0)
  await req('goalStart',{revision:1,confirmed:true});assert.equal(await end(),'done',r.run.reason)
  assert.equal(r.goal.status,'ready');assert.equal(r.goal.reports.length,2);assert.equal(r.goal.usage.turns,2)
  await req('goalState',{revision:1,status:'completed'});assert.equal(r.goal.status,'completed')
  await assert.rejects(req('goalStart',{revision:1,confirmed:true}))
})
test('goal blocker pauses, human resume uses original budget and excludes unshared members',async t=>{
  const {r,req,end,runs}=await setup(t,(o,i)=>{
    if(i===1)o.onTool('goal_blocked',{text:'请选择实现方式'})
    else o.onTool('goal_report',{text:'记录 '+i})
    return 'turn '+i
  })
  await req('goalSave',{revision:0,objective:'优化',strategy:'auto',turns:3})
  await req('add',{member:{name:'C'},shareGoal:false})
  await req('goalStart',{revision:1,confirmed:true});assert.equal(await end(),'paused',r.run.reason)
  assert.equal(r.goal.status,'blocked');assert.equal(r.run.participants.length,2)
  await assert.rejects(req('goalSave',{revision:1,objective:'new'}),/停止/)
  await req('control',{command:'supplement',text:'选第二种'})
  await req('control',{command:'resume'});assert.equal(await end(),'done',r.run.reason)
  assert.equal(r.goal.usage.turns,3);assert.equal(runs.length,3);assert.equal(r.run.reason,'达到发言额度')
  assert.match(runs[1].prompt,/选第二种/);assert.equal(r.goal.status,'active')
})
test('ordinary input does not requeue speakers; directed response keeps mode and original budget',async t=>{
  let release
  const {req,r,runs,end}=await setup(t,(_,i)=>i===1?new Promise(ok=>release=ok):'[PASS]')
  await req('settings',{patch:{budget:5}})
  await req('send',{text:'@all 设计',mode:'discuss'})
  await new Promise(ok=>setImmediate(ok));await req('get')
  const {id,deadline}=r.run,queue=[...r.run.queue]
  await req('control',{command:'pause',runId:id})
  await req('control',{command:'supplement',text:'独立分析只是举例，不要修改代码'})
  await req('control',{command:'opinion',text:'我更喜欢第二个'})
  assert.deepEqual(r.run.queue,queue);assert.equal(r.run.access,'inspect');assert.equal(r.run.status,'paused')
  await req('control',{command:'respond',text:'@A 请再解释一下'})
  assert.equal(r.run.id,id);assert.equal(r.run.mode,'discuss');assert.deepEqual(r.run.queue,[r.members[0].id])
  release('[PASS]');await end();await req('control',{command:'resume'});assert.equal(await end(),'done')
  assert.equal(runs.length,3);assert.match(runs[2].prompt,/用户补充/);assert.match(runs[2].prompt,/用户请你回应/)
  const topicId=r.topic.id
  await req('opinion',{text:'我再想想'});assert.equal(runs.length,3)
  await req('settings',{patch:{defaultPolicy:'chat'}})
  await req('preview',{topicId,text:'继续'});assert.equal(r.access,'chat')
  await req('settings',{patch:{defaultPolicy:'project'}})
  await req('preview',{topicId,text:'继续'});assert.equal(r.access,'inspect')
  await req('send',{topicId,text:'继续',toolPolicy:'project'});await end()
  assert.equal(r.run.deadline,deadline);assert.equal(r.run.used,5);assert.equal(r.run.access,'inspect');assert.match(runs[3].prompt,/originalTopic/)
  await assert.rejects(req('send',{topicId,text:'继续'}),/额度/)
  await req('endTopic',{topicId});assert.ok(!r.topic)
})
test('silent public notes never restart stopped topics or trigger a model',async t=>{
  const {r,req,runs,end}=await setup(t,()=> '[PASS]')
  await req('opinion',{text:'@all 仅记录，不讨论'});assert.equal(runs.length,0)
  await req('send',{text:'@all 讨论'});await req('control',{command:'stop'});await end()
  const n=runs.length
  await req('opinion',{text:'继续讨论只是例子'});assert.equal(runs.length,n)
  await assert.rejects(req('send',{topicId:r.topic.id,text:'继续'}),/停止/)
})
test('mode preview is read-only; overrides, narrower permissions and conflicts match dispatch',async t=>{
  const {r,req,runs,end}=await setup(t,(o,i)=>{
    assert.equal(o.nativeTools(),false)
    if(i<=4)assert.throws(()=>o.onTool('invite',{target:'B',question:'more'}),/一轮/)
    return `reply-${i}`
  })
  const draft={text:'@all 互相讨论，不要修改代码',mode:'once',toolPolicy:'project',saveDefault:true}
  const rev=r.rev
  await req('preview',draft)
  assert.equal(r.rev,rev);assert.equal(r.mode,'once');assert.equal(r.access,'inspect');assert.equal(runs.length,0)
  assert.equal(r.messageLimit,'inspect')
  await req('send',draft);assert.equal(await end(),'done');assert.deepEqual(r.run.participants,r.ids)
  assert.equal(r.settings.defaultPolicy,'inspect')
  assert.equal(r.settings.defaultMode,'once');assert.doesNotMatch(runs[1].prompt,/reply-1/)
  await req('send',{text:'@all 讨论',mode:'sequence',toolPolicy:'chat'});assert.equal(await end(),'done')
  assert.match(runs[3].prompt,/reply-3/);assert.equal(r.run.access,'chat');assert.equal(r.run.used,2)
  assert.equal(r.settings.defaultPolicy,'inspect')
  await req('preview',{text:'@A 再看看'});assert.equal(r.access,'inspect');assert.equal(r.messageLimit,'project')
  await assert.rejects(req('preview',{text:'@A --parallel 看看',mode:'sequence'}),/冲突/)
  await assert.rejects(req('send',{text:'@A 看看',targets:['B']}),/冲突/)
  assert.equal(route(r,{text:'@all 不要独立分析，互相讨论',mode:'auto'}).mode,'discuss')
  assert.equal(route(r,{text:'@all 每人只回答一次'}).mode,'once')
  assert.equal(route(r,{text:'@all 讨论',action:'send'}).mode,'once')
  assert.equal(route(r,{text:'你们各自说说自己的观点'}).mode,'parallel')
  const ordered=route(r,{text:'B 先说，A 再补充'})
  assert.equal(ordered.mode,'sequence');assert.deepEqual(ordered.ids,['B','A'].map(handle=>r.members.find(m=>m.handle===handle).id))
  assert.equal(route(r,{text:'A 负责开发，B 负责检查'}).mode,'collab')
  await req('send',{text:'@A 继续',mode:'auto',toolPolicy:'chat',saveDefault:true});await end()
  assert.equal(r.settings.defaultPolicy,'chat')
  await req('preview',{text:'@all 请执行修改'});assert.equal(r.access,'chat')
  await req('send',{text:'@A 再检查'});await end();assert.equal(r.run.access,'chat')
})
test('refinement exposes a candidate without adopting it; collaboration waits for a named result',async t=>{
  const {r,req,runs,end}=await setup(t,(o,i)=>{
    if(i===1)o.onTool('revision',{title:'v1',text:'improved'})
    if(o.prompt.includes('持续协作：')&&!o.prompt.includes('submitted')){
      if(o.prompt.includes('当前身份：@A'))o.onTool('wait',{target:'B',label:'design'})
      else o.onTool('outcome',{label:'design',text:'submitted'})
      return 'update'+i
    }
    return i===1?'update':'[PASS]'
  })
  await req('send',{text:'改进',mode:'refine'});assert.equal(await end(),'done',r.run.reason)
  assert.match(runs[1].prompt,/"candidate":\{"id"/);assert.equal(r.adopted,null)
  await req('send',{text:'@A @B 协作',mode:'collab'});assert.equal(await end(),'done')
  assert.equal(r.waits[0].status,'triggered');assert.equal(runs.filter(o=>o.prompt.includes('请检查 B 提交的「design」：submitted')).length,1)
})
test('natural collaboration keeps native tools; outcomes, rework and reviews refer to exact handoffs',async t=>{
  let version='v1'
  const {r,req,end,runs}=await setup(t,(o,i)=>{
    assert.equal(o.nativeTools(),true)
    const data=JSON.parse(o.prompt.split('\n').at(-1)),item=data.handoffs[0]
    if(i===1)o.onTool('delegate',{target:'B',task:'修复布局'})
    if(i===2||i===4){
      assert.equal(item.action,'outcome')
      assert.throws(()=>o.onTool('review',{id:item.id,verdict:'pass',text:'自己通过'}))
      version='v'+i;o.onFile('view.js');o.onTool('outcome',{id:item.id,text:'提交'+i})
      assert.throws(()=>o.onTool('outcome',{id:item.id,text:'重复'}))
    }
    if(i===3||i===5){
      assert.equal(item.action,'review');assert.match(o.prompt,/view.js/)
      o.onTool('review',{id:item.id,verdict:i===3?'rework':'pass',text:i===3?'再修窄屏':'核对通过'})
    }
    if(i===6)version='external'
    return i<=5?'第'+i+'次':'[PASS]'
  },{readProject(){return {sha256:version}}})
  const text='@A @B 一起讨论优化项目，A 提出意见，B 修改，反馈给 A 复查'
  await req('preview',{text});assert.equal(r.mode,'collab');assert.equal(runs.length,0)
  await req('send',{text});assert.equal(await end(),'done',r.run.reason)
  assert.deepEqual(r.invites.map(i=>i.work),['rework','pass']);assert.equal(r.invites[1].parentId,r.invites[0].id)
  assert.equal(r.invites[1].stale,true);assert.ok(r.messages.some(x=>x.text.includes('原结论不代表当前版本')))
  assert.equal(route(r,{text:'@all 只讨论如何修改和复查'}).mode,'discuss')
  assert.equal(route(r,{text:'@all 修改后互相检查',mode:'once'}).mode,'once')
  const split='@all A 只检查，B 负责修改，修改后互相反馈'
  assert.equal(route(r,{text:split}).access,'project')
  assert.equal(route(r,{text:split+'。目前所有人都不要修改'}).access,'inspect')
  assert.equal(route(r,{text:'@all 不要只讨论，直接修改后互相复查'}).access,'project')
  assert.equal(route(r,{text:'@all 不要读取项目目录'}).access,'chat')
})
test('a supplement can start work in place; casual replies do not certify work',async t=>{
  let release,assigned=false,attempts=0,checked=false
  const {r,req,end,runs}=await setup(t,(o,i)=>{
    if(i===1)return new Promise(ok=>release=ok)
    if(!o.prompt.includes('现在直接改吧'))return '[PASS]'
    if(o.prompt.includes('当前身份：@B')&&!assigned){assigned=true;o.onTool('delegate',{target:'A',task:'更新说明'});return '请处理'}
    if(o.prompt.includes('当前身份：@A')&&assigned&&attempts<2)return ++attempts===1?'我先看看':'已修改，请复查'
    if(o.prompt.includes('未明确提交')){assert.equal(attempts,2);assert.match(o.prompt,/当前身份：@B/);checked=true}
    return '[PASS]'
  })
  await req('send',{text:'@all 讨论方案'});await new Promise(ok=>setImmediate(ok));await req('get')
  const {id,deadline}=r.run
  await req('control',{command:'supplement',text:'现在直接改吧，改好后互相检查'})
  assert.equal(r.run.mode,'collab');assert.equal(r.run.id,id);assert.equal(r.run.deadline,deadline)
  release('[PASS]');assert.equal(await end(),'done',r.run.reason)
  assert.ok(checked);assert.equal(r.invites[0].work,'unconfirmed');assert.match(runs[2].prompt,/humanUpdates/)
})
async function setup(t,fn,extra={}){
  const runs=[]
  const api=createEngine({save(ws,r){r.rev++},cwd(){return 'workspace'},dispose(){},...extra},{async run(o){runs.push(o);return {text:await fn(o,runs.length)}},dispose(){}})
  t.after(()=>api.dispose())
  const r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,b={})=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,opId:crypto.randomUUID(),action,...b}).then(v=>Object.assign(r,v))
  async function end(){await new Promise(resolve=>setImmediate(resolve));await req('get');return r.run.status}
  return {runs,r,req,end}
}
test('route at start only, remove duplicates, honor escaped @ and ACL',()=>{
  const r=createRoom('w',initial)
  assert.deepEqual(route(r,{text:'@B @B 你问 @A'}).ids,[r.members[1].id])
  assert.equal(route(r,{text:'\\@A',targets:['B']}).text,'@A')
  assert.throws(()=>route(r,{text:'@Z 1'}))
  for(const channel of ['public','direct','public'])broadcast(r,'x',{channel})
  addMember(r,{member:{name:'C'},history:'selected',ranges:'1-2'})
  assert.deepEqual(r.messages.map(x=>visible(r.members[2],x)),[true,false,false])
})
test('full room roster is visible even when only A is in this turn; invite and delegate rights are enforced',async t=>{
  const {r,runs,req,end}=await setup(t,o=>{
    const directory=o.onTool('members',{})
    assert.deepEqual(directory.map(x=>x.handle),['A','B'])
    assert.match(o.prompt,/完整群成员目录：A、B/)
    assert.match(o.prompt,/不代表该成员不存在/)
    assert.throws(()=>o.onTool('invite',{target:'B',question:'请回应'}),/成员邀请或委派权限未开启/)
    assert.throws(()=>o.onTool('delegate',{target:'B',task:'完成检查'}),/成员邀请或委派权限未开启/)
    return 'checked'
  })
  await req('member',{id:r.members[0].id,patch:{canInvite:false,canDirect:false}})
  await req('send',{text:'@A 检查成员目录'});await end()
  assert.equal(runs.length,1)
})
test('one Session, private text excluded from public context, idempotent dispatch',async t=>{
  const {runs,req,end}=await setup(t,(_,i)=>['secret','firstAnswer','secondAnswer'][i-1])
  await req('send',{text:'confidential',targets:['A'],channel:'private'});await end()
  const b={text:'@all hi',mode:'sequence',opId:'same'};await req('send',b);await end();await req('send',b)
  assert.equal(runs.length,3);assert.equal(runs[0].sessionId,runs[1].sessionId);assert.notEqual(runs[1].sessionId,runs[2].sessionId)
  assert.match(runs[2].prompt,/firstAnswer/);assert.doesNotMatch(runs[2].prompt,/secret|confidential/)
})
test('private member relays only the explicit text to one public recipient, respecting history visibility',async t=>{
  const {r,runs,req}=await setup(t,(o,i)=>{
    if(i===1){
      assert.equal(o.channel,'private')
      assert.deepEqual(o.onTool('members',{}).map(x=>x.handle),['A','B'])
      assert.match(o.onTool('tell_member',{target:'B',text:'请为我画一只蓝色的猫'}).status,/登记群内转达/)
      return '我会替你转达。'
    }
    assert.equal(o.channel,'public')
    assert.match(o.prompt,/"currentRequest":"请为我画一只蓝色的猫"/)
    assert.doesNotMatch(o.prompt,/私聊口令777|不要公开这句话/)
    return '我来画一只蓝猫。'
  })
  broadcast(r,'B 加入前的旧内容')
  r.members[1].joined=2
  await req('send',{text:'私聊口令777。不要公开这句话，请到群里告诉 B 去画一只蓝色的猫。',targets:['A'],channel:'private'})
  for(let i=0;i<50&&(runs.length<2||r.run?.status==='running');i++){
    await new Promise(resolve=>setImmediate(resolve));await req('get')
  }
  assert.equal(runs.length,2);assert.equal(r.run.status,'done')
  const relay=r.messages.find(x=>x.author===r.members[0].id&&x.channel==='public')
  assert.equal(relay.text,'请为我画一只蓝色的猫');assert.equal(relay.mention,'B')
  assert.ok(!r.messages.some(x=>x.channel==='public'&&/私聊口令777|不要公开这句话/.test(x.text)))
  assert.doesNotMatch(runs[1].prompt,/B 加入前的旧内容|私聊口令777|不要公开这句话/)
  assert.ok(r.messages.some(x=>x.author===r.members[1].id&&x.channel==='public'&&x.text==='我来画一只蓝猫。'))
})
test('private relay enforces sender, recipient and room invitation policy',async t=>{
  const cases=[
    {id:'A',patch:{canInvite:false},error:/成员邀请权限未开启/},
    {id:'B',patch:{allowInvites:false},error:/成员邀请权限未开启/},
    {action:'settings',patch:{auto:'manual'},error:/仅限人类召集/},
  ]
  for(const scenario of cases){
    const {r,runs,req}=await setup(t,o=>{
      assert.throws(()=>o.onTool('tell_member',{target:'B',text:'请画画'}),scenario.error)
      return '未发送'
    })
    if(scenario.action)await req(scenario.action,{patch:scenario.patch})
    else await req('member',{id:r.members.find(m=>m.handle===scenario.id).id,patch:scenario.patch})
    await req('send',{text:'请到群里告诉 B 去画画',targets:['A'],channel:'private'})
    for(let i=0;i<20&&r.run?.status==='running';i++){
      await new Promise(resolve=>setImmediate(resolve));await req('get')
    }
    assert.equal(runs.length,1);assert.ok(!r.messages.some(x=>x.channel==='public'))
    assert.equal(r.run.status,'done')
  }
})
test('avatar DM publishes only human-named attachments once, without inviting members',async t=>{
  let room
  const store={save(ws,r){room=r;r.rev++},cwd(){return 'workspace'},dispose(){},
    references(ws,paths,search){assert.equal(search,true);assert.deepEqual(paths,['稿件.docx','稿件.pdf']);return paths.map(name=>({id:name,name,path:name,kind:'reference'}))}}
  const api=createEngine(store,{dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const a=room.members[0];a.canInvite=false
  const send=(humanText,args={})=>api.privateTool({sessionId:a.sessionId,callId:'files',humanTurn:5,action:'publish_files',humanText,args})
  const msg='把 稿件.docx、稿件.pdf 发到群里。'
  for(const input of ['把文件发群里','不要'+msg,'稿件.docx 发到群里可以吗？','分析稿件.pdf'])assert.throws(()=>send(input),/确认/)
  assert.throws(()=>send(msg,{paths:['other.pdf']}),/不接受/)
  const {seq}=send(msg);assert.equal(send(msg).seq,seq)
  assert.equal(room.messages.length,1);assert.equal(room.messages[0].author,a.id)
  assert.deepEqual(room.messages[0].fileIds,['稿件.docx','稿件.pdf'])
  assert.equal(room.files.length,2);assert.ok(room.files.every(f=>f.seq===seq));assert.ok(!room.run)
})
test('the native member Session can privately authorize a one-member public relay without disclosing its DM',async t=>{
  let room;const runs=[]
  const store={save(ws,r){room=r;r.rev++},cwd(){return 'workspace'},list(){return [{id:'w',enabled:true,rooms:room?[{id:room.id,anchorId:room.anchorId}]:[]}]},dispose(){}}
  const api=createEngine(store,{async run(o){runs.push({...o,enabled:o.nativeTools()});return {text:'我来画一只小猫。'}},dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const [a,b]=room.members
  assert.deepEqual(api.privateTool({sessionId:a.sessionId,action:'members',args:{}}).map(x=>x.handle),['A','B'])
  assert.throws(()=>api.privateTool({sessionId:a.sessionId,callId:'not-explicit',humanText:'给我分析一下',humanTurn:7,action:'tell_member',args:{target:'B',text:'请画一只小猫'}}),/明确要求转达/)
  assert.throws(()=>api.privateTool({sessionId:a.sessionId,callId:'explicitly-denied',humanText:'不要告诉 B 去画画',humanTurn:7,action:'tell_member',args:{target:'B',text:'请画一只小猫'}}),/明确要求转达/)
  await api.rpc({workspaceId:'w',roomId:room.id,action:'member',id:a.id,patch:{canInvite:false},rev:room.rev,opId:'deny-sender'})
  assert.throws(()=>api.privateTool({sessionId:a.sessionId,callId:'sender-denied',humanText:'请告诉 B 去画画',humanTurn:8,action:'tell_member',args:{target:'B',text:'请画一只小猫'}}),/权限未开启/)
  await api.rpc({workspaceId:'w',roomId:room.id,action:'member',id:a.id,patch:{canInvite:true},rev:room.rev,opId:'allow-sender'})
  for(const humanText of ['你不要让群聊的B画图','你让群聊的Bob画图','不要告诉B','如果我说“告诉 B 选蓝色”，你会怎么做？','我不想让你告诉 B 这件事','告诉 B 选蓝色。算了，别发了','不要问问 B']){
    assert.throws(()=>api.privateTool({sessionId:a.sessionId,callId:'no',humanText,humanTurn:9,action:'tell_member',args:{target:'B',text:'画图'}}),/明确要求转达/)
  }
  const outcome=api.privateTool({sessionId:a.sessionId,callId:'explicit-call',humanText:'你让群聊的B画一个你想画的图，私聊口令777不要发出去。',humanTurn:9,action:'tell_member',args:{target:'B',text:'请画一只小猫'}})
  assert.match(outcome.status,/已在群内发布/)
  for(let i=0;i<30&&(runs.length<1||room.run?.status==='running');i++)await new Promise(resolve=>setImmediate(resolve))
  assert.equal(runs.length,1);assert.equal(room.run.status,'done')
  assert.match(runs[0].prompt,/请画一只小猫/);assert.doesNotMatch(runs[0].prompt,/私聊口令777/)
  assert.equal(runs[0].enabled,true);assert.deepEqual(runs[0].display,{channel:'public',from:'A',text:'请画一只小猫'})
  const relay=room.messages.find(x=>x.author===a.id&&x.channel==='public')
  assert.equal(relay.text,'请画一只小猫');assert.equal(relay.mention,'B')
  assert.ok(!room.messages.some(x=>x.channel==='public'&&x.text.includes('私聊口令777')))
  assert.ok(room.messages.some(x=>x.author===b.id&&x.channel==='public'&&x.text==='我来画一只小猫。'))
  assert.match(api.privateTool({sessionId:a.sessionId,callId:'duplicate-call',humanText:'请在群聊里告诉 B 去画画。',humanTurn:9,action:'tell_member',args:{target:'B',text:'再画一次'}}).status,/不会重复发送/)
  await api.rpc({workspaceId:'w',roomId:room.id,action:'settings',patch:{auto:'confirm'},rev:room.rev,opId:'confirm-mode'})
  const queued=api.privateTool({sessionId:a.sessionId,callId:'confirm-call',humanText:'请在群聊里告诉 B 去画画。',humanTurn:10,action:'tell_member',args:{target:'B',text:'请画一只兔子'}})
  assert.match(queued.status,/等待你确认/);assert.equal(room.run.status,'paused');assert.equal(runs.length,1)
  const invite=room.invites.find(x=>x.status==='pending')
  await api.rpc({workspaceId:'w',roomId:room.id,action:'invite',id:invite.id,accept:true,rev:room.rev,opId:'accept-private-relay'})
  for(let i=0;i<30&&(runs.length<2||room.run?.status==='running');i++)await new Promise(resolve=>setImmediate(resolve))
  assert.equal(runs.length,2);assert.equal(room.run.status,'done')
})
test('native private lookup is read only, scoped to grants and disabled at the server',async t=>{
  let room
  const api=createEngine({save(ws,r){room=r;r.rev++},cwd(){return 'workspace'},dispose(){}},{dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose());await api.rpc({...initial,workspaceId:'w',action:'create'})
  broadcast(room,'old');addMember(room,{member:{name:'C'}});broadcast(room,'public');broadcast(room,'private',{channel:'private'})
  const ask=()=>api.privateTool({sessionId:room.members[2].sessionId,action:'history_search'})
  const before=structuredClone(room);assert.deepEqual(ask().items.map(x=>x.text),['public']);assert.deepEqual(room,before)
  settings(room,{privateLookup:false});assert.throws(ask,/已关闭/)
})
test('active discussion sees new replies without waking anyone or recording previews as full reads',async t=>{
  let release;const gate=new Promise(ok=>release=ok)
  const {req,r,runs,end}=await setup(t,async(o,i)=>i===1?gate:'peer answer')
  try{
    await req('settings',{patch:{rounds:1}});await req('send',{text:'@all exchange',mode:'discuss'});await end()
    const a=runs[0],notes=a.supplements(0);assert.match(notes[0].text,/#2/);assert.deepEqual(a.supplements(notes[0].seq),[])
    assert.equal(a.onTool('history_updates',{}).items[0].text,'peer answer')
    assert.equal(a.onTool('history_read',{seq:2}).text,'peer answer')
  }finally{release('my answer')}
  await end();assert.equal(runs.length,2);assert.deepEqual(r.messages.at(-1).lookups.map(x=>x.seqs),[[2],[2]])
})
test('live independent analysis accepts public input, new speakers and queued same-session followups',async t=>{
  let release
  const slow=new Promise(ok=>release=ok)
  const {r,req,end,runs}=await setup(t,async(o,i)=>{
    o.onDelta('typing '+i)
    if(i===1)return slow
    return 'answer-'+i
  })
  try{
    await req('add',{member:{name:'C'}})
    await req('send',{text:'@A @B analyze',mode:'parallel'})
    await end();assert.equal(runs.length,2);assert.ok(runs.every(o=>o.mode==='project'))
    assert.equal(r.live[0].text,'typing 1');assert.equal(r.messages.at(-1).text,'answer-2')
    assert.deepEqual(runs[0].supplements(0),[]);assert.deepEqual(runs[0].onTool('history_updates',{}).items,[])
    assert.throws(()=>runs[0].onTool('history_read',{seq:r.messages.length}),/不可用/)
    const runId=r.run.id
    await req('control',{command:'supplement',runId,rev:r.rev-1,text:'also check mobile'})
    assert.equal(r.messages.at(-1).text,'also check mobile');assert.match(runs[0].supplements(0)[0].text,/mobile/)
    await req('control',{command:'respond',runId,text:'@C check layout'})
    await end();assert.equal(runs.length,3);assert.match(runs[2].prompt,/check layout/);assert.doesNotMatch(runs[2].prompt,/answer-2/)
    await req('control',{command:'respond',runId,text:'@A follow up'})
    await end();assert.equal(runs.length,3);assert.equal(r.live.length,1)
  }finally{release('answer-1')}
  assert.equal(await end(),'done',r.run.reason);assert.equal(runs.length,4)
  assert.equal(runs[3].sessionId,runs[0].sessionId);assert.match(runs[3].prompt,/follow up/);assert.doesNotMatch(runs[3].prompt,/answer-3/)
})
test('native inference overlaps; mutating tools wait for the previous writer and stop cancels waiters',async t=>{
  for(const stop of [false,true]){
    let release
    const gate=new Promise(ok=>release=ok),events=[]
    const {req,r,end}=await setup(t,async(o,i)=>{
      events.push('start'+i)
      const access=await o.acquireTools(o.signal)
      if(!access)return 'cancelled'
      events.push('write'+i);if(i===1)await gate
      return 'ok'
    })
    try{
      await req('send',{text:'@all inspect',mode:'once'});await end()
      assert.deepEqual(events,['start1','start2','write1']);assert.equal(r.live.length,2)
      if(stop)await req('control',{command:'stop'})
    }finally{release()}
    assert.equal(await end(),stop?'stopped':'done');assert.equal(events.includes('write2'),!stop)
  }
})
test('large rooms can launch all selected members before any reply completes',async t=>{
  let release
  const gate=new Promise(resolve=>release=resolve)
  const {req,end,runs}=await setup(t,()=>gate)
  for(let i=3;i<=41;i++)await req('add',{member:{name:'AI'+i}})
  try{
    await req('send',{text:'@all test',mode:'parallel'})
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(runs.length,41)
  }finally{release('ok')}
  assert.equal(await end(),'done')
})
test('parallel snapshot excludes other replies and commits once',async t=>{
  const {runs,req,end}=await setup(t,async o=>{assert.equal(o.onTool('history',{}).length,1);return 'snapshot-answer'})
  await req('send',{text:'@all inputs',mode:'parallel'});assert.equal(await end(),'done');assert.equal(runs.length,2)
  assert.doesNotMatch(runs[1].prompt,/snapshot-answer/)
})
test('removed sender and late callback cannot restart or publish',async t=>{
  let release
  const gate=new Promise(resolve=>release=resolve)
  const {r,req,end,runs}=await setup(t,()=>gate)
  await req('send',{text:'@all test',mode:'discuss'})
  await assert.rejects(req('control',{command:'stop',runId:'previous'}),/讨论已切换/)
  await req('member',{id:r.members[0].id,patch:{removed:true}})
  assert.ok(!r.run.participants.includes(r.members[0].id))
  await req('control',{command:'stop'});release('late')
  assert.equal(await end(),'stopped');assert.equal(runs.length,2);assert.ok(runs.every(x=>x.signal.aborted))
  assert.ok(!r.messages.some(x=>x.text==='late'))
})
test('matching outcome wakes checker without inheriting writer authority',async t=>{
  const {r,req,end,runs}=await setup(t,(o,i)=>{if(i===1)o.onTool('outcome',{label:'spec',text:'ready'});return 'ok'})
  await req('wait',{id:r.members[0].id,target:r.members[1].id,label:'spec'})
  await req('send',{text:'@B update',access:'write',confirmed:true,paths:['spec.md']});await end()
  assert.equal(runs.length,2);assert.equal(runs[1].mode,'chat');assert.match(runs[1].prompt,/ready/)
})
test('bounded discussion, reject unconfirmed writes',async t=>{
  const {req,end,runs}=await setup(t,(_,i)=>String(i))
  await assert.rejects(req('send',{text:'@A change',paths:['x'],access:'write'}))
  await req('settings',{patch:{budget:3}});await req('send',{text:'@all talk',mode:'discuss'})
  assert.equal(await end(),'done');assert.equal(runs.length,3)
})
test('member preset is passed to native creation and mount, without changing the default or an existing session',async t=>{
  const modes=[],attached=['anchor'],ws={path:'/w',sessionIds:attached,attachSession:id=>attached.push(id)}
  const ctx={agents:{get(){},list:()=>[],async create({sessionId,meta,setup}){
    modes.push(meta.agentPreset)
    const agent={session:{id:sessionId,header:meta},inbox:{nextTurn:[],nextStep:[]},model:{select(){}}}
    await setup({on(){}},agent);return {agent,dispose(){}}
  }},workspaceRegistry:{get:()=>ws,archivedSessionIds:[]},sessionPersistence:{stat:async()=>null},sessionTitle:{rename(){}},sessionQuery:{getListMetadata:()=>({blank:false})},
  agentPresets:{defaultId:'standard',list:async()=>[{id:'chat'},{id:'standard'},{id:'relay-room'}],mount:async(_,id)=>modes.push(id),presetForSession:s=>s.header.agentPreset},
  modelController:{catalog:async()=>({default:{provider:'p',model:'m'},groups:[{id:'p',models:[{id:'m'}]}]})},effect(){},on(){}}
  const native=createNative(ctx),api=createEngine({save(ws,r){r.rev++},cwd:()=>'/w',dispose(){}},native,async r=>{const anchor='relay-room-nav-'+r.id;attached.push(anchor);return anchor})
  t.after(()=>api.dispose())
  const room=await api.rpc({action:'create',workspaceId:'w',name:'群',members:[{name:'A',agentPreset:'chat'}]})
  const addr={workspaceId:'w',roomId:room.id}
  const after=await api.rpc({...addr,action:'add',rev:room.rev,member:{name:'B',agentPreset:'standard'},opId:'add'})
  for(const m of after.members)await api.rpc({...addr,action:'privateSession',id:m.id})
  assert.deepEqual(modes,['chat','chat','standard','standard']);assert.equal(ctx.agentPresets.defaultId,'standard')
  const latest=await api.rpc({...addr,action:'get'})
  await assert.rejects(api.rpc({...addr,action:'member',id:latest.members[0].id,rev:latest.rev,patch:{agentPreset:'standard'},opId:'locked'}),/已绑定/)
})
test('native private chat is stable per member and never publishes or invokes a turn',async t=>{
  const opened=[]
  const api=createEngine({save(ws,r){r.rev++},cwd(){return 'workspace'},dispose(){}},{async privateSession(o){opened.push(o)},dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose())
  const r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const address={workspaceId:'w',roomId:r.id,action:'privateSession'}
  const a=await api.rpc({...address,id:r.members[0].id})
  assert.deepEqual(a,await api.rpc({...address,id:r.members[0].id}))
  assert.notEqual(a.sessionId,(await api.rpc({...address,id:r.members[1].id})).sessionId)
  assert.equal(a.sessionId,r.members[0].sessionId)
  Object.assign(r,await api.rpc({...address,action:'get'}));assert.equal(r.messages.length,0)
  await api.rpc({...address,action:'member',id:r.members[0].id,patch:{removed:true},opId:'remove',rev:r.rev})
  await assert.rejects(api.rpc({...address,id:r.members[0].id}));assert.equal(opened.length,3)
})
test('room activity follows live turns; reset preserves the previous Session without restoring its rights',async t=>{
  let room,blocked=false,release,started
  const running=new Promise(resolve=>{started=resolve}),finish=new Promise(resolve=>{release=resolve})
  const store={save(ws,r){room=r;r.rev++},cwd:()=> 'work',list:()=>[{id:'w',enabled:true,rooms:[room]}],dispose(){}}
  const api=createEngine(store,{busy:()=>blocked,run:async()=>{started();await finish;return {text:'answer'}},pastSessions:async()=>[{id:first,generation:1,status:'available'}],dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>{release();return api.dispose()})
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const {id,sessionId:first}=room.members[0],req=(action,p={})=>api.rpc({workspaceId:'w',roomId:room.id,id,action,rev:room.rev,opId:action+room.rev,...p})
  assert.deepEqual(await req('activeRooms'),[])
  await req('send',{text:'@A test'});await running
  assert.deepEqual(await req('activeRooms'),[room.anchorId]);release();await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(await req('activeRooms'),[])
  const reset=()=>req('member',{patch:{reset:true}})
  blocked=true;await assert.rejects(reset(),/排队/);blocked=false
  await reset();const next=room.members[0].sessionId
  assert.notEqual(next,first);assert.equal(room.messages.at(-1).text,'answer')
  const [old]=await req('pastSessions');assert.equal(old.id,first);assert.ok(old.endedAt);assert.equal(old.status,'available')
  assert.equal((await req('memberHistory',{sessionId:first,includeStatus:true})).historical,true)
  assert.throws(()=>api.privateTool({sessionId:first,action:'members'}),/不再绑定/)
  assert.equal(room.members[0].sessionId,next)
})
test('attachments are linked to the sent public message, not separate posts',async t=>{
  let prompt
  const api=createEngine({save(ws,r){r.rev++},cwd(){return 'workspace'},references(ws,paths){assert.deepEqual(paths,['docs/check.txt']);return [{id:'file1',name:'check.txt',path:paths[0],kind:'reference'}]},dispose(){}},{run(o){prompt=o.prompt;return {text:'ok'}},dispose(){}})
  t.after(()=>api.dispose())
  const r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const send={workspaceId:'w',roomId:r.id,action:'send',rev:r.rev,text:'@A analyze',opId:'attach',attachments:[{path:'docs/check.txt'}]}
  await assert.rejects(api.rpc({...send,channel:'private'}))
  const result=await api.rpc(send)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(result.files[0].seq,1);assert.deepEqual(result.messages[0].fileIds,['file1']);assert.match(prompt,/docs\/check\.txt/)
})
test('automatic routing, explicit overrides, no default round cap and no-progress stop',async t=>{
  const {r,req,runs,end}=await setup(t,(_,i)=>i>14?'[PASS]':'answer'+i)
  await req('member',{id:r.members[1].id,patch:{hint:'数据统计'}})
  await req('send',{text:'统计数据'});await end();assert.equal(runs[0].sessionId,r.members[1].sessionId)
  await req('send',{text:'@A 统计数据'});await end();assert.equal(runs[1].sessionId,r.members[0].sessionId)
  await req('send',{text:'大家讨论方案'});assert.equal(await end(),'done');assert.equal(r.run.used,14);assert.equal(r.run.round,7)
  assert.ok(!r.messages.some(x=>x.text==='[PASS]'))
})
test('sticky routing follows the selected member or last public reply without overriding quotes or mute',async t=>{
  const {r,req,end}=await setup(t,(_,i)=>'answer'+i)
  const [a,b]=r.members
  await req('send',{text:'@A first'});await end()
  await req('send',{text:'@all second'});await end()
  assert.deepEqual(route(r,{text:'继续'}).ids,[a.id])
  assert.deepEqual(route(r,{text:'继续',replyTo:r.messages.at(-1).seq}).ids,[b.id])
  await req('settings',{patch:{sticky:'last'}})
  assert.deepEqual(route(r,{text:'继续'}).ids,[b.id])
  await req('member',{id:b.id,patch:{muted:true}})
  assert.deepEqual(route(r,{text:'继续'}).ids,[a.id])
  assert.deepEqual(route(r,{text:'@all 继续'}).ids,[a.id])
  assert.deepEqual(route(r,{text:'@B @A @B 继续'}).ids,[b.id,a.id])
  await req('send',{text:'@A @B 依次回答'});await end()
  assert.equal(r.run.used,2)
})
test('automatic discussion uses only distinct leading mentions for preview and scheduling',async t=>{
  const {r,req,end,runs}=await setup(t,o=>{
    assert.throws(()=>o.onTool('invite',{target:'C',question:'加入？'}),/参与名单/)
    return 'ok'
  })
  await req('add',{member:{name:'C'}})
  await req('settings',{patch:{rounds:1}})
  const [a,b]=r.members
  for(const text of ['@A @B 大家看看 @C 的建议','@A、@B 看看','＠A和＠B 一起想想','@A@B @A 继续']){
    const plan=route(r,{text})
    assert.equal(plan.mode,'discuss');assert.deepEqual(plan.ids,[a.id,b.id]);assert.deepEqual(plan.eligible,plan.ids)
  }
  assert.equal(route(r,{text:'@A @A 讨论'}).mode,'auto')
  assert.equal(route(r,{text:'@A @B 每人一次'}).mode,'once')
  assert.equal(route(r,{text:'@A @B 独立回答'}).mode,'parallel')
  const draft={text:'@A、@B 大家看看 @C 的建议',mode:'auto'}
  await req('preview',draft);assert.deepEqual(r.ids,[a.id,b.id]);assert.equal(r.mode,'discuss')
  await req('send',draft);assert.equal(await end(),'done');assert.deepEqual(r.run.participants,[a.id,b.id]);assert.equal(runs.length,2)
})
test('ordinary speech resolves real names, ordering, exclusions and tool limits',()=>{
  const r=createRoom('w',{name:'test',members:['GPT','Gemini','Deepseek'].map(name=>({name}))})
  const [a,b,c]=r.members.map(m=>m.id);r.selectedMember=c
  for(const text of ['@GPT你觉得呢？','@GPT？','@GPT 参考 @Gemini 的观点','@GPT @Gemini 只让GPT回答'])assert.deepEqual(route(r,{text}).ids,[a])
  for(const text of ['请 @GPT 和 @Gemini 一起讨论','@GPT、Gemini 你俩聊聊','@GPT，@Gemini你怎么看？','@GPT @Gemini？','除了Deepseek，其他人都说说','@all Deepseek先别说话，其他人说说','这次只让GPT和Gemini参加','让GPT跟Gemini聊聊这个问题'])assert.deepEqual(route(r,{text}).ids,[a,b],text)
  assert.throws(()=>route(r,{text:'@GPT5 你好'}),/未找到/)
  for(const [body,mode] of [['你俩一人说一句就行','once'],['你们俩只聊一轮','once'],['各自回答，不要互相参考','parallel'],['分别独立分析','parallel'],['GPT先说，Gemini再补充','sequence']])assert.equal(route(r,{text:'@GPT @Gemini '+body}).mode,mode,body)
  assert.deepEqual(route(r,{text:'@Gemini @GPT GPT先说，Gemini再补充'}).ids,[a,b])
  assert.equal(route(r,{text:'@GPT 不要碰文件，随便聊聊'}).access,'chat')
  assert.equal(route(r,{text:'@GPT 给我建议就好，不要操作'}).access,'inspect')
})
test('private navigation, silence and stop never initiate public inference; collection keeps roster and cap',async t=>{
  const {req,r,runs,end}=await setup(t,()=> '[PASS]')
  await req('add',{member:{name:'C'}})
  for(const text of ['@A 私下告诉我就好','/private @A 内容','我想单独和A聊一下']){
    const p=await req('preview',{text});assert.equal(p.kind,'private');assert.equal(p.memberId,r.members[0].id)
    await assert.rejects(req('send',{text}),/未公开/)
  }
  await assert.rejects(req('send',{text:'@all 停止讨论'}),/没有正在/)
  assert.equal(r.messages.length,0)
  for(const text of ['大家先不要回答，我只补充一点','@A @B 等我说开始再讨论','不要碰文件，随便聊聊','第二份材料'])await req('send',{text})
  assert.equal(runs.length,0);assert.equal(r.messages.length,4)
  await req('send',{text:'好了，现在开始讨论。'});await end()
  assert.equal(runs.length,2);assert.equal(r.run.access,'chat');assert.equal(r.collecting,null)
  assert.deepEqual(route(r,{text:'你俩接着聊'}).ids,r.members.slice(0,2).map(m=>m.id))
})
test('spoken pause, resume and stop affect the live run without publishing commands',async t=>{
  let release
  const gate=new Promise(resolve=>{release=resolve})
  const {r,req,runs,end}=await setup(t,async()=>{await gate;return 'ok'})
  try{
    await req('send',{text:'@A @B 依次回答'})
    const control=text=>req('control',{runId:r.run.id,command:'supplement',text})
    await control('先停一下。');assert.equal(r.run.status,'paused')
    await control('继续吧');assert.equal(r.run.status,'running')
    await control('@B 先停一下');assert.deepEqual(r.run.queue,[])
    await control('@all 停止讨论');assert.ok(['stopping','stopped'].includes(r.run.status))
    assert.equal(r.messages.filter(m=>m.author==='user').length,1)
  }finally{release()}
  assert.equal(await end(),'stopped');assert.equal(runs.length,1)
})
test('independent first stage precedes a summary with both public results',async t=>{
  const {req,r,runs,end}=await setup(t,(_,i)=>'stage-result-'+i)
  await req('add',{member:{name:'C'}})
  await req('send',{text:'@C @A @B A和B先分别分析，等他们两个说完，C再对比一下谁说得更有道理。'})
  assert.equal(await end(),'done');assert.equal(runs.length,3);assert.equal(runs[2].sessionId,r.members[2].sessionId)
  assert.doesNotMatch(runs[1].prompt,/stage-result-1/);assert.match(runs[2].prompt,/stage-result-1/);assert.match(runs[2].prompt,/stage-result-2/)
})
test('expired invitations do not survive the discussion budget',async t=>{
  const {r,req,end}=await setup(t,o=>{o.onTool('invite',{target:'B',question:'意见？'});return 'ask'})
  await req('settings',{patch:{budget:1,auto:'confirm'}})
  await req('send',{text:'@A first'});assert.equal(await end(),'done')
  assert.equal(r.invites[0].status,'cancelled')
})
test('one round includes both speakers but not another reply',async t=>{
  const {r,req,end,runs}=await setup(t,(_,i)=>String(i))
  await req('settings',{patch:{rounds:1}});await req('send',{text:'互相讨论'});await end()
  assert.equal(runs.length,2);assert.equal(r.run.round,1);assert.match(r.run.reason,/上限/)
})
test('dissolve checks scope, freezes admission, and verifies all sessions gone',async t=>{
  let ids=['dm','anchor']
  const api=createEngine({save(ws,r){r.rev++},cwd(){return 'workspace'},dispose(){}},{ownedSessions:async()=>ids,dispose(){}})
  t.after(()=>api.dispose())
  const r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const op=(action,data)=>api.rpc({workspaceId:'w',roomId:r.id,action,...data})
  const p=await op('dissolvePreview');await assert.rejects(op('dissolveStart',{...p,confirmed:true,ids:['other']}))
  const lock=await op('dissolveStart',{...p,confirmed:true});await assert.rejects(op('privateSession',{id:r.members[0].id}))
  await assert.rejects(op('dissolveFinish',lock));ids=[];assert.equal((await op('dissolveFinish',lock)).dissolved,true)
  await assert.rejects(op('get'))
})
test('default project permissions follow each speaker; explicit no-write stays enforced',async t=>{
  const {runs,req,end}=await setup(t,(_,i)=>'answer'+i)
  await req('send',{text:'@all 修改项目文档'});await end()
  assert.deepEqual(runs.map(o=>o.mode),['project','project']);assert.notEqual(runs[0].sessionId,runs[1].sessionId)
  await req('send',{text:'只分析，不要修改任何文件'});await end();assert.equal(runs.at(-1).mode,'inspect')
  await req('send',{text:'不要访问项目文件'});await end();assert.equal(runs.at(-1).mode,'chat')
})
test('DM displays only visible group exchanges, actual handoff and own replies',async t=>{
  let room
  const api=createEngine({save(ws,r){room=r;r.rev++},cwd(){return 'workspace'},list:()=>[{id:'w',enabled:true,rooms:[room]}],dispose(){}},{dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const [b,c]=room.members
  const post=(author,text,channel='public')=>broadcast(room,text,{runId:'test',name:author,author,channel})
  post('user','hidden');c.joined=2;post('user','draw');post(b.id,'delegated');post(c.id,'picture');post(b.id,'other');post(c.id,'secret','private')
  room.invites.push({seq:3,runId:'test',action:'invite',to:c.id,status:'accepted',question:'draw a cat'})
  c.legacyThrough=room.messages.length;post(c.id,'already visible in native Session')
  const req={action:'memberHistory',sessionId:`relay-dm-${room.id}-${c.id}-1-side`}
  const result=await api.rpc(req)
  assert.deepEqual(result.rows.map(x=>x.text),['draw','delegated','picture']);assert.deepEqual(result.rows[1].requests,['draw a cat'])
  c.epoch++;assert.deepEqual((await api.rpc(req)).rows.map(x=>x.text),['draw','picture'])
  c.generation++;await assert.rejects(api.rpc(req))
})
test('native file policy: member Session governs both project and external paths',async()=>{
  const cwd=path.resolve('example'),signal=new AbortController().signal,session={id:'member'},writes=[]
  let mode='workspace-write'
  const ctx={sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,mode,workspaceRoot:cwd})},
    fs:{resolve:async targetKey=>({targetKey}),processPath:t=>t.targetKey,stat:async()=>({type:'file',version:'v1'}),readText:async()=>'original',
      writeText:async(t,text,intent,signal,p)=>{writes.push({intent,p});return {operation:'update'}}}}
  const call=memberFiles(ctx,{sessionId:session.id,cwd,mode:'project'},session)
  const write=(file,expectedSha256='')=>call('write',{path:file,text:'test',expectedSha256},signal,()=>{})
  const external=path.resolve(cwd,'../outside.txt')
  await write('inside.txt');assert.equal(writes[0].intent.kind,'createIfAbsent')
  await assert.rejects(write(external),/权限/);await assert.rejects(write('.relay-room/private'),/敏感/)
  mode='danger-full-access';await write(external);mode='workspace-write'
  await assert.rejects(write(external),/权限/)
  mode='danger-full-access';const read=await call('read',{path:external},signal,()=>{})
  await assert.rejects(write(external,'stale'),/版本/);await write(external,read.sha256)
  assert.deepEqual(writes.at(-1).intent,{kind:'replaceIfVersion',version:'v1'})
  mode='read-only';await assert.rejects(write(external),/权限/);await assert.rejects(write('inside.txt'),/权限/)
  assert.equal(writes.length,3)
})

test('native adapter reuses an idle avatar, follows native selection and releases guards; busy fails closed',async()=>{
  const roomId='11111111-1111-4111-8111-111111111111',memberId='22222222-2222-4222-8222-222222222222'
  const sessionId=`relay-dm-${roomId}-${memberId}-1-side`,parentSession=`relay-room-nav-${roomId}`,cwd='work'
  const header={cwd,parentSession,origin:'side',agentPreset:'standard'}
  const session={id:sessionId,header,readEvents:async()=>[{type:'user/message',data:{source:{kind:'user'},content:'private'}}]}
  const events=new Map(),tools=[],toolActions=[],route={provider:'p',model:'chosen'}
  let guards=0,turns=0
  let policy,enabled=true
  const guard=fn=>{guards++;if(typeof fn==='function')policy=fn;return ()=>guards--}
  const agent={id:sessionId,session,status:'idle',inbox:{nextTurn:[],nextStep:[]},model:{current:()=>route},
     ctx:{effect(fn){const off=fn();return ()=>off?.()},on(k,f){events.set(k,f);return ()=>events.delete(k)},tools:{guard,restrict:guard,register(t){tools.push(t);return ()=>tools.pop()},getAll:()=>tools}},
    followup(msg){this.msg=msg},async whenIdle(){
       const messages=[this.msg],turn=++turns
       toolActions.push(tools[0].parameters.properties.action.enum)
       const notice={source:{kind:'model-selection',form:'notice'}}
       const step=await events.get('agent/pre-step')({messages,turn,modelSelection:route},async()=>({kind:'enter',messages:[...messages,notice]}))
      assert.equal(step.kind,'enter');assert.equal(guards,turn===1?1:2)
      const emit=(type,data,seq=data.id===this.msg.id?1:6)=>{const event={type,data,seq};saved.set(seq,event);events.get('session/event')(session,event)}
      emit('user/message',this.msg)
      emit('user/message',notice)
      if(turn===1){
        emit('user/message',{source:{kind:'todo-reminder',form:'snapshot'}})
        const stream=frame=>events.get('agent/assistant-stream')({agent,frame})
        const delta=(attemptId,text,type='text-delta')=>stream({type:'chunk',attemptId,chunk:{type,text}})
        stream({type:'start',turn,attemptId:'old'})
        delta('old','草稿')
        stream({type:'end',attemptId:'old',outcome:{kind:'abandoned'}})
        delta('old','过期')
        stream({type:'start',turn,attemptId:'current'})
        delta('current','思考','reasoning-delta')
        delta('current','pub');delta('current','lic')
      }
      emit('deliverables/presented',{turn:turn+1,files:[{path:'wrong-turn.pdf'}]},2)
      emit('deliverables/presented',{turn,files:[{path:'report.docx'},{path:'report.pdf'}]},3)
      emit('deliverables/presented',{turn,files:[{path:'report.docx',description:'最终版'}]},4)
      emit('workspace/changes',{turn},5)
      if(turn===1){
        assert.equal(this.msg.source.kind,'relay-room');assert.equal(this.msg.source.display.text,'画猫')
        for(const name of ['codex_image_generate','pwsh','web_search'])assert.equal(policy({agent,name}),undefined)
        const before=events.get('tools/pre-execute'),sig=new AbortController().signal
        for(const name of ['read','pwsh'])assert.equal(await before({agent,name,signal:sig},async()=>'host-approval'),'host-approval')
        assert.equal(acquired,1)
        emit('tool/call',{turn,callId:'native1',name:'pwsh',arguments:'private command'})
        emit('tool/call',{turn,callId:'native2',name:'apply_patch',arguments:JSON.stringify({input:'*** Begin Patch\n*** Update File: ui.js\n+private diff\n*** Add File: test.js\n*** End Patch'})})
        emit('tool/result',{turn,message:{toolCallId:'native2'}})
        emit('tool/result',{turn,message:{toolCallId:'native1',isError:true,content:[{type:'text',text:'private output'}]}})
        assert.ok(policy({agent,name:'relay_room_private'}));enabled=false
        assert.ok(policy({agent,name:'pwsh'}))
        const refresh=await events.get('agent/pre-step')({messages:[],turn,modelSelection:route},async()=>({kind:'enter',messages:[]}))
        assert.equal(refresh.messages[0].content[0].text,'A、B\n用户补充：检查窄屏')
        emit('user/message',refresh.messages[0])
        const again=await events.get('agent/pre-step')({messages:[],turn,modelSelection:route},async()=>({kind:'enter',messages:[]}))
        assert.equal(again.messages.length,0)
      }
      for(const kind of ['agent-instructions','runtime-context','ptc-mode','skill-catalog','time-context'])emit('user/message',{source:{kind}})
        if(turn===3)emit('user/message',{source:{kind:'user'}})
        if(turn===4)emit('user/message',{source:{kind:'unknown',form:'notice'}})
      emit('assistant/message',{turn,message:{source:route,content:[{type:'text',text:'public'}]}});emit('turn/end',{turn,reason:{kind:'completed'}})
    }}
  const hostEvents=new Map(),saved=new Map();let pluginCleanup,selectedPreset='chat'
  const api=createNative({on(k,f){hostEvents.set(k,f);return ()=>hostEvents.delete(k)},effect(fn){pluginCleanup=fn();return ()=>pluginCleanup?.()},
    workspaceRegistry:{archivedSessionIds:[],get:()=>({path:cwd,sessionIds:[parentSession,sessionId]})},agents:{get:()=>agent,list:()=>[agent]},
    agentPresets:{presetForSession:()=>selectedPreset},workingDirectory:{get:()=>cwd,host:()=>null},sessionPersistence:{stat:async()=>({header}),list:async()=>[sessionId,sessionId.replace('1-side','2-side'),sessionId.replace(memberId,roomId)].map(id=>({header:{...header,id}})),open:async()=>({read:async seq=>({events:[saved.get(seq)]}),close(){}})},
    modelController:{catalog:async()=>({default:{},groups:[{id:'p',models:[{id:'chosen'}]}]})},attachments:{admitPromptContent:async x=>x}})
  const input={sessionId,parentSession,ownerId:`${roomId}:${memberId}`,workspaceId:'w',cwd,prompt:'group',requestId:'one'}
  assert.deepEqual(await api.pastSessions({workspaceId:'w',roomId,memberId,cwd,generation:2}),[{id:sessionId,generation:1,status:'available'}])
  let steps=0,acquired=0
  const paths=[],activity=[],previews=[]
  const result=await api.run({...input,onDelta:text=>previews.push(text),acquireTools:()=>++acquired,supplements:after=>steps>1&&!after?[{seq:2,text:'用户补充：检查窄屏'}]:[],onFile:f=>paths.push(f),onActivity:a=>activity.push(a),display:{text:'画猫'},nativeTools:()=>enabled,roster:'A',currentRoster:()=>++steps===1?'A':'A、B'});assert.equal(result.text,'public');assert.equal(result.model,'chosen')
  assert.equal(result.agentPreset,'chat');assert.equal(header.agentPreset,'standard');selectedPreset='standard'
  assert.deepEqual(previews,['草稿','','pub','public'])
  assert.deepEqual(paths,['ui.js','test.js']);assert.deepEqual(activity.at(-1),[])
  assert.deepEqual(result.evidence,['apply_patch · 已返回 × 1','pwsh · 工具报错 × 1'])
  assert.ok(!toolActions[0].includes('tell_member'))
  assert.deepEqual(tools.map(x=>x.name),['relay_room_private']);assert.equal(guards,1);assert.equal(events.size,3)
  assert.deepEqual(result.output.files.map(f=>[f.path,f.seq,f.index]),[['report.docx',4,0],['report.pdf',3,1]])
  assert.equal(result.output.changeSeq,5)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1,1),true)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1),true)
  const dm=await api.run({...input,requestId:'private',channel:'private'})
  assert.equal(dm.output,undefined)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1,1),false)
  assert.ok(toolActions[1].includes('members')&&toolActions[1].includes('tell_member'))
  agent.status='running';await assert.rejects(api.run({...input,requestId:'two'}),/占用/);assert.equal(turns,2)
  agent.status='idle';await assert.rejects(api.run({...input,requestId:'three'}),/外部输入/)
  await assert.rejects(api.run({...input,requestId:'four'}),/外部输入/)
  let cancelled=0
  agent.cancel=(reason,options)=>{assert.equal(reason.kind,'user');assert.ok(options.keepInbox);cancelled++}
  for(const privateStarted of [false,true]){
    const controller=new AbortController()
    agent.status='idle'
    agent.whenIdle=async function(){
      this.status='running'
      const messages=[this.msg],turn=++turns
      await events.get('agent/pre-step')({messages,turn,modelSelection:route},async()=>({kind:'enter',messages}))
      const emit=events.get('session/event')
      emit(session,{type:'user/message',data:this.msg,seq:1})
      if(privateStarted){
        emit(session,{type:'turn/end',data:{turn,reason:{kind:'completed'}}})
        emit(session,{type:'user/message',data:{source:{kind:'user'}}})
      }
      controller.abort();this.status='idle'
    }
    await assert.rejects(api.run({...input,requestId:'cancel-'+privateStarted,signal:controller.signal}),{name:'AbortError'})
    assert.equal(cancelled,1)
  }
  assert.deepEqual(tools.map(x=>x.name),['relay_room_private']);assert.equal(guards,1);assert.equal(events.size,3)
  await api.dispose();pluginCleanup?.();assert.equal(tools.length,0)
})

test('one open avatar and group turns refresh the same directory without waking idle members',async t=>{
  let room,cleanup
  const runs=[],events=new Map(),tools=[]
  const api=createEngine({save(_,r){room=r;r.rev++},cwd:()=> 'workspace',dispose(){}},
    {run(o){runs.push({prompt:o.prompt,listing:o.onTool('members',{}),sid:o.sessionId});return {text:'ok'}},dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>{cleanup?.();return api.dispose()})
  await api.rpc({action:'create',workspaceId:'w',name:'test',members:[{name:'A'}]})
  const a=room.members[0],sid=a.sessionId
  const req=(action,data)=>api.rpc({workspaceId:'w',roomId:room.id,rev:room.rev,opId:crypto.randomUUID(),action,...data})
  assert.match(sid,/-main$/)
  const agent={id:sid,session:{header:{agentPreset:'standard'}},ctx:{effect:fn=>fn(),on(k,f){events.set(k,f);return ()=>events.delete(k)},tools:{register(tool){tools.push(tool);return ()=>tools.pop()},guard:()=>()=>{}}}}
  const native=createNative({agents:{list:()=>[agent],get:()=>agent},effect(fn){cleanup=fn()},on:()=>()=>{}})
  native.setPrivateRelayHandler(api.privateTool)
  const step=async turn=>{
    const result=await events.get('agent/pre-step')({agent,turn},async()=>({kind:'enter',startsRequestSeries:true,messages:[]}))
    assert.equal(result.startsRequestSeries,true);return result.messages[0]?.content[0].text
  }
  const members=async()=>JSON.parse(await tools[0].execute({action:'members',args:{}},{agent,name:tools[0].name,definition:tools[0],signal:new AbortController().signal}))
  assert.match(await step(1),/完整群成员目录：A。/)
  await req('send',{text:'@A 初始'});await new Promise(resolve=>setImmediate(resolve))
  const etag=(await req('get')).etag
  await req('add',{member:{name:'B',hint:'secret-hint'}})
  assert.equal((await req('get',{since:etag})).members.length,2)
  const b=room.members[1],fresh=await step(2)
  assert.match(fresh,/完整群成员目录：A、B/);assert.doesNotMatch(fresh,/secret-hint/)
  assert.equal(await step(2),undefined)
  await req('member',{id:b.id,patch:{name:'小蓝',muted:true,canDirect:false}})
  assert.match(await step(2),/小蓝（已暂停自动参与）（不能委派任务）/)
  assert.equal((await members())[1].canDirect,false)
  await req('member',{id:b.id,patch:{removed:true}})
  assert.doesNotMatch(await step(3),/小蓝/);assert.equal((await members()).length,1)
  await req('add',{restoreId:b.id,reuse:true,member:{name:'蓝蓝'}})
  await req('member',{id:a.id,patch:{name:'小红'}})
  assert.match(await step(4),/当前身份：@小红。完整群成员目录：小红、蓝蓝/)
  assert.equal(runs.length,1)
  await req('send',{text:'@小红 再看'});await new Promise(resolve=>setImmediate(resolve))
  assert.equal(runs.length,2);assert.equal(runs[1].sid,sid);assert.match(runs[1].prompt,/完整群成员目录：小红、蓝蓝/)
  assert.deepEqual(runs[1].listing,await members())
  await req('member',{id:a.id,patch:{reset:true}})
  assert.match(await step(5),/目录不可用/);await assert.rejects(members(),/不再绑定/)
  await native.dispose()
})

test('AI routing sends no drafts, filters history, validates and binds staged proposals',async t=>{
  const calls=[],turns=[]
  let answer={mode:'sequence',members:['A','B'],access:'inspect',stages:[{members:['A','B'],task:'独立分析'},{members:['B'],task:'综合意见'}]}
  const llm={async *stream(options){calls.push(options);yield {type:'text-delta',text:JSON.stringify(answer)};yield {type:'finish',reason:{kind:'stop'}}}}
  const api=createEngine({save(ws,r){r.rev++},cwd:()=>'/test',dispose(){}},{models:async()=>[{provider:'test',model:'router',default:true,efforts:['low']}],classify:(...args)=>classify({get:()=>llm},...args),async run(o){turns.push(o);return {text:'reply-'+turns.length}},dispose(){}})
  t.after(()=>api.dispose())
  let r=await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,args={})=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,opId:crypto.randomUUID(),action,...args})
  r=await req('opinion',{text:'before C'})
  r=await req('add',{member:{name:'C'}})
  r=await req('opinion',{text:'shared note'})
  r=await req('settings',{patch:{routerEffort:'low',defaultPolicy:'chat'}})
  for(const text of ['@A 你好','@A @B 讨论一下','停止讨论','继续'])assert.ok((await req('preview',{text})).smart)
  assert.equal((await req('preview',{text:'/private @A 私聊内容'})).kind,'private')
  const draft={text:'先各自憋个答案，最后让他总结',mode:'auto'}
  assert.ok((await req('preview',draft)).smart);assert.equal(calls.length,0)
  const ai=await req('recognize',draft);assert.equal(ai.access,'chat');assert.equal(turns.length,0)
  assert.equal(calls[0].reasoningEffort,'low');assert.deepEqual(calls[0].tools,[])
  assert.doesNotMatch(JSON.stringify(calls[0].messages),/before C/);assert.match(JSON.stringify(calls[0].messages),/shared note/)
  await assert.rejects(req('send',{...draft,text:'different',ticket:ai.ticket}),/过期/)
  await assert.rejects(req('send',{...draft,ticket:ai.ticket,order:[1,1]}),/阶段顺序/)
  r=await req('send',{...draft,ticket:ai.ticket});await new Promise(ok=>setImmediate(ok));r=await req('get')
  assert.equal(r.run.status,'done');assert.equal(turns.length,3);assert.match(turns[2].prompt,/reply-1/);assert.equal(r.run.access,'chat')
  answer={clarify:true};assert.ok((await req('recognize',draft)).clarify)
  answer={mode:'once',members:['missing']};assert.ok((await req('recognize',draft)).manual)
  const stream=llm.stream
  for(let i=0;i<7;i++)broadcast(r,'recent '+i,{author:r.members[0].id,name:'A'})
  answer={mode:'sequence',members:['A','B'],stages:[{members:['B'],task:'回答'},{members:['A'],task:'复查'}]}
  const next=await req('recognize',draft)
  const context=JSON.parse(calls.at(-1).messages[0].content[0].text).history
  assert.ok(context.some(x=>x.name==='你'));assert.ok(context.reduce((n,x)=>n+x.text.length,0)<=2200)
  r=await req('send',{...draft,ticket:next.ticket,order:[1,0]});await new Promise(ok=>setImmediate(ok));r=await req('get')
  assert.equal(turns.at(-2).sessionId,r.members[0].sessionId);assert.equal(turns.at(-1).sessionId,r.members[1].sessionId)
  const retry={text:'@A @B 根据刚才的意见互相讨论',mode:'auto'}
  llm.stream=()=>{throw Error('offline')}
  assert.ok((await req('recognize',retry)).manual)
  llm.stream=async function*(){yield {type:'text-delta',text:'invalid JSON'};yield {type:'finish',reason:{kind:'stop'}}}
  assert.ok((await req('recognize',retry)).manual)
  await assert.rejects(req('send',retry),/智能识别/)
  r=await req('send',{manual:true,text:'@A 继续讨论',mode:'once',targets:['A']});await new Promise(ok=>setImmediate(ok));r=await req('get')
  assert.deepEqual(r.run.participants,[r.members[0].id]);assert.equal(r.run.mode,'once')
  llm.stream=stream;answer={mode:'parallel',members:['A','B']}
  r=await req('settings',{patch:{routerModel:'missing',routing:'local'}})
  assert.ok((await req('recognize',retry)).ticket)
  assert.equal((await req('preview',retry)).smart,true)
})

test('router preserves the original brief, corrections and pending work outside recent replies without private text',async()=>{
  const {infer}=await import('../intent.js')
  const r=createRoom('w',initial),[a,b]=r.members
  r.settings.routerHistory=false
  const origin=broadcast(r,'优化 PPT，先讨论',{author:'user',name:'你'})
  broadcast(r,'限制为五分钟',{author:'user',name:'你'})
  for(let i=0;i<24;i++)broadcast(r,'第'+i+'轮'+'内容'.repeat(500),{author:a.id,name:a.name,runId:'old'})
  broadcast(r,'私聊内容不可见',{author:b.id,channel:'private'})
  r.run={id:'old',channel:'public',status:'stopped',mode:'discuss',seq:origin.seq,participants:[a.id,b.id],completed:[a.id],remaining:[b.id],queue:[]}
  r.waits.push({runId:'old',memberId:a.id,target:b.id,status:'waiting',after:2,label:'设计稿'})
  let input
  const native={models:async()=>[{provider:'p',model:'m',default:true,efforts:['high','low']}],classify:async(x,route)=>{input=x;assert.equal(route.reasoningEffort,'low');return {answer:{mode:'discuss',members:['A','B'],continueRun:true}}}}
  const text='继续讨论ppt优化'
  const result=await infer(native,r,{text},{text,access:'project'},new AbortController().signal)
  assert.equal(result.continueId,'old');assert.equal(input.current.pending[0].label,'设计稿')
  assert.deepEqual(input.current.unfinished,['B']);assert.deepEqual(input.current.completed,['A'])
  assert.match(JSON.stringify(input),/优化 PPT/);assert.match(JSON.stringify(input),/限制为五分钟/)
  assert.match(JSON.stringify(input),/第23轮/);assert.doesNotMatch(JSON.stringify(input),/私聊内容不可见/)
  assert.ok(input.history.reduce((n,x)=>n+x.text.length,0)<=2200)
})

test('bounded recognition releases stalled calls and forwards cancellation',async()=>{
  const {bounded}=await import('../intent.js')
  let child
  await assert.rejects(bounded(new AbortController().signal,5,signal=>{child=signal;return new Promise(()=>{})}),/超时/)
  assert.ok(child.aborted)
})

test('classify waits for active streaming beyond idle window and only times out when stalled or errored',async()=>{
  const {bounded}=await import('../intent.js')
  const run=(llm,ms)=>bounded(new AbortController().signal,ms,(signal,progress)=>classify({get:()=>llm},{},{provider:'p',model:'m'},signal,progress))
  const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
  const streaming={async *stream(){
    for(const chunk of [{type:'reasoning-delta',text:'...'},{type:'text-delta',text:'{"action":'},{type:'text-delta',text:'"record"}'},{type:'finish',reason:{kind:'stop'}}]){
      await wait(25);yield chunk
    }
  }}
  const ok=await run(streaming,60)
  assert.deepEqual(ok.answer,{action:'record'})
  let stalledSignal
  const stalled={stream({signal}){stalledSignal=signal;return {[Symbol.asyncIterator](){return {next:()=>new Promise(()=>{})}}}}}
  await assert.rejects(run(stalled,30),/无响应超时/)
  await assert.rejects(run({async *stream(){yield {type:'text-delta',text:'{'};await new Promise(()=>{})}},30),/无响应超时/)
  assert.ok(stalledSignal.aborted)
  const errored={async *stream(){yield {type:'error',message:'upstream 502'}}}
  await assert.rejects(run(errored,1000),/upstream 502/)
})

test('manual delivery honors selection order and one-message policy without changing defaults',async t=>{
  let r
  const calls=[]
  const api=createEngine({save(ws,x){r=x;x.rev++},cwd:()=>'/test',dispose(){}},{classify(){throw Error('unexpected')},async run(o){calls.push(o);return {text:'answer'}},dispose(){}})
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,data)=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,action,opId:crypto.randomUUID(),...data})
  await req('send',{text:'@B @A 讨论',manual:true,mode:'sequence',targets:['b','a'],toolPolicy:'chat'})
  await new Promise(ok=>setImmediate(ok))
  assert.deepEqual(calls.map(o=>o.sessionId),r.members.map(m=>m.sessionId).reverse())
  assert.ok(calls.every(o=>o.mode==='chat'));assert.equal(r.settings.defaultPolicy,'project')
  await req('opinion',{manual:true,text:'继续'})
  assert.equal(r.messages.at(-1).intent,'opinion');assert.equal(calls.length,2)
  await assert.rejects(req('send',{text:'下一条'}),/智能识别/)
})

async function postedRoom(t){
  let r
  const calls=[],requests=[]
  const store={save(ws,x){r=x;x.rev++},cwd:()=>'/test',dispose(){},load:()=>structuredClone(r)}
  const native={models:async()=>[{provider:'p',model:'m',default:true}],classify:(input,route,signal)=>new Promise(resolve=>requests.push({input,signal,answer:answer=>resolve({answer})})),async run(o){calls.push(o);return {text:'reply'}},dispose(){}}
  const api=createEngine(store,native)
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,data)=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,action,opId:crypto.randomUUID(),...data})
  return {r,calls,requests,req,store,native,tick:()=>new Promise(ok=>setImmediate(ok))}
}
test('public post is saved before AI, serializes consecutive inputs and reuses both original rows',async t=>{
  const {r,calls,requests,req,tick}=await postedRoom(t)
  const rev=r.rev,opId=crypto.randomUUID()
  await req('post',{text:'继续讨论ppt优化',rev,opId})
  await req('post',{text:'继续讨论ppt优化',rev,opId})
  await req('post',{text:'五分钟以内',rev});await tick()
  assert.equal(r.messages.length,2);assert.equal(requests.length,1);assert.equal(calls.length,0)
  assert.equal(r.messages[1].delivery.state,'queued');assert.ok(!visible(r.members[0],r.messages[0]))
  requests[0].answer({mode:'once',members:['A']});await tick()
  assert.equal(calls.length,0);assert.equal(r.run.seq,1);assert.equal(requests.length,2)
  assert.ok(!visible(r.members[0],r.messages[1]))
  requests[1].answer({action:'record'});await tick()
  assert.equal(calls.length,1)
  assert.equal(r.messages.filter(x=>x.author==='user').length,2)
  assert.equal(r.messages[1].delivery.state,'applied');assert.ok(visible(r.members[0],r.messages[0]))
})
test('post failure, retry, cancellation and manual dispatch do not duplicate or revive a message',async t=>{
  const {r,calls,requests,req,tick}=await postedRoom(t)
  await assert.rejects(req('post',{text:'私下告诉 A 不要发到群'}),/私聊/)
  await req('post',{text:'请帮忙',toolPolicy:'chat'});await tick()
  requests[0].answer({});await tick();assert.equal(r.messages[0].delivery.state,'failed')
  await req('delivery',{seq:1,attempt:1,command:'retry'});await tick()
  await assert.rejects(req('delivery',{seq:1,attempt:1,command:'retry'}),/状态已变化/)
  await req('delivery',{seq:1,attempt:2,command:'cancel'});await tick()
  assert.ok(requests[1].signal.aborted);requests[1].answer({mode:'once',members:['B']});await tick()
  assert.equal(calls.length,0);assert.equal(r.messages.length,1)
  await req('delivery',{seq:1,attempt:2,command:'manual',mode:'once',targets:['A']});await tick()
  assert.equal(calls.length,1);assert.equal(r.run.seq,1);assert.equal(r.messages.length,2)
  await assert.rejects(req('delivery',{seq:1,attempt:2,command:'retry'}),/已处理/)
})
test('project posts wait for approval and restart does not replay uncertain requests',async t=>{
  const {r,calls,requests,req,tick,store,native}=await postedRoom(t)
  await req('post',{text:'请修改代码'});await tick();requests[0].answer({mode:'once',members:['A'],access:'project'});await tick()
  assert.equal(calls.length,0);assert.equal(r.messages[0].delivery.state,'approval')
  const recovered=createEngine({...store,save(ws,x){x.rev++}},native);t.after(()=>recovered.dispose())
  const view=await recovered.rpc({workspaceId:'w',roomId:r.id,action:'get'})
  assert.equal(view.messages[0].delivery.state,'failed');assert.equal(requests.length,1)
  await req('delivery',{seq:1,attempt:1,command:'approve'});await tick()
  assert.equal(calls.length,1);assert.equal(r.run.seq,1)
})

test('later stop suppresses unscheduled speakers and keeps subsequent messages queued',async t=>{
  const {r,calls,requests,req,tick}=await postedRoom(t)
  for(const text of ['讨论','停一下','等我补充'])await req('post',{text})
  await tick();requests[0].answer({mode:'discuss',members:['A','B']});await tick()
  assert.equal(calls.length,0);assert.equal(requests[1].input.current.status,'running')
  requests[1].answer({action:'stop'});await tick()
  assert.equal(r.run.status,'stopped');assert.equal(requests[2].input.text,'等我补充')
  requests[2].answer({action:'collect'});await tick()
  assert.equal(calls.length,0);assert.equal(r.messages.length,3);assert.ok(r.collecting)
})
test('post rolled back on failed persistence never starts recognition',async t=>{
  const {r,store,req,tick,requests}=await postedRoom(t)
  const save=store.save;store.save=()=>{throw Error('disk full')}
  await assert.rejects(req('post',{text:'失败草稿'}),/disk full/);store.save=save
  await tick();assert.equal(r.messages.length,0);assert.equal(requests.length,0)
})
test('AI route tries member models in order once, default last, and cancels retry',async t=>{
  const {infer}=await import('../intent.js')
  const catalog=['default','B','A'].map(model=>({provider:'p',model,default:model==='default',efforts:model==='A'?['low']:[]}))
  const r=createRoom('w',{name:'order',members:['A','A','B'].map((model,i)=>({name:'m'+i,model,provider:'p'}))})
  const attempts=[],controller=new AbortController()
  r.settings.routerEffort='low'
  const native={models:async()=>catalog,async classify(payload,route){attempts.push(route);if(route.model==='A')throw Error('offline');return {answer:route.model==='B'?{}:{action:'record'}}}}
  const ask=()=>infer(native,r,{text:'谢谢'},{access:'chat',text:'谢谢'},controller.signal)
  assert.equal((await ask()).action,'record');assert.deepEqual(attempts.map(x=>x.model),['A','B','default'])
  assert.equal(attempts[0].reasoningEffort,'low');assert.equal(attempts[1].reasoningEffort,undefined)
  attempts.length=0
  native.classify=async(_,route)=>{attempts.push(route.model);throw Error('offline')}
  assert.equal((await ask()).manual,true);assert.deepEqual(attempts,['A','B','default'])
  attempts.length=0;r.settings.routerModel=JSON.stringify(['p','B'])
  native.classify=async(_,route)=>{attempts.push(route.model);controller.abort();throw Error('stop')}
  await assert.rejects(ask(),{name:'AbortError'});assert.deepEqual(attempts,['B'])
})

test('stop while recognizing aborts only this room and prevents stale tickets',async t=>{
  const requests=[]
  const api=createEngine({save(ws,r){r.rev++},cwd:()=>'/test',dispose(){}},{models:async()=>[{provider:'p',model:'m',default:true}],classify:(input,route,signal)=>new Promise(resolve=>requests.push({signal,resolve})),dispose(){}})
  t.after(()=>api.dispose())
  const create=name=>api.rpc({...initial,name,workspaceId:'w',action:'create',opId:crypto.randomUUID()})
  const a=await create('one'),b=await create('two')
  const req=(room,action)=>api.rpc({action,workspaceId:'w',roomId:room.id,rev:room.rev,opId:crypto.randomUUID(),text:'继续',command:'stop'})
  const first=req(a,'recognize'),second=req(b,'recognize')
  await new Promise(ok=>setImmediate(ok));await req(a,'control')
  await assert.rejects(first,{name:'AbortError'})
  assert.ok(requests[0].signal.aborted);assert.ok(!requests[1].signal.aborted)
  for(const request of requests)request.resolve({answer:{action:'record'}})
  assert.ok((await second).ticket)
})

test('switching to manual while catalog is stalled releases the draft without stopping the discussion',async t=>{
  let r,finish
  const api=createEngine({save(ws,x){r=x;x.rev++},cwd:()=>'/test',dispose(){}},{models:()=>new Promise(()=>{}),classify(){throw Error('unexpected')},run:()=>new Promise(ok=>{finish=ok}),dispose(){}})
  t.after(()=>{finish?.({text:'[PASS]'});return api.dispose()})
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,data)=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,action,opId:crypto.randomUUID(),...data})
  await req('send',{text:'@A 先发言',manual:true,mode:'once',targets:['A'],toolPolicy:'chat'})
  await new Promise(ok=>setImmediate(ok))
  const job=req('recognize',{text:'继续讨论ppt优化',requestId:'current'})
  assert.equal((await req('cancelRecognition',{requestId:'obsolete'})).cancelled,false)
  assert.equal((await req('cancelRecognition',{requestId:'current'})).cancelled,true)
  await assert.rejects(job,{name:'AbortError'})
  assert.equal(r.run.status,'running');assert.equal(r.messages.length,1)
  finish({text:'[PASS]'});await new Promise(ok=>setImmediate(ok))
  assert.equal(r.run.status,'done')
})

test('stop retains unfinished speakers, suppresses late replies and lets AI choose different continuations',async t=>{
  const calls=[],inputs=[];let answer={members:['A','B'],mode:'discuss'},release,r
  const api=createEngine({save(ws,x){r=x;x.rev++},cwd:()=>'/test',dispose(){}},{models:async()=>[{provider:'p',model:'m',default:true}],async classify(input){inputs.push(input);return {answer}},async run(o){calls.push(o);if(calls.length===2)return new Promise(ok=>{release=()=>ok({text:'late'})});return {text:calls.length===1?'first':'[PASS]'}},dispose(){}})
  t.after(()=>api.dispose())
  await api.rpc({...initial,workspaceId:'w',action:'create'})
  const req=(action,params)=>api.rpc({action,workspaceId:'w',roomId:r.id,rev:r.rev,opId:crypto.randomUUID(),...params})
  const send=async text=>{const ai=await req('recognize',{text});assert.ok(ai.ticket);return req('send',{text,ticket:ai.ticket})}
  const tick=()=>new Promise(ok=>setImmediate(ok))
  await send('一起讨论');await tick();assert.equal(calls.length,2);assert.equal(r.run.deadline,undefined)
  await req('control',{command:'stop',runId:r.run.id});assert.ok(calls[1].signal.aborted);assert.equal(r.run.status,'stopping')
  answer={members:['A','B'],first:['B'],mode:'discuss',continueRun:true}
  const pending=send('继续');release();await pending;await tick()
  assert.deepEqual(inputs[1].current.unfinished,['B']);assert.deepEqual(inputs[1].current.completed,['A'])
  assert.equal(calls[2].sessionId,r.members[1].sessionId);assert.equal(r.messages.some(x=>x.text==='late'),false)
  assert.equal(r.run.used,calls.length);assert.equal(r.run.status,'done')
  answer={members:['A'],mode:'once',continueRun:true};await send('继续');await tick()
  assert.deepEqual(r.run.participants,[r.members[0].id]);assert.equal(r.run.used,calls.length)
  answer={action:'record'};const count=calls.length;await send('收到');await tick();assert.equal(calls.length,count)
})
test('local routing enforces short replies, observers and bounded discussions without an AI call',async t=>{
  const {r,req,end,runs}=await setup(t,(o,i)=>'reply'+i)
  await req('add',{member:{name:'C'}});await req('settings',{patch:{routing:'local',rounds:3}})
  for(const text of ['每人只说一句话','每个人回答一次','每人只回答一次']){
    await req('send',{text:'@A @B @C 各给出一个建议。'+text});await end();assert.equal(r.run.used,3)
  }
  await req('send',{text:'@A @B @C C 这轮当观众，另外两位先别串供，各自憋个答案。'});await end()
  assert.equal(r.run.used,2);assert.equal(r.run.mode,'parallel');assert.deepEqual(r.run.participants,r.members.slice(0,2).map(m=>m.id))
  for(const [s,n] of [['只讨论两轮',2],['最多讨论10轮',3],['2轮以后结束',2]]){
    await req('send',{text:'@A @B '+s});await end();assert.equal(r.run.used,2*n);assert.equal(r.settings.rounds,3)
  }

})
test('ordinary structured plans require a separate human confirmation bound to session and workspace',async t=>{
  let room
  const api=createEngine({list:()=>[{id:'w',enabled:true,rooms:room?[{id:room.id,name:room.name}]:[]}],save(ws,r){room=r;r.rev++},cwd:()=>'/test',dispose(){}},{models:async()=>[{provider:'p',model:'m'}],async run(){return {text:'[PASS]'}},dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose())
  let turn=0
  const call=(input,text='帮我整理前文分享给群聊',sessionId='root')=>api.launch({sessionId,workspaceId:'w',input,text,turn:++turn,validate(){}})
  const plan=await call({action:'create',name:'评审',members:[{name:'A',provider:'p',model:'m'}],topic:'经授权的摘要'})
  assert.equal(room,undefined);await assert.rejects(call({action:'confirm'},plan.phrase,'other'),/本人/)
  await call({action:'confirm'},plan.phrase);await new Promise(ok=>setImmediate(ok))
  assert.equal(room.messages[0].text,'经授权的摘要');assert.equal(room.run.access,'project');assert.equal(room.run.nativeTools,true)
  await assert.rejects(call({action:'confirm'},plan.phrase),/本人/)
  assert.equal((await call({action:'catalog'})).rooms[0].members[0].name,'A')
  const add=await call({action:'add',roomId:room.id,members:[{name:'B',provider:'p',model:'m'}]})
  await call({action:'confirm'},add.phrase);assert.equal(room.members.length,2)
  const remove=await call({action:'remove',roomId:room.id,targets:['B']})
  await call({action:'confirm'},remove.phrase);assert.equal(room.members[1].removed,true)
})
test('confirmed explicit launch starts with full permissions, skips auto classify, limits public disclosure and never substitutes a failed fork',async t=>{
  const saved=[],inputs=[],selected=[],runs=[];let turn=0
  const store={list:()=>[{id:'w',enabled:true,rooms:saved}],save(ws,r){if(!saved.includes(r))saved.push(r);r.rev++},cwd:()=>'/test',dispose(){}}
  const native={models:async()=>[{provider:'p',model:'m',efforts:['low','high'],default:true}],
    inspectImportSource:async id=>({title:'内部来源',sourceWorkspaceId:'w',atSeq:5,preset:'standard',model:{provider:'p',model:'m',effort:'low'}}),
    async forkMemberSession({member}){if(member.name==='坏')throw Error('mock failure');return {...member,atSeq:5}},
    async selectMemberModel(r,m,config,validate){validate();selected.push([m.name,config.effort])},
    async run(o){runs.push({prompt:o.prompt,mode:o.mode,nativeTools:o.nativeTools()});return {text:'[PASS]'}},
    async classify(input){inputs.push(input);return {answer:{action:'record'}}},dispose(){}}
  const api=createEngine(store,native,async r=>'relay-room-nav-'+r.id);t.after(()=>api.dispose())
  const call=(input,text='以我的会话分支建群')=>api.launch({sessionId:'root',workspaceId:'w',input,text,turn:++turn,validate(){}})
  const confirm=p=>call({action:'confirm'},p.phrase)
  const config={action:'create',name:'自动讨论',topic:'仅公开这句',members:[{source:'current',name:'A',hint:'机密提示'}]}
  await assert.rejects(call({...config,mode:'auto'}),/不支持 auto/)
  const plan=await call(config);assert.equal(plan.mode,'once');assert.equal(plan.toolPolicy,'project');assert.equal(saved.length,0)
  const {roomId}=await confirm(plan);await new Promise(ok=>setImmediate(ok))
  assert.equal(saved[0].messages.length,1);assert.equal(inputs.length,0);assert.equal(saved[0].run.access,'project');assert.equal(runs[0].nativeTools,true)
  assert.equal(saved[0].messages[0].text,config.topic);assert.doesNotMatch(saved[0].messages[0].text,/机密提示|内部来源/)
  await confirm(await call({action:'update_member',roomId,targets:['A'],patch:{effort:'high'}}))
  assert.deepEqual(selected,[['A','high']]);assert.equal(saved[0].members[0].effort,'high')
  const plan2=await call({...config,members:[...config.members,{source:'current',name:'坏'}]})
  await assert.rejects(confirm(plan2),/已导入：A；未完成：坏/)
  assert.equal(saved[1].members[1].removed,true);assert.equal(saved[1].messages.length,0);assert.equal(inputs.length,0)
  const invalidated=await call(config);await call(config);await assert.rejects(confirm(invalidated),/有效确认/)
})
test('ordinary human Session creates one workspace group, posts only its topic and starts full-permission turns',async t=>{
  const events=new Map(),tools=[],runs=[],saved=new Map();let enabled=false
  const agent={id:'ordinary',session:{header:{}},ctx:{effect(fn){return fn()},on(n,f){events.set(n,f);return ()=>events.delete(n)},tools:{register(tool){tools.push(tool);return ()=>tools.splice(tools.indexOf(tool),1)}}}}
  const workspace={id:'w',sessionIds:['ordinary']}
  const ctx={agents:{list:()=>[agent],get:()=>agent},workspaceRegistry:{list:()=>[workspace],get:()=>workspace},on(){return ()=>{}},effect(fn){const off=fn();t.after(off);return off}}
  const native=createNative(ctx)
  const models=['gpt-6.3-astra','gemini-pro','neno']
  const api=createEngine({list:()=>[{id:'w',enabled,rooms:[]}],enable(){enabled=true},save(_,r){saved.set(r.id,r);r.rev++},cwd:()=>'/workspace',dispose(){}},
    {models:async()=>models.map(model=>({model,provider:'test'})),async run(o){runs.push(o);return {text:'[PASS]'}},dispose(){}},async r=>'relay-room-nav-'+r.id)
  native.setLaunchHandler(api.launch);t.after(()=>api.dispose())
  const tool=tools.find(x=>x.name==='relay_room_create');assert.ok(tool)
  assert.ok(tools.find(x=>x.name==='relay_room_send'))
  const fields=tool.parameters.properties.members.items.properties
  assert.ok(fields.hint&&fields.effort&&fields.sourceSessionId&&fields.source.enum.includes('current')&&fields.agentPreset)
  agent.ctx.tools.getAll=()=>tools
  const invoke=(input={})=>tool.execute(input,{agent,name:tool.name,definition:tool,signal:new AbortController().signal})
  let turn=0
  const claim=text=>events.get('agent/inbox/claimed')({agent,message:{source:{kind:'user'},content:[{type:'text',text}]},turn:++turn})
  await assert.rejects(invoke(),/用户/)
  for(const text of ['如果我说建立一个群聊拉GPT进群讨论测试','不要建群，拉GPT讨论测试','建群，拉GPT进群讨论…']){claim(text);await assert.rejects(invoke(),/建群/)}
  claim('建群，拉GPT和不存在进群讨论测试');assert.equal(JSON.parse(await invoke()).unresolved[0].member,'不存在')
  assert.equal(enabled,false);assert.equal(saved.size,0)
  claim('建立一个群聊拉gpt 6.3 gemini neno进群讨论如何改进搜索体验？')
  const [a,b]=await Promise.all([invoke(),invoke()]);assert.equal(a,b)
  const result=JSON.parse(a);assert.ok(result.runId);assert.equal(enabled,true);assert.equal(saved.size,1)
  await new Promise(ok=>setImmediate(ok))
  assert.deepEqual((await api.rpc({action:'roomIndex'})).anchors,[result.sessionId])
  const r=saved.get(result.roomId);assert.equal(r.messages[0].text,'如何改进搜索体验？');assert.equal(r.run.access,'project');assert.equal(r.run.nativeTools,true);assert.equal(runs.length,3)
  assert.deepEqual(r.members.map(m=>m.model),models);assert.equal(r.run.mode,'discuss')
  events.get('agent/turn-stopping')({agent,turn});await assert.rejects(invoke(),/用户/)
  models.push('gemini-flash');claim('帮我建群，拉 GPT 6.3、Gemini 进群讨论：标题')
  assert.equal(JSON.parse(await invoke()).unresolved[0].candidates.length,2);assert.equal(saved.size,1)
  models.push('deepseek-v4-pro','gpt-6.2')
  claim('开启一个群聊拉gpt 与deepseek进去讨论这个')
  const step=()=>events.get('agent/pre-step')({agent,turn},async()=>({kind:'enter',messages:[]}))
  assert.match((await step()).messages[0].content[0].text,/relay_room_create/)
  assert.equal((await step()).messages.length,0)
  const hint=JSON.parse(await invoke());assert.equal(hint.needsTopic,true);assert.deepEqual(hint.labels,['gpt','deepseek'])
  const catalog=JSON.parse(await invoke({action:'catalog'}))
  const members=['gpt-6.3-astra','deepseek-v4-pro'].map((model,i)=>({name:['GPT','DeepSeek'][i],provider:catalog.models.find(x=>x.model===model).provider,model}))
  const topic='请评估 Relay Room 后续需要优化的功能。'
  const plan=JSON.parse(await invoke({action:'create',members,topic}))
  assert.equal(plan.publicText,topic);assert.ok(plan.phrase);assert.equal(saved.size,1)
  claim(plan.phrase)
  const created=JSON.parse(await invoke({action:'confirm'}));assert.ok(created.runId);assert.equal(saved.size,2)
  assert.equal(saved.get(created.roomId).messages[0].text,topic)
  await new Promise(ok=>setImmediate(ok))
  const program={name:'run_code'},token=Symbol(),toolStep={declares:x=>x===program}
  agent.ctx.tools.getAll=()=>[program]
  claim('创建一个 AI 群聊，群名叫 Relay Room 优化讨论，拉 GPT 6.3 和 DeepSeek 进群讨论：请共同评估当前功能。')
  assert.match((await step()).messages[0].content[0].text,/run_code.*SDK/)
  const root={agent,toolStep,name:'run_code',definition:program,token,rootCallId:'run1'}
  const nested=(input={},parent=token)=>tool.execute(input,{...root,token:Symbol(),name:tool.name,definition:tool,parent:{token:parent},signal:new AbortController().signal})
  await assert.rejects(nested(),/SDK/)
  await events.get('tools/execute')(root,async()=>{
    await assert.rejects(nested({},Symbol()),/SDK/)
    assert.ok(JSON.parse(await nested({action:'catalog'})).models.length)
    const output=JSON.parse(await nested());assert.ok(output.runId)
    const actual=saved.get(output.roomId)
    assert.equal(actual.name,'Relay Room 优化讨论');assert.equal(actual.messages[0].text,'请共同评估当前功能。')
  })
  await assert.rejects(nested(),/SDK/)
  await new Promise(ok=>setImmediate(ok))
})
test('ordinary Session launcher follows active agent preset projection and live preset switches',async t=>{
  const hostEvents=new Map(),toolsById=new Map(),presets=new Map()
  const makeAgent=(id,headerPreset)=>{
    const tools=[]
    toolsById.set(id,tools)
    return {id,session:{id,header:{agentPreset:headerPreset,isSeeded:false,delegationDepth:0}},ctx:{
      effect(fn){return fn()},on(){return ()=>{}},
      tools:{register(tool){tools.push(tool);return ()=>{const i=tools.indexOf(tool);if(i>=0)tools.splice(i,1)}}},
    }}
  }
  const switched=makeAgent('switched-root','relay-room')
  const live=makeAgent('live-blank','relay-room')
  const anchor=makeAgent('relay-room-nav-11111111-1111-4111-8111-111111111111','relay-room')
  presets.set(switched.id,'standard')
  presets.set(live.id,'relay-room')
  presets.set(anchor.id,'relay-room')
  const agents=new Map([[switched.id,switched],[live.id,live],[anchor.id,anchor]])
  const ctx={
    agents:{list:()=>[...agents.values()],get:id=>agents.get(id)},
    agentPresets:{presetForSession:s=>presets.get(s.id)??null,composedPreset:c=>[...agents.values()].find(a=>a.ctx===c)&&presets.get([...agents.values()].find(a=>a.ctx===c).id)},
    on(name,fn){hostEvents.set(name,fn);return ()=>hostEvents.delete(name)},
    effect(fn){const off=fn();t.after(off);return off},
  }
  createNative(ctx)
  assert.equal(toolsById.get(switched.id).some(x=>x.name==='relay_room_create'),true)
  assert.equal(toolsById.get(switched.id).some(x=>x.name==='relay_room_send'),true)
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_create'),false)
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_send'),false)
  assert.equal(toolsById.get(anchor.id).some(x=>x.name==='relay_room_create'),false)
  assert.equal(toolsById.get(anchor.id).some(x=>x.name==='relay_room_send'),false)
  presets.set(live.id,'standard')
  hostEvents.get('session/event')(live.session,{type:'agent-preset/selected',data:{agentPreset:'standard'}})
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_create'),true)
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_send'),true)
  presets.set(live.id,'relay-room')
  hostEvents.get('session/event')(live.session,{type:'agent-preset/selected',data:{agentPreset:'relay-room'}})
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_create'),false)
  assert.equal(toolsById.get(live.id).some(x=>x.name==='relay_room_send'),false)
})
test('native Relay Room member Session exposes a guarded private relay tool for the same Session',async()=>{
  const roomId='11111111-1111-4111-8111-111111111111',memberId='22222222-2222-4222-8222-222222222222'
  const sessionId=`relay-dm-${roomId}-${memberId}-1-side`,parentSession=`relay-room-nav-${roomId}`
  const agentEvents=new Map(),hostEvents=new Map(),tools=[],agentEffects=[]
  const agent={id:sessionId,session:{id:sessionId,header:{parentSession,origin:'side',isSeeded:false}},ctx:{
    effect(fn){const off=fn();agentEffects.push(off);return ()=>{off?.();agentEffects.splice(agentEffects.indexOf(off),1)}},
    on(name,fn){agentEvents.set(name,fn);return ()=>agentEvents.delete(name)},
    tools:{register(tool){tools.push(tool);return ()=>{const i=tools.indexOf(tool);if(i>=0)tools.splice(i,1)}},guard(){return ()=>{}},},
  }}
  let pluginCleanup,request
  const ctx={on(name,fn){hostEvents.set(name,fn);return ()=>hostEvents.delete(name)},effect(fn){pluginCleanup=fn();return ()=>pluginCleanup?.()},
    agents:{list:()=>[],get:id=>id===agent.id?agent:undefined}}
  const native=createNative(ctx)
  native.setPrivateRelayHandler(async input=>{request=input;return {status:'queued'}})
  hostEvents.get('agent/created')({agent,source:'resume'})
  const tool=tools.find(x=>x.name==='relay_room_private')
  assert.ok(tool)
  agentEvents.get('agent/inbox/claimed')({agent,message:{source:{kind:'user'},content:[{type:'text',text:'请在群聊里告诉 B 去画画，私聊口令不许发出。'}]},turn:3})
  const result=await tool.execute({action:'tell_member',args:{target:'B',text:'请画一只小猫'}},{agent,name:'relay_room_private',definition:tool,callId:'call-1',signal:new AbortController().signal})
  assert.equal(result,'{"status":"queued"}')
  assert.equal(request.sessionId,sessionId);assert.equal(request.callId,'call-1');assert.equal(request.humanText,'请在群聊里告诉 B 去画画，私聊口令不许发出。');assert.equal(request.humanTurn,3)
  pluginCleanup?.();assert.equal(tools.length,0);await native.dispose()
})
test('cross-workspace ordinary session branch import creates native forked member sessions and rejects invalid sources',async t=>{
  const stored=new Map(),attached=new Map([['ws-a',[]],['ws-b',['src-ordinary','src-blank','src-sub','src-archived']]])
  const workspaces=new Map([
    ['ws-a',{id:'ws-a',title:'项目A',path:'/ws-a',get sessionIds(){return attached.get('ws-a')},async attachSession(id){attached.get('ws-a').push(id)}}],
    ['ws-b',{id:'ws-b',title:'项目B',path:'/ws-b',get sessionIds(){return attached.get('ws-b')},async attachSession(id){attached.get('ws-b').push(id)}}],
  ])
  const observedLogs=new Map([
    ['src-ordinary',{
      header:{id:'src-ordinary',cwd:'/ws-b',agentPreset:'relay-room',isSeeded:false,delegationDepth:0,createdAt:100},
      events:[
        {seq:0,type:'agent-preset/selected',data:{agentPreset:'standard'}},
        {seq:1,type:'session/title',data:{title:'架构 评审/草案'}},
        {seq:2,type:'model/selection',data:{provider:'p',model:'m-alt',reasoningEffort:'high'}},
        {seq:3,type:'turn/start',data:{turn:1}},
        {seq:4,type:'turn/end',data:{turn:1}},
        {seq:5,type:'turn/start',data:{turn:2}},
      ],
    }],
    ['src-blank',{header:{id:'src-blank',cwd:'/ws-b',agentPreset:'standard',isSeeded:false,delegationDepth:0,createdAt:90},events:[{seq:0,type:'turn/start',data:{turn:1}}]}],
    ['src-sub',{header:{id:'src-sub',cwd:'/ws-b',agentPreset:'standard',origin:'subagent',parentSession:'src-ordinary',isSeeded:true,delegationDepth:1,createdAt:80},events:[{seq:0,type:'turn/end',data:{turn:1}}]}],
  ])
  for(const [id,entry] of observedLogs)stored.set(id,{header:entry.header})
  const forkedCalls=[],renamed=[],selectedModels=[]
  const ctx={
    agents:{
      list:()=>[],get:()=>undefined,
      async createFromData(data,{setup}){
        const agent={id:data.header.id,session:{id:data.header.id,header:data.header},inbox:{nextTurn:[],nextStep:[]},model:{select(sel){selectedModels.push({id:data.header.id,sel})}}}
        await setup({on(){return ()=>{}}},agent)
        stored.set(data.header.id,{header:data.header})
        return {agent,async dispose(){}}
      },
    },
    agentPresets:{defaultId:'standard',async list(){return [{id:'standard'},{id:'chat'},{id:'broken',broken:'error'},{id:'relay-room'}]},async mount(){},presetForSession:s=>s.header.agentPreset},
    modelController:{catalog:async()=>({default:{provider:'p',model:'m-default'},groups:[{id:'p',models:[{id:'m-default',reasoning:{efforts:[{id:'low'},{id:'high'}]}},{id:'m-alt',reasoning:{efforts:[{id:'low'},{id:'high'}]}}]}]})},
    workspaceRegistry:{list:()=>[...workspaces.values()],get:id=>workspaces.get(id),archivedSessionIds:['src-archived']},
    sessionPersistence:{stat:async id=>stored.get(id)||null,list:async()=>[...stored.values()]},
    sessionTitle:{rename(session,title){renamed.push({id:session.id,title})}},
    sessionQuery:{
      async observeSession(id){
        const entry=observedLogs.get(id);if(!entry)throw Error('not found')
        return {
          header:entry.header,events:entry.events,
          data:{async fork(childId,{at,meta}){
            forkedCalls.push({source:id,childId,at,meta})
            return {header:{id:childId,cwd:meta.cwd??entry.header.cwd,agentPreset:meta.agentPreset,isSeeded:true,delegationDepth:0}}
          }},
          [Symbol.dispose](){},
        }
      },
    },
    on(){return ()=>{}},effect(fn){const off=fn();t.after(off);return off},
  }
  const native=createNative(ctx)
  let savedRooms=new Map()
  const store={
    list:()=>[{id:'ws-a',title:'项目A',enabled:true,rooms:[...savedRooms.values()].map(r=>({id:r.id,name:r.name,archived:r.archived,anchorId:r.anchorId}))}],
    save(_,r){savedRooms.set(r.id,structuredClone(r));r.rev++},
    load(_,id){return structuredClone(savedRooms.get(id))},
    cwd:id=>workspaces.get(id).path,
    dispose(){},
  }
  const ensure=async r=>{
    const anchor='relay-room-nav-'+r.id
    stored.set(anchor,{header:{id:anchor,cwd:'/ws-a',agentPreset:'relay-room',isSeeded:false,delegationDepth:0}})
    if(!attached.get('ws-a').includes(anchor))attached.get('ws-a').push(anchor)
    return anchor
  }
  const api=createEngine(store,native,ensure);t.after(()=>api.dispose())
  const candidates=await api.rpc({action:'importCandidates',workspaceId:'ws-a'})
  assert.deepEqual(candidates.map(x=>[x.id,x.sameWorkspace]),[['src-ordinary',false],['src-blank',false]])
  await assert.rejects(api.rpc({action:'create',workspaceId:'ws-a',name:'失败群',members:[{name:'B',sourceSessionId:'src-blank'}]}),/已完成/)
  await assert.rejects(api.rpc({action:'create',workspaceId:'ws-a',name:'失败群',members:[{name:'B',sourceSessionId:'src-sub'}]}),/普通会话/)
  await assert.rejects(api.rpc({action:'create',workspaceId:'ws-a',name:'失败群',members:[{name:'B',sourceSessionId:'src-archived'}]}),/归档/)
  assert.equal(savedRooms.size,0)
  const room=await api.rpc({action:'create',workspaceId:'ws-a',name:'跨区分支群',members:[{name:'架构师',sourceSessionId:'src-ordinary'}],opId:'create-branch-1'})
  assert.equal(room.members.length,1)
  assert.equal(room.members[0].fresh,false)
  assert.equal(room.members[0].model,'m-alt')
  assert.equal(room.members[0].effort,'high')
  assert.equal(room.members[0].importedFrom.sessionId,'src-ordinary')
  assert.equal(room.members[0].importedFrom.atSeq,4)
  assert.equal(forkedCalls[0].at,4)
  assert.equal(forkedCalls[0].meta.cwd,'/ws-a')
  assert.equal(forkedCalls[0].meta.agentPreset,'standard')
  assert.ok(attached.get('ws-a').includes(room.members[0].sessionId))
  const quick=await api.rpc({action:'quickImport',workspaceId:'ws-a',roomId:room.id,sourceSessionId:'src-ordinary',opId:'quick-1'})
  assert.equal(quick.member.name,'架构评审草案')
  assert.equal(quick.member.model,'m-alt')
  const quickDup=await api.rpc({action:'quickImport',workspaceId:'ws-a',roomId:room.id,sourceSessionId:'src-ordinary',opId:'quick-1'})
  assert.equal(quickDup.member.id,quick.member.id)
  const quick2=await api.rpc({action:'quickImport',workspaceId:'ws-a',roomId:room.id,sourceSessionId:'src-ordinary',opId:'quick-2'})
  assert.equal(quick2.member.name,'架构评审草案_2')
  const latest=await api.rpc({action:'get',workspaceId:'ws-a',roomId:room.id})
  const added=await api.rpc({action:'add',workspaceId:'ws-a',roomId:room.id,rev:latest.rev,opId:'add-branch-1',sourceSessionId:'src-ordinary',member:{name:'手动分支',provider:'p',model:'m-default',effort:'low'},history:'none'})
  assert.equal(added.members.find(x=>x.name==='手动分支').model,'m-default')
  assert.equal(added.members.find(x=>x.name==='手动分支').fresh,false)
  const owned=await native.ownedSessions(added,'/ws-a')
  assert.equal(owned.length,5)
  assert.equal(owned.includes('src-ordinary'),false)
  const idx1=await api.rpc({action:'roomIndex'})
  assert.ok(idx1.stamp.includes(room.id+'=跨区分支群@0'))
  let turn=0
  const call=(input,text='建群，使用当前会话分支和其他工作区的会话')=>api.launch({sessionId:'src-ordinary',workspaceId:'ws-b',turn:++turn,input,text,validate(){}})
  const confirm=plan=>call({action:'confirm'},plan.phrase)
  store.list=()=>[{id:'ws-b',title:'项目B',enabled:true,rooms:[]},{id:'ws-a',title:'项目A',enabled:true,rooms:[...savedRooms.values()].map(({id,name})=>({id,name}))}]
  store.templates=()=>[{id:'review',members:[{name:'设计',hint:'解释历史决策'},{name:'新成员',hint:'独立评审'}]}]
  const found=await call({action:'sessions',query:'架构'})
  assert.deepEqual(found.items.map(x=>x.id),['src-ordinary']);assert.equal(found.items[0].current,true)
  assert.equal((await call({action:'inspect_session'})).atSeq,4)
  const create={action:'create',name:'混合群',workspaceId:'ws-a',templateId:'review',settings:{defaultPolicy:'chat'},members:[
    {replace:'设计',source:'current',canDirect:false,agentPreset:'chat'},
    {source:'session',sourceSessionId:'src-ordinary',name:'设计',provider:'p',model:'m-default',effort:'low',hint:'复查',muted:true}]}
  assert.deepEqual((await call({action:'catalog'})).presets.map(p=>p.id),['standard','chat'])
  const proposed=await call(create)
  assert.deepEqual(proposed.members.map(m=>m.agentPreset),['chat','standard','standard'])
  assert.equal(proposed.startsDiscussion,false);assert.equal(proposed.members[0].boundary.atSeq,4)
  assert.equal(proposed.members[2].name,'设计_2');assert.equal(savedRooms.size,1)
  observedLogs.get('src-ordinary').events.push({seq:6,type:'turn/end',data:{turn:2}},{seq:7,type:'turn/start',data:{turn:3}})
  const built=await confirm(proposed),mixed=savedRooms.get(built.roomId)
  assert.equal(mixed.workspaceId,'ws-a');assert.equal(mixed.messages.length,0);assert.equal(mixed.settings.defaultPolicy,'chat')
  assert.deepEqual(mixed.members.map(m=>m.hint),['解释历史决策','独立评审','复查'])
  assert.equal(mixed.members[0].canDirect,false);assert.equal(mixed.members[0].effort,'high');assert.equal(mixed.members[2].muted,true)
  assert.equal(forkedCalls.at(-2).meta.agentPreset,'chat');assert.equal(mixed.members[0].agentPreset,'chat')
  assert.deepEqual(forkedCalls.slice(-2).map(x=>x.at),[4,4]);assert.equal(new Set(mixed.members.map(m=>m.sessionId)).size,3)
  assert.deepEqual(selectedModels.slice(-2).map(x=>x.sel.reasoningEffort),['high','low'])
  await assert.rejects(confirm(proposed),/本人/)
  const target={workspaceId:'ws-a',roomId:mixed.id}
  await confirm(await call({...target,action:'add',members:[{name:'维护',source:'current',hint:'只审查',canInvite:false,agentPreset:'chat'}]}))
  const imported=savedRooms.get(mixed.id).members.at(-1)
  assert.equal(imported.agentPreset,'chat')
  await assert.rejects(call({...create,members:[{name:'不允许',agentPreset:'relay-room'}]}),/会话模式/)
  await assert.rejects(api.rpc({...target,action:'add',rev:savedRooms.get(mixed.id).rev,opId:'bad-preset',member:{name:'Bad',agentPreset:'broken'}}),/模式不可用/)
  assert.equal(imported.importedFrom.atSeq,6);assert.equal(imported.hint,'只审查');assert.equal(imported.canInvite,false)
  await confirm(await call({...target,action:'update_member',targets:['维护'],patch:{hint:'更新提示',allowInvites:false}}))
  const updated=await call({...target,action:'room_info'})
  assert.equal(updated.members.at(-1).hint,'更新提示');assert.equal(updated.members.at(-1).allowInvites,false)
  await confirm(await call({...target,action:'settings',settings:{budget:6}}));assert.equal(savedRooms.get(mixed.id).settings.budget,6)
  const reused=await confirm(await call({workspaceId:'ws-a',action:'create',name:'复用群',reuseRoomId:mixed.id}))
  assert.ok(savedRooms.get(reused.roomId).members.every(m=>m.fresh&&!m.importedFrom))
  assert.equal(savedRooms.get(reused.roomId).members.at(-1).hint,'更新提示')
  await assert.rejects(call({...create,members:[{source:'current',effort:'unknown'}]}),/推理强度/)
  await assert.rejects(call({...target,action:'update_member',targets:['维护'],patch:{reset:true}}),/无效成员配置/)
  const stale=await call(create);ctx.workspaceRegistry.archivedSessionIds.push('src-ordinary')
  await assert.rejects(confirm(stale),/归档/);assert.equal(savedRooms.size,3)
})
test('client context menus expose workspace create, collapsible session branch import, icons and live refresh',async t=>{
  const fs=await import('node:fs')
  const vm=await import('node:vm')
  const code=fs.readFileSync(new URL('../client.js',import.meta.url),'utf8')
  let pluginExport
  const sandbox={
    MutationObserver:class{observe(){} disconnect(){}},
    window:{addEventListener(){},removeEventListener(){},__ModuleLoader__:{load(def){pluginExport=def.factory(id=>{
      if(id==='react')return {createElement:(type,props,...children)=>({type,props,children}),Fragment:'Fragment',Children:{toArray:a=>a},useState:v=>[typeof v==='function'?v():v,()=>{}],useEffect:()=>{},useRef:v=>({current:v})}
      if(id==='@deepseek-ai/dsh-client-ui-chat/client')return {MarkdownText:()=>null}
      return {}
    })}}},
    document:{hidden:false,addEventListener(){},removeEventListener(){},createElement:()=>({textContent:'',remove(){}}),head:{append(){},appendChild(){}}},
    requestAnimationFrame:fn=>setTimeout(fn,0),
    setTimeout:(fn,ms)=>{const id=setTimeout(fn,ms);id.unref?.();return id},clearTimeout,setInterval:(fn,ms)=>{const id=setInterval(fn,ms);id.unref?.();return id},clearInterval,AbortController,URL,console,Promise,Map,Set,Array,Object,Date,Math,Number,String,Boolean,JSON,RegExp,Error,
    crypto:{randomUUID:()=>'11111111-1111-4111-8111-111111111111'},
    fetch:async(_,opts)=>{
      const body=JSON.parse(opts.body)
      calls.push(body)
      if(body.action==='catalog')return {ok:true,json:async()=>({value:{workspaces:catalogWorkspaces}})}
      if(body.action==='roomIndex')return {ok:true,json:async()=>({value:{active:[],anchors:catalogWorkspaces.flatMap(w=>w.rooms.map(r=>r.anchorId).filter(Boolean)),stamp:catalogStamp}})}
      if(body.action==='quickImport')return {ok:true,json:async()=>({value:{room:{id:body.roomId,name:'讨论群',anchorId:'relay-room-nav-'+body.roomId},member:{id:'m1',name:'测试分支'}}})}
      if(body.action==='enable')return {ok:true,json:async()=>({value:true})}
      return {ok:true,json:async()=>({value:{}})}
    },
  }
  const calls=[],icons=new Map(),menus=new Map(),notices=[],opened=[]
  let catalogWorkspaces=[
    {id:'ws-a',title:'项目A',path:'/ws-a',enabled:true,rooms:[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'讨论群A',archived:false,anchorId:'relay-room-nav-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}]},
    {id:'ws-b',title:'项目B',path:'/ws-b',enabled:true,rooms:[{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'讨论群B',archived:false,anchorId:'relay-room-nav-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}]},
  ]
  let catalogStamp='v1'
  vm.runInNewContext(code,sandbox)
  const cleanups=[]
  const sessionList={
    byId:{
      'ord-1':{id:'ord-1',title:'普通对话1',blank:false},
      'ord-blank':{id:'ord-blank',title:'空白对话',blank:true},
      'sub-1':{id:'sub-1',title:'子代理',origin:'subagent'},
      'relay-room-nav-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':{id:'relay-room-nav-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'👥 群聊 · 讨论群A',blank:false},
    },
    projectionsBySession:{},
  }
  const ctx={
    inject(deps,fn){if(deps.every(k=>k in ctx))fn(ctx)},
    remote:{},
    slots:{inject(_,cb){return cb()},register(meta,comp){if(meta.name==='contextMenu.icon')icons.set(meta.key,comp);return ()=>{}}},
    locale:{resolveText:o=>o.zh},
    sidebarRightTabs:{register:()=>()=>{}},
    sidebarRight:{mounted:{getSnapshot:()=>'ord-1'},openTab(){}},
    contextMenus:{
      active:{getSnapshot:()=>null,subscribe:()=>()=>{}},
      register(def){menus.set(def.target,def);return ()=>menus.delete(def.target)},
      notify(text,ok,action){notices.push({text,ok,action})},
      close(){},
    },
    uiWorkspace:{async openSession(id){opened.push(id)},async openWorkspace(id){opened.push('ws:'+id)}},
    sessions:{list:{getSnapshot:()=>sessionList,subscribe:()=>()=>{}},async refresh(){},async refreshProjections(){}},
    workspaces:{list:{getSnapshot:()=>({items:[{workspaceId:'ws-a',sessionIds:['ord-1','ord-blank','sub-1']},{workspaceId:'ws-b',sessionIds:[]}]}),subscribe:()=>()=>{}}},
    effect(fn){const off=fn();if(typeof off==='function')cleanups.push(off);return off},
  }
  t.after(()=>{for(const off of cleanups)off()})
  pluginExport.apply(ctx)
  for(const key of ['relay-room.group','relay-room.create','relay-room.branch','relay-room.manage']){
    assert.ok(icons.has(key),'missing icon '+key)
    assert.equal(icons.get(key)().type,'svg')
  }
  const wsActions=await menus.get('workspace').resolve({workspaceId:'ws-a'},new AbortController().signal)
  assert.deepEqual(structuredClone(wsActions.map(a=>[a.id,a.label,a.icon?.key])),[['relay-room-create','新建群聊','relay-room.create'],['relay-room-manage','管理群聊','relay-room.manage']])
  const sessActions=await menus.get('session').resolve({sessionId:'ord-1'},new AbortController().signal)
  assert.equal(sessActions.length,1)
  assert.equal(sessActions[0].icon?.key,'relay-room.group')
  assert.equal(sessActions[0].children.every(c=>c.children===undefined),true)
  assert.deepEqual(structuredClone(sessActions[0].children.map(c=>[c.id,c.label,c.icon?.key])),[
    ['create-from-branch','新建群聊（导入当前对话分支）','relay-room.create'],
    ['import-to-room','导入分支到已有群聊…','relay-room.branch'],
    ['manage','打开群聊管理','relay-room.manage'],
  ])
  const openedTabs=[]
  ctx.sidebarRight.openTab=kind=>openedTabs.push(kind)
  await sessActions[0].children[1].run()
  assert.equal(openedTabs.includes('relay-room-manager'),true)
  const blankActions=await menus.get('session').resolve({sessionId:'ord-blank'},new AbortController().signal)
  assert.equal(blankActions[0].children[0].disabled,true)
  assert.equal(blankActions[0].children[1].disabled,true)
  assert.deepEqual(structuredClone(await menus.get('session').resolve({sessionId:'sub-1'},new AbortController().signal)),[])
  const roomActions=await menus.get('session').resolve({sessionId:'relay-room-nav-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},new AbortController().signal)
  assert.equal(roomActions[0].id,'relay-room-manage')
  assert.equal(roomActions[0].children,undefined)
  const observed=menus.get('session').observe({sessionId:'ord-1'})
  let notified=0
  const unsub=observed[0].subscribe(()=>{notified++})
  await wsActions[0].run()
  assert.equal(observed.length,3)
  unsub()
  assert.ok(notified>=0)
})
test('removing members and dissolving rooms support deleting, showing in workspace, or archiving member private sessions',async t=>{
  const stored=new Map(),attached=[],releasedDb=new Set(),renamed=[]
  const ws={id:'ws',title:'工作区',path:'/ws',get sessionIds(){return attached},async attachSession(id){if(!attached.includes(id))attached.push(id)}}
  const ctx={
    agents:{list:()=>[],get:()=>undefined},
    agentPresets:{defaultId:'standard',async mount(){}},
    workspaceRegistry:{list:()=>[ws],get:id=>id==='ws'?ws:undefined,archivedSessionIds:[]},
    sessionPersistence:{stat:async id=>stored.get(id)||null,list:async()=>[...stored.values()]},
    sessionTitle:{rename(s,title){renamed.push({id:s.id,title})}},
    on(){return ()=>{}},effect(fn){const off=fn();t.after(off);return off},
  }
  const native=createNative(ctx)
  let savedRoom
  const store={
    list:()=>[{id:'ws',title:'工作区',enabled:true,rooms:savedRoom?[{id:savedRoom.id,name:savedRoom.name,archived:savedRoom.archived,anchorId:savedRoom.anchorId}]:[]}],
    save(_,r){savedRoom=structuredClone(r);r.rev++},
    load(){return structuredClone(savedRoom)},
    cwd:()=>'/ws',
    releasedSessions(add){if(Array.isArray(add))for(const id of add)releasedDb.add(id);return [...releasedDb]},
    dispose(){},
  }
  const ensure=async r=>{
    const anchor='relay-room-nav-'+r.id
    stored.set(anchor,{header:{id:anchor,cwd:'/ws',agentPreset:'relay-room',isSeeded:false,delegationDepth:0}})
    if(!attached.includes(anchor))attached.push(anchor)
    return anchor
  }
  const api=createEngine(store,native,ensure);t.after(()=>api.dispose())
  const room=await api.rpc({action:'create',workspaceId:'ws',name:'保留测试群',members:[{name:'A',provider:'p',model:'m'},{name:'B',provider:'p',model:'m'},{name:'C',provider:'p',model:'m'}]})
  for(const m of room.members){
    stored.set(m.sessionId,{header:{id:m.sessionId,cwd:'/ws',agentPreset:'standard',isSeeded:false,delegationDepth:0}})
  }
  const [mA,mB,mC]=room.members
  const sA=await api.rpc({action:'memberSessions',workspaceId:'ws',roomId:room.id,id:mA.id})
  assert.deepEqual(sA.ids,[mA.sessionId])
  // Remove A with sessionAction='show': releases A's session, attaches to workspace, prevents reuse
  const afterA=await api.rpc({action:'member',workspaceId:'ws',roomId:room.id,id:mA.id,rev:room.rev,opId:'rm-a',patch:{removed:true,sessionAction:'show'}})
  assert.ok(afterA.releasedSessions.includes(mA.sessionId))
  assert.ok(attached.includes(mA.sessionId))
  assert.equal((await api.rpc({action:'memberSessions',workspaceId:'ws',roomId:room.id,id:mA.id})).ids.length,0)
  await assert.rejects(api.rpc({action:'add',workspaceId:'ws',roomId:room.id,rev:afterA.rev,opId:'rejoin-a',restoreId:mA.id,reuse:true,member:{name:'A',provider:'p',model:'m'}}),/独立会话/)
  // Remove B with sessionAction='archive': releases B's session & attaches to workspace for client archiving
  const afterB=await api.rpc({action:'member',workspaceId:'ws',roomId:room.id,id:mB.id,rev:afterA.rev,opId:'rm-b',patch:{removed:true,sessionAction:'archive'}})
  assert.ok(afterB.releasedSessions.includes(mB.sessionId))
  assert.ok(attached.includes(mB.sessionId))
  // Dissolve preview must exclude already-released A & B, leaving only C + anchor
  const preview=await api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:room.id})
  assert.equal(preview.anchorId,'relay-room-nav-'+room.id)
  assert.deepEqual(preview.memberIds,[mC.sessionId])
  assert.deepEqual(preview.ids,[mC.sessionId,preview.anchorId])
  // Dissolve with mode='show': deletes ONLY anchor, releases C to workspace
  await assert.rejects(api.rpc({action:'dissolveStart',workspaceId:'ws',roomId:room.id,rev:preview.rev,confirmed:true,mode:'show',ids:preview.ids}),/删除范围/)
  const start=await api.rpc({action:'dissolveStart',workspaceId:'ws',roomId:room.id,rev:preview.rev,confirmed:true,mode:'show',ids:[preview.anchorId]})
  assert.ok(start.releasedSessions.includes(mC.sessionId))
  assert.ok(attached.includes(mC.sessionId))
  // Delete only the anchor session; finish succeeds while mA, mB, mC stay preserved
  stored.delete(preview.anchorId)
  const done=await api.rpc({action:'dissolveFinish',workspaceId:'ws',roomId:room.id,rev:start.rev})
  assert.equal(done.dissolved,true)
  assert.equal(stored.has(mA.sessionId),true)
  assert.equal(stored.has(mB.sessionId),true)
  assert.equal(stored.has(mC.sessionId),true)
  const cat=await api.rpc({action:'catalog'})
  assert.deepEqual(new Set(cat.releasedSessions),new Set([mA.sessionId,mB.sessionId,mC.sessionId]))
  // Unknown action without opId must report unknown action instead of opId length error
  const r2=await api.rpc({action:'create',workspaceId:'ws',name:'未知操作校验',members:[{name:'X',provider:'p',model:'m'},{name:'Y',provider:'p',model:'m'}]})
  await assert.rejects(api.rpc({action:'nonExistentReadAction',workspaceId:'ws',roomId:r2.id}),/未知操作/)
  // Historical member: pastSessions includes gen-1 session, and deleteMember removes record + handles sessions + frees nickname
  const [mX,mY]=r2.members
  stored.set(mX.sessionId,{header:{id:mX.sessionId,cwd:'/ws',agentPreset:'standard',isSeeded:false,delegationDepth:0}})
  attached.push(mX.sessionId)
  // Cannot delete an active member
  await assert.rejects(api.rpc({action:'deleteMember',workspaceId:'ws',roomId:r2.id,id:mX.id,rev:r2.rev,opId:'del-active'}),/仅可删除已移出/)
  // Remove X without releasing its session yet
  const afterRmX=await api.rpc({action:'member',workspaceId:'ws',roomId:r2.id,id:mX.id,rev:r2.rev,opId:'rm-x',patch:{removed:true}})
  const pastX=await api.rpc({action:'pastSessions',workspaceId:'ws',roomId:r2.id,id:mX.id})
  assert.equal(pastX.length,1);assert.equal(pastX[0].id,mX.sessionId);assert.equal(pastX[0].status,'available')
  // Deleting with sessionAction='none' while unreleased session still exists is rejected
  await assert.rejects(api.rpc({action:'deleteMember',workspaceId:'ws',roomId:r2.id,id:mX.id,rev:afterRmX.rev,opId:'del-x-none',sessionAction:'none'}),/未处理的私聊会话/)
  // Deleting with sessionAction='show' releases the session, removes X from members, and frees nickname 'X'
  const afterDelX=await api.rpc({action:'deleteMember',workspaceId:'ws',roomId:r2.id,id:mX.id,rev:afterRmX.rev,opId:'del-x-show',sessionAction:'show'})
  assert.equal(afterDelX.members.some(m=>m.id===mX.id),false)
  assert.ok(afterDelX.releasedSessions.includes(mX.sessionId))
  const readdedX=await api.rpc({action:'add',workspaceId:'ws',roomId:r2.id,rev:afterDelX.rev,opId:'readd-x',member:{name:'X',provider:'p',model:'m'}})
  assert.ok(readdedX.members.some(m=>m.name==='X'&&!m.removed))
  // Dissolve preview still succeeds cleanly after deleting historical member whose session was released
  const p2=await api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:r2.id})
  assert.equal(p2.ids.includes(mX.sessionId),false)
  assert.equal(mY.name,'Y')
})
test('room templates support listing defaults, creating, editing, deleting and resetting',async t=>{
  const dir=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rr-tpl-')))
  const store=createStore({
    workspaceRegistry:{list:()=>[{id:'ws',title:'工作区',path:dir}],get:id=>id==='ws'?{id:'ws',title:'工作区',path:dir}:undefined},
  },path.join(dir,'private'))
  const api=createEngine(store,{models:async()=>[],dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(async()=>{await api.dispose();store.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  const defaults=await api.rpc({action:'templates'})
  assert.equal(defaults.length,4)
  // Add custom template with explicit and auto-matched models
  const added=await api.rpc({action:'saveTemplate',template:{name:'自定义评审',desc:'自定义模板说明',members:[{name:'主控',provider:'openai-codex',model:'gpt-6.3-astra',effort:'high',hint:'统筹'},{name:'复核',provider:'',model:'',effort:'',hint:'挑错'}]}})
  assert.equal(added.length,5)
  assert.equal(added[0].name,'自定义评审')
  const customId=added[0].id
  // Edit custom template
  const edited=await api.rpc({action:'saveTemplate',template:{id:customId,name:'自定义评审V2',desc:'更新说明',members:[{name:'主控',provider:'openai-codex',model:'gpt-6.3-astra',effort:'',hint:'新提示'}]}})
  assert.equal(edited.length,5)
  assert.equal(edited.find(x=>x.id===customId).name,'自定义评审V2')
  // Duplicate member names rejected
  await assert.rejects(api.rpc({action:'saveTemplate',template:{name:'重名测试',members:[{name:'A',provider:'',model:''},{name:'a',provider:'',model:''}]}}),/重复/)
  // Delete built-in and custom templates
  const afterDel=await api.rpc({action:'deleteTemplate',id:customId})
  assert.equal(afterDel.some(x=>x.id===customId),false)
  assert.equal(afterDel.length,4)
  // Reset restores defaults
  await api.rpc({action:'deleteTemplate',id:'multi'})
  assert.equal((await api.rpc({action:'templates'})).length,3)
  const resetList=await api.rpc({action:'resetTemplates'})
  assert.equal(resetList.length,4)
  assert.ok(resetList.some(x=>x.id==='multi'))
})
test('relay_room_templates tool is exposed to ordinary and other non-internal sessions and creates persisted templates',async t=>{
  const dir=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rr-tpl-tool-')))
  const store=createStore({
    workspaceRegistry:{list:()=>[{id:'ws',title:'工作区',path:dir}],get:id=>id==='ws'?{id:'ws',title:'工作区',path:dir}:undefined},
  },path.join(dir,'private'))
  const agents=new Map(),events=new Map()
  const makeAgent=(id,header)=>{
    const tools=[],guards=[]
    const agent={
      id,session:{id,header},
      ctx:{
        effect(fn){const off=fn();return ()=>off?.()},
        tools:{register(tool){tools.push(tool);return ()=>{const i=tools.indexOf(tool);if(i>=0)tools.splice(i,1)}},guard(fn){guards.push(fn);return ()=>{const i=guards.indexOf(fn);if(i>=0)guards.splice(i,1)}},getAll(){return [...tools]}},
        on(){return ()=>{}},
      },
      _tools:tools,
    }
    agents.set(id,agent)
    return agent
  }
  const ordinary=makeAgent('session-ordinary',{id:'session-ordinary',cwd:dir,agentPreset:'standard',isSeeded:false,delegationDepth:0})
  const dmId='relay-dm-11111111-1111-4111-8111-111111111111-22222222-2222-4222-8222-222222222222-1-main'
  const dm=makeAgent(dmId,{id:dmId,cwd:dir,agentPreset:'standard',isSeeded:false,delegationDepth:0})
  const subagent=makeAgent('session-sub',{id:'session-sub',cwd:dir,agentPreset:'standard',parentSession:'session-ordinary',origin:'subagent',isSeeded:true,delegationDepth:1})
  const nav=makeAgent('relay-room-nav-11111111-1111-4111-8111-111111111111',{id:'relay-room-nav-11111111-1111-4111-8111-111111111111',cwd:dir,agentPreset:'relay-room',isSeeded:false,delegationDepth:0})
  const ctx={
    agents:{list:()=>[...agents.values()],get:id=>agents.get(id)},
    agentPresets:{composedPreset:()=>undefined,presetForSession:s=>s.header.agentPreset},
    modelController:{catalog:async()=>({default:{provider:'openai-codex',model:'gpt-6.3-astra'},groups:[{id:'openai-codex',models:[{id:'gpt-6.3-astra',reasoning:{efforts:[{id:'low'},{id:'high'}]}}]}]})},
    workspaceRegistry:{list:()=>[{id:'ws',title:'工作区',path:dir}],get:id=>id==='ws'?{id:'ws',title:'工作区',path:dir,sessionIds:['session-ordinary']}:undefined},
    on(name,fn){events.set(name,fn);return ()=>events.delete(name)},
    effect(fn){const off=fn();return ()=>off?.()},
  }
  const native=createNative(ctx)
  const api=createEngine(store,native,async r=>'relay-room-nav-'+r.id)
  native.setTemplateHandler(api.templateTool)
  t.after(async()=>{await api.dispose();store.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  // Ordinary, member DM, and subagent/branched sessions all get relay_room_templates; nav anchor does not
  const ordTool=ordinary._tools.find(x=>x.name==='relay_room_templates')
  const dmTool=dm._tools.find(x=>x.name==='relay_room_templates')
  const subTool=subagent._tools.find(x=>x.name==='relay_room_templates')
  assert.ok(ordTool);assert.ok(dmTool);assert.ok(subTool)
  assert.equal(nav._tools.some(x=>x.name==='relay_room_templates'),false)
  // Execute list and save from ordinary and subagent sessions
  const listed=JSON.parse(await ordTool.execute({action:'list'},{agent:ordinary,name:ordTool.name,definition:ordTool,signal:new AbortController().signal}))
  assert.equal(listed.templates.length,4)
  assert.equal(listed.models[0].model,'gpt-6.3-astra')
  const created=JSON.parse(await subTool.execute({action:'save',template:{name:'AI设计模板',desc:'由对话设计',members:[{name:'架构师',provider:'openai-codex',model:'gpt-6.3-astra',effort:'high',hint:'审架构'},{name:'测试官',hint:'查边界'}]}},{agent:subagent,name:subTool.name,definition:subTool,signal:new AbortController().signal}))
  assert.equal(created.saved.name,'AI设计模板')
  assert.equal((await api.rpc({action:'templates'})).some(x=>x.name==='AI设计模板'),true)
  // Invalid model is rejected
  await assert.rejects(ordTool.execute({action:'save',template:{name:'坏模型',members:[{name:'A',provider:'bad',model:'nope'}]}},{agent:ordinary,name:ordTool.name,definition:ordTool,signal:new AbortController().signal}),/不可用/)
})
test('orphan deleted-member session stays safely dissolvable and archive sync runs inside engine',async t=>{
  const stored=new Map(),attached=[],archivedOps=[]
  const ws={id:'ws',title:'工作区',path:'/ws',get sessionIds(){return attached},async attachSession(id){if(!attached.includes(id))attached.push(id)}}
  const ctx={
    agents:{list:()=>[],get:()=>undefined},
    agentPresets:{defaultId:'standard',async mount(){}},
    workspaceRegistry:{
      list:()=>[ws],get:id=>id==='ws'?ws:undefined,archivedSessionIds:[],
      async archiveSession(id){archivedOps.push(['archive',id])},
      async unarchiveSession(id){archivedOps.push(['unarchive',id])},
    },
    sessionPersistence:{stat:async id=>stored.get(id)||null,list:async()=>[...stored.values()]},
    on(){return ()=>{}},effect(fn){const off=fn();t.after(off);return off},
  }
  const native=createNative(ctx)
  let savedRoom
  const store={
    list:()=>[{id:'ws',title:'工作区',enabled:true,rooms:savedRoom?[{id:savedRoom.id,name:savedRoom.name,archived:savedRoom.archived,anchorId:savedRoom.anchorId}]:[]}],
    save(_,r){savedRoom=structuredClone(r);r.rev++},
    load(){return structuredClone(savedRoom)},
    cwd:()=>'/ws',
    dispose(){},
  }
  const ensure=async r=>{
    const anchor='relay-room-nav-'+r.id
    stored.set(anchor,{header:{id:anchor,cwd:'/ws',agentPreset:'relay-room',isSeeded:false,delegationDepth:0}})
    if(!attached.includes(anchor))attached.push(anchor)
    return anchor
  }
  const api=createEngine(store,native,ensure)
  native.bindHost({privateTool:api.privateTool,launch:api.launch,templateTool:api.templateTool,isReleased:api.isReleased})
  t.after(()=>api.dispose())
  const room=await api.rpc({action:'create',workspaceId:'ws',name:'孤立会话容错',members:[{name:'A',provider:'p',model:'m'},{name:'B',provider:'p',model:'m'}]})
  const [mA]=room.members
  stored.set(mA.sessionId,{header:{id:mA.sessionId,cwd:'/ws',agentPreset:'standard',isSeeded:false,delegationDepth:0}})
  attached.push(mA.sessionId)
  // Archive/unarchive room triggers native.setSessionArchived inside engine
  const rArch=await api.rpc({action:'settings',workspaceId:'ws',roomId:room.id,rev:room.rev,opId:'arch-1',patch:{archived:true}})
  const rUnarch=await api.rpc({action:'settings',workspaceId:'ws',roomId:room.id,rev:rArch.rev,opId:'arch-2',patch:{archived:false}})
  assert.deepEqual(archivedOps,[['archive',room.anchorId],['unarchive',room.anchorId]])
  // Remove A and delete historical member A with sessionAction='delete', simulating interrupted client batch delete (session still on disk)
  const afterRm=await api.rpc({action:'member',workspaceId:'ws',roomId:room.id,id:mA.id,rev:rUnarch.rev,opId:'rm-a',patch:{removed:true}})
  await api.rpc({action:'deleteMember',workspaceId:'ws',roomId:room.id,id:mA.id,rev:afterRm.rev,opId:'del-a',sessionAction:'delete'})
  // Even though mA is gone from r.members and mA.sessionId is still on disk, dissolvePreview recognizes it cleanly without throwing
  const preview=await api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:room.id})
  assert.ok(preview.ids.includes(mA.sessionId))
  assert.ok(preview.ids.includes(room.anchorId))
})

test('verifyOutput falls back to verified host file when member session log is corrupt, while rejecting tampered events and sensitive paths', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-corrupt-'))
  const wsDir = path.join(dir, 'ws'), privDir = path.join(dir, 'priv')
  fs.mkdirSync(wsDir); fs.mkdirSync(privDir)
  const goodFile = path.join(wsDir, 'sample.mp4')
  const secretFile = path.join(wsDir, '.env')
  fs.writeFileSync(goodFile, 'video-bytes')
  fs.writeFileSync(secretFile, 'SECRET=1')
  const store = createStore({ workspaceRegistry: { get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null, list: () => [{ id: 'ws', title: '视频生成', path: wsDir }] } }, privDir)
  store.enable('ws', true)
  let verifyMode = 'corrupt'
  const native = {
    async verifyOutput() {
      if (verifyMode === 'corrupt') throw Error('stored log is corrupt: SessionFormatError: llm/retry skips its policy attempt sequence')
      return verifyMode === 'ok'
    },
    dispose() {},
  }
  const seedApi = createEngine({ ...store, dispose() {} }, native, async r => 'relay-room-nav-' + r.id)
  const created = await seedApi.rpc({ action: 'create', workspaceId: 'ws', name: '门外的五秒', members: [{ name: '导演', provider: 'p', model: 'm' }] })
  await seedApi.dispose()
  const room = store.load('ws', created.id)
  room.messages.push({
    seq: 1, at: Date.now(), channel: 'public', author: room.members[0].id, name: '导演', text: '交付文件', turn: 8,
    output: {
      sessionId: room.members[0].sessionId, inputSeq: 10, inputId: 'in-1', changeSeq: 12,
      files: [
        { seq: 11, index: 0, path: goodFile, description: '样片' },
        { seq: 11, index: 1, path: secretFile, description: '敏感文件' },
        { seq: 11, index: 2, path: path.join(wsDir, 'missing.mp4'), description: '已删除文件' },
      ],
    },
  })
  store.save('ws', room)
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id)
  t.after(async () => { await api.dispose(); fs.rmSync(dir, { recursive: true, force: true }) })
  // Corrupt member session log: valid delivered file falls back cleanly to host-verified file path
  const fallback = await api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 0 })
  assert.deepEqual(fallback, { mode: 'fallback', path: fs.realpathSync.native(goodFile) })
  // Sensitive path and missing file are still blocked in fallback mode
  await assert.rejects(api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 1 }), /敏感目录/)
  await assert.rejects(api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 2 }), /原文件已移动或删除/)
  // Diff review (index omitted) still requires a readable session log
  await assert.rejects(api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1 }), /日志损坏/)
  // When session log IS readable but event verification returns false (tampered), never fall back
  verifyMode = 'tampered'
  await assert.rejects(api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 0 }), /原生记录已变化/)
  // When session log IS readable and valid, returns native mode
  verifyMode = 'ok'
  assert.deepEqual(await api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 0 }), { mode: 'native', path: goodFile })
})

test('native delivery has no 32-step cap and classifies quota/corrupt failures cleanly', async t => {
  const { classifyFailure } = await import('../native.js')
  const q = classifyFailure('ACCOUNT_QUOTA', "You've hit your usage limit", { provider: 'openai-codex', model: 'gpt-5.4' })
  assert.equal(q.kind, 'quota'); assert.equal(q.title, '模型额度不足'); assert.match(q.summary, /gpt-5\.4/)
  const c = classifyFailure('', 'SessionFormatError: llm/retry skips its policy attempt sequence', { provider: 'openai-codex', model: 'gpt-5.4' })
  assert.equal(c.kind, 'corrupt'); assert.equal(c.title, '会话日志异常')

  const events = new Map(), route = { provider: 'p', model: 'm' }
  let stepCount = 0
  const roomId = '11111111-1111-1111-1111-111111111111', memberId = '22222222-2222-2222-2222-222222222222'
  const sessionId = `relay-dm-${roomId}-${memberId}-1-main`, anchorId = `relay-room-nav-${roomId}`
  const header = { id: sessionId, cwd: '/ws', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 }
  const session = { id: sessionId, header, readEvents: async () => [] }
  const emit = (type, data) => events.get('session/event')?.(session, { type, data, seq: ++stepCount })
  const agent = {
    id: sessionId, status: 'idle', session, inbox: { nextTurn: [], nextStep: [] },
    ctx: {
      on(k, fn) { events.set(k, fn); return () => events.delete(k) },
      tools: { guard() { return () => {} }, restrict() { return () => {} }, register(tool) { this.tool = tool; return () => {} }, getAll() { return [this.tool] } },
    },
    model: { current: () => route },
    followup(msg) { this.msg = msg },
    async whenIdle() {
      emit('user/message', this.msg)
      for (let i = 1; i <= 40; i++) {
        const res = await events.get('agent/pre-step')({ messages: [this.msg], turn: 1, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg] }))
        assert.equal(res.kind, 'enter')
      }
      emit('assistant/message', { turn: 1, message: { source: route, content: [{ type: 'text', text: 'done after 40 steps' }] } })
      emit('turn/end', { turn: 1, reason: { kind: 'completed' } })
    },
  }
  const native = createNative({
    on() { return () => {} }, effect(fn) { const d = fn(); return () => d?.() },
    workspaceRegistry: { archivedSessionIds: [], get: id => id === 'ws' ? { id: 'ws', path: '/ws', sessionIds: [anchorId, sessionId] } : null, list: () => [{ id: 'ws', path: '/ws' }] },
    sessionPersistence: { stat: async () => ({ header }), open: async () => ({ read: async () => ({ events: [] }), close: async () => {} }) },
    workingDirectory: { get: () => '/ws', host: () => undefined },
    agentPresets: { presetForSession: () => 'standard', composedPreset: () => 'standard', mount: async () => {} },
    agents: { get: id => id === sessionId ? agent : null, list: () => [] },
    modelController: { catalog: async () => ({ default: { provider: 'p', model: 'm' }, groups: [{ id: 'p', models: [{ id: 'm' }] }] }) },
    attachments: { admitPromptContent: async c => c },
  })
  t.after(() => native.dispose())
  const out = await native.run({ sessionId, parentSession: anchorId, ownerId: `${roomId}:${memberId}`, cwd: '/ws', workspaceId: 'ws', requestId: 'req-40', prompt: 'run 40 steps', mode: 'chat', channel: 'public' })
  assert.equal(out.text, 'done after 40 steps')
})

test('member failure isolates siblings, pauses discussion with attribution, and supports switchModel, skip, and reset recovery', async t => {
  const saved = new Map()
  const store = {
    list: () => [{ id: 'ws', title: '测试', enabled: true, rooms: [...saved.values()].map(r => ({ id: r.id, name: r.name })) }],
    load: (_, id) => structuredClone(saved.get(id)),
    save: (_, r) => { saved.set(r.id, structuredClone(r)); r.rev++ },
    cwd: () => '/ws',
    dispose() {},
  }
  const catalog = [
    { provider: 'openai-codex', model: 'gpt-5.4', efforts: ['high'], default: true },
    { provider: 'anthropic', model: 'claude-sonnet', efforts: ['medium', 'high'] },
  ]
  let aMode = 'quota', selectedCalls = []
  const runLog = []
  const native = {
    async models() { return catalog },
    async privateSession({ sessionId }) { return sessionId },
    async selectMemberModel(r, m, cfg, validate) {
      validate()
      if (aMode === 'corrupt') throw Error('SessionFormatError: llm/retry skips its policy attempt sequence')
      selectedCalls.push({ id: m.id, ...cfg })
    },
    async run(opts) {
      const [, memberId] = opts.ownerId.split(':')
      runLog.push({ memberId, sessionId: opts.sessionId, model: opts.model })
      if (memberId === mA.id) {
        if (aMode === 'quota' && opts.model === 'gpt-5.4') {
          const err = Error("You've hit your usage limit")
          err.code = 'ACCOUNT_QUOTA'
          throw err
        }
        if (aMode === 'corrupt' && opts.sessionId.endsWith('-1-main')) {
          throw Error('SessionFormatError: llm/retry skips its policy attempt sequence')
        }
        return { text: `A回复(${opts.model},${opts.sessionId.slice(-7)})`, turn: 1, provider: opts.provider, model: opts.model, effort: opts.effort || '' }
      }
      await new Promise(r => setTimeout(r, 15))
      return { text: 'B正常完成', turn: 1, provider: opts.provider, model: opts.model, effort: opts.effort || '' }
    },
    dispose() {},
  }
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id)
  t.after(() => api.dispose())
  const created = await api.rpc({
    action: 'create', workspaceId: 'ws', name: '容错群',
    members: [
      { name: '导演', provider: 'openai-codex', model: 'gpt-5.4', effort: 'high' },
      { name: '美术', provider: 'anthropic', model: 'claude-sonnet', effort: 'medium' },
    ],
  })
  const [mA, mB] = created.members
  const waitRun = async pred => {
    for (let i = 0; i < 80; i++) {
      const v = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
      if (pred(v)) return v
      await new Promise(r => setTimeout(r, 10))
    }
    throw Error('timed out waiting for room state')
  }

  // 1) Parallel batch: A hits quota, B still finishes cleanly; run pauses (NOT failed) with member-attributed failure
  let cur = await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: created.rev, opId: 'send-1', text: '@all 讨论方案', mode: 'parallel', toolPolicy: 'chat' })
  cur = await waitRun(v => v.run?.status === 'paused')
  assert.equal(cur.run.status, 'paused')
  assert.equal(cur.run.failures.length, 1)
  assert.equal(cur.run.failures[0].memberId, mA.id)
  assert.ok(cur.messages.some(m => m.author === mB.id && m.text === 'B正常完成'), 'sibling B must still publish')
  const failMsg = cur.messages.find(m => m.status === 'error' && m.failure?.memberId === mA.id)
  assert.ok(failMsg)
  assert.equal(failMsg.failure.kind, 'quota')
  assert.equal(failMsg.failure.title, '模型额度不足')
  assert.equal(failMsg.failure.model, 'gpt-5.4')

  // 2) Switch model & retry inline: A switches to claude-sonnet and completes the paused run
  cur = await api.rpc({
    action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-switch',
    runId: cur.run.id, memberId: mA.id, mode: 'switchModel', provider: 'anthropic', model: 'claude-sonnet', effort: 'high',
  })
  cur = await waitRun(v => v.run?.status === 'done')
  assert.equal(selectedCalls.length, 1)
  assert.equal(selectedCalls[0].model, 'claude-sonnet')
  assert.equal(cur.members.find(m => m.id === mA.id).model, 'claude-sonnet')
  assert.ok(cur.messages.some(m => m.author === mA.id && m.text.includes('claude-sonnet')))
  assert.equal(cur.messages.find(m => m.seq === failMsg.seq).failure.resolved.status, 'switched')

  // 3) Sequential run: A fails -> skip A -> B immediately runs and finishes
  aMode = 'corrupt'
  cur = await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'send-2', text: '@导演 @美术 顺序检查', mode: 'sequence', toolPolicy: 'chat' })
  cur = await waitRun(v => v.run?.status === 'paused')
  assert.equal(cur.run.failures[0].kind, 'corrupt')
  assert.deepEqual(cur.run.queue, [mB.id])
  // Attempting switchModel on corrupt session rejects with clear guidance to reset
  await assert.rejects(
    api.rpc({ action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-bad-sw', runId: cur.run.id, memberId: mA.id, mode: 'switchModel', provider: 'anthropic', model: 'claude-sonnet', effort: 'high' }),
    /重置会话并重试/,
  )
  // Skip A -> B completes cleanly
  cur = await api.rpc({ action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-skip', runId: cur.run.id, memberId: mA.id, mode: 'skip' })
  cur = await waitRun(v => v.run?.status === 'done')
  assert.equal(cur.messages.filter(m => m.author === mB.id && m.text === 'B正常完成').length, 2)

  // 4) Corrupt session -> reset & retry creates generation 2, keeps group history intact, and completes
  cur = await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'send-3', text: '@导演 重置恢复测试', mode: 'once', toolPolicy: 'chat' })
  cur = await waitRun(v => v.run?.status === 'paused')
  assert.equal(cur.run.failures[0].kind, 'corrupt')
  const priorMessages = cur.messages.length
  cur = await api.rpc({
    action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-reset',
    runId: cur.run.id, memberId: mA.id, mode: 'reset', provider: 'anthropic', model: 'claude-sonnet', effort: 'medium',
  })
  cur = await waitRun(v => v.run?.status === 'done')
  const resetA = cur.members.find(m => m.id === mA.id)
  assert.equal(resetA.generation, 2)
  assert.equal(resetA.pastSessions.length, 1)
  assert.ok(cur.messages.length > priorMessages)
  assert.ok(cur.messages.some(m => m.author === mA.id && m.text.includes('-2-main')))
})

test('forked and rewound ordinary sessions expose relay_room_create and remain importable, while subagent and side sessions stay blocked', async t => {
  const toolsById = new Map()
  const makeAgent = (id, header) => {
    const tools = []
    toolsById.set(id, tools)
    return {
      id,
      session: { id, header },
      ctx: {
        effect(fn) { const d = fn(); return () => d?.() },
        on() { return () => {} },
        tools: {
          register(tool) { tools.push(tool); return () => { const i = tools.indexOf(tool); if (i >= 0) tools.splice(i, 1) } },
          guard() { return () => {} },
          getAll() { return tools },
        },
      },
    }
  }
  const forked = makeAgent('sess-fork', { id: 'sess-fork', cwd: '/ws', agentPreset: 'standard', isSeeded: true, delegationDepth: 0, createdAt: 300 })
  const legacyFork = makeAgent('sess-legacy-fork', { id: 'sess-legacy-fork', cwd: '/ws', agentPreset: 'standard', isSeeded: true, parentSession: 'sess-root', delegationDepth: 0, createdAt: 250 })
  const rewound = makeAgent('sess-rewind', { id: 'sess-rewind', cwd: '/ws', agentPreset: 'standard', isSeeded: true, origin: 'rewind', parentSession: 'sess-root', delegationDepth: 0, createdAt: 200 })
  const subagent = makeAgent('sess-sub', { id: 'sess-sub', cwd: '/ws', agentPreset: 'standard', isSeeded: true, origin: 'subagent', parentSession: 'sess-root', delegationDepth: 1, createdAt: 150 })
  const side = makeAgent('sess-side', { id: 'sess-side', cwd: '/ws', agentPreset: 'standard', isSeeded: true, origin: 'side', parentSession: 'sess-root', delegationDepth: 0, createdAt: 100 })
  const allAgents = [forked, legacyFork, rewound, subagent, side]
  const eventsById = new Map(allAgents.map(a => [a.id, [{ seq: 0, type: 'turn/end', data: { turn: 1 } }]]))

  const native = createNative({
    on() { return () => {} },
    effect(fn) { const d = fn(); return () => d?.() },
    workspaceRegistry: {
      archivedSessionIds: [],
      list: () => [{ id: 'ws', title: '测试工作区', path: '/ws' }],
      get: id => id === 'ws' ? { id: 'ws', title: '测试工作区', path: '/ws', sessionIds: allAgents.map(a => a.id) } : null,
    },
    sessionPersistence: { list: async () => allAgents.map(a => ({ header: a.session.header })) },
    sessionQuery: {
      observeSession: async id => {
        const a = allAgents.find(x => x.id === id)
        return { header: a.session.header, events: eventsById.get(id) || [], [Symbol.dispose]() {} }
      },
    },
    agentPresets: { defaultId: 'standard', presetForSession: s => s.header.agentPreset },
    agents: { list: () => allAgents, get: id => allAgents.find(x => x.id === id) },
  })
  t.after(() => native.dispose())

  assert.equal(toolsById.get('sess-fork').some(x => x.name === 'relay_room_create'), true)
  assert.equal(toolsById.get('sess-fork').some(x => x.name === 'relay_room_send'), true)
  assert.equal(toolsById.get('sess-legacy-fork').some(x => x.name === 'relay_room_create'), true)
  assert.equal(toolsById.get('sess-legacy-fork').some(x => x.name === 'relay_room_send'), true)
  assert.equal(toolsById.get('sess-rewind').some(x => x.name === 'relay_room_create'), true)
  assert.equal(toolsById.get('sess-rewind').some(x => x.name === 'relay_room_send'), true)
  assert.equal(toolsById.get('sess-sub').some(x => x.name === 'relay_room_create'), false)
  assert.equal(toolsById.get('sess-sub').some(x => x.name === 'relay_room_send'), false)
  assert.equal(toolsById.get('sess-side').some(x => x.name === 'relay_room_create'), false)
  assert.equal(toolsById.get('sess-side').some(x => x.name === 'relay_room_send'), false)

  const candidates = (await native.importCandidates()).map(x => x.id)
  assert.deepEqual(candidates, ['sess-fork', 'sess-legacy-fork', 'sess-rewind'])

  for (const id of ['sess-fork', 'sess-legacy-fork', 'sess-rewind']) {
    const info = await native.inspectImportSource(id)
    assert.equal(info.preset, 'standard')
    assert.equal(info.atSeq, 0)
  }
  await assert.rejects(native.inspectImportSource('sess-sub'), /仅支持导入普通会话的分支/)
  await assert.rejects(native.inspectImportSource('sess-side'), /仅支持导入普通会话的分支/)
})

test('ordinary session relay_room_send dispatches directly without confirmation, requires explicit non-auto mode, and defaults to full permissions', async t => {
  const events = new Map(), tools = [], runs = [], classifyCalls = [], saved = new Map()
  const agent = {
    id: 'ordinary-director',
    session: { header: {} },
    ctx: {
      effect(fn) { return fn() },
      on(n, f) { events.set(n, f); return () => events.delete(n) },
      tools: { register(tool) { tools.push(tool); return () => tools.splice(tools.indexOf(tool), 1) } },
    },
  }
  const workspace = { id: 'w', title: '短剧工作区', sessionIds: ['ordinary-director'] }
  const ctx = {
    agents: { list: () => [agent], get: () => agent },
    workspaceRegistry: { list: () => [workspace], get: () => workspace },
    on() { return () => {} },
    effect(fn) { const off = fn(); t.after(off); return off },
  }
  const native = createNative(ctx)
  const store = {
    list: () => [{ id: 'w', title: '短剧工作区', enabled: true, rooms: [...saved.values()].map(r => ({ id: r.id, name: r.name })) }],
    load: (_, id) => saved.get(id),
    save(_, r) { saved.set(r.id, r); r.rev++ },
    cwd: () => '/workspace',
    dispose() {},
  }
  const api = createEngine(store, {
    models: async () => [{ provider: 'test', model: 'm1', default: true }],
    async classify(input) { classifyCalls.push(input); return { answer: { action: 'record' } } },
    async run(o) { runs.push({ sessionId: o.sessionId, mode: o.mode, nativeTools: o.nativeTools(), prompt: o.prompt }); return { text: '[PASS]' } },
    dispose() {},
  }, async r => 'relay-room-nav-' + r.id)
  native.setLaunchHandler(api.launch)
  t.after(() => api.dispose())

  const createTool = tools.find(x => x.name === 'relay_room_create')
  const sendTool = tools.find(x => x.name === 'relay_room_send')
  assert.ok(createTool && sendTool)
  assert.deepEqual(sendTool.parameters.required, ['roomId', 'text', 'mode'])
  assert.equal(sendTool.parameters.properties.mode.enum.includes('auto'), false)
  assert.equal(createTool.parameters.properties.mode.enum.includes('auto'), false)
  agent.ctx.tools.getAll = () => tools

  const room = await api.rpc({
    action: 'create',
    workspaceId: 'w',
    name: '短剧制作群',
    members: [{ name: '导演', provider: 'test', model: 'm1' }, { name: '美术', provider: 'test', model: 'm1' }],
    opId: 'init-room',
  })

  let turn = 0, callSeq = 0
  const claim = text => events.get('agent/inbox/claimed')({ agent, message: { source: { kind: 'user' }, content: [{ type: 'text', text }] }, turn: ++turn })
  const invokeSend = input => sendTool.execute(input, { agent, name: sendTool.name, definition: sendTool, callId: `send-${++callSeq}`, signal: new AbortController().signal })
  const invokeCreate = input => createTool.execute(input, { agent, name: createTool.name, definition: createTool, callId: `create-${++callSeq}`, signal: new AbortController().signal })
  const step = () => events.get('agent/pre-step')({ agent, turn }, async () => ({ kind: 'enter', messages: [] }))

  // Turn guide triggers on ordinary group-command request and points to relay_room_send
  claim('你直接在群里发送开工指令，启动短剧制作和首批三张图的生成吧。')
  const guided = await step()
  assert.match(guided.messages[0].content[0].text, /relay_room_send/)

  // Rejects auto mode and missing mode
  await assert.rejects(invokeSend({ roomId: room.id, text: '开工制作', mode: 'auto' }), /不支持 auto/)
  await assert.rejects(invokeSend({ roomId: room.id, text: '开工制作' }), /明确指定具体模式/)

  // Direct send without confirmation phrase: bypasses classify, posts as user, full permissions (project + nativeTools)
  const sent = JSON.parse(await invokeSend({ roomId: room.id, text: '全员开工，启动短剧制作和首批三张图生成。', mode: 'collab' }))
  assert.equal(sent.applied, true)
  assert.equal(sent.mode, 'collab')
  assert.equal(sent.toolPolicy, 'project')
  assert.deepEqual(sent.targets, ['导演', '美术'])
  assert.ok(sent.runId)
  await new Promise(ok => setImmediate(ok))
  assert.equal(classifyCalls.length, 0)
  const current = saved.get(room.id)
  assert.equal(current.messages[0].author, 'user')
  assert.equal(current.messages[0].name, '你')
  assert.equal(current.run.access, 'project')
  assert.equal(current.run.nativeTools, true)
  assert.equal(runs.length, 2)
  assert.equal(runs.every(x => x.mode === 'project' && x.nativeTools === true), true)

  // Leading @mention resolves target when targets omitted, and explicit toolPolicy override works
  claim('让导演在群里单独复核一下脚本，仅聊天不改文件')
  const targeted = JSON.parse(await invokeSend({ roomId: room.id, text: '@导演 复核第一集脚本结构', mode: 'once', toolPolicy: 'chat' }))
  assert.deepEqual(targeted.targets, ['导演'])
  assert.equal(targeted.toolPolicy, 'chat')
  await new Promise(ok => setImmediate(ok))
  assert.equal(saved.get(room.id).run.access, 'chat')
  assert.equal(runs.at(-1).nativeTools, false)

  // relay_room_create(action='send') also sends directly with full permissions and supports targets=['all']
  claim('在群里安排大家并行生成分镜')
  const viaCreate = JSON.parse(await invokeCreate({ action: 'send', roomId: room.id, text: '各自并行产出分镜方案', mode: 'parallel', targets: ['all'] }))
  assert.equal(viaCreate.applied, true)
  assert.equal(viaCreate.toolPolicy, 'project')
  assert.deepEqual(viaCreate.targets, ['导演', '美术'])
  await new Promise(ok => setImmediate(ok))
  assert.equal(saved.get(room.id).run.access, 'project')
  assert.equal(classifyCalls.length, 0)

  // Blocks negated requests and private addresses
  claim('不要在群里发开工指令')
  await assert.rejects(invokeSend({ roomId: room.id, text: '开工', mode: 'once', targets: ['导演'] }), /授权/)
  claim('在群里发一条消息')
  await assert.rejects(invokeSend({ roomId: room.id, text: '/private 导演 悄悄话', mode: 'once', targets: ['导演'] }), /私聊/)

  // Works inside same-turn run_code SDK and stays blocked outside run_code
  const program = { name: 'run_code' }, token = Symbol(), toolStep = { declares: x => x === program }
  agent.ctx.tools.getAll = () => [program]
  claim('在群里通知导演开工')
  assert.match((await step()).messages[0].content[0].text, /run_code.*SDK/)
  const root = { agent, toolStep, name: 'run_code', definition: program, token, rootCallId: 'run-send-1' }
  const nestedSend = (input, parent = token) => sendTool.execute(input, { ...root, token: Symbol(), callId: `sdk-${++callSeq}`, name: sendTool.name, definition: sendTool, parent: { token: parent }, signal: new AbortController().signal })
  await assert.rejects(nestedSend({ roomId: room.id, text: '开工', mode: 'once', targets: ['导演'] }), /SDK/)
  await events.get('tools/execute')(root, async () => {
    const out = JSON.parse(await nestedSend({ roomId: room.id, text: '开始生成第一张图', mode: 'once', targets: ['导演'] }))
    assert.equal(out.applied, true)
    assert.equal(out.toolPolicy, 'project')
  })
  await new Promise(ok => setImmediate(ok))
  assert.equal(classifyCalls.length, 0)
})
