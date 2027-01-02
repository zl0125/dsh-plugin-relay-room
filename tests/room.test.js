import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine} from '../engine.js'
import {lookup} from '../lookup.js'
import {createNative} from '../native.js'
import {createAnchor} from '../anchor.js'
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
  const sid='relay-room-nav-'+crypto.randomUUID(),released=new Set(['relay-dm-released'])
  Function('ctx','document','window','MutationObserver','isRoom','go','panel','DM_PREFIX','releasedSessions',code)(ctx,doc,win,class{constructor(fn){sync=fn}observe(){}disconnect(){}},id=>id===sid,async x=>actions.push(x),'rr','relay-dm-',released)
  const row=textContent=>({textContent,style:{display:''},matches:()=>false,closest(){return this},previousElementSibling:{getAttribute:()=> 'separator',style:{display:''}}})
  const shown=()=>rows.filter(x=>!x.style.display).map(x=>x.textContent)
  for(const kind of ['session','sessionHeader'])for(const sessionId of ['ordinary','relay-dm-123','relay-dm-released',sid]){
    target={kind,value:{sessionId}}
    const items=providers.find(p=>p.target===kind).resolve(target.value)
    rows=[row('归档会话'),row('移动到工作区…'),row('删除会话'),row('删除会话…'),...items.map(x=>row(x.label))]
    watch();rows.push(row('删除会话'));sync();sync()
    const expected=['归档会话']
    if(sessionId==='ordinary'||sessionId==='relay-dm-released')expected.push('移动到工作区…')
    expected.push(sessionId===sid?'删除群聊':'删除会话')
    assert.deepEqual(shown(),expected)
    assert.equal(rows[3].previousElementSibling.style.display,'none')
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
  recordSync(m,build('v2'),2);settings(r,{recent:30})
  assert.ok(build('v2').delivered.includes(2),'上代已读范围不能吞掉本代尚未补齐的历史')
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
test('ordinary questions obey goal limits without changing global completion state',async t=>{
  const {r,req,end}=await setup(t,o=>{
    assert.equal(o.nativeTools(),false);assert.equal(o.mode,'inspect')
    o.onTool('goal_ready',{text:'已核对'});return '认可'
  })
  await req('goalSave',{revision:0,objective:'检查项目',requirements:'禁止修改文件',strategy:'discussion'})
  assert.equal(route(r,{text:'@A 看一下'}).access,'inspect')
  await req('send',{text:'@A 看一下'});assert.equal(await end(),'done');assert.equal(r.goal.status,'active')
  await assert.rejects(req('send',{text:'@A 更新',access:'write',paths:['x'],confirmed:true}),/限制/)
})
test('shared memories require both source and confirmation; retirement stops injection',async t=>{
  const seen=[]
  const {r,req,end}=await setup(t,o=>{seen.push(o.onTool('memory'));return '[PASS]'})
  await req('opinion',{text:'old'});await req('add',{member:{name:'C'}})
  await req('remember',{source:1,kind:'决定',text:'保留原生能力'})
  await req('send',{text:'@all hello'});await end()
  assert.equal(seen[0][0].text,'保留原生能力');assert.deepEqual(seen[2],[])
  await req('forget',{seq:r.memory[0].seq});await req('send',{text:'@A hello'});await end();assert.deepEqual(seen.at(-1),[])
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
  await assert.rejects(req('goalStart',{revision:1,confirmed:true}),/随讨论推进|有界自动推进/)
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
  await req('send',{text:'@B 选第二种'})
  assert.equal(await end(),'done',r.run.reason)
  assert.equal(r.goal.usage.turns,3);assert.equal(runs.length,3)
  assert.match(runs.at(-1).prompt,/选第二种/)
})
test('refinement exposes a candidate without adopting it; collaboration waits for a named result',async t=>{
  const {r,req,runs,end}=await setup(t,(o,i)=>{
    const who=o.roster.match(/当前身份：@(\S+?)。/)[1]
    if(i===1)o.onTool('revision',{title:'v1',text:'improved'})
    if(o.prompt.includes('开始协作')&&!o.prompt.includes('submitted')){
      if(who==='A')o.onTool('wait',{target:'B',label:'design'})
      else o.onTool('outcome',{label:'design',text:'submitted'})
      return 'update'+i
    }
    return i===1?'update':'[PASS]'
  })
  await req('send',{text:'@A 改进'});assert.equal(await end(),'done',r.run.reason)
  await req('send',{text:'@B 看方案'});assert.equal(await end(),'done',r.run.reason)
  assert.match(runs[1].prompt,/"candidate":\{"id"/);assert.equal(r.adopted,null)
  await req('send',{text:'@A @B 开始协作'});assert.equal(await end(),'done')
  assert.equal(r.waits[0].status,'triggered');assert.ok(runs.some(o=>o.prompt.includes('submitted')))
})
test('natural collaboration keeps native tools; outcomes, rework and reviews refer to exact handoffs',async t=>{
  let version='v1'
  const {r,req,end,runs}=await setup(t,(o,i)=>{
    assert.equal(o.nativeTools(),true)
    const data=JSON.parse(o.prompt.split('\n').at(-1)),item=data.handoffs?.[0]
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
      if(i===5)o.onTool('invite',{target:'B',question:'确认最终文件状态'})
    }
    if(i===6){version='external';o.onFile('view.js')}
    return i<=5?'第'+i+'次':'[PASS]'
  },{readProject(){return {sha256:version}}})
  const text='@A 一起讨论优化项目，A 提出意见，委派 B 修改并复查'
  await req('send',{text});assert.equal(await end(),'done',r.run.reason)
  assert.deepEqual(r.invites.filter(i=>i.work).map(i=>i.work),['rework','pass']);assert.equal(r.invites[1].parentId,r.invites[0].id)
  assert.equal(r.invites[1].stale,true);assert.ok(r.messages.some(x=>x.text.includes('原结论不代表当前版本')))
  const split='@all A 只检查，B 负责修改，修改后互相反馈'
  assert.equal(route(r,{text:split}).access,'project')
  assert.equal(route(r,{text:split+'。目前所有人都不要修改'}).access,'inspect')
  assert.equal(route(r,{text:'@all 不要只讨论，直接修改后互相复查'}).access,'project')
  assert.equal(route(r,{text:'@all 不要读取项目目录'}).access,'chat')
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
test('manual pause immediately cancels all live turns, drops late output and resumes only on request',async t=>{
  let release
  const gate=new Promise(resolve=>release=resolve)
  const {runs,r,req,end}=await setup(t,async(o,n)=>{
    if(n>2)return '已继续'
    o.onDelta('草稿');await gate;o.onDelta('迟到');return '迟到'
  })
  try{
    await req('send',{text:'@all 讨论'});await end();assert.equal(runs.length,2)
    await req('control',{command:'pause',runId:r.run.id})
    assert.ok(runs.every(o=>o.signal.aborted));assert.ok(r.live.every(x=>!x.text))
    await assert.rejects(req('control',{command:'resume'}),/正在中断/)
    await req('send',{text:'@A 补充'});assert.equal(r.run.status,'paused')
  }finally{release()}
  assert.equal(await end(),'paused');assert.equal(runs.length,2);assert.ok(!r.messages.some(m=>m.text==='迟到'))
  await req('control',{command:'resume'});assert.equal(await end(),'done');assert.equal(runs.length,4)
  assert.equal(r.messages.filter(m=>m.text==='已继续').length,2)
})
test('paused handoffs bind current request, quote and display to each recipient',async t=>{
  let release;const gate=new Promise(ok=>release=ok)
  const {req,r,end,runs}=await setup(t,(o,i)=>{o.prepared=o.prepareContext({});return i===1?gate:'ok'})
  await req('opinion',{text:'First'});await req('opinion',{text:'Second'})
  await req('send',{text:'@A work'});await end();await req('control',{command:'pause'});release('late');await end()
  await req('send',{text:'@B ReviewSecond',replyTo:2});await req('send',{text:'@A ReviewFirst',replyTo:1})
  await req('control',{command:'resume'});assert.equal(await end(),'done');assert.equal(runs.length,3)
  for(const o of runs.slice(1)){
    const d=JSON.parse(o.prepared.split('\n').at(-1)),label=d.you==='B'?'Second':'First'
    assert.equal(d.currentRequest.text,'Review'+label);assert.equal(d.quote.text,label);assert.equal(o.display.text,d.currentRequest.text)
  }
})
test('muting live member suppresses late publication; expired goal refuses followup before accepting it',async t=>{
  let release;const gate=new Promise(ok=>release=ok)
  const {req,r,end,runs}=await setup(t,()=>gate)
  try{
    await req('goalSave',{revision:0,objective:'测试过期',strategy:'auto',turns:3,minutes:1});await req('goalStart',{revision:1,confirmed:true});await end()
    await req('member',{id:r.members[0].id,patch:{muted:true}});assert.ok(runs[0].signal.aborted)
    const now=Date.now;try{const expired=r.run.deadline+10;Date.now=()=>expired;await assert.rejects(req('send',{text:'@B LATE'}),/已到期/)}finally{Date.now=now}
    assert.ok(!r.messages.some(x=>x.text==='LATE'))
  }finally{release('finish');await end()}
  assert.ok(!r.messages.some(x=>x.author===r.members[0].id));assert.equal(r.messages.at(-1).name,'B')
})
test('live policy reductions fence native and Relay operations, including writers queued before revocation',async t=>{
  for(const mode of ['chat','inspect','instruction','queued']){
    let release,releaseB,writes=0
    const gate=new Promise(ok=>release=ok),gateB=new Promise(ok=>releaseB=ok)
    const {runs,r,req,end}=await setup(t,(_,i)=>i===1?gate:gateB)
    const write=o=>o.onTool('write',{path:'test.txt',text:'test'},o.signal,async(a,b,s,validate)=>{validate();writes++;return {}})
    try{
      await req('send',{text:mode==='queued'?'@all 修改':'@A 修改'});await end()
      const o=runs.at(-1);assert.equal(o.nativeTools(),true)
      let waiting
      if(mode==='queued'){
        assert.ok(await runs[0].acquireTools(runs[0].signal));waiting=write(o)
      }
      if(mode==='instruction')await req('send',{text:'@A 不要修改代码，只讨论'})
      else await req('member',{id:r.members[runs.length-1].id,patch:{toolPolicy:mode==='queued'?'chat':mode}})
      assert.equal(o.nativeTools(),false)
      if(waiting){release('A done');await assert.rejects(waiting,/禁止写入/)}
      else await assert.rejects(async()=>write(o),/禁止写入/)
      if(mode==='chat'){
        await req('member',{id:r.members[0].id,patch:{toolPolicy:'project'}})
        assert.equal(o.nativeTools(),false)
      }
      assert.equal(writes,0)
    }finally{release('A done');releaseB('B done');await end()}
  }
})
test('supplements acknowledged on commit do not duplicate; late input gets one follow-up',async t=>{
  for(const committed of [false,true]){
    let release;const gate=new Promise(ok=>release=ok)
    const {req,r,end,runs}=await setup(t,(_,i)=>i===1?gate:'已补答')
    await req('send',{text:'@A 检查'});await end()
    await req('member',{id:r.members[0].id,patch:{name:'阿明'}})
    assert.match(runs[0].currentRoster(),/阿明/)
    await req('send',{text:'@阿明 增加表格'})
    if(committed)runs[0].onSupplementsCommitted(runs[0].supplements(0).map(x=>x.seq))
    release('初稿');assert.equal(await end(),'done');assert.equal(runs.length,committed?1:2)
    if(!committed)assert.match(runs[1].prompt,/增加表格/)
    assert.equal(r.run.notes.length,0)
  }
})
test('paused bursts retain original input, resume marker and 80 user requirements',async t=>{
  let release;const gate=new Promise(ok=>release=ok)
  const {req,r,end,runs}=await setup(t,(_,i)=>i===1?gate:'ok')
  await req('send',{text:'@A 原始要求'});await end();await req('control',{command:'pause'});release('late');await end()
  for(let i=0;i<80;i++)await req('send',{text:`@A MARK_${i}!`})
  const box=r.inboxes[r.members[0].id];assert.equal(box.length,82);assert.ok(box.some(e=>e.kind==='resume'))
  await req('control',{command:'resume'});assert.equal(await end(),'done');assert.equal(runs.length,2)
  assert.match(runs[1].prompt,/MARK_0!/);assert.match(runs[1].prompt,/MARK_79!/);assert.match(runs[1].prompt,/原始要求/)
})
test('manual pause refunds incomplete goal slots; stale controls cannot cancel the resumed delivery',async t=>{
  let release,releaseNext;const gate=new Promise(ok=>release=ok),next=new Promise(ok=>releaseNext=ok)
  const {req,r,end,runs}=await setup(t,(_,i)=>i<=2?gate:next)
  try{
    await req('goalSave',{revision:0,objective:'分析',strategy:'auto',turns:2});await req('goalStart',{revision:1,confirmed:true});await end()
    const old={command:'pause',runId:r.run.id,rev:r.rev}
    await req('control',old);release('late');await end();assert.equal(r.run.used,0);assert.equal(r.run.interrupted,2)
    await req('control',{command:'resume'});await end();assert.equal(runs.length,4)
    await assert.rejects(req('control',old),/控制状态/)
    await assert.rejects(req('control',{...old,rev:r.rev,controlEpoch:0}),/控制状态/)
    assert.ok(!runs[3].signal.aborted)
  }finally{release('late');releaseNext('done');await end()}
  assert.equal(r.run.used,2);assert.equal(r.messages.filter(x=>x.text==='done').length,2)
})
test('muting an interrupted member drops queued recovery, not another member',async t=>{
  let release;const gate=new Promise(ok=>release=ok)
  const {req,r,end,runs}=await setup(t,(_,i)=>i<=2?gate:'ok')
  await req('send',{text:'@all work'});await end();await req('control',{command:'pause'});release('late');await end()
  await req('member',{id:r.members[0].id,patch:{muted:true}});await req('control',{command:'resume'});await end()
  assert.equal(runs.length,3);assert.equal(runs[2].sessionId,r.members[1].sessionId);assert.deepEqual(r.inboxes,{})
})
test('same workspace writer queue resumes automatically and skips stopped rooms',async t=>{
  let release;const gate=new Promise(ok=>release=ok),calls=[]
  const api=createEngine({save(ws,r){r.rev++},cwd:()=> 'workspace',dispose(){}},{async run(o){calls.push(o);if(calls.length===1)await gate;return {text:'ok'}},dispose(){}})
  t.after(()=>api.dispose());const rooms=[]
  const call=async(r,action,b={})=>Object.assign(r,await api.rpc({action,roomId:r.id,workspaceId:'w',rev:r.rev,opId:crypto.randomUUID(),...b}))
  try{
    for(let i=0;i<3;i++){
      const r=await api.rpc({...initial,action:'create',workspaceId:'w',name:'room'+i});rooms.push(r);await call(r,'send',{text:'@A work'})
    }
    await new Promise(ok=>setImmediate(ok));assert.equal(calls.length,1)
    await call(rooms[1],'control',{command:'stop'})
  }finally{release()}
  await new Promise(ok=>setImmediate(ok));assert.equal(calls.length,2);assert.equal(calls[1].sessionId,rooms[2].members[0].sessionId)
})
test('handoff accepts a quoted message plus recipients without treating quoted mentions as recipients',async t=>{
  const {r,req,end,runs}=await setup(t,()=> '收到')
  await req('opinion',{text:'原消息提到了 @A，请判断是否合理？'})
  await req('send',{text:'@B ',replyTo:1,fileIds:[],attachments:[]})
  assert.equal(await end(),'done');assert.equal(runs.length,1)
  assert.equal(runs[0].sessionId,r.members[1].sessionId)
  assert.equal(r.messages[1].replyTo,1);assert.match(r.messages[1].text,/回应.*#1/)
  assert.equal(JSON.parse(runs[0].prompt.split('\n').at(-1)).quote.text,r.messages[0].text)
  assert.equal(route(r,{text:'@B 请复查',replyTo:1}).text,'请复查')
  assert.deepEqual(route(r,{text:'＠A、＠B ',replyTo:1}).ids,r.members.map(m=>m.id))
  assert.throws(()=>route(r,{text:'@B'}),/空消息/)
  assert.throws(()=>route(r,{text:'',replyTo:1}),/空消息/)
  await req('add',{member:{name:'C'}})
  await assert.rejects(req('send',{text:'@C ',replyTo:1}),/无权查看引用/)
  assert.equal(runs.length,1)
})
test('route @ anywhere in human message, remove duplicates, ignore code/quotes/emails/escaped @, and honor ACL',()=>{
  const r=createRoom('w',initial)
  // Anywhere @ wakes only mentioned members and deduplicates
  assert.deepEqual(route(r,{text:'帮我看看 @A'}).ids,[r.members[0].id])
  assert.equal(route(r,{text:'帮我看看 @A'}).text,'帮我看看 @A')
  assert.deepEqual(route(r,{text:'@B @B 你问 @A'}).ids,[r.members[1].id,r.members[0].id])
  assert.deepEqual(route(r,{text:'帮我看看 @A 和 @A 的方案'}).ids,[r.members[0].id])
  assert.deepEqual(route(r,{text:'大家一起看下 @all'}).ids,[r.members[0].id,r.members[1].id])
  // Code blocks, inline code, blockquotes, email/identifiers, unknown @pkg, and escaped \@ do not trigger targeted routing
  assert.deepEqual(route(r,{text:'检查 `@A` 这段代码'}).ids,[r.members[0].id,r.members[1].id])
  assert.equal(route(r,{text:'检查 `@A` 这段代码'}).explicit,false)
  assert.equal(route(r,{text:'```\n@A\n```\n请大家看下'}).explicit,false)
  assert.equal(route(r,{text:'> @A 上次说的\n大家怎么看'}).explicit,false)
  assert.equal(route(r,{text:'发给 test@A.com 和 @deepseek-ai/dsh-workspace'}).explicit,false)
  assert.equal(route(r,{text:'帮我看看 \\@A'}).explicit,false)
  assert.equal(route(r,{text:'帮我看看 \\@A'}).text,'帮我看看 @A')
  assert.equal(route(r,{text:'\\@A',targets:['B']}).text,'@A')
  // Unknown leading @ still errors immediately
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
  const b={text:'@A hi',opId:'same'};await req('send',b);await end();await req('send',b)
  await req('send',{text:'@B hi'});await end()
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
    assert.match(o.prompt,/"text":"请为我画一只蓝色的猫"/)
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
  await req('send',{text:'@all inputs',isolated:true});assert.equal(await end(),'done');assert.equal(runs.length,2)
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
test('reject unconfirmed writes',async t=>{
  const {req}=await setup(t,(_,i)=>String(i))
  await assert.rejects(req('send',{text:'@A change',paths:['x'],access:'write'}))
})
test('DSH 0.4 resolves the default environment and preserves old room bindings across upgrades',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-env-'))
  const main=path.join(dir,'main'),other=path.join(dir,'other')
  fs.mkdirSync(main);fs.mkdirSync(other)
  const ws={id:'w',title:'W',path:main,sessionIds:[],async attachSession(id){this.sessionIds.push(id)}}
  const registry={get:id=>id===ws.id?ws:undefined,list:()=>[ws],archivedSessionIds:[]}
  const store=createStore({workspaceRegistry:registry},path.join(dir,'private'))
  t.after(()=>{store.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  store.enable('w',true)
  const room=createRoom('w',initial)
  store.save('w',room)
  delete ws.path
  ws.defaultEnvironmentId='env'
  let root=main
  registry.environments={mainDirectory(id){assert.equal(id,'env');return root}}
  assert.equal(store.list()[0].path,main)
  assert.equal(store.load('w',room.id).id,room.id)
  const id='relay-room-nav-'+room.id
  const session={id,header:{cwd:main,agentPreset:'relay-room'}}
  const ensure=createAnchor({workspaceRegistry:registry,on(){},agents:{get:()=>({id,session,inbox:{nextTurn:[],nextStep:[]}})},
    sessionQuery:{getListMetadata:()=>({blank:false})},sessionTitle:{get(){},rename(){}}})
  assert.equal(await ensure(room,main),id)
  assert.deepEqual(ws.sessionIds,[id])
  registry.resolveBySession=()=>({id:'another-workspace'})
  await assert.rejects(ensure(room,main),/其他工作区/)
  root=other
  assert.throws(()=>store.cwd('w'),/主目录已变化/)
  assert.equal(store.list()[0].enabled,false)
  assert.equal(fs.existsSync(path.join(other,'.relay-room')),false)
  root=undefined;ws.path=main
  assert.throws(()=>store.cwd('w'),/缺少主目录/)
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
test('workspace move repairs split anchors, resumes interrupted moves and preserves encrypted assets',async t=>{
  const base=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'relay-move-')))
  const ws=['old','new'].map(id=>({id,path:path.join(base,id),sessionIds:[]}))
  for(const w of ws)fs.mkdirSync(w.path)
  const headers=new Map(),registry={get:id=>ws.find(w=>w.id===id),list:()=>ws,resolveBySession:id=>ws.find(w=>w.sessionIds.includes(id))}
  const ctx={workspaceRegistry:registry,agents:{list:()=>[],get:()=>undefined},sessionPersistence:{list:async()=>[...headers.values()].map(header=>({header}))},on(){return ()=>{}},effect(){return ()=>{}}}
  const store=createStore(ctx,path.join(base,'private')),native=createNative(ctx)
  const api=createEngine(store,native,async r=>'relay-room-nav-'+r.id,{autoWatch:false})
  t.after(async()=>{await api.dispose();fs.rmSync(base,{recursive:true,force:true})})
  store.enable('old',true);store.enable('new',true)
  const room=await api.rpc({action:'create',workspaceId:'old',name:'move',members:[{name:'A'},{name:'B'}]})
  const addr={workspaceId:'old',roomId:room.id,targetWorkspaceId:'new'}
  function locate(id,w){for(const s of ws)s.sessionIds=s.sessionIds.filter(x=>x!==id);w.sessionIds.push(id);headers.set(id,{id,cwd:w.path,agentPreset:id===room.anchorId?'relay-room':'standard'})}
  locate(room.anchorId,ws[1]);for(const m of room.members)locate(m.sessionId,ws[0])
  fs.writeFileSync(path.join(ws[0].path,'a.txt'),'source');fs.writeFileSync(path.join(ws[1].path,'a.txt'),'unrelated')
  const before=await api.rpc({...addr,action:'collect',opId:'files',rev:room.rev,attachments:[{path:'a.txt'},{kind:'document',name:'b.txt',base64:'Yg=='}]})
  const call=(action,input={})=>api.rpc({...addr,action,rev:before.rev,...input})
  headers.set('side',{id:'side',cwd:ws[0].path,parentSession:room.members[0].sessionId,origin:'side'})
  await assert.rejects(call('movePreview'),/不支持移动/)
  assert.deepEqual((await call('movePreview',{restore:true})).pendingIds,[room.anchorId]);headers.delete('side')
  const back=await call('movePreview',{restore:true})
  const restore={restore:true,ids:back.ids,confirmed:true}
  const reverting=await call('moveStart',restore)
  await assert.rejects(call('moveFinish',{...restore,...reverting}),/未到达/)
  locate(room.anchorId,ws[0]);const restored=await call('moveFinish',{...restore,...reverting})
  assert.equal(restored.workspaceMove,undefined);assert.equal(restored.workspaceId,'old')
  assert.deepEqual(restored.files.map(f=>store.getFile('old',room.id,f).toString()),['source','b'])
  const p=await call('movePreview',{rev:restored.rev});assert.equal(p.pendingIds.length,3)
  const req={ids:p.ids,confirmed:true},plan=await call('moveStart',{...req,rev:restored.rev})
  locate(room.anchorId,ws[1])
  locate(plan.pendingIds[0],ws[1]);await assert.rejects(call('moveFinish',{...req,...plan}),/未到达/)
  await assert.rejects(call('dissolvePreview'),/迁移/)
  assert.equal(store.load('old',room.id).workspaceMove.target,'new')
  const retry=await call('moveStart',{...req,rev:plan.rev});assert.equal(retry.pendingIds.length,1)
  const last=retry.pendingIds[0]
  locate(last,ws[1]);ws[1].sessionIds=ws[1].sessionIds.filter(id=>id!==last)
  await assert.rejects(call('moveFinish',{...req,...retry}),/未到达/)
  locate(last,ws[1]);registry.archivedSessionIds=[last]
  await assert.rejects(call('moveFinish',{...req,...retry}),/已归档/)
  registry.archivedSessionIds=[];ctx.agents.get=id=>id===last?{session:{header:{cwd:ws[0].path}}}:undefined
  await assert.rejects(call('moveFinish',{...req,...retry}),/运行目录/)
  ctx.agents.get=()=>undefined;await call('moveFinish',{...req,...retry})
  const after=store.load('new',room.id);assert.equal(after.workspaceId,'new');assert.equal(after.workspaceMove,undefined)
  assert.deepEqual(after.messages,before.messages);assert.deepEqual(after.files.map(f=>store.getFile('new',room.id,f).toString()),['source','b'])
  assert.throws(()=>store.load('old',room.id),/群聊不存在/)
  assert.equal((await api.rpc({action:'dissolvePreview',workspaceId:'new',roomId:room.id})).ids.length,3)
  registry.archivedSessionIds=[];ctx.sessionPersistence.stat=async id=>({header:headers.get(id)})
  const calls=[];native.run=async o=>{calls.push(o);return {text:'迁移后回复'}}
  await api.rpc({action:'send',workspaceId:'new',roomId:room.id,opId:crypto.randomUUID(),text:'@all 继续'})
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,2)
  assert.ok(calls.every(o=>o.cwd===ws[1].path&&o.workspaceId==='new'))
  assert.equal(store.load('new',room.id).messages.filter(x=>x.text==='迁移后回复').length,2)
})
test('clipboard images bypass workspace scans and survive collect, encryption and delivery',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-image-')), ws={id:'w',path:path.join(dir,'workspace')}
  fs.mkdirSync(ws.path)
  const store=createStore({attachments:{imageLimits:{}},workspaceRegistry:{get:()=>ws,list:()=>[ws]}},path.join(dir,'private'))
  store.enable('w',true)
  const runs=[]
  const api=createEngine(store,{run(o){runs.push(o);return {text:'ok'}},dispose(){}})
  t.after(async()=>{await api.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  const r=await api.rpc({workspaceId:'w',action:'create',name:'image',members:[{name:'A',toolPolicy:'inspect'}]})
  const op=(action,b={})=>api.rpc({workspaceId:'w',roomId:r.id,rev:r.rev,opId:crypto.randomUUID(),action,...b})
  const image={kind:'image',name:'image.png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}
  assert.throws(()=>store.references('w',['image.png'],true),/未找到/)
  const locations=['one','two'].map(folder=>{
    fs.mkdirSync(path.join(ws.path,folder));return path.join(ws.path,folder,'同名.js')
  })
  fs.writeFileSync(locations[0],'a');fs.writeFileSync(locations[1],'bb')
  const selected=[{size:2,lastModified:Math.floor(fs.statSync(locations[1]).mtimeMs)}]
  assert.equal(store.references('w',['同名.js'],true,selected)[0].path,'two/同名.js')
  fs.copyFileSync(locations[1],locations[0])
  for(const file of locations)fs.utimesSync(file,1700000000,1700000000)
  assert.throws(()=>store.references('w',['同名.js'],true,[{size:2,lastModified:1700000000000}]),/同名匹配/)
  store.references=()=>{throw Error('unexpected workspace scan')}
  await assert.rejects(op('send',{attachments:[{...image,base64:'AAAA'}]}),/有效/)
  await assert.rejects(op('send',{channel:'private',attachments:[image]}),/私聊/)
  const bytes=Buffer.from(image.base64,'base64').length
  store.imageLimits.maxImagesPerMessage=10
  const docs=Array.from({length:9},(_,i)=>({kind:'document',name:`doc${i}.txt`,base64:'YQ=='}))
  Object.assign(r,await op('collect',{attachments:[...Array(9).fill(image),...docs]}))
  assert.equal(r.files.length,18);assert.notEqual(r.files[0].id,r.files[1].id)
  assert.ok(!JSON.stringify(r).includes(image.base64))
  const stored=store.load('w',r.id)
  assert.equal(store.getFile('w',r.id,stored.files[1]).toString('base64'),image.base64)
  const fileIds=r.files.map(f=>f.id)
  await assert.rejects(op('start',{text:'检查',attachments:[image,image]}),/11 张.*10 张/)
  store.imageLimits.maxMessageImageBytes=bytes*9
  await assert.rejects(op('start',{text:'检查',attachments:[image]}),/图片合计/)
  store.imageLimits.maxMessageImageBytes=bytes*10
  store.imageLimits.maxImageBytes=bytes-1
  await assert.rejects(op('start',{text:'检查',attachments:[image]}),/单图上限/)
  store.imageLimits.maxImageBytes=bytes
  assert.equal(runs.length,0)
  await op('start',{text:'检查',fileIds,attachments:[image]});await new Promise(ok=>setImmediate(ok))
  assert.equal(runs[0].images.length,10);assert.equal(runs[0].images[0].base64,image.base64)
  assert.equal(runs[0].mode,'inspect')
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
      assert.equal(step.kind,'enter');assert.equal(guards,2)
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
    get:key=>key==='workspaceChanges'?{
      summary:(id,seq)=>id===sessionId&&seq===5?{cwd,turn:turns,total:5,snapshot:{before:'secret-snapshot'},files:['.env','ui.js','../outside.txt','test.js','movie.mp4'].map((path,i)=>({path,added:1,deleted:0,binary:i===4}))}:undefined,
      diff:async(id,seq,index)=>({path:index===1?'ui.js':'test.js',kind:'text',hunks:[{oldStart:1,newStart:1,oldLines:0,newLines:1,lines:[index===1?'+new line':'+password=secret']}]})
    }:undefined,
    workspaceRegistry:{archivedSessionIds:[],get:()=>({defaultEnvironmentId:'env',sessionIds:[parentSession,sessionId]}),environments:{mainDirectory:id=>id==='env'?cwd:null}},agents:{get:()=>agent,list:()=>[agent]},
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
  assert.deepEqual(tools.map(x=>x.name),['relay_room_private']);assert.equal(guards,1);assert.equal(events.size,4)
  assert.deepEqual(result.output.files.map(f=>[f.path,f.seq,f.index]),[['report.docx',4,0],['report.pdf',3,1]])
  assert.equal(result.output.changeSeq,5)
  assert.deepEqual(result.output.changeSummary.files.map(x=>[x.path,x.index]),[['ui.js',1],['test.js',3],['movie.mp4',4]])
  assert.equal(result.output.changeSummary.partial,true)
  assert.deepEqual(Object.keys(result.output.changeDetails),['1'])
  assert.doesNotMatch(JSON.stringify(result.output),/secret-snapshot|password=secret|outside.txt|\.env/)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1,1),true)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1),true)
  const dm=await api.run({...input,requestId:'private',channel:'private'})
  assert.equal(dm.output,undefined)
  assert.equal(await api.verifyOutput({...result.output,sessionId},1,1),false)
  assert.ok(toolActions[1].includes('members')&&toolActions[1].includes('tell_member'))
  agent.status='running';await assert.rejects(api.run({...input,requestId:'two'}),/占用/);assert.equal(turns,2)
  agent.status='idle';const interjected=await api.run({...input,requestId:'three'});assert.equal(interjected.detached,true);assert.equal(interjected.text,'')
  await assert.rejects(api.run({...input,requestId:'four'}),err=>{
    assert.equal(err.detail?.code,'STATE_CONFLICT')
    assert.match(err.message,/未知外部消息（来源：unknown\/notice）/)
    return true
  })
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
      if(privateStarted)controller.abort()
      else void hostEvents.get('workspace/session-stop')({sessionIds:['unrelated',sessionId]})
      this.status='idle'
    }
    await assert.rejects(api.run({...input,requestId:'cancel-'+privateStarted,signal:controller.signal}),{name:'AbortError'})
    assert.equal(cancelled,1)
  }
  assert.deepEqual(tools.map(x=>x.name),['relay_room_private']);assert.equal(guards,1);assert.equal(events.size,4)
  await api.dispose();pluginCleanup?.();assert.equal(tools.length,0)
})

test('member management selects the live native model and effort without cancelling or letting old output roll back the choice',async t=>{
  const live=new Map(),ws={id:'w',path:'work',sessionIds:[]},selections=[]
  let release,blocked=false
  const gate=new Promise(ok=>release=ok)
  const ctx={agents:{get:id=>live.get(id),list:()=>[]},workspaceRegistry:{get:()=>ws,archivedSessionIds:[]},
    workingDirectory:{get:()=>ws.path,host:()=>null},get:key=>key==='llm'?{async resolveCallConfig(){if(blocked)throw Error('模型未授权')}}:undefined,
    modelController:{catalog:async()=>({default:{provider:'a',model:'one'},groups:[{id:'a',models:[{id:'one'}]},{id:'b',models:[{id:'two',reasoning:{efforts:[{id:'high'}]}}]}]})},on(){},effect(){}}
  const native=createNative(ctx)
  native.privateSession=async({sessionId})=>sessionId
  native.run=async o=>{
    const id=o.sessionId
    live.set(id,{status:'running',id,session:{id,header:{cwd:ws.path,agentPreset:'standard'}},inbox:{nextTurn:[],nextStep:[]},model:{select:x=>selections.push(x)}})
    await gate;assert.ok(!o.signal.aborted);return {text:'原请求正常结束',provider:'a',model:'one'}
  }
  const api=createEngine({save(w,r){r.rev++},cwd:()=>ws.path,dispose(){}},native,async r=>'relay-room-nav-'+r.id,{autoWatch:false})
  t.after(async()=>{release();await api.dispose()})
  const room=await api.rpc({action:'create',workspaceId:'w',name:'切换',members:['A','B'].map(name=>({name,provider:'a',model:'one'}))})
  const [a,b]=room.members;ws.sessionIds.push(room.anchorId,a.sessionId,b.sessionId)
  const call=(action,data={})=>api.rpc({action,workspaceId:'w',roomId:room.id,rev:room.rev,opId:crypto.randomUUID(),...data})
  await call('send',{text:'@A hello'});await new Promise(ok=>setImmediate(ok))
  const select=data=>call('selectMemberModel',{id:a.id,sessionId:a.sessionId,generation:a.generation,provider:'b',model:'two',modelEpoch:0,...data})
  await assert.rejects(select({sessionId:b.sessionId}),/会话已变化/)
  await assert.rejects(select({generation:99}),/会话已变化/)
  await assert.rejects(select({effort:'bad'}),/推理强度不可用/)
  blocked=true;await assert.rejects(select({}),/模型未授权/);blocked=false
  assert.equal(selections.length,0)
  const switched=await select({opId:'pick'});assert.equal(switched.run.status,'running')
  await select({opId:'pick'});await assert.rejects(select({effort:'high'}),/模型已被更改/);await select({effort:'high',modelEpoch:1})
  assert.deepEqual(selections,[{provider:'b',model:'two'},{provider:'b',model:'two',reasoningEffort:'high'}])
  release();await new Promise(ok=>setImmediate(ok));const final=await call('get')
  assert.equal(final.messages.at(-1).text,'原请求正常结束');assert.equal(final.members[0].model,'two');assert.equal(final.members[0].effort,'high');assert.equal(final.members[1].model,'one')
})
test('native delivery allows mid-turn model, preset switches, and private-chat interjections while reporting exact STATE_CONFLICT causes',async()=>{
  const roomId='11111111-1111-4111-8111-111111111112',memberId='22222222-2222-4222-8222-222222222223'
  const sessionId=`relay-dm-${roomId}-${memberId}-1-main`,parentSession=`relay-room-nav-${roomId}`,cwd='work'
  const header={cwd,agentPreset:'standard'}
  const session={id:sessionId,header,readEvents:async()=>[]}
  const events=new Map(),tools=[]
  let currentRoute={provider:'workbuddy',model:'deepseek-v4.1-flash',reasoningEffort:'high'}
  let currentPreset='standard',archived=[]
  let scenario='cross-provider',turns=0
  const agent={
    id:sessionId,session,status:'idle',inbox:{nextTurn:[],nextStep:[]},
    model:{current:()=>({...currentRoute})},
    ctx:{
      effect(fn){const off=fn();return ()=>off?.()},
      on(k,f){events.set(k,f);return ()=>events.delete(k)},
      tools:{guard:()=>()=>{},restrict:()=>()=>{},register(t){tools.push(t);return ()=>tools.pop()},getAll:()=>tools},
    },
    followup(msg){this.msg=msg},
    async whenIdle(){
      const turn=++turns,emit=(type,data,seq=1)=>events.get('session/event')(session,{type,data,seq})
      const step1=await events.get('agent/pre-step')({messages:[this.msg],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[this.msg]}))
      assert.equal(step1.kind,'enter')
      emit('user/message',this.msg,1)
      emit('tool/call',{turn,callId:'c1',name:'job_output',arguments:'{}'},2)
      emit('tool/result',{turn,message:{toolCallId:'c1',content:[{type:'text',text:'running'}]}},3)
      if(scenario==='notices'){
        emit('tool/call',{turn,callId:'ask-1',name:'ask_user_question'},4)
        const notices=[{kind:'tool-jobs',form:'notice'},{kind:'user-approval'},{kind:'user-question-reply',outcome:'answered',callId:'ask-1'},{kind:'working-directory'}].map((source,i)=>({id:`n${i}`,source}))
        for(const message of notices)events.get('agent/inbox/inserted')({message})
        const extra=[{kind:'skill-invocation',form:'instructions',name:'test'},{kind:'action-cards',form:'notice'},{kind:'session-reference',form:'recall',version:1,references:[{}]},{kind:'plugin-reference',form:'recall',version:1,packages:[{}]},{kind:'compact-checkpoint',compactionId:'c'}].map((source,i)=>({id:`x${i}`,source}))
        const step=await events.get('agent/pre-step')({messages:notices,turn,modelSelection:currentRoute},async()=>({kind:'enter',messages:[...notices,...extra]}))
        assert.equal(step.kind,'enter');for(const m of step.messages)emit('user/message',m)
        emit('assistant/message',{turn,message:{source:currentRoute,content:[{type:'text',text:'正常'}]}})
        emit('turn/end',{turn,reason:{kind:'completed'}})
        this.inbox.nextTurn.push({source:{kind:'user'}})
      }else if(scenario==='cross-provider'){
        currentRoute={provider:'agy',model:'gemini-neon',reasoningEffort:'medium'}
        const notice={source:{kind:'model-selection',form:'notice'}}
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[notice]}))
        assert.equal(step2.kind,'enter')
        emit('user/message',notice,4)
        emit('assistant/message',{turn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'switched ok'}]}},5)
        emit('turn/end',{turn,reason:{kind:'completed'}},6)
      }else if(scenario==='effort-only'){
        currentRoute={...currentRoute,reasoningEffort:'low'}
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'enter')
        emit('assistant/message',{turn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'effort ok'}]}},5)
        emit('turn/end',{turn,reason:{kind:'completed'}},6)
      }else if(scenario==='switch-during-final'){
        const runningRoute={...currentRoute}
        currentRoute={provider:'openai',model:'gpt-5',reasoningEffort:'high'}
        emit('assistant/message',{turn,message:{source:{provider:runningRoute.provider,model:runningRoute.model},content:[{type:'text',text:'finished before next step'}]}},5)
        emit('turn/end',{turn,reason:{kind:'completed'}},6)
      }else if(scenario==='steer-interject'){
        const human={id:'u-steer',role:'user',source:{kind:'user'},content:[{type:'text',text:'顺便把字幕调大'}]}
        events.get('agent/inbox/inserted')({message:human})
        const step2=await events.get('agent/pre-step')({messages:[human],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[human]}))
        assert.equal(step2.kind,'enter')
        emit('user/message',human,4)
        emit('assistant/message',{turn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'已按插话调大字幕并完成输出'}]}},5)
        emit('turn/end',{turn,reason:{kind:'completed'}},6)
      }else if(scenario==='followup-interject'){
        const human={id:'u-follow',role:'user',source:{kind:'user'},content:[{type:'text',text:'再补充一下导出路径'}]}
        events.get('agent/inbox/inserted')({message:human})
        emit('assistant/message',{turn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'初版处理完成'}]}},4)
        emit('turn/end',{turn,reason:{kind:'completed'}},5)
        const nextTurn=++turns
        const stepNext=await events.get('agent/pre-step')({messages:[human],turn:nextTurn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[human]}))
        assert.equal(stepNext.kind,'enter')
        emit('user/message',human,6)
        emit('assistant/message',{turn:nextTurn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'补充导出路径：out/final.mp4'}]}},7)
        emit('turn/end',{turn:nextTurn,reason:{kind:'completed'}},8)
      }else if(scenario==='preset-switch'){
        currentPreset='plan'
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'enter')
        emit('assistant/message',{turn,message:{source:{provider:currentRoute.provider,model:currentRoute.model},content:[{type:'text',text:'preset switched ok'}]}},5)
        emit('turn/end',{turn,reason:{kind:'completed'}},6)
      }else if(scenario==='fail-after-switch'){
        currentRoute={provider:'agy',model:'gemini-neon',reasoningEffort:'low'}
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'enter')
        emit('turn/end',{turn,reason:{kind:'error',error:{code:'QUOTA',message:'quota exceeded'}}},5)
      }else if(scenario==='empty-selection'){
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{provider:'',model:''}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'reject')
        emit('turn/end',{turn,reason:{kind:'blocked'}},5)
      }else if(scenario==='archived-mid-turn'){
        archived=[sessionId]
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'reject')
        emit('turn/end',{turn,reason:{kind:'blocked'}},5)
      }else if(scenario==='invalid-preset'){
        currentPreset='relay-room'
        const step2=await events.get('agent/pre-step')({messages:[],turn,modelSelection:{...currentRoute}},async()=>({kind:'enter',messages:[]}))
        assert.equal(step2.kind,'reject')
        emit('turn/end',{turn,reason:{kind:'blocked'}},5)
      }
    },
  }
  const api=createNative({
    on:()=>()=>{},effect:fn=>fn(),
    workspaceRegistry:{get archivedSessionIds(){return archived},get:()=>({defaultEnvironmentId:'env',sessionIds:[parentSession,sessionId]}),environments:{mainDirectory:id=>id==='env'?cwd:null}},
    agents:{get:()=>agent,list:()=>[agent]},
    agentPresets:{presetForSession:()=>currentPreset,composedPreset:()=>currentPreset},
    workingDirectory:{get:()=>cwd,host:()=>null},
    sessionPersistence:{stat:async()=>({header}),list:async()=>[],open:async()=>({read:async()=>({events:[]}),close(){}})},
    modelController:{catalog:async()=>({default:{provider:'workbuddy',model:'deepseek-v4.1-flash'},groups:[
      {id:'workbuddy',models:[{id:'deepseek-v4.1-flash',reasoning:{efforts:[{id:'low'},{id:'high'}]}}]},
      {id:'agy',models:[{id:'gemini-neon',reasoning:{efforts:[{id:'low'},{id:'medium'}]}}]},
      {id:'openai',models:[{id:'gpt-5',reasoning:{efforts:[{id:'high'}]}}]},
    ]})},
    attachments:{admitPromptContent:async x=>x},
  })
  const base={sessionId,parentSession,ownerId:`${roomId}:${memberId}`,workspaceId:'w',cwd,prompt:'group',nativeTools:()=>true}
  const changes=[],presets=[]
  const res1=await api.run({...base,requestId:'r1',onModelChange:x=>changes.push(x)})
  assert.equal(res1.text,'switched ok')
  assert.deepEqual([res1.provider,res1.model,res1.effort],['agy','gemini-neon','medium'])
  assert.deepEqual(changes,[{provider:'agy',model:'gemini-neon',effort:'medium'}])

  scenario='effort-only'
  const res2=await api.run({...base,requestId:'r2'})
  assert.equal(res2.text,'effort ok')
  assert.deepEqual([res2.provider,res2.model,res2.effort],['agy','gemini-neon','low'])

  scenario='switch-during-final'
  const res3=await api.run({...base,requestId:'r3'})
  assert.equal(res3.text,'finished before next step')
  assert.deepEqual([res3.provider,res3.model,res3.effort],['openai','gpt-5','high'])

  scenario='notices'
  assert.equal((await api.run({...base,requestId:'notices'})).text,'正常')
  agent.inbox.nextTurn=[]
  scenario='steer-interject'
  const resSteer=await api.run({...base,requestId:'r-steer'})
  assert.equal(resSteer.text,'');assert.equal(resSteer.detached,true)

  scenario='followup-interject'
  const resFollow=await api.run({...base,requestId:'r-follow'})
  assert.equal(resFollow.text,'初版处理完成')

  scenario='preset-switch'
  const resPreset=await api.run({...base,requestId:'r-preset',onPresetChange:p=>presets.push(p)})
  assert.equal(resPreset.text,'preset switched ok')
  assert.equal(resPreset.agentPreset,'plan')
  assert.deepEqual(presets,['plan'])

  scenario='fail-after-switch'
  await assert.rejects(api.run({...base,requestId:'r4'}),err=>{
    assert.equal(err.detail?.kind,'quota')
    assert.equal(err.detail?.provider,'agy')
    assert.equal(err.detail?.model,'gemini-neon')
    assert.equal(err.detail?.effort,'low')
    return true
  })

  scenario='empty-selection'
  await assert.rejects(api.run({...base,requestId:'r5'}),err=>{
    assert.equal(err.detail?.code,'MODEL_INVALID')
    assert.equal(err.detail?.title,'模型配置不可用')
    assert.match(err.message,/模型配置为空或无效/)
    return true
  })

  scenario='archived-mid-turn'
  await assert.rejects(api.run({...base,requestId:'r6'}),err=>{
    assert.equal(err.detail?.code,'SESSION_ARCHIVED')
    assert.match(err.message,/成员会话已被归档/)
    return true
  })
  archived=[]

  scenario='invalid-preset'
  await assert.rejects(api.run({...base,requestId:'r7'}),err=>{
    assert.equal(err.detail?.code,'PRESET_UNAVAILABLE')
    assert.match(err.message,/成员会话模式不可用/)
    return true
  })
  await api.dispose()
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
  assert.match(await step(2),/小蓝（已静音）（不能委派任务）/)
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

