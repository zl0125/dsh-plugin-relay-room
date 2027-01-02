import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const source = ['shared','interactions'].map(name=>fs.readFileSync(new URL(`../client/${name}.js`,import.meta.url),'utf8')).join('\n')
const load = new Function('ctx','register','h','effect','state',source+'\nreturn {memberRequests,PendingMember,openMemberTools}')
const id=crypto.randomUUID()
const member=(name,room=id)=>{const key=crypto.randomUUID();return {name,id:key,sessionId:`relay-dm-${room}-${key}-1-main`}}

test('only concurrent public participants receive the original Session composer, never a private or stale card',()=>{
  let render
  const {memberRequests}=load({},(key,opts,fn)=>{assert.equal(key,'relay-room.member-composer');render=fn})
  const members=['A','B','private','removed','fresh','settled'].map(x=>member(x))
  members.push(member('unrelated',crypto.randomUUID()))
  members[3].removed=true;members[4].fresh=true
  const room={id,members,live:members.map(m=>({id:m.id,channel:m.name==='private'?'direct':'public'}))}
  const map=new Map(members.map(m=>[m.sessionId,{pendingInteraction:{sessionId:m.sessionId,kind:m.name==='A'?'question':'approval',review:m.name==='settled'?[]:undefined}}]))
  assert.deepEqual(memberRequests(room,map).map(m=>m.name),['A','B'])
  let calls=0
  const props={sessionId:members[0].sessionId,useSessionStatus:f=>f(map),renderFactorySlot(name,opts,local){
    calls++;assert.equal(name,'conversation.content');assert.equal(opts.variant,'embedded');assert.equal(local.slots.views(),null);return 'native'
  }}
  const api=load({},(_,__,fn)=>{render=fn},()=>null)
  assert.equal(render(props),'native');map.clear();assert.equal(render(props),null);assert.equal(calls,1)
  assert.deepEqual(api.memberRequests(room,map),[])
})

test('public ask renders options without an embedded transcript and submits only to its live carrier',async()=>{
  const m=member('A'),m2=member('B'),sent=[],states=[];let cursor=0,current
  const p=current={sessionId:m.sessionId,key:'ask1',kind:'question',questions:[
    {id:'a',header:'导出确认',question:'导出吗？',options:[{label:'导出（推荐）',description:'生成成片'}]},
    {id:'b',question:'格式',multiSelect:true,options:[{label:'MP4'},{label:'MOV'}]},
    {id:'c',question:'备注'}],subscribe(){},snapshot:()=>({channel:'waterfall'}),answer:async a=>sent.push(a)}
  const seat={useSessionStatus:fn=>fn(new Map([[m.sessionId,{pendingInteraction:current}]]))}
  const h=(type,props,...children)=>({type,props,children})
  const state=value=>{const i=cursor++;if(!(i in states))states[i]=value;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v}]}
  const React={useSyncExternalStore:(_,snapshot)=>snapshot(),useRef:v=>state({current:v})[0]}
  const render=new Function('register','h','state','effect','React',source+'\nreturn {PendingMember,MemberInteractions}')(()=>{},h,state,()=>{},React)
  const node=render.PendingMember({member:m,seat,pending:p})
  function tree(){cursor=1;return node.type(node.props)}
  function findNode(root,pred){if(!root||typeof root!=='object')return null;if(pred(root))return root;return root.children?.map(c=>findNode(c,pred)).find(Boolean)||null}
  function button(label){return findNode(tree(),n=>n.type==='button'&&JSON.stringify(n.children).includes(label)).props}
  // Step 1: shows one question per page like DSH QuestionComposer, with pager 1 / 3
  assert.equal(tree().props.className,'rrAskCard')
  assert.ok(findNode(tree(),n=>n.props?.className==='rrAskBody'))
  assert.ok(findNode(tree(),n=>n.props?.className==='rrAskFoot'))
  assert.match(JSON.stringify(tree()),/1 \/ 3/)
  assert.match(JSON.stringify(tree()),/生成成片/)
  assert.equal(button('下一步').disabled,true)
  button('导出（推荐）').onClick()
  assert.equal(button('下一步').disabled,false)
  button('下一步').onClick()
  // Step 2: multi-select question (2 / 3)
  assert.match(JSON.stringify(tree()),/2 \/ 3/)
  button('MP4').onClick();button('MOV').onClick()
  button('下一步').onClick()
  // Step 3: custom text question (3 / 3)
  assert.match(JSON.stringify(tree()),/3 \/ 3/)
  findNode(tree(),n=>n.type==='input'&&n.props?.['aria-label']==='备注').props.onChange({target:{value:'  字幕  '}})
  const submit=button('提交回答');assert.equal(submit.disabled,false)
  await Promise.all([submit.onClick(),submit.onClick()]);assert.deepEqual(sent,[{answers:[{id:'a',selected:['导出']},{id:'b',selected:['MP4','MOV']},{id:'c',selected:[],custom:'字幕'}]}])
  current=undefined;assert.equal(tree(),null)

  // MemberInteractions matches DSH minimize toggle and switches between multiple pending members via tabs
  const p2={sessionId:m2.sessionId,key:'ask2',kind:'question',questions:[{id:'x',question:'确认配色？',options:[{label:'深色'}]}],subscribe(){},snapshot:()=>({channel:'waterfall'}),answer:async()=>{}}
  const multiSeat={useSessionStatus:fn=>fn(new Map([[m.sessionId,{pendingInteraction:p}],[m2.sessionId,{pendingInteraction:p2}]]))}
  const room={id,members:[m,m2],live:[{id:m.id,channel:'public'},{id:m2.id,channel:'public'}]}
  current=p;cursor=0;states.length=0
  const host1=render.MemberInteractions({room,seat:multiSeat})
  assert.equal(host1.props.className,'rrAskHost')
  assert.equal(host1.props.style,undefined)
  assert.equal(host1.children[0].props.className,'rrAskTabs')
  assert.equal(host1.children[1].props.member.name,'A')
  // Toggle minimize -> rrAskMinimized (restores composer, collapses card to header bar)
  host1.children[1].props.toggleMinimize();cursor=0
  const hostMin=render.MemberInteractions({room,seat:multiSeat})
  assert.equal(hostMin.props.className,'rrAskHost rrAskMinimized')
  assert.equal(hostMin.children[1].props.minimized,true)
  // Switch active tab to member B
  hostMin.children[0].children[1].props.onClick();cursor=0
  const hostB=render.MemberInteractions({room,seat:multiSeat})
  assert.equal(hostB.children[1].props.member.name,'B')
})

