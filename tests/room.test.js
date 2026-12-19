import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine} from '../engine.js'
import {lookup} from '../lookup.js'
import {createNative} from '../native.js'
import {memberFiles} from '../member-files.js'
import path from 'node:path'
import {createRoom,route,visible,addMember,broadcast,context,recordSync,settings} from '../room.js'

const initial={name:'test',members:[{name:'A'},{name:'B'}]}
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
    assert.throws(()=>o.onTool('invite',{target:'B',question:'more'}),/一轮/)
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
  for(const humanText of ['你不要让群聊的B画图','你让群聊的Bob画图','不要告诉B']){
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
       const step=await events.get('agent/pre-step')({messages,turn,modelSelection:route},async()=>({kind:'enter',messages}))
      assert.equal(step.kind,'enter');assert.equal(guards,turn===1?1:2)
      const emit=(type,data,seq=data.id===this.msg.id?1:6)=>{const event={type,data,seq};saved.set(seq,event);events.get('session/event')(session,event)}
      emit('user/message',this.msg)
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
      emit('assistant/message',{turn,message:{source:route,content:[{type:'text',text:'public'}]}});emit('turn/end',{turn,reason:{kind:'completed'}})
    }}
  const hostEvents=new Map(),saved=new Map();let pluginCleanup
  const api=createNative({on(k,f){hostEvents.set(k,f);return ()=>hostEvents.delete(k)},effect(fn){pluginCleanup=fn();return ()=>pluginCleanup?.()},
    workspaceRegistry:{archivedSessionIds:[],get:()=>({path:cwd,sessionIds:[parentSession,sessionId]})},agents:{get:()=>agent,list:()=>[agent]},
    agentPresets:{presetForSession:()=>header.agentPreset},workingDirectory:{get:()=>cwd,host:()=>null},sessionPersistence:{stat:async()=>({header}),list:async()=>[sessionId,sessionId.replace('1-side','2-side'),sessionId.replace(memberId,roomId)].map(id=>({header:{...header,id}})),open:async()=>({read:async seq=>({events:[saved.get(seq)]}),close(){}})},
    modelController:{catalog:async()=>({default:{},groups:[{id:'p',models:[{id:'chosen'}]}]})},attachments:{admitPromptContent:async x=>x}})
  const input={sessionId,parentSession,ownerId:`${roomId}:${memberId}`,workspaceId:'w',cwd,prompt:'group',requestId:'one'}
  assert.deepEqual(await api.pastSessions({workspaceId:'w',roomId,memberId,cwd,generation:2}),[{id:sessionId,generation:1,status:'available'}])
  let steps=0,acquired=0
  const paths=[],activity=[]
  const result=await api.run({...input,acquireTools:()=>++acquired,supplements:after=>steps>1&&!after?[{seq:2,text:'用户补充：检查窄屏'}]:[],onFile:f=>paths.push(f),onActivity:a=>activity.push(a),display:{text:'画猫'},nativeTools:()=>enabled,roster:'A',currentRoster:()=>++steps===1?'A':'A、B'});assert.equal(result.text,'public');assert.equal(result.model,'chosen')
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