test('template replacement preserves restrictions and live reuse prefers actual model and effort',async t=>{
  let room,turn=0
  const store={list:()=>[{id:'w',enabled:true,rooms:room?[room]:[]}],save(_,r){room=r;r.rev++},cwd:()=>'/test',dispose(){},templates:()=>[{id:'mixed',members:[{name:'Audit',toolPolicy:'chat',canInvite:false,canEditInfo:false},{name:'Writer',toolPolicy:'inspect'}]}]}
  const api=createEngine(store,{models:async()=>[{provider:'p',model:'one',default:true,efforts:['high']},{provider:'q',model:'two',efforts:[]}],memberRoute:()=>({provider:'p',model:'one',reasoningEffort:'high'}),dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(()=>api.dispose());const call=(input,text='创建群聊')=>api.launch({sessionId:'root',workspaceId:'w',input,text,turn:++turn,validate(){}})
  const base={action:'create',templateId:'mixed',name:'fixture'}
  assert.deepEqual((await call(base)).members.map(m=>m.model),['one','two'])
  const plan=await call({...base,members:[{replace:'Audit',provider:'q',model:'two'}]});await call({action:'confirm'},plan.phrase)
  const a=room.members[0];assert.equal(a.toolPolicy,'chat');assert.equal(a.canInvite,false);assert.equal(a.canEditInfo,false)
  a.fresh=false;const clone=await call({action:'create',reuseRoomId:room.id,name:'clone'})
  assert.equal(clone.members[0].model,'one');assert.equal(clone.members[0].effort,'high')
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
  const plan=await call(config);assert.equal(plan.toolPolicy,'project');assert.equal(saved.length,0)
  const {roomId}=await confirm(plan);await new Promise(ok=>setImmediate(ok))
  assert.equal(saved[0].messages.length,1);assert.equal(inputs.length,0);assert.equal(saved[0].run.access,'project');assert.equal(runs[0].nativeTools,true)
  assert.equal(saved[0].messages[0].text,config.topic);assert.doesNotMatch(saved[0].messages[0].text,/机密提示|内部来源/)
  await confirm(await call({action:'update_member',roomId,targets:['A'],patch:{effort:'high'}}))
  assert.deepEqual(selected,[['A','high']]);assert.equal(saved[0].members[0].effort,'high')
  const plan2=await call({...config,members:[...config.members,{source:'current',name:'坏'}]})
  await assert.rejects(confirm(plan2),/已导入：A；未完成：坏/)
  assert.equal(saved[1].members[1].removed,true);assert.equal(saved[1].messages.length,0);assert.equal(inputs.length,0)
  const invalidated=await call(config);await call(config);await assert.rejects(confirm(invalidated),/本人/)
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
  assert.deepEqual(r.members.map(m=>m.model),models)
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
test('member Relay tools survive filtered roots, PTC, preset selection and same-id resume without leaking to other scopes',async t=>{
  const rid=crypto.randomUUID(),mid=crypto.randomUUID(),id=`relay-dm-${rid}-${mid}-1-main`,anchor=`relay-room-nav-${rid}`
  const events=new Map(),route={provider:'p',model:'m'},web={name:'web_search',host:'independent'},ptc={name:'run_code',host:'independent'}
  let agent,cleanup,mode='chat',allow=false
  const make=()=>{
    let overlay,turn=0
    const defs=new Map(),hooks=new Map(),session={id,header:{agentPreset:'chat',cwd:'w'},readEvents:async()=>[]}
    const dynamic=[]
    const root={getAll:()=>mode==='ptc'?[ptc]:mode==='chat'?[web]:mode==='filtered'?dynamic:[web,...defs.values()],get:name=>root.getAll().find(t=>t.name===name)}
    const tools={register(tool){assert.ok(!defs.has(tool.name));defs.set(tool.name,tool);return ()=>defs.delete(tool.name)},guard:()=>()=>{},restrict:()=>()=>{},
      getAll:scope=>(overlay||root).getAll(scope),get:(name,scope)=>(overlay||root).get(name,scope),
      setHosts(view){assert.ok(!overlay);const off=view.include(root);overlay=view;return ()=>{off();overlay=null}}}
    const a={id,session,status:'idle',inbox:{nextTurn:[],nextStep:[]},model:{current:()=>route},defs,hooks,dynamic,
      ctx:{tools,effect:fn=>fn(),on(k,f){hooks.set(k,f);return ()=>hooks.delete(k)}},
      followup(msg){this.msg=msg},async whenIdle(){
        turn++;const messages=[this.msg],emit=(type,data,seq)=>hooks.get('session/event')(session,{type,data,seq})
        await hooks.get('agent/pre-step')({turn,messages,modelSelection:route},async()=>({kind:'enter',messages}));emit('user/message',this.msg,1)
        assert.ok(!defs.has('relay_room_private')&&!defs.has('relay_room_templates'))
        const tool=mode==='ptc'&&allow?defs.get('relay'):tools.get('relay',a)
        assert.ok(tool);assert.equal(tools.getAll(a).includes(tool),mode!=='ptc'||!allow)
        if(mode==='ptc'&&allow){
          allow=false
          const step=await hooks.get('agent/pre-step')({turn,messages:[],modelSelection:route},async()=>({kind:'enter',messages:[]}))
          assert.equal(step.kind,'enter');assert.equal(tools.get('relay',a),tool)
          assert.ok(tools.getAll(a).includes(tool))
        }
        assert.ok(!tool.parameters.properties.action.enum.includes('write'))
        if(mode==='chat'||mode==='filtered')assert.equal(tools.get('relay',{}),undefined)
        if(mode!=='ptc'||!allow)assert.deepEqual(JSON.parse(await tool.execute({action:'members',args:{}},{name:'relay',definition:tool,agent:a,signal:new AbortController().signal})),['A','B'])
        emit('assistant/message',{turn,message:{source:route,content:[{type:'text',text:'ok'}]}},2);emit('turn/end',{turn,reason:{kind:'completed'}},3)
      }}
    return a
  }
  agent=make()
  const ctx={agents:{get:()=>agent,list:()=>[agent]},on(k,f){events.set(k,f);return ()=>events.delete(k)},effect(fn){cleanup=fn()},
    agentPresets:{presetForSession:()=>mode},workspaceRegistry:{get:()=>({path:'w',sessionIds:[id,anchor]}),archivedSessionIds:[]},workingDirectory:{get:()=> 'w',host:()=>null},
    sessionPersistence:{stat:async()=>({header:agent.session.header})},modelController:{catalog:async()=>({default:route,groups:[{id:'p',models:[{id:'m'}]}]})},attachments:{admitPromptContent:async x=>x}}
  const api=createNative(ctx);api.bindHost({privateTool:()=>['A','B'],templateTool:()=>({templates:[]})});t.after(()=>{cleanup();return api.dispose()})
  for(mode of ['chat','standard','minimal','cordis','drama','learning','qa','filtered','ptc','ptc','chat']){
    events.get('session/event')(agent.session,{type:'agent-preset/selected'})
    const tools=agent.ctx.tools
    const names=()=>tools.getAll(agent).map(t=>t.name)
    if(mode==='ptc'){assert.deepEqual(names(),['run_code']);allow=!agent.ptcSeen;agent.ptcSeen=true}
    else {allow=mode==='filtered';assert.ok(names().includes('relay_room_private')&&names().includes('relay_room_templates'))}
    if(mode==='filtered'){
      for(let i=0;i<2;i++){
        const item={name:'hot_reload',revision:i};agent.dynamic[0]=item;agent.hooks.get('tools/change')();await Promise.resolve()
        assert.equal(tools.get(item.name,agent),item);assert.ok(names().includes('relay_room_private'))
      }
    }
    if(mode==='chat')assert.deepEqual(names(),['web_search','relay_room_private','relay_room_templates'])
    const before=names()
    const p=agent.defs.get('relay_room_private')
    assert.deepEqual(JSON.parse(await p.execute({action:'members',args:{}},{name:p.name,agent,definition:p,signal:new AbortController().signal})),['A','B'])
    await api.run({sessionId:id,ownerId:`${rid}:${mid}`,parentSession:anchor,workspaceId:'w',cwd:'w',prompt:'hello',requestId:crypto.randomUUID(),mode:allow?'project':'chat',nativeTools:()=>allow,onTool:()=>['A','B']})
    assert.deepEqual(names(),before)
  }
  const old=agent;agent=make();events.get('agent/created')({agent});events.get('agent/disposed')({agent:old})
  assert.equal(old.defs.size,0);assert.equal(agent.defs.size,2)
  events.get('agent/disposed')({agent});assert.deepEqual(agent.ctx.tools.getAll(agent),[web])
  const resumed=[];ctx.agents.get=()=>undefined;ctx.agentPresets.mount=async()=>{}
  ctx.agents.resume=async({resumeSessionId,setup})=>{
    assert.equal(resumeSessionId,id);agent=make();ctx.agents.get=()=>agent
    await setup(agent.ctx,agent);events.get('agent/created')({agent});resumed.push(agent)
    return {agent,dispose(){events.get('agent/disposed')({agent});ctx.agents.get=()=>undefined}}
  }
  for(let i=0;i<2;i++)await api.run({sessionId:id,ownerId:`${rid}:${mid}`,parentSession:anchor,workspaceId:'w',cwd:'w',prompt:'hello',requestId:crypto.randomUUID(),mode:'chat',nativeTools:()=>false,onTool:()=>['A','B']})
  assert.equal(resumed.length,2);assert.notEqual(resumed[0],resumed[1]);assert.ok(resumed.every(a=>!a.defs.size))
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
  const forkedCalls=[],renamed=[],selectedModels=[],childEvents=[]
  const ctx={
    agents:{
      list:()=>[],get:()=>undefined,
      async createFromData(data,{setup}){
        const agent={id:data.header.id,session:{id:data.header.id,header:data.header,append:(...args)=>childEvents.push(args)},inbox:{nextTurn:[],nextStep:[]},model:{select(sel){selectedModels.push({id:data.header.id,sel})}}}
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
  await confirm(await call({...target,action:'settings',settings:{autoLimit:6}}));assert.equal(savedRooms.get(mixed.id).settings.autoLimit,6)
  const reused=await confirm(await call({workspaceId:'ws-a',action:'create',name:'复用群',reuseRoomId:mixed.id}))
  assert.ok(savedRooms.get(reused.roomId).members.every(m=>m.fresh&&!m.importedFrom))
  assert.equal(savedRooms.get(reused.roomId).members.at(-1).hint,'更新提示')
  await assert.rejects(call({...create,members:[{source:'current',effort:'unknown'}]}),/推理强度/)
  await assert.rejects(call({...target,action:'update_member',targets:['维护'],patch:{reset:true}}),/无效成员配置/)
  const stale=await call(create);ctx.workspaceRegistry.archivedSessionIds.push('src-ordinary')
  await assert.rejects(confirm(stale),/归档/);assert.equal(savedRooms.size,3)
  assert.equal(childEvents.length,0)
  ctx.workspaceRegistry.archivedSessionIds.pop()
  for(const w of workspaces.values())w.defaultEnvironmentId='env-'+w.id
  ctx.workspaceRegistry.environments={mainDirectory:id=>'/'+id.slice(4)}
  observedLogs.get('src-ordinary').events.splice(3,1,{seq:3,type:'environment/change',data:{id:'env-ws-b'}})
  await native.forkMemberSession({sourceSessionId:'src-ordinary',sessionId:`relay-dm-${room.id}-${crypto.randomUUID()}-1-main`,parentSession:room.anchorId,workspaceId:'ws-a',cwd:'/ws-a',member:{},title:'fork'})
  assert.deepEqual(childEvents,[['environment/change',{id:'env-ws-a'}]])
  assert.equal(observedLogs.get('src-ordinary').events[3].data.id,'env-ws-b')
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
  // Native side branches are deleted with the anchor even when preserving private sessions.
  const sides=['session-test-1','session-test-2']
  for(const id of sides)stored.set(id,{header:{id,cwd:'/ws',agentPreset:'relay-room',origin:'side',parentSession:room.anchorId,isSeeded:true,delegationDepth:0}})
  const h=stored.get(sides[0]).header
  h.cwd='/other'
  await assert.rejects(api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:room.id}),/工作目录不一致/)
  h.cwd='/ws';h.delegationDepth=1
  await assert.rejects(api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:room.id}),/类型或成员绑定/)
  h.delegationDepth=0
  const side='session-member-side',nested='session-member-subagent'
  stored.set(nested,{header:{id:nested,cwd:'/ws',origin:'subagent',parentSession:side,delegationDepth:1}})
  stored.set(side,{header:{id:side,cwd:'/ws',origin:'side',agentPreset:'standard',parentSession:mC.sessionId,isSeeded:true}})
  stored.set('fork',{header:{id:'fork',cwd:'/ws',origin:'rewind',parentSession:mC.sessionId}})
  const preview=await api.rpc({action:'dissolvePreview',workspaceId:'ws',roomId:room.id})
  assert.equal(preview.anchorId,'relay-room-nav-'+room.id)
  assert.deepEqual(preview.memberIds,[mC.sessionId])
  assert.deepEqual(preview.sideIds,sides)
  assert.deepEqual(preview.memberChildIds,[side,nested])
  assert.deepEqual(preview.ids,[nested,side,mC.sessionId,...sides,preview.anchorId])
  await assert.rejects(api.rpc({action:'dissolveStart',workspaceId:'ws',roomId:room.id,rev:preview.rev,confirmed:true,mode:'delete',ids:preview.ids.slice(1)}),/删除范围/)
  await assert.rejects(api.rpc({action:'dissolveStart',workspaceId:'ws',roomId:room.id,rev:preview.rev,confirmed:true,mode:'show',ids:preview.ids}),/删除范围/)
  const start=await api.rpc({action:'dissolveStart',workspaceId:'ws',roomId:room.id,rev:preview.rev,confirmed:true,mode:'show',ids:[...sides,preview.anchorId]})
  assert.ok(start.releasedSessions.includes(mC.sessionId))
  assert.ok(attached.includes(mC.sessionId))
  stored.delete(preview.anchorId)
  await assert.rejects(api.rpc({action:'dissolveFinish',workspaceId:'ws',roomId:room.id,rev:start.rev}),/仍有群会话/)
  for(const id of sides)stored.delete(id)
  const done=await api.rpc({action:'dissolveFinish',workspaceId:'ws',roomId:room.id,rev:start.rev})
  assert.equal(done.dissolved,true)
  assert.equal(stored.has(mA.sessionId),true)
  assert.equal(stored.has(mB.sessionId),true)
  assert.equal(stored.has(mC.sessionId),true)
  assert.ok(stored.has(side)&&stored.has(nested)&&stored.has('fork'))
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
test('mixed template modes survive storage, editing, confirmation and native member setup independently of model selection',async t=>{
  const dir=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rr-presets-')))
  const ws={id:'w',path:path.join(dir,'work'),title:'测试',sessionIds:[],attachSession(id){this.sessionIds.push(id)}}
  fs.mkdirSync(ws.path)
  const modes=['standard','drama','ptc','vendor/custom'],mounted=[],headers=new Map()
  const ctx={workspaceRegistry:{get:()=>ws,list:()=>[ws],archivedSessionIds:[]},
    agents:{list:()=>[],get(){},async create({sessionId,meta,setup}){
      headers.set(sessionId,meta)
      const agent={session:{id:sessionId,header:meta},inbox:{nextTurn:[],nextStep:[]},model:{select(){}}}
      await setup({on(){}},agent);return {agent,dispose(){}}
    }},agentPresets:{defaultId:'standard',list:async()=>modes.map(id=>({id})),mount:async(_,id)=>mounted.push(id),presetForSession:s=>s.header.agentPreset},
    sessionTitle:{rename(){}},sessionQuery:{getListMetadata:()=>({blank:false})},sessionPersistence:{stat:async()=>null},
    modelController:{catalog:async()=>({default:{provider:'p',model:'m'},groups:[{id:'p',models:[{id:'m'}]}]})},effect(){},on(){}}
  const open=()=>createStore(ctx,path.join(dir,'private'))
  let store=open();store.enable('w',true)
  const engine=()=>createEngine(store,createNative(ctx),async r=>{const id='relay-room-nav-'+r.id;ws.attachSession(id);return id},{autoWatch:false})
  let api=engine(),turn=0
  t.after(async()=>{await api.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  const call=(input,text='创建群聊')=>api.launch({input,text,sessionId:'root',workspaceId:'w',turn:++turn,validate(){}})
  const members=modes.map((agentPreset,i)=>({name:['导演','编剧','制作','剪辑'][i],agentPreset,...(i===0?{provider:'p',model:'m'}:{}),canEditInfo:false}))
  const {saved}=await api.templateTool({input:{action:'save',template:{name:'混合模式',members}}})
  assert.deepEqual(saved.members.map(m=>m.agentPreset),modes);assert.equal(saved.members[1].model,'')
  const edit=structuredClone(saved);delete edit.members[1].agentPreset;edit.members[1].hint='新提示'
  await api.rpc({action:'saveTemplate',template:edit})
  const [legacy]=await api.rpc({action:'saveTemplate',template:{name:'旧模板',members:[{name:'A'}]}})
  await api.dispose();store=open();api=engine();ctx.agentPresets.defaultId='ptc'
  const list=await api.templateTool({input:{action:'list'}})
  const reloaded=list.templates.find(x=>x.id===saved.id)
  assert.deepEqual(reloaded.members.map(m=>m.agentPreset),modes);assert.equal(reloaded.members[1].hint,'新提示')
  assert.equal(list.presets.find(p=>p.isDefault).id,'ptc')
  assert.equal((await call({action:'create',name:'旧',templateId:legacy.id})).members[0].agentPreset,'ptc')
  const request={action:'create',name:'视频',templateId:saved.id}
  const plan=await call(request);assert.deepEqual(plan.members.map(m=>m.agentPreset),modes)
  assert.ok(plan.members.every(m=>m.model==='m'&&!m.canEditInfo))
  const created=await call({action:'confirm'},plan.phrase)
  const addr={workspaceId:'w',roomId:created.roomId},room=await api.rpc({...addr,action:'get'})
  for(const m of room.members)await api.rpc({...addr,action:'privateSession',id:m.id})
  assert.deepEqual(mounted,modes);assert.equal(headers.get(room.members[1].sessionId).agentPreset,'drama')
  const next=await call(request);modes.splice(1,1)
  await assert.rejects(call({action:'confirm'},next.phrase),/不可用.*drama.*编剧/)
  await assert.rejects(call(request),/不可用.*drama/)
  const missing=await api.templateTool({input:{action:'save',template:reloaded}})
  assert.match(missing.status,/不可用.*drama/);assert.equal(missing.saved.members[1].agentPreset,'drama')
  reloaded.members[1].agentPreset='';await api.rpc({action:'saveTemplate',template:reloaded})
  assert.equal((await call(request)).members[1].agentPreset,'ptc');assert.equal(ctx.agentPresets.defaultId,'ptc')
})
test('room templates support listing defaults, creating, editing, deleting and resetting',async t=>{
  const dir=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rr-tpl-')))
  const store=createStore({
    workspaceRegistry:{list:()=>[{id:'ws',title:'工作区',path:dir}],get:id=>id==='ws'?{id:'ws',title:'工作区',path:dir}:undefined},
  },path.join(dir,'private'))
  const api=createEngine(store,{models:async()=>[],dispose(){}},async r=>'relay-room-nav-'+r.id)
  t.after(async()=>{await api.dispose();store.dispose();fs.rmSync(dir,{recursive:true,force:true})})
  const defaults=await api.rpc({action:'templates'})
  assert.equal(defaults.length,5)
  assert.ok(defaults.some(x=>x.id==='pipeline'))
  // Add custom template with explicit and auto-matched models
  const added=await api.rpc({action:'saveTemplate',template:{name:'自定义评审',desc:'自定义模板说明',members:[{name:'主控',provider:'openai-codex',model:'gpt-6.3-astra',effort:'high',hint:'统筹'},{name:'复核',provider:'',model:'',effort:'',hint:'挑错'}]}})
  assert.equal(added.length,6)
  assert.equal(added[0].name,'自定义评审')
  const customId=added[0].id
  // Edit custom template
  const edited=await api.rpc({action:'saveTemplate',template:{id:customId,name:'自定义评审V2',desc:'更新说明',members:[{name:'主控',provider:'openai-codex',model:'gpt-6.3-astra',effort:'',hint:'新提示'}]}})
  assert.equal(edited.length,6)
  assert.equal(edited.find(x=>x.id===customId).name,'自定义评审V2')
  // Duplicate member names rejected
  await assert.rejects(api.rpc({action:'saveTemplate',template:{name:'重名测试',members:[{name:'A',provider:'',model:''},{name:'a',provider:'',model:''}]}}),/重复/)
  // Delete built-in and custom templates
  const afterDel=await api.rpc({action:'deleteTemplate',id:customId})
  assert.equal(afterDel.some(x=>x.id===customId),false)
  assert.equal(afterDel.length,5)
  // Reset restores defaults
  await api.rpc({action:'deleteTemplate',id:'multi'})
  assert.equal((await api.rpc({action:'templates'})).length,4)
  const resetList=await api.rpc({action:'resetTemplates'})
  assert.equal(resetList.length,5)
  assert.ok(resetList.some(x=>x.id==='multi'))
  assert.ok(resetList.some(x=>x.id==='pipeline'))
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
  // Child agents cannot administer the user's persistent templates.
  const ordTool=ordinary._tools.find(x=>x.name==='relay_room_templates')
  const dmTool=dm._tools.find(x=>x.name==='relay_room_templates')
  const subTool=subagent._tools.find(x=>x.name==='relay_room_templates')
  assert.ok(ordTool);assert.ok(dmTool);assert.equal(subTool,undefined)
  assert.equal(nav._tools.some(x=>x.name==='relay_room_templates'),false)
  // Execute list and save from ordinary and member sessions.
  const listed=JSON.parse(await ordTool.execute({action:'list'},{agent:ordinary,name:ordTool.name,definition:ordTool,signal:new AbortController().signal}))
  assert.equal(listed.templates.length,5)
  assert.equal(listed.models[0].model,'gpt-6.3-astra')
  const created=JSON.parse(await dmTool.execute({action:'save',template:{name:'AI设计模板',desc:'由对话设计',members:[{name:'架构师',provider:'openai-codex',model:'gpt-6.3-astra',effort:'high',hint:'审架构'},{name:'测试官',hint:'查边界'}]}},{agent:dm,name:dmTool.name,definition:dmTool,signal:new AbortController().signal}))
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

test('encrypted group review survives native disposal, re-opening and workspace migration without exposing raw diffs in the feed',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rr-changes-'))
  const ws=['old','new'].map(id=>({id,path:path.join(root,id)}));for(const w of ws)fs.mkdirSync(w.path)
  const makeStore=()=>createStore({workspaceRegistry:{list:()=>ws,get:id=>ws.find(w=>w.id===id)}},path.join(root,'private'))
  const store=makeStore();for(const w of ws)store.enable(w.id,true)
  const native={async run(){return {turn:7,text:'ok',output:{inputId:'input',inputSeq:1,changeSeq:11,changeTurn:6,files:[],changeSummary:{turn:6,files:[{index:2,path:'src/a.js'}]},changeDetails:{2:{kind:'text',path:'src/a.js',hunks:[{lines:['+saved-only']}]}}}}},dispose(){}}
  const api=createEngine(store,native,undefined,{autoWatch:false})
  t.after(async()=>{await api.dispose();fs.rmSync(root,{recursive:true,force:true})})
  const r=await api.rpc({action:'create',workspaceId:'old',name:'review',members:[{name:'A'}]})
  await api.rpc({action:'send',workspaceId:'old',roomId:r.id,opId:'send',text:'@A test'})
  await new Promise(ok=>setImmediate(ok))
  const feed=await api.rpc({action:'get',workspaceId:'old',roomId:r.id})
  assert.doesNotMatch(JSON.stringify(feed),/saved-only/)
  assert.equal(feed.messages[1].output.changeSummary.files[0].path,'src/a.js')
  store.moveRoom('old','new',store.load('old',r.id));await api.dispose()
  const resumed=createEngine(makeStore(),{dispose(){},verifyOutput(){throw Error('disposed')}},undefined,{autoWatch:false})
  try{
    const request={action:'verifyOutput',workspaceId:'new',roomId:r.id,seq:2,review:true}
    const result=await resumed.rpc({...request,diffIndex:2})
    assert.equal(result.turn,6);assert.equal(result.diff.hunks[0].lines[0],'+saved-only')
    await assert.rejects(resumed.rpc({...request,diffIndex:0}),/不匹配/)
    await assert.rejects(resumed.rpc({...request,seq:1}),/原生记录/)
  }finally{await resumed.dispose()}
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
  assert.deepEqual(await api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1 }),
    { mode: 'native', sessionId: room.members[0].sessionId, changeSeq: 12, turn: 8 })
  assert.deepEqual(await api.rpc({ action: 'verifyOutput', workspaceId: 'ws', roomId: created.id, seq: 1, index: 0 }), { mode: 'native', path: goodFile })
})

test('native delivery has no 32-step cap and classifies quota/corrupt failures cleanly', async t => {
  const { classifyFailure } = await import('../native.js')
  assert.equal(classifyFailure('', 'this goal operation requires a direct human turn on a top-level agent').kind,'permission')
  assert.equal(classifyFailure('HTTP_429','请检查配额或稍后重试').kind,'rate_limit')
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

  // 3) Corrupt failure -> skip A cleanly completes run while sibling B succeeds
  aMode = 'corrupt'
  cur = await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'send-2', text: '@导演 @美术 再次检查', toolPolicy: 'chat' })
  cur = await waitRun(v => v.run?.status === 'paused')
  assert.equal(cur.run.failures[0].kind, 'corrupt')
  // Attempting switchModel on corrupt session rejects with clear guidance to reset
  await assert.rejects(
    api.rpc({ action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-bad-sw', runId: cur.run.id, memberId: mA.id, mode: 'switchModel', provider: 'anthropic', model: 'claude-sonnet', effort: 'high' }),
    /重置会话并重试/,
  )
  // Skip A -> run completes cleanly
  cur = await api.rpc({ action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: cur.rev, opId: 'rec-skip', runId: cur.run.id, memberId: mA.id, mode: 'skip' })
  cur = await waitRun(v => v.run?.status === 'done')
  assert.deepEqual(cur.run.skipped, [mA.id])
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
  assert.deepEqual(sendTool.parameters.required, ['roomId', 'text'])
  assert.equal(sendTool.parameters.properties.mode, undefined)
  assert.equal(createTool.parameters.properties.mode, undefined)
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

  // Direct send without confirmation phrase: mode-less, posts as user, full permissions (project + nativeTools)
  const sent = JSON.parse(await invokeSend({ roomId: room.id, text: '全员开工，启动短剧制作和首批三张图生成。' }))
  assert.equal(sent.applied, true)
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
  const targeted = JSON.parse(await invokeSend({ roomId: room.id, text: '@导演 复核第一集脚本结构', toolPolicy: 'chat' }))
  assert.deepEqual(targeted.targets, ['导演'])
  assert.equal(targeted.toolPolicy, 'chat')
  await new Promise(ok => setImmediate(ok))
  assert.equal(saved.get(room.id).run.access, 'chat')
  assert.equal(runs.at(-1).nativeTools, false)

  // relay_room_create(action='send') also sends directly with full permissions and supports isolated + targets=['all']
  claim('在群里安排大家并行生成分镜')
  const viaCreate = JSON.parse(await invokeCreate({ action: 'send', roomId: room.id, text: '各自并行产出分镜方案', isolated: true, targets: ['all'] }))
  assert.equal(viaCreate.applied, true)
  assert.equal(viaCreate.isolated, true)
  assert.equal(viaCreate.toolPolicy, 'project')
  assert.deepEqual(viaCreate.targets, ['导演', '美术'])
  await new Promise(ok => setImmediate(ok))
  assert.equal(saved.get(room.id).run.access, 'project')
  assert.equal(classifyCalls.length, 0)

  // Blocks negated requests and private addresses
  claim('不要在群里发开工指令')
  await assert.rejects(invokeSend({ roomId: room.id, text: '开工', targets: ['导演'] }), /授权/)
  claim('在群里发一条消息')
  await assert.rejects(invokeSend({ roomId: room.id, text: '/private 导演 悄悄话', targets: ['导演'] }), /私聊/)

  // Works inside same-turn run_code SDK and stays blocked outside run_code
  const program = { name: 'run_code' }, token = Symbol(), toolStep = { declares: x => x === program }
  agent.ctx.tools.getAll = () => [program]
  claim('在群里通知导演开工')
  assert.match((await step()).messages[0].content[0].text, /run_code.*SDK/)
  const root = { agent, toolStep, name: 'run_code', definition: program, token, rootCallId: 'run-send-1' }
  const nestedSend = (input, parent = token) => sendTool.execute(input, { ...root, token: Symbol(), callId: `sdk-${++callSeq}`, name: sendTool.name, definition: sendTool, parent: { token: parent }, signal: new AbortController().signal })
  await assert.rejects(nestedSend({ roomId: room.id, text: '开工', targets: ['导演'] }), /SDK/)
  await events.get('tools/execute')(root, async () => {
    const out = JSON.parse(await nestedSend({ roomId: room.id, text: '开始生成第一张图', targets: ['导演'] }))
    assert.equal(out.applied, true)
    assert.equal(out.toolPolicy, 'project')
  })
  await new Promise(ok => setImmediate(ok))
  assert.equal(classifyCalls.length, 0)
})

test('dissolvePreview rejects active or waiting topics by default and supports stopActive to stop and proceed', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-dissolve-active-'))
  const wsDir = path.join(dir, 'ws'), privDir = path.join(dir, 'priv')
  fs.mkdirSync(wsDir, { recursive: true })
  fs.mkdirSync(privDir, { recursive: true })
  const store = createStore({ workspaceRegistry: { get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null, list: () => [{ id: 'ws', title: 'Workspace', path: wsDir }] } }, privDir)
  store.enable('ws', true)
  let aborted = 0, startedTurn = null
  const turnStarted = new Promise(resolve => { startedTurn = resolve })
  const native = {
    catalog: () => [{ provider: 'p', model: 'm', default: true }],
    async ownedSessions(r) { return [`relay-room-nav-${r.id}`, ...r.members.map(m => m.sessionId).filter(Boolean)] },
    async ensureAnchor(r) { return `relay-room-nav-${r.id}` },
    async bindMember(r, m) { m.sessionId = `relay-dm-${r.id}-${m.id}-1-main`; return m.sessionId },
    async run({ signal }) {
      startedTurn()
      await new Promise(resolve => {
        signal.addEventListener('abort', () => { aborted++; resolve() }, { once: true })
      })
      const e = new Error('aborted'); e.name = 'AbortError'; throw e
    },
    dispose() {},
  }
  const api = createEngine(store, native)
  t.after(() => api.dispose())
  const room = await api.rpc({ action: 'create', workspaceId: 'ws', opId: 'c1', name: '解散测试群', members: [{ name: 'A', provider: 'p', model: 'm' }] })

  // 1. Running discussion blocks default dissolvePreview
  await api.rpc({ action: 'send', workspaceId: 'ws', roomId: room.id, rev: room.rev, opId: 's1', text: '@A 开始讨论' })
  await turnStarted
  await assert.rejects(api.rpc({ action: 'dissolvePreview', workspaceId: 'ws', roomId: room.id }), /活动中的话题/)

  // 2. stopActive: true aborts live turn, waits for settle, and returns preview + stopped room view
  const preview = await api.rpc({ action: 'dissolvePreview', workspaceId: 'ws', roomId: room.id, stopActive: true })
  assert.equal(aborted, 1)
  assert.equal(preview.stopped, true)
  assert.equal(preview.room.run.status, 'stopped')
  assert.ok(preview.ids.includes(preview.anchorId))

  // 3. Waiting topic with active jobWatch blocks default dissolvePreview, and control stop(cancelJobWatches) clears it
  const loaded = store.load('ws', room.id)
  loaded.run = { id: 'run-wait', status: 'waiting', seq: 1, used: 1, autoUsed: 0, inflight: [] }
  loaded.jobWatches = [{ id: 'JW-1', status: 'active', memberId: room.members[0].id, label: '等待产出', createdAt: Date.now() }]
  store.save('ws', loaded)
  const api2 = createEngine(store, native)
  t.after(() => api2.dispose())
  const reloaded = await api2.rpc({ action: 'get', workspaceId: 'ws', roomId: room.id })
  assert.equal(reloaded.run.status, 'waiting')
  await assert.rejects(api2.rpc({ action: 'dissolvePreview', workspaceId: 'ws', roomId: room.id }), /活动中的话题/)
  const stoppedView = await api2.rpc({ action: 'control', workspaceId: 'ws', roomId: room.id, rev: reloaded.rev, opId: 'stop1', command: 'stop', runId: 'run-wait', cancelJobWatches: true })
  assert.equal(stoppedView.run.status, 'stopped')
  assert.equal(stoppedView.jobWatches[0].status, 'cancelled')
  const preview2 = await api2.rpc({ action: 'dissolvePreview', workspaceId: 'ws', roomId: room.id })
  assert.ok(preview2.ids.includes(preview2.anchorId))
})

test('ordinary session group operations work across MCP/AGY bridges, contextual follow-ups, and missing claim while blocking result-notification loops', async t => {
  const saved = new Map(), tools = [], events = new Map(), runs = []
  let enabled = true, sessionLog = []
  const agent = {
    id: 'ordinary-bridge',
    status: 'running',
    session: {
      id: 'ordinary-bridge',
      header: { cwd: '/workspace', agentPreset: 'standard', isSeeded: false, delegationDepth: 0 },
      readEvents: async () => sessionLog,
    },
    ctx: {
      effect(fn) { return fn() },
      on(name, fn) { events.set(name, fn); return () => events.delete(name) },
      tools: {
        register(tool) { tools.push(tool); return () => {} },
        getAll: () => tools,
        guard: () => () => {},
      },
    },
  }
  const workspace = { id: 'w', title: 'Workspace', sessionIds: ['ordinary-bridge'] }
  const ctx = {
    agents: { list: () => [agent], get: () => agent },
    workspaceRegistry: { list: () => [workspace], get: () => workspace },
    on() { return () => {} },
    effect(fn) { const off = fn(); t.after(off); return off },
  }
  const native = createNative(ctx)
  const api = createEngine(
    {
      list: () => [{ id: 'w', title: 'Workspace', enabled, rooms: [...saved.values()].map(r => ({ id: r.id, name: r.name })) }],
      enable() { enabled = true },
      load(_, id) { return saved.get(id) },
      save(_, r) { saved.set(r.id, r); r.rev++ },
      cwd: () => '/workspace',
      dispose() {},
    },
    {
      models: async () => [{ provider: 'test', model: 'm1', efforts: ['high'] }, { provider: 'test', model: 'm2', efforts: ['low'] }],
      selectMemberModel: async () => {},
      async run(o) { runs.push(o); return { text: '[PASS]' } },
      dispose() {},
    },
    async r => 'relay-room-nav-' + r.id,
  )
  native.setLaunchHandler(api.launch)
  t.after(() => api.dispose())

  const room = await api.rpc({
    action: 'create',
    workspaceId: 'w',
    name: '测试协作群',
    members: [{ name: '剪映师', provider: 'test', model: 'm1' }],
    opId: 'seed-1',
  })
  const createTool = tools.find(x => x.name === 'relay_room_create')
  const sendTool = tools.find(x => x.name === 'relay_room_send')
  assert.ok(createTool && sendTool)

  // 1. No agent/inbox/claimed observed (e.g. switched to AGY/MCP bridged model), contextual prompt without "群/模型" keywords,
  // wrapped definition + agy_tool parent: catalog, room_info, update_member, confirm, and relay_room_send ALL succeed!
  sessionLog = [{ seq: 10, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '重新来修改时间间隔太久了' }] } }]
  const agyDef = { name: 'agy_tool' }, agyToken = Symbol(), stepObj = { declares: x => x === agyDef }
  const agyRoot = { agent, toolStep: stepObj, name: 'agy_tool', definition: agyDef, token: agyToken, rootCallId: 'agy-1' }
  const callCreate = (input) => createTool.execute(input, {
    ...agyRoot, token: Symbol(), callId: 'c-' + Math.random(), name: 'relay_room_create',
    definition: { name: 'relay_room_create' }, parent: { token: agyToken }, signal: new AbortController().signal,
  })
  const callSend = (input) => sendTool.execute(input, {
    ...agyRoot, token: Symbol(), callId: 's-' + Math.random(), name: 'relay_room_send',
    definition: { name: 'relay_room_send' }, parent: { token: agyToken }, signal: new AbortController().signal,
  })

  await events.get('tools/execute')(agyRoot, async () => {
    const cat = JSON.parse(await callCreate({ action: 'catalog' }))
    assert.equal(cat.rooms.length, 1)
    const info = JSON.parse(await callCreate({ action: 'room_info', roomId: room.id }))
    assert.equal(info.name, '测试协作群')
    const plan = JSON.parse(await callCreate({ action: 'update_member', roomId: room.id, targets: ['剪映师'], patch: { provider: 'test', model: 'm2', effort: 'low' } }))
    assert.match(plan.status, /30 分钟内/)
    assert.ok(plan.phrase)

    // User replies confirm phrase in next bridged turn (without agent/inbox/claimed)
    sessionLog.push({ seq: 12, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: plan.phrase }] } })
    const confirmed = JSON.parse(await callCreate({ action: 'confirm' }))
    assert.equal(confirmed.applied, true)
    assert.equal(saved.get(room.id).members[0].model, 'm2')

    // relay_room_send also works cleanly over MCP/AGY bridge
    sessionLog.push({ seq: 14, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '发过去继续跑吧' }] } })
    const sent = JSON.parse(await callSend({ roomId: room.id, text: '按新模型继续执行' }))
    assert.equal(sent.applied, true)
  })

  // 2. Result-notification turn (anti-loop guard) STILL blocks group tool execution
  sessionLog.push({ seq: 16, type: 'user/message', data: { source: { kind: 'relay-room-result', roomId: room.id, runId: 'run-1' }, content: [{ type: 'text', text: 'result' }] } })
  await assert.rejects(
    createTool.execute({ action: 'catalog' }, { agent, name: 'relay_room_create', definition: createTool, signal: new AbortController().signal }),
    /群聊结果通知轮次禁止自动操作群聊/,
  )
})