test('member resource uses native sidebar, retains and releases exactly its Session',async()=>{
  const m=member('A');let cleanup,released=0,address,binding
  const handle={sessionId:m.sessionId,ready:Promise.resolve(),release(){released++}}
  const ctx={sessions:{retain(sid){assert.equal(sid,m.sessionId);return handle}},sidebarRight:{openResource(uri){address=uri}}}
  const api=load(ctx,()=>{},()=>null,fn=>{cleanup=fn()},()=>[null,x=>{binding=x}])
  api.PendingMember({member:m,seat:{}});await Promise.resolve();assert.equal(binding,handle)
  cleanup();assert.equal(released,1)
  await api.openMemberTools(m.sessionId);assert.equal(address,'dsh-resource://subagentchat/session/'+m.sessionId)
})

test('room reviews resolve public message to member event and keep original file indices beyond the fold',async()=>{
  const changes=fs.readFileSync(new URL('../client/changes.js',import.meta.url),'utf8')
  const sessionId=member('A').sessionId, origin={sessionId,turn:4,changeSeq:618}
  const source={workspaceId:'ws #1',roomId:id,seq:13,...origin}
  const files=Array.from({length:6},(_,i)=>({path:`第${i+1}个文件`,display:`file ${i}`}))
  const calls=[]
  const api=new Function('ctx','panel','register','rpc','fetch',changes+'\nreturn {changeAddress,changeSource,readChanges,changeRows,changeList}')(
    {effect(){}},'test',()=>{},async request=>{assert.equal(request.seq,13);return origin},async url=>{
      calls.push(url);return {ok:true,json:async()=>url.includes('summary')?{turn:4,files}:{kind:'text',path:files[5].path,hunks:[]}}
    })
  const address=api.changeAddress(source)
  assert.deepEqual(api.changeSource(address),source)
  const data=await api.readChanges(address)
  const folded=api.changeList(data.files,false)
  assert.equal(folded.rows.length,4);assert.equal(folded.foldable,true)
  assert.equal(api.changeList(folded.rows,false).foldable,false)
  assert.deepEqual(api.changeList(data.files,true).rows,files)
  await api.readChanges(address,undefined,5,data.files[5])
  assert.deepEqual(calls,[`api/changes.summary?sessionId=${sessionId}&seq=618`,`api/changes.diff?sessionId=${sessionId}&seq=618&index=5`])
  await assert.rejects(api.readChanges(address,undefined,5,files[0]),/不匹配/)
  await assert.rejects(api.readChanges(api.changeAddress({...source,sessionId:'relay-room-nav-'+id})),/不匹配/)
  assert.equal(calls.length,3)
  let saved
  const legacy=new Function('ctx','panel','register','rpc','fetch',changes+'\nreturn readChanges')(
    {effect(){}},'test',()=>{},async()=>saved||origin,async()=>({ok:false,status:404}))
  assert.deepEqual(await legacy(address),{missing:true})
  assert.deepEqual(await legacy(address,undefined,0,files[0]),{missing:true})
  saved={...origin,mode:'saved',summary:{turn:4,files:[{index:3,path:'a.js'}]},diff:{kind:'text',path:'a.js',hunks:[]}}
  assert.deepEqual(await legacy(address),saved.summary)
  assert.deepEqual(await legacy(address,undefined,0,saved.summary.files[0]),saved.diff)
  const chunk={oldStart:10,newStart:11,lines:[' 一','-二','+三','+四',' 五']}
  assert.deepEqual(api.changeRows(chunk,true).map(pair=>pair.map(cell=>cell?.n)),[[10,11],[11,12],[undefined,13],[12,14]])
  assert.equal(api.changeRows(chunk,false).length,5)
})