test('generatedImage previews workspace images in markdown tables (absolute, file://, relative) while blocking outside and sensitive paths', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-ws-img-'))
  let store = null, api = null
  t.after(() => {
    api?.dispose()
    store?.dispose()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const wsDir = path.join(root, '病名为你')
  const imgDir = path.join(wsDir, 'tasks', '2026-12-29_修复对照')
  const secretDir = path.join(wsDir, '.dsh')
  const outsideFile = path.join(root, 'outside.png')
  fs.mkdirSync(imgDir, { recursive: true })
  fs.mkdirSync(secretDir, { recursive: true })
  // Valid 1x1 PNG bytes
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const beforePath = path.join(imgDir, '修复前.png')
  const afterPath = path.join(imgDir, '修复后 C版.png')
  fs.writeFileSync(beforePath, png)
  fs.writeFileSync(afterPath, png)
  fs.writeFileSync(path.join(secretDir, 'secret.png'), png)
  fs.writeFileSync(outsideFile, png)

  const privDir = path.join(root, 'priv')
  fs.mkdirSync(privDir, { recursive: true })
  store = createStore({
    workspaceRegistry: {
      get: id => id === 'ws' ? { id: 'ws', path: wsDir } : null,
      list: () => [{ id: 'ws', title: '病名为你', path: wsDir }],
    },
  }, privDir)
  store.enable('ws', true)

  const fileUri = 'file:///' + beforePath.replace(/\\/g, '/').split('/').map((s, i) => i === 0 && /^[a-z]:$/i.test(s) ? s : encodeURIComponent(s)).join('/')
  const replyText = [
    '| 修复前 | 修复后·C版 | 相对路径 |',
    '|---|---|---|',
    `| ![修复前](${fileUri}) | ![修复后](<${afterPath}>) | ![相对](tasks/2026-12-29_修复对照/修复前.png) |`,
  ].join('\n')

  api = createEngine(store, {
    async run() { return { text: replyText, turn: 1 } },
    dispose() {},
  })
  const room = await api.rpc({ action: 'create', workspaceId: 'ws', opId: 'c-img', name: '图片对照测试', members: [{ name: '剪映师', provider: 'p', model: 'm' }] })
  await api.rpc({ action: 'send', workspaceId: 'ws', roomId: room.id, rev: room.rev, opId: 's-img', text: '@剪映师 输出修复对照图' })
  for (let i = 0; i < 40; i++) {
    const cur = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: room.id })
    if (cur.run?.status === 'done') break
    await new Promise(r => setTimeout(r, 15))
  }
  const cur = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: room.id })
  const memberMsg = cur.messages.find(m => m.author !== 'user' && m.turn != null)
  assert.ok(memberMsg)

  const off1 = memberMsg.text.indexOf('![修复前]')
  const off2 = memberMsg.text.indexOf('![修复后]')
  const off3 = memberMsg.text.indexOf('![相对]')
  for (const offset of [off1, off2, off3]) {
    const res = await api.rpc({ action: 'generatedImage', workspaceId: 'ws', roomId: room.id, seq: memberMsg.seq, offset })
    assert.equal(res.mediaType, 'image/png')
    assert.equal(res.base64, png.toString('base64'))
  }

  // Outside workspace and sensitive directories stay strictly blocked
  assert.throws(() => store.generatedImage('ws', `![out](${outsideFile})`, 0), /仅预览当前工作区或生图目录/)
  assert.throws(() => store.generatedImage('ws', '![sec](.dsh/secret.png)', 0), /仅预览当前工作区或生图目录/)
  assert.throws(() => store.generatedImage('ws', '![esc](../outside.png)', 0), /仅预览当前工作区或生图目录/)
})

test('native delivery accepts DSH V4 plugin:* context and own subagent messages while blocking unknown sources and inbox hijacks', async () => {
  const roomId = '11111111-1111-4111-8111-111111111119', memberId = '22222222-2222-4222-8222-222222222229'
  const sessionId = `relay-dm-${roomId}-${memberId}-1-main`, parentSession = `relay-room-nav-${roomId}`, cwd = 'work'
  const header = { cwd, agentPreset: 'standard' }
  const childId = 'subagent-child-live', settledChildId = 'subagent-child-settled', grandchildId = 'subagent-grandchild', externalId = 'subagent-external'
  const childHeader = { ...header, origin: 'subagent', parentSession: sessionId, delegationDepth: 1 }
  const settledHeader = { ...header, origin: 'subagent', parentSession: sessionId, delegationDepth: 1 }
  const grandchildHeader = { ...header, origin: 'subagent', parentSession: childId, delegationDepth: 2 }
  const externalHeader = { ...header, origin: 'subagent', parentSession: 'other-session', delegationDepth: 1 }
  const liveChild = { id: childId, session: { id: childId, header: childHeader } }
  const session = { id: sessionId, header, readEvents: async () => [] }
  const events = new Map(), tools = []
  const route = { provider: 'openai-codex', model: 'gpt-6-luna', reasoningEffort: 'xhigh' }
  let scenario = 'wincu-anchor', turns = 0, guard
  const agent = {
    id: sessionId, session, status: 'idle', inbox: { nextTurn: [], nextStep: [] },
    model: { current: () => ({ ...route }) },
    ctx: {
      effect: fn => fn(),
      on(k, f) { events.set(k, f); return () => events.delete(k) },
      tools: { register(t) { tools.push(t); return () => tools.pop() }, restrict: () => () => {}, guard: fn => {guard=fn;return ()=>{}}, getAll: () => tools },
    },
    followup(msg) { this.msg = msg },
    async whenIdle() {
      this.status = 'running'
      const turn = ++turns
      const preStep = events.get('agent/pre-step')
      const emit = events.get('session/event')
      const inboxInserted = events.get('agent/inbox/inserted')
      const workingAnchor = { id: 'wcu-anchor-' + turn, role: 'user', source: { kind: 'plugin:windows-computer-use', form: 'working-anchor' }, content: [{ type: 'text', text: '[Working Anchor] app=Jianying' }] }
      const recallMsg = { id: 'wcu-recall-' + turn, role: 'user', source: { kind: 'plugin:windows-computer-use', form: 'recall' }, content: [{ type: 'text', text: 'recalled workflow' }] }
      const puaMsg = { id: 'pua-nudge-' + turn, role: 'user', source: { kind: 'plugin:@michengai/dsh-pua/runtime' }, content: [{ type: 'text', text: 'nudge' }] }

      if (scenario === 'wincu-anchor') {
        // Step 1: inner pre-step plugin appends recall + pua; outer pre-step plugin writes working-anchor to session log
        const dec1 = await preStep({ messages: [this.msg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg, recallMsg, puaMsg] }))
        assert.equal(dec1.kind, 'enter')
        emit(session, { type: 'user/message', data: this.msg, seq: 1 })
        emit(session, { type: 'user/message', data: recallMsg, seq: 2 })
        emit(session, { type: 'user/message', data: puaMsg, seq: 3 })
        emit(session, { type: 'tool/call', data: { turn, callId: 'c1', name: 'mcp__wincu__windows_computer_use_launch_app', arguments: '{}' }, seq: 4 })
        // Step 2: outer pre-step plugin appends working-anchor after our pre-step runs
        const dec2 = await preStep({ messages: [], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [] }))
        assert.equal(dec2.kind, 'enter')
        emit(session, { type: 'user/message', data: workingAnchor, seq: 5 })
        emit(session, { type: 'assistant/message', data: { turn, message: { source: route, content: [{ type: 'text', text: '已完成电脑操作并复核' }] } }, seq: 6 })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 7 })
      } else if (scenario === 'plugin-inbox-hijack') {
        inboxInserted({ message: workingAnchor })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 1 })
      } else if (scenario === 'automation-reject') {
        const autoMsg = { id: 'auto-1', role: 'user', source: { kind: 'automation' }, content: [{ type: 'text', text: 'scheduled' }] }
        await preStep({ messages: [this.msg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg] }))
        emit(session, { type: 'user/message', data: this.msg, seq: 1 })
        emit(session, { type: 'user/message', data: autoMsg, seq: 2 })
        emit(session, { type: 'assistant/message', data: { turn, message: { source: route, content: [{ type: 'text', text: 'should reject' }] } }, seq: 3 })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 4 })
      } else if (['child-continuation','independent-continuation','old-child-continuation'].includes(scenario)) {
        const start = await preStep({messages:[this.msg],turn,modelSelection:route},async()=>({kind:'enter',messages:[this.msg]}))
        assert.equal(start.kind,'enter')
        const log=(type,data)=>emit(session,{type,data})
        log('user/message',this.msg)
        const complete=(turn,text)=>{
          log('assistant/message',{turn,message:{source:route,content:[{type:'text',text}]}})
          log('turn/end',{turn,reason:{kind:'completed'}})
        }
        const sources=scenario==='child-continuation' ? ['released-1','released-2'].map(senderSessionId=>{
          events.get('subagent/start')({id:senderSessionId,parentSessionId:sessionId})
          return {kind:'subagent-settled',form:'notice',senderSessionId}
        }) : scenario==='old-child-continuation'?[{kind:'agent-message',form:'relay',senderSessionId:childId}]:[{kind:'schedule'},{kind:'user-question-reply',outcome:'answered',callId:'other'}]
        complete(turn,'群回复')
        const messages=sources.map((source,i)=>({id:'continuation-'+i,source}))
        for(const message of messages)inboxInserted({message})
        const next=await preStep({messages,turn:++turns,modelSelection:route},async()=>({kind:'enter',messages}))
        assert.equal(next.kind,'enter');for(const message of messages)log('user/message',message)
        assert.equal(guard({agent,name:'read'}),undefined)
        assert.equal(tools.some(t=>t.name==='relay'),scenario==='child-continuation')
        const stream=frame=>events.get('agent/assistant-stream')({agent,frame})
        stream({type:'start',turn:turns,attemptId:'next'})
        stream({type:'chunk',attemptId:'next',chunk:{type:'text-delta',text:'追加答案'}})
        complete(turns,'追加答案')
      } else if (scenario === 'own-subagent-message' || scenario === 'own-grandchild-message') {
        const senderId = scenario === 'own-subagent-message' ? childId : grandchildId
        const dec1 = await preStep({ messages: [this.msg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg] }))
        assert.equal(dec1.kind, 'enter')
        emit(session, { type: 'user/message', data: this.msg, seq: 1 })
        events.get('subagent/start')({id:childId,parentSessionId:sessionId})
        if(senderId===grandchildId)events.get('subagent/start')({id:grandchildId,parentSessionId:childId})
        const childMsg = { id: 'child-msg-' + senderId, role: 'user', source: { kind: 'agent-message', form: 'relay', senderSessionId: senderId }, content: [{ type: 'text', text: '子智能体回报：资料已核对' }] }
        inboxInserted({ message: childMsg })
        const dec2 = await preStep({ messages: [childMsg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [childMsg] }))
        assert.equal(dec2.kind, 'enter')
        emit(session, { type: 'user/message', data: childMsg, seq: 2 })
        emit(session, { type: 'assistant/message', data: { turn, message: { source: route, content: [{ type: 'text', text: '已收到子智能体回报并完成' }] } }, seq: 3 })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 4 })
      } else if (scenario === 'own-subagent-settled') {
        const notice = { id: 'child-settled-1', role: 'user', source: { kind: 'subagent-settled', form: 'notice', senderSessionId: settledChildId, summary: 'done', stopReason: 'end_turn' }, content: [{ type: 'text', text: '子智能体已完成' }] }
        inboxInserted({ message: notice })
        const dec = await preStep({ messages: [this.msg, notice], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg, notice] }))
        assert.equal(dec.kind, 'enter')
        emit(session, { type: 'user/message', data: this.msg, seq: 1 })
        emit(session, { type: 'user/message', data: notice, seq: 2 })
        emit(session, { type: 'assistant/message', data: { turn, message: { source: route, content: [{ type: 'text', text: '已收到子智能体完成通知' }] } }, seq: 3 })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 4 })
      } else if (scenario === 'external-agent-message') {
        const externalMsg = { id: 'external-msg-1', role: 'user', source: { kind: 'agent-message', form: 'relay', senderSessionId: externalId }, content: [{ type: 'text', text: '来自其他会话的消息' }] }
        inboxInserted({ message: externalMsg })
        const dec = await preStep({ messages: [this.msg, externalMsg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg, externalMsg] }))
        assert.equal(dec.kind, 'reject')
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 1 })
      } else if (scenario === 'external-agent-message-log') {
        const externalMsg = { id: 'external-msg-2', role: 'user', source: { kind: 'agent-message', form: 'relay', senderSessionId: externalId }, content: [{ type: 'text', text: '绕过步骤的外部消息' }] }
        const dec = await preStep({ messages: [this.msg], turn, modelSelection: route }, async () => ({ kind: 'enter', messages: [this.msg] }))
        assert.equal(dec.kind, 'enter')
        emit(session, { type: 'user/message', data: this.msg, seq: 1 })
        emit(session, { type: 'user/message', data: externalMsg, seq: 2 })
        emit(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 3 })
      }
      this.status = 'idle'
    },
  }
  const ctx = {
    on: () => () => {},
    effect: fn => fn(),
    workspaceRegistry: { archivedSessionIds: [], get: () => ({ defaultEnvironmentId: 'env', sessionIds: [parentSession, sessionId] }), environments: { mainDirectory: id => id === 'env' ? cwd : null } },
    agents: { get: id => id === sessionId ? agent : id === childId ? liveChild : undefined, list: () => [agent] },
    agentPresets: { presetForSession: () => 'standard', composedPreset: () => 'standard' },
    workingDirectory: { get: () => cwd, host: () => null },
    sessionPersistence: { stat: async id => ({ header: id === childId ? childHeader : id === settledChildId ? settledHeader : id === grandchildId ? grandchildHeader : id === externalId ? externalHeader : header }), list: async () => [], open: async () => ({ read: async () => ({ events: [] }), close() {} }) },
    modelController: { catalog: async () => ({ default: { provider: route.provider, model: route.model }, groups: [{ id: route.provider, models: [{ id: route.model, reasoning: { efforts: [{ id: route.reasoningEffort }] } }] }] }) },
    attachments: { admitPromptContent: async x => x },
  }
  const api = createNative(ctx)
  const base = { sessionId, parentSession, ownerId: `${roomId}:${memberId}`, workspaceId: 'w', cwd, prompt: '请操作桌面并复核', mode: 'project', nativeTools: () => true, signal: new AbortController().signal, onTool: () => ({}) }

  scenario = 'wincu-anchor'
  const ok = await api.run({ ...base, requestId: 'req-wcu-ok' })
  assert.equal(ok.text, '已完成电脑操作并复核')

  scenario = 'plugin-inbox-hijack'
  await assert.rejects(api.run({ ...base, requestId: 'req-wcu-inbox' }), err => {
    assert.equal(err.detail?.code, 'STATE_CONFLICT')
    assert.match(err.message, /未知外部输入（来源：plugin:windows-computer-use\/working-anchor）/)
    return true
  })

  scenario = 'automation-reject'
  await assert.rejects(api.run({ ...base, requestId: 'req-auto-rej' }), err => {
    assert.equal(err.detail?.code, 'STATE_CONFLICT')
    assert.match(err.message, /未知外部消息（来源：automation）/)
    return true
  })

  for (const [name, expected] of [
    ['own-subagent-message', '已收到子智能体回报并完成'],
    ['own-grandchild-message', '已收到子智能体回报并完成'],
    // The notice predates this delivery. Its parent is valid, but not its public scope.
    ['own-subagent-settled', ''],
  ]) {
    scenario = name
    const res = await api.run({ ...base, requestId: 'req-' + name })
    assert.equal(res.text, expected)
  }

  for (scenario of ['child-continuation','independent-continuation','old-child-continuation']) {
    const streamed=[]
    const res=await api.run({...base,requestId:scenario,onDelta:t=>streamed.push(t)})
    assert.equal(res.text,scenario==='child-continuation'?'群回复\n\n追加答案':'群回复')
    assert.equal(streamed.includes('追加答案'),scenario==='child-continuation')
  }
  scenario = 'external-agent-message'
  await assert.rejects(api.run({ ...base, requestId: 'req-external-subagent' }), err => {
    assert.equal(err.detail?.code, 'STATE_CONFLICT')
    assert.match(err.message, /未知外部输入（来源：agent-message\/relay）/)
    return true
  })

  scenario = 'external-agent-message-log'
  await assert.rejects(api.run({ ...base, requestId: 'req-external-subagent-log' }), err => {
    assert.equal(err.detail?.code, 'STATE_CONFLICT')
    assert.match(err.message, /未知外部消息（来源：agent-message\/relay）/)
    return true
  })

  await api.dispose()
})

test('get RPC supports live-only and incremental message patch deltas and falls back to full view when historyEpoch bumps', async t => {
  let saved = null
  let resolveRun = null
  let failOnce = false
  let jobs = []
  const store = {
    load: () => saved,
    save(_, r) { r.rev = (r.rev || 0) + 1; saved = r },
    cwd: () => 'workspace',
    dispose() {},
  }
  const native = {
    memberJobs: () => jobs,
    async run(opts) {
      if (failOnce) {
        failOnce = false
        const err = new Error('transient boom')
        err.detail = { kind: 'other', title: '成员发言异常', summary: 'boom', raw: 'transient boom' }
        throw err
      }
      opts.onDelta?.('思考中片段…')
      await new Promise(ok => { resolveRun = ok })
      return { text: '最终回复内容', turn: 1 }
    },
    dispose() {},
  }
  const api = createEngine(store, native, async r => 'relay-room-nav-' + r.id)
  t.after(() => api.dispose())
  const created = await api.rpc({ action: 'create', workspaceId: 'ws', opId: 'c-delta', name: '增量同步测试', members: [{ name: 'A', provider: 'p', model: 'm' }] })
  assert.equal(created.historyEpoch, 0)

  // Unchanged etag returns null
  const noop = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id, since: created.etag, knownRev: created.rev, historyEpoch: created.historyEpoch, afterSeq: created.messages.length })
  assert.equal(noop, null)

  // Start a turn so streaming live delta is active while rev stays equal
  const sent = await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: created.rev, opId: 's-1', text: '@A 第一问' })
  const sentLen = sent.messages.length
  // Wait for onDelta to fire inside run()
  for (let i = 0; i < 30 && !resolveRun; i++) await new Promise(r => setTimeout(r, 10))
  assert.ok(resolveRun)

  // Simulate background job output change without changing rev -> delta: 'live' without messages
  jobs = [{ id: 'j1', status: 'running', outputBytes: 128, progress: '50%' }]
  const liveDelta = await api.rpc({
    action: 'get', workspaceId: 'ws', roomId: created.id,
    since: sent.etag, knownRev: sent.rev, historyEpoch: sent.historyEpoch, afterSeq: sentLen,
  })
  assert.equal(liveDelta.delta, 'live')
  assert.equal(liveDelta.messages, undefined)
  assert.equal(liveDelta.live.length, 1)
  assert.equal(liveDelta.live[0].text, '思考中片段…')
  assert.equal(liveDelta.memberJobs[0].outputBytes, 128)

  // Finish the turn -> rev advances, message appended -> delta: 'patch' returns ONLY the newly appended message
  resolveRun()
  for (let i = 0; i < 40; i++) {
    const cur = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
    if (cur.run?.status === 'done') break
    await new Promise(r => setTimeout(r, 10))
  }
  const patchDelta = await api.rpc({
    action: 'get', workspaceId: 'ws', roomId: created.id,
    since: liveDelta.etag, knownRev: sent.rev, historyEpoch: sent.historyEpoch, afterSeq: sentLen,
  })
  assert.equal(patchDelta.delta, 'patch')
  assert.equal(patchDelta.messages, undefined)
  assert.equal(patchDelta.afterSeq, sentLen)
  assert.equal(patchDelta.messagesAppend.length, 1)
  assert.equal(patchDelta.messagesAppend[0].text, '最终回复内容')

  // Trigger a failure + recovery (in-place mutation of failure.resolved) -> historyEpoch bumps -> full snapshot returned
  failOnce = true
  const beforeFail = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
  await api.rpc({ action: 'send', workspaceId: 'ws', roomId: created.id, rev: beforeFail.rev, opId: 's-2', text: '@A 第二问' })
  for (let i = 0; i < 40; i++) {
    const cur = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
    if (cur.run?.status === 'paused') break
    await new Promise(r => setTimeout(r, 10))
  }
  const paused = await api.rpc({ action: 'get', workspaceId: 'ws', roomId: created.id })
  const pausedLen = paused.messages.length
  assert.equal(paused.run.status, 'paused')
  const memberId = paused.members[0].id
  await api.rpc({ action: 'recoverMember', workspaceId: 'ws', roomId: created.id, rev: paused.rev, opId: 'rec-1', runId: paused.run.id, memberId, mode: 'skip' })
  const afterRecover = await api.rpc({
    action: 'get', workspaceId: 'ws', roomId: created.id,
    since: paused.etag, knownRev: paused.rev, historyEpoch: paused.historyEpoch, afterSeq: pausedLen,
  })
  assert.equal(afterRecover.delta, undefined)
  assert.ok(afterRecover.historyEpoch > paused.historyEpoch)
  assert.ok(Array.isArray(afterRecover.messages))
})
