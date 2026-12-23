import { randomUUID as uuid } from 'node:crypto'
import path from 'node:path'
import {recordSync,syncLimits,readable,frozen,lookupHint,speech,privateAddress,addresses} from './room.js'
import {lookup,lookupActions} from './lookup.js'
import {bounded,infer,manualPlan} from './intent.js'
import {anchorId as makeAnchorId,dmId as makeDmId,isDmId,parseDmId} from './protocol.js'
import {classifyFailure} from './native.js'
const approved=Symbol('server-approved route')
const launchAuth=Symbol('confirmed ordinary session operation')
const posted=Symbol('persisted public input')
function userRow(r,b,text,fields){
  return b[posted]?Object.assign(b[posted],fields):broadcast(r,text,fields)
}
const intentKey=b=>JSON.stringify([b.selection,b.text,b.channel??'public',b.mode,b.targets??[],b.toolPolicy,b.replyTo,b.fileIds??[],b.topicId,b.asReply,b.access,b.saveDefault])
import { check,str,number,member,resolve,route,visible,context,broadcast,settings,createRoom,addMember,uniqueMemberName,updateMember,deleteMember,ranges,fileMode,directory,rosterPrompt,collaborative,currentGoal,goalView,setGoal,roomLimit } from './room.js'

const routeStamp=r=>JSON.stringify([r.run?.id,r.run?.status,r.settings,r.members.map(m=>[m.id,m.epoch,m.generation,m.muted,m.removed,m.handle]),r.messages.findLast(x=>x.author==='user'&&(!x.delivery||x.delivery.state==='applied'))?.seq,r.archived,r.goal?.revision])
const pending = r=>['running','paused','stopping'].includes(r.run?.status)
const fixed = q=>['once','sequence','parallel'].includes(q.mode)&&!['read','write'].includes(q.access)
const multi = mode=>['discuss','refine','collab'].includes(mode)
const concurrent=q=>q.channel==='public'&&!q.legacyFiles&&['parallel','blind','once','auto','discuss'].includes(q.mode)
// Inference is independent. A turn retains its exclusive mutating-tool slot
// through verification, including when multiple calls arrive in the same step.
function toolLane(){
  let owner
  const waiters=[]
  function release(id){
    if(owner!==id)return
    owner=undefined
    while(waiters.length&&!owner)waiters.shift()()
  }
  function acquire(id,signal,turnSignal){
    if(signal?.aborted||turnSignal.aborted)return false
    if(!owner||owner===id){owner=id;return true}
    return new Promise(resolve=>{
      function finish(){
        signal?.removeEventListener('abort',finish);turnSignal.removeEventListener('abort',finish)
        const index=waiters.indexOf(finish);if(index>=0)waiters.splice(index,1)
        if(signal?.aborted||turnSignal.aborted){resolve(false);return}
        const first=!owner
        owner=id;resolve(true)
        if(first)for(const next of [...waiters])if(next.member===id)next()
      }
      finish.member=id;waiters.push(finish)
      signal?.addEventListener('abort',finish,{once:true});turnSignal.addEventListener('abort',finish,{once:true})
    })
  }
  return {acquire,release}
}
function continuation(r,b){
  const topic=r.topic
  check(topic&&topic.id===b.topicId&&topic.status==='done','主题已改变或已停止，请重新选择')
  check(!/^[@＠]/u.test((b.text||'').trimStart()),'要定向回复请选「指定回应」，继续整个主题请移除句首 @')
  const ids=topic.people.filter(p=>r.members.some(m=>m.id===p.id&&!m.removed&&!m.muted&&m.epoch===p.epoch&&m.generation===p.generation)).map(p=>p.id)
  check(ids.length>=2,'原主题可参与成员不足，请开始新交流')
  const limit=Math.min(topic.limit||Infinity,r.settings.budget||Infinity)
  const rounds=Math.min(topic.roundLimit||Infinity,r.settings.rounds||Infinity)
  check(topic.used<limit&&topic.round<rounds,'原主题额度已用完，请明确选择「新交流」重新授权')
  const levels=['chat','inspect','project']
  const implement=b.implement===true&&b.confirmed===true
  if(implement)check(roomLimit(r)==='project'&&fileMode(b.text,r)==='project','当前目标、公告或消息仍有限制，不能进入实施')
  const cap=levels[Math.min(levels.indexOf(implement?'project':topic.access),levels.indexOf(b.toolPolicy??r.settings.defaultPolicy??'project'))]
  check(cap&&!b.access,'无效的延续权限')
  return {ids,cap,carry:{topicId:topic.id,originSeq:topic.originSeq,used:topic.used,round:topic.round+1,started:topic.started,limit:Number.isFinite(limit)?limit:null,roundLimit:Number.isFinite(rounds)?rounds:0}}
}
const estimate = s=>Math.ceil(s.replace(/[^\x00-\x7F]/g,'xxx').length/3)
const message = (r,seq)=>r.messages[number(seq,1,r.messages.length)-1]
// Never let the model choose a path or add a public caption on the user's behalf.
function namedAttachments(text){
  const hint='请用户确认：把 文件名.docx、文件名.pdf 发到群里（同名请写工作区相对路径）'
  const input=String(text??'').trim()
  check(input.length<=4096&&!/[\r\n？?]|不要|别发|禁止|不许|暂不|请勿|如果|能否|是否|可以|仅供|不要公开|不发|不能|不用|不要转/.test(input),hint)
  const match=input.match(/^(?:请|麻烦)?(?:你)?(?:帮我)?(?:把|将)?\s*(.+?)\s*(?:转发|发送|发|分享|发布|上传)(?:到|至|给|进)?(?:当前|本|这个)?群(?:聊)?(?:里|中)?[。！!]?$/u)
    ||input.match(/^(?:请)?(?:发送|发|分享|发布|上传)(?:到|至)?(?:当前|本)?群(?:聊)?(?:里|中)?[：:\s]+(.+?)[。！!]?$/u)
  check(match,hint)
  const paths=match[1].split(/[、,，]|\s+和\s+|(?<=\.[a-z0-9]{1,10})和/iu).map(x=>x.trim().replace(/^(?:`(.+)`|"(.+)"|“(.+)”)$/u,'$1$2$3'))
  check(paths.length<=8&&paths.every(p=>/^[\p{L}\p{N}_()（）. /\\-]+\.[a-z0-9]{1,12}$/iu.test(p)),hint)
  return [...new Set(paths)]
}
function explicitRelayIntent(text,handle){
  const value=String(text||'').toLocaleLowerCase(),name=String(handle||'').toLocaleLowerCase()
  const denied=/(?:不要|别|禁止|不得|不许|不能|不可以|请勿|不必|无需|don't|do not|never)[^，,。；;\n]{0,24}(?:让|告诉|转告|通知|传达|转达|联系|发给|说给|tell|inform|message|send|ask|ping|relay)/iu.test(value)
  if(denied||!name||/如果|假如|假设|例如|比如|举例|是否|能否|可不可以|可以吗|你会怎么|不想|不希望|不要再发|别发了|不要发了|取消|算了|撤销|别转|不要转|不准|[`“”「」『』"]|(?:^|\n)\s*>|\b(?:if|suppose|cancel|instead|example)\b/iu.test(value))return false
  const instruction=value.replace(/\s+/gu,' ')
  if(/(?:不要|别|不许|禁止|无需|不必|不能|不可以|请勿)[^，,。；;]{0,16}(?:问问|问一下|喊|叫|说一声|发到群|公开(?!这句话))/u.test(instruction))return false
  // Handles are validated by identity(); never match B as a prefix of Bob.
  const boundary=/[a-z0-9_-]$/i.test(name)?'(?![a-z0-9_-])':''
  const target=`\\s*@?${name}${boundary}`
  const group='\\s*群聊?[里中]?的?'
  return new RegExp(`(?:^|[，,。；;])(?:请|麻烦|你|帮我|再|去|在群里|在群聊里|到群里|到群聊里|群里|群聊里| )*(?:(?:告诉|转告|通知|传达|转达给?|联系|发给|问问|问一下|叫|喊一下|\\b(?:tell|inform|message|send to|ask|ping|relay to)\\s+)(?:${group})?${target}|跟${target}说一声|让${group}${target}|让${target}\\s*(?:去|帮))`,'iu').test(instruction)
}
function shared(r,seq){const x=message(r,seq); check(x.channel==='public','仅支持公开消息');return x}
const channelOf = run=>({channel:run.channel,target:run.channel==='public'?undefined:run.participants[0],runId:run.id})
function finish(q,status,reason){q.reason=reason;q.status=status;if(status!=='paused') q.queue=[]}
function resolveFailureRow(r,entry,status,label){
  const row=entry?.seq?r.messages[entry.seq-1]:null
  if(row?.failure)row.failure.resolved={status,label,at:Date.now()}
}
function pauseReasonForFailures(r,q){
  const names=(q.failures||[]).map(f=>{
    const mm=r.members.find(x=>x.id===f.memberId)
    return `${mm?.name||'成员'}（${f.title}）`
  }).join('、')
  return `${names} 暂停发言，可切换模型、重试或跳过继续`
}
function reorder(stages,order,start=0){
  check(Array.isArray(stages)&&Array.isArray(order)&&order.length===stages.length&&new Set(order).size===order.length&&order.every((v,i)=>Number.isInteger(v)&&v>=0&&v<stages.length&&(i>=start||i===v)),'只能调整尚未开始的阶段顺序')
  return order.map(i=>stages[i])
}
function checkCycle(r,id,target){
  const seen=new Set(),stack=[target]
  while(stack.length){
    const next=stack.pop()
    check(next!==id,'检测到循环等待，请先解除已有等待或直接提交对应成果')
    if(seen.has(next))continue
    seen.add(next)
    for(const w of r.waits)if(w.status==='waiting'&&w.memberId===next)stack.push(w.target)
  }
}
function wait(r,id,target,label,repeat=false){
  check(member(r,id)!==member(r,target),'不能等待自己')
  checkCycle(r,id,target)
  label=str(label,120)
  check(!r.waits.some(w=>w.status==='waiting'&&w.memberId===id&&w.target===target&&w.label===label),'已在等待同一结果')
  const w={id:uuid(),memberId:id,target,label,repeat:!!repeat,status:'waiting',after:r.messages.length}
  r.waits.push(w);return w
}
function note(q,id,text,seq,front=false){
  q.notes.push({id,text,seq})
  if(!q.queue.includes(id)) front?q.queue.unshift(id):q.queue.push(id)
  if(!q.participants.includes(id)) q.participants.push(id)
}
function wake(r,w,x){
  if(fixed(r.run)||w.runId&&w.runId!==r.run.id||['collab','discuss','refine'].includes(r.run.mode)&&!r.run.eligible.includes(w.memberId))return
  const m=member(r,w.memberId)
  if(!visible(m,r.messages[x.seq-1])||m.muted||w.last===x.id)return
  note(r.run,m.id,`请检查 ${member(r,w.target).name} 提交的「${w.label}」：${x.text}`,x.seq)
  w.last=x.id;if(!w.repeat)w.status='triggered'
}
function collected(r,b){
  const {tokens,access}=r.collecting
  const levels=['chat','inspect','project']
  const cap=b.toolPolicy??r.settings.defaultPolicy??'project'
  check(levels.includes(cap),'无效工具范围')
  return {...b,action:'send',asReply:false,topicId:null,targets:tokens.length?tokens:['all'],mode:'auto',saveDefault:false,toolPolicy:levels[Math.min(levels.indexOf(cap),levels.indexOf(access))]}
}
function plan(r,b,attached=new Set()){
  check(!pending(r),'已有进行中或暂停的讨论，请补充消息或先停止')
  const ai=b[approved]
  const next=!ai&&b.topicId?continuation(r,b):null
  if(b.asReply)check(!next&&r.topic?.status==='done'&&b.mode==='once'&&!b.access&&speech(r,b.text).directed,'请在句首 @ 指定回应成员')
  const replyPolicy=b.asReply&&r.topic.access!=='project'?((b.toolPolicy??r.settings.defaultPolicy)==='chat'?'chat':r.topic.access):b.toolPolicy
  const mode=next&&(collaborative(b.text)||b.implement===true&&b.confirmed===true)?'collab':r.topic?.mode
  const result=ai?{ids:[...ai.ids],eligible:[...ai.ids],mode:ai.mode,access:ai.access,channel:'public',paths:[],text:str(b.text||'',64000,true)}:
    route(r,next?{...b,mode,targets:next.ids,toolPolicy:next.cap}:{...b,toolPolicy:replyPolicy})
  const {ids,channel,text}=result
  if(ai)check(!b.access&&ids.every(id=>!member(r,id).muted),'识别计划已失效')
  if(channel==='public'&&b.targets?.length&&b.action!=='send')check(!speech(r,b.text).directed,'转达内容不能重新指定成员')
  if(next)check(channel==='public'&&result.mode===mode,'不能改变延续主题的模式')
  const fileIds=[...new Set(b.fileIds||[])]
  check(text||fileIds.length||b.previewAttachment===true&&b.previewOnly,'不能发送空消息')
  check(channel==='public'||(!fileIds.length&&!b.replyTo),'私聊不能自动携带群资料或引用')
  for(const id of ids){
    const m=member(r,id)
    if(b.replyTo)check(visible(m,shared(r,b.replyTo)),`${m.name} 无权查看引用，请先授权`)
    for(const fid of fileIds){const f=r.files.find(x=>x.id===fid);check(f&&(attached.has(fid)||visible(m,shared(r,f.seq))),`${m.name} 无权查看此文件`)}
  }
  return {...result,fileIds,carry:next?.carry}
}
function begin(r,b,attached=new Set(),attribution){
  const {ids,channel,mode,access,paths,text,eligible,selected,fileIds,carry,finalId,rounds,blocked}=plan(r,{...b,previewOnly:false},attached)
  if(selected&&!attribution&&!b.asReply&&b.action==='send')r.selectedMember=selected
  if(b.saveDefault&&channel==='public'&&b.action==='send')settings(r,{defaultMode:b.mode,defaultPolicy:b[approved]?b.toolPolicy:access})
  const old=r.run?.channel==='public'?r.run:r.lastPublic
  if(old&&channel!=='public')r.lastPublic=old
  const q=r.run={id:uuid(),mode,channel,access,paths,participants:ids,eligible:[...eligible],queue:[...ids],used:0,limit:r.settings.budget||null,round:1,roundLimit:r.settings.rounds||0,spoken:[],status:'running',reason:'',started:Date.now(),notes:[],passed:[],tickets:[],tools:0,transfers:0}
  q.epochs=Object.fromEntries(r.members.map(m=>[m.id,m.epoch+':'+m.generation]))
  q.initial=[...ids]
  q.blocked=blocked
  if(b[approved]){
    const ai=b[approved]
    q.router={model:ai.model,usage:ai.usage}
    if(ai.continueId){
      check(old?.id===ai.continueId,'原讨论已变化')
      q.originSeq=old.originSeq||old.seq;q.topicId=old.topicId||old.id
      q.used=old.used;q.started=old.started
      q.limit=Math.min(q.limit||Infinity,old.limit||Infinity);if(!Number.isFinite(q.limit))q.limit=null
      q.roundLimit=Math.min(q.roundLimit||Infinity,old.roundLimit||Infinity);if(!Number.isFinite(q.roundLimit))q.roundLimit=0
      q.round=old.round+(old.status==='done'?1:0)
      check((!q.limit||q.used<q.limit)&&(!q.roundLimit||q.round<=q.roundLimit),'原主题额度已用完，请选择新交流')
      if(ai.first)q.queue=[...ai.first]
    }
    if(ai.rounds)q.roundLimit=Math.min(q.roundLimit||Infinity,q.round+ai.rounds-1)
    if(ai.stages){q.stages=ai.stages;q.stage=0;q.queue=[...ai.stages[0].ids]}
  }
  if(finalId)q.finalId=finalId
  if(channel==='public'&&currentGoal(r))q.goalRevision=r.goal.revision
  q.legacyFiles=['read','write'].includes(access)
  q.nativeTools=access==='project'||((channel!=='public'||!!attribution&&roomLimit(r)==='project')&&fileMode(r.settings.notice+'\n'+text)==='project')
  if(carry&&b.implement===true&&b.confirmed===true)q.implementation=true
  q.seq=userRow(r,b,text||'请分析附件',{...channelOf(q),author:attribution?.author||'user',name:attribution?.name||'你',...(attribution?.mention?{mention:attribution.mention}:{}),...(attribution?.relayOpId?{relayOpId:attribution.relayOpId}:{}),replyTo:b.replyTo,fileIds}).seq
  if(channel==='public'&&b.action==='send'&&!attribution){
    if(multi(mode)){
      Object.assign(q,carry||{topicId:q.topicId||q.id,originSeq:q.originSeq||q.seq})
      r.messages[q.seq-1].topicId=q.topicId
      r.topic={id:q.topicId,runId:q.id,originSeq:q.originSeq,mode,status:'running',people:ids.map(id=>{const {epoch,generation}=member(r,id);return {id,epoch,generation}})}
    }else if(b.asReply){q.originSeq=r.topic.originSeq;r.messages[q.seq-1].topicId=r.topic.id}
    else r.topic=null
  }
  if(rounds)q.roundLimit=Math.min(q.roundLimit||Infinity,q.round+rounds-1)
  return q
}
function scopedActions(r,q,m,data,store,trace,requests,onFile){
  const ws=r.workspaceId, seen=new Map()
  return (action,args={},files,signal,validate)=>{
    check(++q.tools<=200,'本批次工具调用已达上限')
    const pub=q.channel==='public'
    if(action==='members')return directory(r)
    const can=readable(r,m,pub?q:null)
    if(action==='goal')return goalView(r,m,can)
    if(Object.hasOwn(lookupActions,action)){
      check(pub||r.settings.privateLookup!==false&&['direct','private'].includes(q.channel),'私聊查阅已关闭')
      return lookup(r,m,can,store,action,args,pub?data:undefined)
    }
    if(action==='tell_member'){
      check(!pub&&['private','direct'].includes(q.channel),'tell_member 仅能在成员私聊中使用')
      check(r.settings.auto!=='manual','群组设置为仅限人类召集，不能从私聊自动邀请')
      check(!requests.some(x=>x.action==='tell_member'),'每次私聊最多转达一条群内消息')
      const t=resolve(r,args.target);check(t!==m&&!t.muted,'目标成员不存在、已暂停或不能给自己发起群内请求')
      check(m.canInvite&&t.allowInvites,'成员邀请权限未开启')
      check(explicitRelayIntent(r.messages[q.seq-1]?.text,t.handle),'只有本轮用户明确要求转达给该成员时才能发送群内消息')
      const text=str(args.text,3000)
      check(speech(r,text).kind==='talk'&&!speech(r,text).directed,'请只提供公开正文，接收对象由 target 指定')
      requests.push({action:'tell_member',to:t.id,epoch:t.epoch,text})
      return {status:'已登记群内转达；目标成员尚未运行，也不代表已收到或完成。'}
    }
    check(pub,'私聊不开放群聊控制工具')
    if(action.startsWith('goal_')){
      const g=currentGoal(r,m)
      check(g&&g.revision===q.goalRevision,'当前没有可用的共享目标')
      if(action==='goal_history')return (r.goalHistory||[]).filter(x=>data.can(r.messages[x.seq-1])&&x.revision>=(m.goalFrom||0)&&(!args.revision||x.revision===args.revision)).slice(-5).map(x=>goalView(r,m,data.can,x))
      if(action==='goal_progress')return g.reports.filter(x=>can(r.messages[x.seq-1])&&(!x.sourceSeq||can(r.messages[x.sourceSeq-1]))&&(!args.before||x.seq<args.before)).slice(-12)
      if(action==='goal_reference')return goalView(r,m,data.can).refs.map(seq=>({seq,text:r.messages[seq-1].text.slice(0,480)}))
      check(['goal_report','goal_check','goal_ready','goal_blocked','goal_propose'].includes(action)&&requests.length<12&&!requests.some(x=>x.action===action),'不支持或已登记的目标动作')
      check(g.status==='active'&&!frozen(q)&&q.mode!=='sequence','目标已暂停或本轮仅独立回答')
      check(q.goalRun||g.strategy!=='context'||['goal_propose','goal_check','goal_report'].includes(action),'背景目标不能自动暂停或结束讨论')
      requests.push({action,text:str(args.text,2000),revision:g.revision})
      return {status:'本轮正常结束后公开记录；不会替用户修改或完成目标'}
    }
    if(['list','read','write','move','delete'].includes(action)&&['project','inspect'].includes(q.access)){
      check(typeof files==='function','DSH 文件服务不可用')
      if(!['list','read'].includes(action))check(q.access==='project','本轮只读')
      return files(action,args,signal,validate).then(result=>{
        if(action==='write'||action==='move')onFile(args.destination&&action==='move'?args.destination:args.path)
        trace(`${action} ${args.path||'.'}${result.sha256?' · '+result.sha256:''}`)
        return result
      })
    }
    if(action==='read'||action==='write'){
      check(q.paths.includes(args.path)&&q.access!=='chat','路径未获本次授权')
      if(action==='read'){
        const f=store.readProject(ws,args.path);seen.set(args.path,f.sha256);trace('读取 '+args.path+' · '+f.sha256)
        return {...f,text:f.text.slice(0,64000),truncated:f.text.length>64000}
      }
      check(q.access==='write'&&typeof args.text==='string','禁止写入')
      check(args.expectedSha256===''||seen.has(args.path)&&seen.get(args.path)===args.expectedSha256,'请先读取文件并核对版本')
      trace('准备写入 '+args.path+' · '+(args.expectedSha256||'新建'))
      const result=store.writeProject(ws,args.path,args.text,args.expectedSha256)
      trace('写入 '+args.path+' · '+result.sha256);seen.delete(args.path);return result
    }
    check(q.mode!=='blind' && requests.length<12,'当前模式不支持此请求或请求已达上限')
    if(action==='invite'||action==='delegate'||action==='wait'){
      check(!fixed(q),'本次仅回答一轮，不能邀请、委派或登记等待')
      check(r.settings.auto!=='manual'&&!['read','write'].includes(q.access),'不允许自动邀请')
      const t=resolve(r,args.target);check(t!==m&&!t.muted,'无法召集该成员')
      check(!q.blocked?.includes(t.id),'该成员本轮不参与')
      if(action==='wait')checkCycle(r,m.id,t.id)
      if(['collab','refine','discuss'].includes(q.mode))check(q.eligible.includes(t.id),'不在本次参与名单内')
      check(action==='wait'?m.canDirect:action==='delegate'?m.canDirect&&t.allowInvites:m.canInvite&&t.allowInvites,'成员邀请或委派权限未开启')
      check(visible(t,r.messages[q.seq-1]),'对方无权访问原始问题')
      requests.push({action:action==='delegate'?'invite':action,to:t.id,epoch:t.epoch,question:str(action==='wait'?args.label:action==='delegate'?args.task:args.question,action==='wait'?120:3000),back:action==='delegate'||!!args.returnToMe,delegated:action==='delegate'})
    }else if(action==='revision'){
      check(!args.base||r.revisions.some(v=>v.id===args.base&&can(r.messages[v.seq-1])),'基线版本不可见')
      requests.push({action,title:str(args.title,160),text:str(args.text,64000),base:args.base||null})
    }else if(action==='review'||action==='outcome'&&args.id!=null){
      const i=r.invites.find(x=>x.id===args.id&&x.runId===q.id&&x.status==='accepted'&&x.delegated)
      check(i&&data.can(r.messages[i.seq-1])&&!requests.some(x=>x.workId===i.id),'交接不存在或已处理')
      const text=str(args.text,action==='review'?2400:12000)
      if(action==='outcome'){
        check(i.to===m.id&&i.epoch===m.epoch&&i.work==='assigned','不是你的待提交委派')
        requests.push({action,workId:i.id,label:str(args.label??i.question.slice(0,100),120),text})
      }else{
        check(i.from===m.id&&['submitted','unconfirmed'].includes(i.work)&&data.can(r.messages[i.resultSeq-1]),'不是你的待复查成果')
        check(['pass','rework','blocked'].includes(args.verdict),'不支持的复查结果')
        check(!i.stale||args.verdict!=='pass','该反馈对应文件已变化，请重新提交或返工')
        if(args.verdict==='rework'){
          const target=resolve(r,args.target??i.to)
          check(target!==m&&!target.muted&&q.eligible.includes(target.id)&&m.canDirect&&target.allowInvites&&r.settings.auto!=='manual','不能自动委派给该成员')
          check(visible(target,r.messages[i.seq-1])&&visible(target,r.messages[i.resultSeq-1]),'返工资料不可见')
          requests.push({action:'invite',delegated:true,back:true,to:target.id,epoch:target.epoch,question:`复查 #${i.resultSeq}，请返工：${text}`,parentId:i.id})
        }
        requests.push({action,workId:i.id,verdict:args.verdict,text})
      }
    }else if(action==='outcome') requests.push({action,label:str(args.label,120),text:str(args.text,12000)})
    else throw Error('未开放此工具')
    return {status:'已登记，当前发言结束后复核，尚未执行'}
  }
}
function accept(r,i){
  const q=r.run,t=member(r,i.to)
  check(i.runId===q.id && i.epoch===t.epoch && !t.muted && visible(t,r.messages[i.seq-1]) && (!q.limit||q.used<q.limit),'邀请已失效或额度不足')
  const from=member(r,i.from)
  check(t.allowInvites&&(i.action==='wait'?from.canDirect:i.delegated?from.canDirect:from.canInvite),'邀请或委派权限已关闭')
  if(i.action==='wait'){
    const w=wait(r,i.from,i.to,i.question)
    if(q.mode==='collab'){
      w.runId=q.id
      const done=r.outcomes.findLast(x=>x.seq>q.seq&&x.author===t.id&&x.epoch===t.epoch&&x.label===w.label&&visible(from,r.messages[x.seq-1]))
      if(done)wake(r,w,done)
      else note(q,t.id,`请用 relay outcome 提交「${w.label}」`,i.seq)
    }
  }
  else {
    note(q,t.id,`${from.name} ${i.delegated?'委派':'提问'}：${i.question}`,i.seq,++q.transfers%3!==0)
    if(i.delegated)i.work='assigned'
    else if(i.back)q.tickets.push({target:t.id,from:i.from})
  }
  i.status='accepted'
}
function returnWork(r,i,msg,submitted){
  const from=r.members.find(x=>x.id===i.from&&!x.removed&&!x.muted)
  i.resultSeq=msg.seq;i.work=submitted?'submitted':'unconfirmed'
  i.files=r.messages[(msg.sourceSeq||msg.seq)-1].versions||[]
  if(!from||!visible(from,msg)||r.settings.auto==='manual')return
  const state=submitted?'已提交，待复查':'本次运行结束，未明确提交，不代表完成'
  note(r.run,from.id,`委派 #${i.seq} ${state}。请核对 #${msg.seq} 和实际成果：${msg.text.slice(0,1200)}。可核对文件：${i.files.map(f=>f.path).join('、')||'无自动版本记录'}`,msg.seq,true)
}
function publish(r,m,requests,msg){
  const q=r.run
  const assigned=r.invites.filter(i=>i.runId===q.id&&i.to===m.id&&i.epoch===m.epoch&&i.work==='assigned')
  for(const ticket of q.tickets.filter(t=>t.target===m.id)){
    const a=r.members.find(x=>x.id===ticket.from&&!x.removed&&!x.muted)
    if(a)note(q,a.id,`请回应 #${msg.seq} 的答复`,msg.seq)
  }
  q.tickets=q.tickets.filter(t=>t.target!==m.id)
  for(const req of requests){
    if(req.action.startsWith('goal_')){
      const g=currentGoal(r,m)
      if(!g||g.revision!==req.revision||g.status!=='active')continue
      const label={goal_report:'进展',goal_check:'核对',goal_ready:'提议完成',goal_blocked:'遇阻',goal_propose:'修订建议'}[req.action]
      const row=broadcast(r,`目标 V${g.revision} · ${label}：${req.text}`,{author:m.id,name:m.name,sourceSeq:msg.seq,runId:q.id,topicId:q.topicId})
      const repeated=g.reports.some(x=>x.runId===q.id&&x.author===m.id&&x.type===req.action&&x.text===req.text)
      g.reports.push({seq:row.seq,sourceSeq:msg.seq,author:m.id,type:req.action,text:req.text,runId:q.id,repeated})
      if(req.action==='goal_report'&&!repeated)q.readyBy=[]
      if(req.action==='goal_blocked'){
        g.status='blocked';finish(q,'paused','目标遇阻，请补充意见后继续或停止')
      }else if(req.action==='goal_ready'&&q.goalRun){
        q.readyBy=[...new Set([...(q.readyBy||[]),m.id])]
      }
      continue
    }
    if(req.action==='review'){
      const i=r.invites.find(x=>x.id===req.workId)
      if(!i||i.work==='cancelled')continue
      const label={pass:'成员认可',rework:'要求返工',blocked:'等待人类决定'}[req.verdict]
      const row=broadcast(r,`复查 #${i.resultSeq} · ${label}：${req.text}`,{author:m.id,name:m.name,runId:q.id,topicId:q.topicId})
      i.work=req.verdict;i.reviewSeq=row.seq
      if(req.verdict==='blocked')finish(q,'paused','等待人类决定，请补充意见后继续')
      continue
    }
    if(req.action==='revision'){
      const row=broadcast(r,`候选版本：${req.title}\n${req.text}`,{author:m.id,name:m.name,runId:q.id,topicId:q.topicId})
      r.revisions.push({...req,id:uuid(),author:m.id,seq:row.seq});continue
    }
    if(req.action==='outcome'){
      const item=req.workId&&assigned.find(i=>i.id===req.workId)
      if(req.workId&&!item)continue
      const seq=broadcast(r,`提交「${req.label}」：${req.text}`,{author:m.id,name:m.name,runId:q.id,topicId:q.topicId,sourceSeq:msg.seq}).seq
      if(item)returnWork(r,item,r.messages[seq-1],true)
      const x={...req,id:uuid(),author:m.id,seq,epoch:m.epoch};r.outcomes.push(x)
      for(const w of r.waits) if(w.status==='waiting'&&w.target===m.id&&w.label===x.label&&seq>w.after)wake(r,w,x)
      continue
    }
    if(r.settings.auto==='manual'||!r.members.some(t=>t.id===req.to&&!t.removed&&!t.muted&&t.epoch===req.epoch))continue
    if(req.parentId&&!r.invites.some(i=>i.id===req.parentId&&i.work!=='cancelled'))continue
    const i={...req,id:uuid(),runId:q.id,goalRevision:q.goalRevision,seq:msg.seq,from:m.id,status:'pending'}
    r.invites.push(i)
    if(r.settings.auto==='auto' && ['auto','discuss','refine','collab'].includes(q.mode) && (q.eligible||q.participants).includes(i.to) && (i.action==='invite'||q.mode==='collab')){
      try{accept(r,i)}catch(err){i.status='cancelled';i.reason=err.message}
    }
  }
  // One unambiguous turn can notify a requester, never certify completion.
  if(assigned.length===1&&!requests.some(x=>x.workId||x.action==='wait'||x.action==='invite')&&
    (msg.tools?.length||requests.some(x=>x.action==='outcome')||/(?:已完成|已修改|已修复|修改完成|请.{0,12}复查|无法完成|执行失败)/u.test(msg.text)))returnWork(r,assigned[0],msg,false)
}

// Only the original human message supplies the public topic and member list.
// A tool call cannot substitute its own prompt, workspace or model routes.
function launchRequest(raw,catalog){
  const input=str(raw,64000)
  const usage='请直接说「建群，拉 GPT 6.3、Gemini 进群讨论：具体主题」，模型可写 提供方/模型ID 或 昵称=模型ID。'
  const create='(?:建立|创建|新建|建|开启|开|组建|组)\\s*(?:一个|个|一下)?\\s*(?:AI\\s*)?群(?:聊)?'
  const start=input.match(new RegExp(`^(?:请|麻烦|帮我|给我|你|现在|直接|在当前工作区|\\s)*${create}`,'iu'))
  check(start&&!/算了|取消建群|不要建群|别建群|不要发起|先别发|不要发送|不要公开|别公开|不建了|先别建|仅举例|只是举例|先不讨论|先不要讨论|不要讨论|可以吗[？?]?$/u.test(input),usage)
  let body=input.slice(start[0].length).trim().replace(/^[，,：:。\s]*/u,'')
  // A title such as “Relay Room 优化讨论” can contain the topic delimiter itself.
  const title=body.match(/^(?:群名(?:叫|为)?|名为|叫)[：:\s]*([^，,。\n]{1,80})[，,。\n]\s*/u)
  const name=title?.[1].trim()
  if(title)body=body.slice(title[0].length)
  const parts=body.match(/^([\s\S]+?)(?:讨论主题|讨论话题|讨论|聊聊|研讨|主题)[：:，,\s]*(?:一下)?[：:\s]*([\s\S]+)$/u)
  check(parts,usage)
  let roster=parts[1].trim()
  roster=roster.replace(/^(?:请|把|拉上|拉|邀请|加入|添加|成员(?:是|为)?|让|[：:\s])+/u,'').replace(/(?:拉进群聊?|进群聊?|进去|加入群聊?|参与|参加|让他们|他们|开始|一起|共同|进行|来|[，,。\s])+$/u,'')
  const topic=parts[2].trim()
  check(topic.replace(/[.。…？?！!\s]/gu,'')&&roster&&!/[`“”「」？?]/u.test(roster)&&speech({members:[]},topic).kind==='talk',usage)
  const labels=roster.replace(/([a-z])\s+(?=\d)/giu,'$1').split(/[、，,\s和与跟及]+/u).filter(Boolean)
  if(/^(?:这[个件]?|那[个件]?|此|刚才|上面|之前|前面|上述|前文|以上)(?:我们)?(?:聊过|讨论过|提到|说过|说)?的?(?:这[个件])?(?:问题|方案|内容|事情|事|话题|需求|设计)?[。！？?!]*$/u.test(topic))
    return {needsTopic:true,labels,status:'尚未建群。请调用 catalog 核对模型，再用 create 提交拟公开的前文摘要供本人确认；不清楚所指时询问本人。不要访问网页接口。'}
  const norm=s=>s.toLowerCase().replace(/[-_.\s]/gu,'')
  const seen=new Map(),missing=[],members=[]
  for(const label of labels){
    const [alias,request]=label.includes('=')?label.split('='):['',label]
    check(request&&!label.endsWith('=')&&label.split('=').length<=2,usage)
    const key=norm(request.replace(/^[@＠]/u,''))
    check(key,usage)
    const exact=catalog.filter(x=>norm(x.model)===key||norm(x.provider+'/'+x.model)===key)
    const hits=exact.length?exact:catalog.filter(x=>norm(x.model).startsWith(key))
    if(hits.length!==1){missing.push({member:label,reason:hits.length?'匹配多个模型':'没有找到模型',candidates:(hits.length?hits:catalog).slice(0,12).map(x=>x.provider+'/'+x.model)});continue}
    const {provider,model}=hits[0]
    const nick=alias||request.split('/').at(-1).replace(/[^\p{L}\p{N}_-]/gu,'').slice(0,32)
    const prior=seen.get(nick.toLowerCase())
    if(prior){check(prior.provider===provider&&prior.model===model,'不同模型的昵称重复，请用 昵称=提供方/模型ID 区分');continue}
    seen.set(nick.toLowerCase(),hits[0]);members.push({name:nick,provider,model})
  }
  if(missing.length)return {missing}
  check(members.length,usage)
  return {members,name:name||topic.replace(/\s+/gu,' ').slice(0,32),topic}
}
export function createEngine(store,native,ensure){
  const rooms=new Map(),writers=new Set(), jobs=new Set()
  const presetList=()=>native.presets?.()??[]
  async function checkPresets(items){
    const chosen=items.filter(m=>m?.agentPreset)
    if(!chosen.length)return
    const available=await presetList()
    for(const m of chosen)check(available.some(p=>p.id===m.agentPreset),'成员会话模式不可用，请刷新预设列表')
  }
  let closed=false
  const releasedSet=new Set(store.releasedSessions?.()||[])
  const isReleased=id=>releasedSet.has(id)
  function addReleased(ids){
    const valid=(ids||[]).filter(isDmId)
    if(!valid.length)return [...releasedSet]
    const saved=store.releasedSessions?.(valid)
    for(const id of saved||valid)releasedSet.add(id)
    return [...releasedSet]
  }
  native.setReleasedChecker?.(isReleased)
  function version(ws,file){
    try{return store.readProject(ws,file).sha256}catch{return null}
  }
  function checkVersions(r,q){
    if(q.channel!=='public'||!multi(q.mode)||q.access==='chat')return
    for(const i of r.invites){
      if(i.stale||!i.files?.length||!['pass','submitted','unconfirmed'].includes(i.work))continue
      if(i.runId!==q.id&&(!q.goalRun||i.goalRevision!==q.goalRevision)&&(!q.topicId||r.messages[i.resultSeq-1]?.topicId!==q.topicId))continue
      if(i.files.some(f=>version(r.workspaceId,f.path)!==f.sha256)){
        i.stale=true
        broadcast(r,`反馈 #${i.resultSeq} 对应文件已变化或无法核对，原结论不代表当前版本，请重新检查。`,{runId:q.id,topicId:q.topicId})
      }
    }
  }
  function slot(r){
    for(const m of r.members){
      m.canInvite ??= true;m.allowInvites ??= true;m.canDirect ??= true
      const base=makeDmId(r.id,m.id,m.generation,'side')
      if(m.sessionId===base||m.sessionId===base+'2'||m.sessionId===makeDmId(r.id,m.id,m.generation,'main'))continue
      m.legacyIds=[m.sessionId,m.privateId].filter(Boolean)
      delete m.privateId;delete m.privateFresh
      Object.assign(m,{sessionId:base,fresh:true,cursor:0,ledger:[],legacyThrough:r.messages.length})
    }
    const s={r,live:new Map(),beat:Date.now(),version:0,driving:false};rooms.set(r.id,s);return s
  }
  async function bind(s,m){
    const r=s.r, generation=m.generation, epoch=m.epoch, base=m.sessionId
    s.opening=(s.opening||0)+1
    try{
      const id=await native.privateSession?.({sessionId:base,parentSession:r.anchorId,workspaceId:r.workspaceId,cwd:store.cwd(r.workspaceId),member:{...m},title:`私聊 · ${m.name} ｜ ${r.name}${generation>1?' · 第 '+generation+' 代':''}`})||base
      check(!closed&&rooms.get(r.id)===s&&!r.archived&&!m.removed&&m.epoch===epoch&&m.generation===generation,'成员或会话状态已变化')
      check(id===base||base.endsWith('-side')&&id===base+'2','成员会话归属异常')
      if(m.fresh||m.sessionId!==id){m.sessionId=id;m.fresh=false;if(!s.live.has(m.id))save(s)}
      return id
    }finally{s.opening--}
  }
  function save(s){
    const r=s.r
    if(r.run?.goalRun&&r.goal?.revision===r.run.goalRevision){
      const q=r.run,g=r.goal
      g.lastRun={id:q.id,status:q.status,reason:q.reason,deadline:q.deadline,used:q.used,round:q.round}
      if(['stopped','failed'].includes(q.status)&&g.status==='active')g.status='paused'
    }
    if(r.topic&&r.topic.runId===r.run?.id&&['running','paused','stopping'].includes(r.topic.status)){
      const {status,access,used,round,started,deadline,limit,roundLimit}=r.run
      Object.assign(r.topic,{status,access,used,round,started,deadline,limit,roundLimit})
      r.topic.people=r.run.participants.map(id=>{const {epoch,generation}=member(r,id,true);return {id,epoch,generation}})
    }
    for(const i of r.invites)if(i.status==='pending'&&(!pending(r)||i.runId!==r.run.id))i.status='cancelled'
    for(const w of r.waits)if(w.runId&&w.status==='waiting'&&(!pending(r)||w.runId!==r.run.id))w.status='cancelled'
    if(r.run?.status==='paused'&&r.run.reason==='请处理成员邀请'&&!r.invites.some(i=>i.status==='pending'))r.run.reason='邀请已失效，可继续或停止讨论'
    store.save(r.workspaceId,r);s.version++
  }
  async function link(s){
    if(!ensure)return
    s.opening=(s.opening||0)+1
    const r=s.r, name=r.name
    try{
      const id=await ensure(r,store.cwd(r.workspaceId))
      if(!closed&&r.name===name){r.anchorId=id;delete r.linkError;save(s)}
    }catch(err){r.linkError=String(err.message);s.version++}finally{s.opening--}
  }
  function open(ws,id){
    const found=rooms.get(id)
    if(found){check(ws===found.r.workspaceId,'工作区不匹配');store.cwd(ws);return found}
    const r=store.load(ws,id);check(r.workspaceId===ws&&r.id===id,'绑定不匹配')
    if(r.run&&!r.run.goalRun)delete r.run.deadline
    if(r.topic)delete r.topic.deadline
    delete r.settings.minutes;delete r.settings.routing;delete r.settings.routerHistory
    if(r.settings.rounds===undefined){
      r.settings.rounds=0
      // Replace the old factory cap, but preserve customized safety limits.
      if(r.settings.budget===12)r.settings.budget=0
      if(!r.messages.length&&r.settings.auto==='confirm')r.settings.auto='auto'
    }
    const s=slot(r)
    let interrupted=false
    for(const row of r.messages)if(['queued','recognizing','approval'].includes(row.delivery?.state)){
      interrupted=true
      Object.assign(row.delivery,{state:'failed',reason:'宿主重启，未自动重试，请核对后重新识别',plan:undefined,stamp:undefined})
    }
    if(pending(r)){
      if(r.run.inflight?.length || r.run.status==='stopping'){
        r.run.remaining??=[...new Set([...(r.run.inflight||[]),...r.run.queue])]
        finish(r.run,'stopped','宿主重启，未确认操作请核对，不自动重试')
      }
      else finish(r.run,'paused','宿主重启，请确认后继续')
      interrupted=true
    }
    if(interrupted)save(s)
    return s
  }
  function view(s,since){
    const r=s.r,etag=`${r.rev}:${s.version}`
    if(etag===since)return null
    const {ops,outcomes,...rest}=r
    return {...rest,etag,syncLimits,toolCeiling:roomLimit(r),lookupEnabled:true,live:[...s.live.values()].map(({id,text,channel,activity})=>({id,text,channel,activity}))}
  }
  async function turn(s,q,id,cut,lane){
    const r=s.r, m=member(r,id), epoch=m.epoch, ws=r.workspaceId
    const controller=new AbortController(), tools=[],requests=[]
    const handle={id,text:'',channel:q.channel,controller};s.live.set(id,handle);s.version++
    const valid=()=>!closed && r.run===q && ['running','paused'].includes(q.status) && !controller.signal.aborted && !m.removed && m.epoch===epoch && (!q.deadline||Date.now()<q.deadline)
    const timer=q.deadline?setTimeout(()=>controller.abort(),Math.max(1,q.deadline-Date.now())):null
    try{
      const sessionId=await bind(s,m)
      if(!valid())return
      const data={...context(r,m,q,cut,estimate),cut,blind:q.mode==='blind'}
      const liveCan=readable(r,m,q)
      const images=[]
      for(const f of data.files.filter(f=>r.messages[q.seq-1].fileIds?.includes(f.id))){
        if(f.kind==='reference')continue // Do not copy referenced images into every native Session.
        const ext=f.name.split('.').pop().toLowerCase()
        if(['png','jpg','jpeg','webp','gif'].includes(ext))images.push({name:f.name,mediaType:'image/'+(ext==='jpg'?'jpeg':ext),base64:store.getFile(ws,r.id,f).toString('base64')})
      }
      const changed=new Set()
      function onFile(file){
        if(!valid()||q.channel!=='public'||q.access!=='project'||typeof file!=='string'||!file||changed.size>=16)return
        const cwd=store.cwd(ws),relative=path.relative(cwd,path.resolve(cwd,file))
        if(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)&&relative.length<=512)changed.add(relative)
      }
      const action=scopedActions(r,q,m,data,store,line=>{tools.push(line);r.audit.push({runId:q.id,id,line,at:Date.now()});save(s)},requests,onFile)
      const acquireTools=lane?async signal=>{
        if(!valid()||q.status!=='running')return false
        const slot=lane.acquire(id,signal,controller.signal)
        if(slot===true)return true
        handle.activity='等待工作区工具';s.version++
        const ok=await slot
        handle.activity='';s.version++
        return ok&&valid()&&q.status==='running'
      }:undefined
      const result=await native.run({sessionId,parentSession:r.anchorId,ownerId:`${r.id}:${m.id}`,cwd:store.cwd(ws),workspaceId:ws,requestId:uuid(),prompt:data.prompt,images,mode:q.access,channel:q.channel,signal:controller.signal,
        ...(m.provider&&m.model?{provider:m.provider,model:m.model,effort:m.effort||''}:{}),
        roster:data.roster,currentRoster:()=>rosterPrompt(r,m),onFile,acquireTools,
        prepareContext:capacity=>{
          check(valid(),'本次群聊请求已取消')
          if(q.channel==='public')Object.assign(data,context(r,m,q,cut,estimate,capacity))
          return data.prompt
        },
        onActivity(names){if(valid()){handle.activity=[...new Set(names)].slice(0,5).join('、');s.version++}},
        display:{from:r.messages[q.seq-1].name,text:r.messages[q.seq-1].text,channel:q.channel},
        nativeTools:()=>valid()&&q.status==='running'&&q.nativeTools===true&&(q.channel==='public'?roomLimit(r):fileMode(r.settings.notice))==='project',
        onDelta(text){if(valid()){handle.text=text;s.version++}},
        supplements:after=>{
          if(!valid()||q.channel!=='public')return []
          const since=Math.max(cut,after)
          const notes=q.notes.filter(n=>n.id===id&&n.seq>since&&n.supplement&&liveCan(r.messages[n.seq-1]))
          if(frozen(q)||r.settings.liveUpdates===false)return notes
          const fresh=r.messages.slice(since).filter(x=>liveCan(x)&&x.author!=='user'&&x.author!==id)
          if(!fresh.length)return notes
          const refs=fresh.slice(-6).map(x=>`#${x.seq} ${x.name}${x.sourceSeq?'（提交/进展）':''}`).join('、')
          return [...notes,{seq:fresh.at(-1).seq,text:`新增 ${fresh.length} 条公开记录：${refs}。按需用 history_updates 或 history_read 核对，仅供参考。`}].sort((a,b)=>a.seq-b.seq)
        },
        onTool(name,args,signal,files){
          const validate=()=>{
            check(valid()&&!signal?.aborted&&q.status==='running','已暂停或取消')
            if(['write','move','delete'].includes(name))check(['project','write'].includes(q.access)&&roomLimit(r)==='project','本次禁止写入')
            if(name==='delete')check(/删除|删掉|移除文件|delete|remove file/i.test(r.messages[q.seq-1].text),'删除需用户明确要求')
            if(name==='move')check(/移动|重命名|改名|迁移|move|rename/i.test(r.messages[q.seq-1].text),'移动需用户明确要求')
            if(['read','list','write','move','delete'].includes(name))check(q.access!=='chat'&&roomLimit(r)!=='chat','本次禁止文件访问')
          }
          validate()
          if(acquireTools&&['write','move','delete'].includes(name))return acquireTools(signal).then(ok=>{check(ok,'已取消工作区操作');validate();return action(name,args,files,signal,validate)})
          return action(name,args,files,signal,validate)
        }})
      if(!valid())return
      if(result.model)Object.assign(m,{provider:result.provider,model:result.model,effort:result.effort||''})
      if(result.agentPreset)m.agentPreset=result.agentPreset
      const usage=result.usage||{}
      for(const k of ['inputTokens','outputTokens'])m.usage[k]+=Number(usage[k])||0
      if(q.channel==='public'&&result.evidence?.length)tools.push(...result.evidence)
      const versions=q.access==='project'?[...changed].map(path=>({path,sha256:version(ws,path)})).filter(f=>f.sha256):[]
      for(const f of versions)tools.push(`写入后版本 · ${f.path} · ${f.sha256}`)
      const text=result.text?.trim()||'[PASS]'
      const output=q.channel==='public'&&result.output?{...result.output,sessionId}:undefined
      const pass=/^\[PASS\]$/i.test(text)&&!requests.length&&!tools.length&&!output
      const msg=pass?null:broadcast(r,text==='[PASS]'&&(tools.length||output)?'本轮有工具记录，未声明完成。':text,{...channelOf(q),topicId:q.topicId,author:id,name:m.name,tools,versions,lookups:data.lookups,turn:result.turn,usage,output})
      if(q.channel==='public')recordSync(m,data,result.turn,msg?.seq)
      if(!q.completed?.includes(id))(q.completed??=[]).push(id)
      q.notes=q.notes.filter(n=>n.id!==id||n.seq>cut)
      const normalized=text.toLowerCase().replace(/[\s\p{P}]+/gu,'')
      const repeated=q.answers?.[id]===normalized||q.lastAnswer===text
      if(pass||repeated){if(!q.passed.includes(id))q.passed.push(id)}else q.passed=[]
      if(!pass){(q.answers??={})[id]=normalized;q.lastAnswer=text}
      if(q.channel==='public'&&msg)publish(r,m,repeated?requests.filter(x=>x.action!=='invite'||x.parentId):requests,msg)
      checkVersions(r,q)
      if(q.channel!=='public'&&requests.some(x=>x.action==='tell_member')){
        q.outbox??=[]
        for(const request of requests.filter(x=>x.action==='tell_member'))q.outbox.push({id:uuid(),from:m.id,fromEpoch:m.epoch,...request})
      }
    }catch(err){
      if(valid()){
        const raw=String(err?.message||'成员发言异常').slice(0,1000)
        const base=err?.detail||classifyFailure(err?.code,raw,{provider:m.provider||'',model:m.model||'',effort:m.effort||''})
        const output=q.channel==='public'&&base.output?{...base.output,sessionId:m.sessionId}:undefined
        const detail={
          memberId:m.id,
          memberName:m.name,
          kind:base.kind||'other',
          title:base.title||'成员发言异常',
          code:base.code||'',
          summary:base.summary||raw,
          raw:(base.raw||raw).slice(0,600),
          provider:base.provider||m.provider||'',
          model:base.model||m.model||'',
          effort:base.effort||m.effort||'',
          steps:Number.isSafeInteger(base.steps)?base.steps:0,
          lastActivity:base.lastActivity||'',
          partial:typeof base.partial==='string'?base.partial.slice(0,240):'',
          retryInfo:base.retryInfo||'',
          evidence:Array.isArray(base.evidence)?base.evidence.slice(0,12):[],
          resolved:null,
        }
        if(q.channel==='public'&&detail.evidence.length)tools.push(...detail.evidence)
        const versions=q.access==='project'?[...changed].map(p=>({path:p,sha256:version(ws,p)})).filter(f=>f.sha256):[]
        for(const f of versions)tools.push(`写入后版本 · ${f.path} · ${f.sha256}`)
        const msg=broadcast(r,`${m.name} · ${detail.title}：${detail.summary}`,{...channelOf(q),topicId:q.topicId,name:m.name,status:'error',failure:detail,tools,versions,output})
        q.failures=[...(q.failures||[]).filter(f=>f.memberId!==m.id),{memberId:m.id,seq:msg.seq,kind:detail.kind,title:detail.title,summary:detail.summary,at:Date.now()}]
        q.spoken=(q.spoken||[]).filter(x=>x!==m.id)
        q.used=Math.max(0,(q.used||0)-1)
        if(q.goalRun&&r.goal?.usage?.turns>0)r.goal.usage.turns--
      }
    }finally{
      clearTimeout(timer);lane?.release(id);s.live.delete(id);s.version++
      q.inflight=q.inflight.filter(x=>x!==id)
      if(!closed)save(s)
    }
  }
  function dispatchPrivateRelay(s,q){
    const r=s.r,request=q.outbox?.[0]
    if(!request)return false
    check(q.channel==='private'&&q.status==='done'&&r.run===q,'私聊转达已失效')
    check(!q.limit||q.used<q.limit,'达到本轮发言额度，未转达给群成员')
    const from=member(r,request.from),to=member(r,request.to)
    check(from.epoch===request.fromEpoch&&!from.muted&&!to.muted&&to.epoch===request.epoch,'转达成员状态已变化')
    check(from.canInvite&&to.allowInvites,'成员邀请权限已关闭，未转达')
    check(r.settings.auto!=='manual','群组设置为仅限人类召集，未转达')
    const text=str(request.text,3000)
    const next=begin(r,{text,targets:[to.handle],channel:'public',mode:'once',access:'chat'},new Set(),{author:from.id,name:from.name,mention:to.handle})
    next.nativeTools&&=q.nativeTools===true
    q.outbox.shift()
    if(r.settings.auto==='confirm'){
      next.queue=[];next.status='paused';next.reason='请处理成员邀请'
      r.invites.push({id:uuid(),runId:next.id,seq:next.seq,from:from.id,to:to.id,epoch:to.epoch,status:'pending',action:'invite',question:text,back:false,relayed:true})
    }
    return true
  }
  async function drive(s){
    const r=s.r,q=r.run
    if(s.driving||!q||q.status!=='running'||closed)return
    s.driving=true
    const lock=store.cwd(r.workspaceId).toLowerCase()
    const writing=q.nativeTools||q.access==='write'||q.access==='project'
    try{
      if(writing&&writers.has(lock)){finish(q,'paused','工作区正在写入，请稍后继续');save(s);return}
      if(writing){writers.add(lock);s.ownsLock=true}
      checkVersions(r,q)
      while(!closed && q.status==='running'){
        const active=id=>!q.blocked?.includes(id)&&!q.skipped?.includes(id)&&r.members.some(m=>m.id===id&&!m.removed&&(!m.muted||q.initial.includes(id)))
        q.queue=q.queue.filter(active)
        const participants=q.participants.filter(active)
        if(q.goalRun&&q.goalRevision===r.goal?.revision&&r.goal.status==='active'&&q.readyBy?.length&&participants.length&&participants.every(id=>q.readyBy.includes(id))&&
          !r.invites.some(i=>i.runId===q.id&&(i.status==='pending'||['assigned','submitted','unconfirmed'].includes(i.work)||i.stale&&i.work==='pass'))&&!r.waits.some(w=>w.runId===q.id&&w.status==='waiting')){
          r.goal.status='ready';finish(q,'done','参与成员提议完成，待人类确认');break
        }
        if(Date.now()>=q.deadline||q.limit&&q.used>=q.limit){finish(q,'done',Date.now()>=q.deadline?'达到讨论时限':'达到发言额度');break}
        if(!r.settings.background && Date.now()-s.beat>18000 && q.used){finish(q,'paused','群聊已离开前台');break}
        if(!q.queue.length){
          if(q.stages&&q.stage+1<q.stages.length){
            const next=q.stages[q.stage+1]
            const stageIds=next.ids.filter(id=>!q.skipped?.includes(id))
            if(!stageIds.length){q.stage++;continue}
            if(!stageIds.every(active)){finish(q,'stopped','阶段参与成员已变化');break}
            q.stage++;q.stageCut=r.messages.length;q.queue=[...stageIds];q.spoken=[];q.round++;q.completed=[]
            continue
          }
          if(r.invites.some(i=>i.runId===q.id&&i.status==='pending')){finish(q,'paused','请处理成员邀请');break}
          if(!['discuss','refine','collab'].includes(q.mode)){finish(q,'done','本轮结束');break}
          const waiting=r.waits.filter(w=>w.runId===q.id&&w.status==='waiting')
          const work=r.invites.filter(i=>i.runId===q.id&&i.work==='assigned')
          const ready=participants.filter(id=>!waiting.some(w=>w.memberId===id)&&(!work.some(i=>i.from===id)||work.some(i=>i.to===id)))
          if(ready.every(id=>q.passed.includes(id))){
            if(work.length)finish(q,'paused','仍有委派未提交，请指定成员回应或停止协作')
            else if(waiting.length)finish(q,'paused','仍有未提交的协作结果，请核对等待关系后继续')
            else if(q.goalRun&&r.goal.strategy==='auto'&&participants.length&&r.goal.reports.some(x=>!x.repeated&&x.runId===q.id&&x.type==='goal_report'&&x.seq>(q.checkpoint||q.seq))){
              q.checkpoint=r.messages.length;q.passed=[]
              for(const id of participants)note(q,id,'对照群目标进行下一轮核对，仅推进仍未完成且已授权的内容；没有新进展则停止。',q.seq)
              continue
            }else finish(q,'done',q.goalRun?'本轮无新增进展，目标尚未确认完成':q.mode==='refine'?(r.revisions.some(v=>r.messages[v.seq-1]?.runId===q.id)?'修订结束，请查看候选版本':'修订结束，未提交新版本'):'本轮结束')
            break
          }
          q.queue=ready.filter(id=>!q.passed.includes(id))
        }
        // One round gives each participating member at most one turn. Directed
        // replies can reorder the queue, never displace unserved participants.
        q.spoken??=[];q.round??=1
        const left=q.queue.filter(id=>!q.spoken.includes(id))
        if(!left.length){
          if(q.roundLimit&&q.round>=q.roundLimit){finish(q,'done','达到发言轮数上限');break}
          q.round++;q.spoken=[];q.completed=[]
        }else q.queue=[...left,...q.queue.filter(id=>q.spoken.includes(id))]
        if(q.finalId)q.finalStage=q.queue[0]===q.finalId
        const cohort=q.finalId&&!q.finalStage?q.queue.indexOf(q.finalId):0
        const count=concurrent(q)||cohort>0||q.stages?Math.min(cohort||left.length||q.queue.length,q.limit?q.limit-q.used:Infinity):1
        if(count>1){
          const candidates=q.queue.slice(0,cohort||left.length||q.queue.length)
          const available=candidates.filter(id=>!native.busy?.(member(r,id).sessionId))
          q.queue=[...available,...q.queue.filter(id=>!available.includes(id))]
        }
        const busy=q.queue.slice(0,1).map(id=>member(r,id)).find(m=>native.busy?.(m.sessionId))
        if(busy){
          const idle=native.idleSignal?.(busy.sessionId)
          finish(q,'paused',`${busy.name} 原生会话正忙，已保留队列。${idle?'空闲后自动继续，可点停止取消。':'请处理待发送输入后继续。'}`)
          if(idle){
            const token=s.idleToken=uuid(),epoch=busy.epoch
            void idle.then(()=>{
              if(closed||s.idleToken!==token||r.run!==q||q.status!=='paused'||busy.removed||busy.muted||busy.epoch!==epoch)return
              s.idleToken=null
              if(Date.now()>=q.deadline||native.busy(busy.sessionId)||!r.settings.background&&Date.now()-s.beat>18000){
                q.reason='会话或前台状态已变化，请核对时限后继续';save(s);return
              }
              q.status='running';q.reason='';save(s);schedule(s)
            }).catch(()=>{if(!closed&&r.run===q&&q.status==='paused'){q.reason='未能确认会话空闲，请手动继续';s.version++}})
          }
          break
        }
        const batch=q.queue.slice(0,count).filter(id=>!native.busy?.(member(r,id).sessionId))
        q.queue=q.queue.filter(id=>!batch.includes(id))
        q.spoken.push(...batch)
        if(q.goalRun){
          r.goal.usage.turns+=batch.length
          if(q.countedRound!==q.round){r.goal.usage.rounds++;q.countedRound=q.round}
        }
        q.used+=batch.length;q.inflight=[...batch];save(s)
        const cut=r.messages.length
        const lane=q.channel==='public'&&!q.legacyFiles?toolLane():null
        const running=new Map()
        let wake,error
        const launch=(id,at)=>{
          const job=turn(s,q,id,at,lane).catch(e=>{error??=e}).finally(()=>{running.delete(id);wake?.()})
          running.set(id,job)
        }
        for(const id of batch)launch(id,cut)
        // A targeted interruption can start before the slowest speaker finishes.
        // Automatic handoffs still wait for their normal turn in the parent loop.
        try{
          s.wake=()=>wake?.()
          while(running.size){
            await new Promise(resolve=>{wake=resolve})
            if(!lane||error||closed||q.status!=='running'||q.failures?.length||Date.now()>=q.deadline||q.goalRun||q.finalId)continue
            for(const id of [...q.queue]){
              if(q.limit&&q.used>=q.limit)break
              if(q.skipped?.includes(id)||!active(id)||running.has(id)||native.busy?.(member(r,id).sessionId))continue
              const directed=q.notes.some(n=>n.id===id&&n.direct)
              const repeat=q.spoken.includes(id)
              if(!directed&&(!concurrent(q)||repeat||!q.initial.includes(id)))continue
              if(repeat&&q.roundLimit)continue
              q.queue=q.queue.filter(x=>x!==id);q.inflight.push(id);batch.push(id)
              if(!repeat)q.spoken.push(id)
              q.used++;save(s);launch(id,r.messages.length)
            }
          }
        }finally{s.wake=null;await Promise.allSettled(running.values())}
        // A result subscription never carries the submitter's project grant.
        const failedIds=(q.failures||[]).map(f=>f.memberId)
        const settledOk=batch.filter(id=>!failedIds.includes(id))
        q.initial=q.initial.filter(id=>!settledOk.includes(id))
        if(['read','write'].includes(q.access)&&!q.queue.some(id=>q.initial.includes(id))&&!failedIds.some(id=>q.initial.includes(id))){q.access='chat';q.paths=[]}
        if(error)throw error
        if(q.status==='running'&&q.failures?.length){
          finish(q,'paused',pauseReasonForFailures(r,q))
          break
        }
      }
      if(q.status==='stopping')finish(q,'stopped','已停止')
      if(q.status==='done'&&q.channel!=='public'&&q.outbox?.length){
        try{dispatchPrivateRelay(s,q)}catch(err){
          q.outbox=[];broadcast(r,`群内转达未发送：${String(err.message).slice(0,1000)}`,{...channelOf(q),author:'system',name:'系统',status:'error'})
          finish(q,'failed','群内转达未发送')
        }
      }
      if(!closed)save(s)
    }finally{
      if(writing && s.ownsLock){writers.delete(lock);s.ownsLock=false}
      s.driving=false
      if(!closed&&s.r.run!==q&&s.r.run?.status==='running')schedule(s)
    }
  }
  function schedule(s){
    if(s.driving||s.r.run?.status!=='running')return
    if(s.r.run.channel==='public'&&s.r.messages.some(x=>['queued','recognizing'].includes(x.delivery?.state)))return
    const job=s.driveJob=drive(s).catch(err=>{finish(s.r.run,'failed',String(err.message));s.version++}).finally(()=>jobs.delete(job));jobs.add(job)
  }
  function stop(s,through=Infinity){
    const q=s.r.run
    cancelPending(s,through)
    s.idleToken=null
    s.recognizing?.abort();s.proposal=null
    q.remaining??=[...new Set([...(q.inflight||[]),...(q.failures||[]).map(f=>f.memberId),...q.queue])]
    if(q.failures?.length){for(const f of q.failures)resolveFailureRow(s.r,f,'stopped','讨论已停止');q.failures=[]}
    finish(q,s.live.size?'stopping':'stopped','停止自动发言')
    for(const h of s.live.values())h.controller.abort()
    for(const i of s.r.invites)if(i.runId===q.id&&i.status==='pending')i.status='cancelled'
    for(const w of s.r.waits)if(w.runId===q.id&&w.status==='waiting')w.status='cancelled'
  }
  function control(s,b){
    const r=s.r,q=r.run
    if(b.runId!=null)check(q?.id===b.runId,'讨论已切换，请刷新后重试')
    if(b.command==='summary')return begin(r,{targets:[b.id],text:'请总结当前公开讨论，区分共识、分歧和未验证事项。'})
    if(b.command==='stop'&&(s.recognizing||s.proposal)&&(!pending(r)||q.status==='stopping')){s.recognizing?.abort();s.proposal=null;return}
    check(pending(r),'没有正在进行的讨论')
    switch(b.command){
      case 'stop':stop(s,b[posted]?.seq);break
      case 'reorder':{
        check(q.status==='paused'&&q.stages&&b.runId===q.id&&!s.live.size&&!s.driving,'请先暂停并等待当前发言完成')
        q.stages=reorder(q.stages,b.order,q.stage+1);break
      }
      case 'interrupt':{const h=s.live.get(b.id);check(h,'成员当前未运行');h.controller.abort();break}
      case 'pause':check(q.status==='running','不可暂停');finish(q,'paused','手动暂停');break
      case 'implement':{
        check(b.confirmed===true&&q.status==='paused'&&!s.live.size&&!s.driving&&q.channel==='public'&&multi(q.mode)&&!q.goalRun&&r.topic?.runId===q.id,'请先暂停普通多轮讨论并等待当前成员结束')
        check(roomLimit(r)==='project'&&(!q.deadline||Date.now()<q.deadline),'目标或公告仍有限制，或讨论已超时')
        check(!r.invites.some(i=>i.runId===q.id&&i.status==='pending'),'请先处理待确认邀请')
        const text='我确认结束本主题之前的临时工具限制，按已讨论的范围进入实施并互相复查。保留其他要求。'
        const row=broadcast(r,text,{author:'user',name:'你',runId:q.id,topicId:q.topicId,intent:'implement'})
        Object.assign(q,{mode:'collab',nativeTools:true,access:'project',implementation:true,passed:[],status:'running',reason:''})
        r.topic.mode='collab'
        for(const id of q.participants)if(!member(r,id).muted)note(q,id,text,row.seq)
        break
      }
      case 'resume':{
        check(q.status==='paused' && (!q.deadline||Date.now()<q.deadline),'无法恢复，请停止后重新发送')
        if(q.failures?.length){
          const retryIds=[]
          for(const f of q.failures){
            const mm=r.members.find(x=>x.id===f.memberId)
            if(mm&&!mm.removed&&!mm.muted){retryIds.push(mm.id);resolveFailureRow(r,f,'retried','已继续重试')}
            else resolveFailureRow(r,f,'skipped','成员不可用，已跳过')
          }
          q.failures=[]
          if(retryIds.length)q.queue=[...retryIds,...q.queue.filter(id=>!retryIds.includes(id))]
        }
        if(q.goalRevision&&q.goalRevision===r.goal?.revision&&['blocked','paused'].includes(r.goal.status))r.goal.status='active'
        q.status='running';q.reason=''
        break
      }
      case 'supplement':case 'respond':case 'opinion':{
        check(q.channel==='public' && !q.legacyFiles && q.status!=='stopping','当前批次不允许插话')
        const text=str(b.text,12000),direct=b.command==='respond'
        let ids=[]
        if(direct){
          check(!q.finalId&&!q.stages,'分阶段回答时请等待结束')
          if(b[approved])ids=b[approved].ids
          else{
            check(speech(r,text).directed,'请在句首 @ 指定成员')
            ids=route(r,{text,mode:'once',targets:[]}).ids
            if(/[@＠]all(?![a-z0-9_-])/iu.test(text))ids=ids.filter(id=>q.participants.includes(id))
          }
          const original=r.messages[q.seq-1]
          check(original.author==='user'&&ids.length,'成员转达不能追加召集')
          for(const id of ids){
            const m=member(r,id)
            check(!m.muted&&visible(m,original)&&(!original.replyTo||visible(m,shared(r,original.replyTo)))&&(!q.originSeq||visible(m,shared(r,q.originSeq)))&&
              (original.fileIds||[]).every(fid=>{const f=r.files.find(x=>x.id===fid);return f&&visible(m,shared(r,f.seq))}),'成员已静音或无权查看本轮资料')
            check(!q.goalRun||q.participants.includes(id),'目标推进仅允许已参与成员')
          }
          check((!q.deadline||Date.now()<q.deadline)&&(!q.limit||q.used+ids.length<=q.limit),'时限或剩余发言额度不足')
          check(!q.roundLimit||q.round<q.roundLimit||ids.every(id=>!q.spoken.includes(id)),'本轮已发言，无法超过轮数上限')
        }
        const row=userRow(r,b,text,{author:'user',name:'你',runId:q.id,topicId:q.topicId,intent:b.command})
        if(b.command!=='opinion')q.readyBy=[]
        const restriction=fileMode(text,r)
        if(restriction!=='project')q.nativeTools=false
        if(restriction==='chat'||restriction==='inspect'&&q.access==='project')q.access=restriction
        if(direct){
          for(const id of ids){
            if(q.skipped)q.skipped=q.skipped.filter(x=>x!==id)
            if(q.failures?.some(f=>f.memberId===id)){
              for(const f of q.failures)if(f.memberId===id)resolveFailureRow(r,f,'retried','已重新指定回应')
              q.failures=q.failures.filter(f=>f.memberId!==id)
            }
            note(q,id,`用户请你回应：${text}`,row.seq);q.notes.at(-1).direct=true
            if(!q.eligible.includes(id))q.eligible.push(id)
          }
          q.queue=[...ids,...q.queue.filter(id=>!ids.includes(id))]
          q.passed=q.passed.filter(id=>!ids.includes(id))
        }else if(b.command==='supplement'){
          if(multi(q.mode)&&r.topic?.runId===q.id&&!b[approved]&&collaborative(text)&&q.participants.length>1){
            q.mode='collab';r.topic.mode='collab';q.passed=[]
            for(const id of q.participants)if(!q.queue.includes(id)&&!member(r,id).muted)q.queue.push(id)
          }
          for(const id of q.participants)q.notes.push({id,text:`用户补充（无需专门回复）：${text}`,seq:row.seq,supplement:true})
        }
        break
      }
      default:throw Error('未知控制操作')
    }
  }
  function cancelPending(s,through=Infinity){
    s.dispatch?.abort()
    for(const x of s.r.messages)if(x.seq<=through&&['queued','recognizing','approval'].includes(x.delivery?.state)){
      Object.assign(x.delivery,{state:'cancelled',reason:'已停止',plan:undefined,stamp:undefined})
    }
  }
  function inputFor(row){
    return {action:'send',channel:'public',mode:'auto',text:row.text,replyTo:row.replyTo,fileIds:row.fileIds,
      toolPolicy:row.delivery.cap,selection:row.delivery.selection,[posted]:row}
  }
  function applyDelivery(s,row,ai){
    const r=s.r,d=row.delivery
    check(!pending(r)||r.run.channel==='public'&&r.run.status!=='stopping','当前会话正忙，请稍后重新识别')
    d.state='applied';d.reason='';delete d.plan;delete d.stamp
    const b=inputFor(row)
    for(const id of ai.ids||[])check(visible(member(r,id),row)&&!member(r,id).muted,'成员已变化或不可查看原消息')
    if(ai.action==='goalDraft'){d.state='goal';return}
    if(ai.action==='record'&&!pending(r)){
      mutateHandlers.opinion(s,r,r.workspaceId,b);return
    }
    mutate(s,{...b,[approved]:ai})
    d.result=ai.action||ai.mode
  }
  // Only the host owns the worker. A browser closing cannot cancel a persisted post.
  function drain(s){
    const r=s.r
    if(s.worker||closed||r.archived||r.dissolving||r.dissolved||!r.messages.some(x=>x.delivery?.state==='queued'))return
    const job=s.worker=Promise.resolve().then(async()=>{
      while(!closed&&!r.archived&&!r.dissolving&&!r.dissolved){
        const row=r.messages.find(x=>x.delivery?.state==='queued')
        if(!row)break
        const seq=row.seq,attempt=row.delivery.attempt,controller=s.dispatch=new AbortController()
        const current=()=>r.messages[seq-1]?.delivery
        const valid=()=>!closed&&!controller.signal.aborted&&!r.archived&&!r.dissolving&&!r.dissolved&&current()?.attempt===attempt&&current().state==='recognizing'
        try{
          row.delivery.state='recognizing';s.version++
          if(r.run?.status==='stopping')await bounded(controller.signal,2500,()=>s.driveJob)
          if(!valid())continue
          const b=inputFor(row),stamp=routeStamp(r),priorRun=r.run?.id
          check(!pending(r)||r.run.channel==='public'&&r.run.status!=='stopping','当前会话正忙，请稍后重试')
          const ai=await infer(native,r,b,{text:b.text,access:b.toolPolicy},controller.signal)
          if(!valid())continue
          check(stamp===routeStamp(r)||ai.action==='record'&&r.run?.id===priorRun&&!pending(r),'群聊已变化，请重新识别')
          check(!ai.manual&&!ai.clarify,ai.reason?.replace('消息未发送，','')||'需要补充说明')
          check(b.selection!=='opinion'||ai.action==='record','请核对本条处理方式')
          await rpc({action:'delivery',workspaceId:r.workspaceId,roomId:r.id,seq,attempt,opId:uuid(),rev:r.rev,command:'apply',[approved]:ai})
        }catch(err){
          if(valid()){
            Object.assign(current(),{state:'failed',reason:String(err.message||'识别未完成').slice(0,250)})
            save(s)
          }
        }finally{if(s.dispatch===controller)s.dispatch=null}
      }
    }).catch(()=>{s.version++}).finally(()=>{jobs.delete(job);s.worker=null;drain(s);if(!closed&&!r.archived&&!r.dissolving&&!r.dissolved)schedule(s)})
    jobs.add(job)
  }
  const mutateHandlers={
    post(s,r,ws,b){
      check((b.channel??'public')==='public'&&!privateAddress(r,b.text),'疑似私聊，请点击头像单独发送')
      const text=str(b.text||'',64000,true),requested=b.toolPolicy??r.settings.defaultPolicy??'chat'
      const levels=['chat','inspect','project']
      const cap=levels[Math.min(levels.indexOf(requested),levels.indexOf(roomLimit(r)),levels.indexOf(fileMode(text,r)),pending(r)?levels.indexOf(r.run.access):2)]
      check(['chat','inspect','project'].includes(cap),'工具范围无效')
      const items=b.attachments??[],fileIds=[...new Set(b.fileIds||[])]
      check(Array.isArray(items)&&items.length<=8&&fileIds.every(id=>r.files.some(f=>f.id===id)),'附件不可用')
      if(b.replyTo)shared(r,b.replyTo)
      check(text||fileIds.length||items.length,'不能发送空消息')
      if(items.length)for(const f of store.references(ws,items.map(x=>x.path))){f.seq=r.messages.length+1;r.files.push(f);fileIds.push(f.id)}
      broadcast(r,text||'请分析附件',{author:'user',name:'你',replyTo:b.replyTo,fileIds,delivery:{state:'queued',attempt:1,cap,selection:b.selection,opId:b.opId}})
    },
    delivery(s,r,ws,b){
      const row=shared(r,b.seq),d=row.delivery
      check(d&&row.author==='user'&&d.attempt===b.attempt&&d.state!=='applied','本条消息已处理或状态已变化')
      if(b.command==='cancel'){
        if(d.state==='recognizing')s.dispatch?.abort()
        Object.assign(d,{state:'cancelled',reason:'',plan:undefined,stamp:undefined});return
      }
      if(b.command==='retry'){
        check(['failed','cancelled','goal'].includes(d.state),'本条消息正在处理')
        Object.assign(d,{state:'queued',reason:'',attempt:d.attempt+1});return
      }
      if(b.command==='manual'){
        const ai=manualPlan(r,{...inputFor(row),mode:b.mode,targets:b.targets})
        if(pending(r))ai.action='respond'
        const controller=d.state==='recognizing'?s.dispatch:null
        applyDelivery(s,row,ai);controller?.abort();return
      }
      if(b.command==='approve'){
        check(d.state==='approval'&&d.plan&&d.stamp===routeStamp(r)&&d.until>Date.now(),'计划已变化，请取消后重新识别')
        return applyDelivery(s,row,d.plan)
      }
      const ai=b[approved]
      check(b.command==='apply'&&ai&&d.state==='recognizing','无效识别请求')
      if(ai.access==='project'){
        Object.assign(d,{state:'approval',plan:ai,stamp:routeStamp(r),until:Date.now()+120000});return
      }
      applyDelivery(s,row,ai)
    },
    remember(s,r,ws,b){
      const source=shared(r,b.source)
      check(['决定','偏好','已否决','待核对'].includes(b.kind),'请选择记忆类型')
      const text=str(b.text,500),items=r.memory??=[]
      check(items.filter(x=>!x.retired).length<40,'最多保留 40 条有效记忆，请先停用旧记录')
      check(!items.some(x=>!x.retired&&x.source===source.seq&&x.text===text&&x.kind===b.kind),'该记录已保存')
      const seq=broadcast(r,`已确认共同记忆 · ${b.kind} · 来源 #${source.seq}`).seq
      items.push({source:source.seq,kind:b.kind,text,seq})
    },
    forget(s,r,ws,b){
      const item=r.memory?.find(x=>x.seq===b.seq&&!x.retired);check(item,'记忆已失效')
      item.retired=broadcast(r,`已停用共同记忆 #${item.seq}`).seq
    },
    goalSave(s,r,ws,b){check(!pending(r),'请先停止当前讨论再更新目标');setGoal(r,b)},
    goalState(s,r,ws,b){
      const g=currentGoal(r)
      check(g&&g.revision===b.revision,'群目标已变化')
      check(['active','paused','completed','ended'].includes(b.status),'目标状态无效')
      if(pending(r)){
        check(r.run.goalRevision===g.revision&&r.run.status!=='stopping'&&b.status==='paused','请先停止当前讨论')
        s.idleToken=null;finish(r.run,'paused','群目标已暂停')
      }
      g.status=b.status
      broadcast(r,`群目标 V${g.revision} · ${{active:'恢复共享',paused:'暂停推进',completed:'人类确认完成',ended:'已结束'}[g.status]}`)
    },
    goalStart(s,r,ws,b){
      const g=currentGoal(r)
      check(g&&g.revision===b.revision&&g.status==='active'&&g.strategy!=='context'&&b.confirmed===true,'请确认当前目标与推进方式')
      const targets=r.members.filter(m=>!m.removed&&!m.muted&&currentGoal(r,m)).map(m=>m.id)
      check(targets.length,'没有可参与目标的成员')
      const q=begin(r,{text:'请在群目标范围内推进本次工作，核对未解决问题与实际证据，不扩大授权。',targets,mode:targets.length>1?'collab':'auto',toolPolicy:fileMode([g.objective,g.requirements,g.criteria].join('\n'),r)})
      q.goalRun=true;q.mode='collab';q.topicId=q.id;q.originSeq=q.seq
      q.limit=Math.min(q.limit||Infinity,g.turns);q.roundLimit=Math.min(q.roundLimit||Infinity,g.rounds)
      q.deadline=q.started+g.minutes*60000
      // The goal run has its own budget, not ownership of the previous topic.
    },
    opinion(s,r,ws,b){
      check(!pending(r),'讨论状态已变化，请重新发送')
      const text=str(b.text,64000)
      userRow(r,b,text,{author:'user',name:'你',intent:'opinion',topicId:r.topic?.status==='done'?r.topic.id:undefined})
      if(r.topic?.status==='done'){
        const restriction=fileMode(text)
        if(restriction==='chat'||restriction==='inspect'&&r.topic.access==='project')r.topic.access=restriction
      }
    },
    endTopic(s,r,ws,b){check(!pending(r)&&r.topic&&r.topic.id===b.topicId,'请先停止当前讨论');r.topic=null},
    add(s,r,ws,b){addMember(r,b)},
    member(s,r,ws,b){
      if(pending(r))check(b.patch.removed||Object.keys(b.patch).every(k=>k==='muted'),'请先停止讨论再修改成员')
      if(b.patch.reset){
        const m=member(r,b.id)
        check(!s.opening&&!s.live.has(m.id)&&!native.busy?.(m.sessionId),'成员会话正在打开、运行或排队，请结束后再重置')
      }
      updateMember(r,b)
      if(pending(r)&&(b.patch.removed||b.patch.muted)){
        r.run.readyBy=[]
        if(r.run.failures?.some(f=>f.memberId===b.id)){
          for(const f of r.run.failures)if(f.memberId===b.id)resolveFailureRow(r,f,'skipped',b.patch.removed?'成员已移出':'成员已静音')
          r.run.failures=r.run.failures.filter(f=>f.memberId!==b.id)
          if(r.run.status==='paused')r.run.reason=r.run.failures.length?pauseReasonForFailures(r,r.run):'成员状态已变，请核对后继续'
        }
        if(s.idleToken){s.idleToken=null;r.run.reason='成员状态已变，请核对后继续'}
      }
      if(b.patch.removed)s.live.get(b.id)?.controller.abort()
    },
    deleteMember(s,r,ws,b){
      check(!s.opening&&!s.live.has(b.id),'成员会话仍在结束，请稍后重试')
      deleteMember(r,b)
    },
    grant(s,r,ws,b){const m=member(r,b.id);m.grants.push(...ranges(b.ranges,r.messages.length));m.cursor=0},
    settings(s,r,ws,b){if(b.patch.archived)check(!pending(r),'请先停止讨论');settings(r,b.patch);if(r.archived)cancelPending(s)},
    send(s,r,ws,b){
      const items=b.attachments??[]
      check(Array.isArray(items)&&items.length<=8,'一次最多发送 8 个附件')
      if(!items.length){begin(r,b);r.collecting=null;return}
      check((b.channel??'public')==='public'&&!pending(r),'附件仅支持公开群消息')
      const added=store.references(ws,items.map(item=>item.path))
      for(const f of added){f.seq=r.messages.length+1;r.files.push(f)}
      begin(r,{...b,fileIds:[...(b.fileIds||[]),...added.map(f=>f.id)]},new Set(added.map(f=>f.id)))
      r.collecting=null
    },
    control(s,r,ws,b){control(s,b)},
    pin(s,r,ws,b){shared(r,b.seq);r.pins=r.pins.includes(b.seq)?r.pins.filter(n=>n!==b.seq):[...r.pins,b.seq]},
    share(s,r,ws,b){const x=message(r,b.seq);check(x.channel!=='public','已经公开');broadcast(r,x.text,{author:'user',name:'你'})},
    shareReference(s,r,ws,b){
      const [f]=store.references(ws,[b.path])
      f.seq=broadcast(r,`共享文件：${f.name}`,{name:'你',author:'user',fileIds:[f.id]}).seq
      r.files.push(f)
    },
    adopt(s,r,ws,b){const v=r.revisions.find(v=>v.id===b.id);check(v,'版本不存在');r.adopted=v.id;broadcast(r,`已采纳 #${v.seq} 的候选方案`)},
    wait(s,r,ws,b){
      const w=wait(r,b.id,b.target,b.label,b.repeat)
      const x=r.outcomes.findLast(x=>x.author===w.target&&x.epoch===member(r,w.target).epoch&&x.label===w.label&&visible(member(r,w.memberId),r.messages[x.seq-1]))
      if(x&&!pending(r)){begin(r,{text:`检查已提交的「${w.label}」`,targets:[w.memberId]});wake(r,w,x)}
    },
    cancelWait(s,r,ws,b){const w=r.waits.find(w=>w.id===b.id);check(w,'等待不存在');w.status='cancelled'},
    invite(s,r,ws,b){
      const i=r.invites.find(x=>x.id===b.id&&x.status==='pending');check(i&&pending(r)&&i.runId===r.run.id,'邀请已失效')
      if(b.accept)accept(r,i);else i.status='rejected'
      if(r.run.reason==='请处理成员邀请'){r.run.status='running';r.run.reason=''}
    },
  }
  function mutate(s,b){
    const r=s.r,ws=r.workspaceId
    check(!s.live.size||pending(r),'上一轮仍在结束，请稍后重试')
    check(!r.archived||b.action==='settings','请先取消归档')
    if(b.manual&&(b.action==='opinion'||b.action==='control'&&['supplement','respond','opinion'].includes(b.command))){
      check(!String(b.text).trimStart().startsWith('/private'),'请进入私聊')
      if(b.action==='opinion')return mutateHandlers.opinion(s,r,ws,b)
      const targets=b.targets?.includes('all')?r.members.filter(m=>!m.removed&&!m.muted&&r.run?.participants.includes(m.id)).map(m=>m.handle):b.targets
      const ids=b.command==='respond'?manualPlan(r,{...b,targets,mode:'once',toolPolicy:'chat'}).ids:[]
      return control(s,{...b,[approved]:{ids}})
    }
    if((b.channel??'public')==='public'&&(['send','opinion'].includes(b.action)||b.action==='control'&&['supplement','respond','opinion'].includes(b.command))){
      const ai=b[approved]
      if(ai?.action){
        check(!b.fileIds?.length&&!b.attachments?.length&&!b.replyTo,'控制或记录仅支持文字，附件未发送')
        const q=r.run
        if(ai.action==='skip'){
          check(pending(r)&&!q.goalRun&&!q.stages&&ai.ids.every(id=>q.participants.includes(id)),'成员未参与此讨论')
          q.skipped=[...new Set([...(q.skipped||[]),...ai.ids])]
          q.queue=q.queue.filter(id=>!ai.ids.includes(id));q.eligible=q.eligible.filter(id=>!ai.ids.includes(id))
          for(const i of r.invites)if(i.runId===q.id&&i.status==='pending'&&(ai.ids.includes(i.to)||ai.ids.includes(i.from)))i.status='cancelled'
          for(const id of ai.ids)s.live.get(id)?.controller.abort()
          return
        }
        if(['supplement','respond'].includes(ai.action))return control(s,{...b,command:ai.action})
        if(ai.action==='record')return pending(r)?control(s,{...b,command:'opinion'}):mutateHandlers.opinion(s,r,ws,b)
        if(ai.action==='resume')control(s,{...b,command:'supplement'})
      }
      const intent=ai?{kind:ai.action||'talk',tokens:[]}:speech(r,b.text)
      check(intent.kind!=='private','疑似私聊内容，未公开，请点击成员头像进入私聊')
      if(intent.kind==='skip'){
        const q=r.run
        check(pending(r)&&q.channel==='public'&&q.participants.includes(intent.id)&&!q.goalRun&&!q.finalId,'该成员未参与普通讨论')
        q.skipped=[...new Set([...(q.skipped||[]),intent.id])]
        q.queue=q.queue.filter(id=>id!==intent.id);q.eligible=q.eligible.filter(id=>id!==intent.id)
        for(const i of r.invites)if(i.runId===q.id&&i.status==='pending'&&(i.to===intent.id||i.from===intent.id))i.status='cancelled'
        return
      }
      if(['stop','pause','resume'].includes(intent.kind)){
        check(!b.attachments?.length&&!b.fileIds?.length,'控制指令不发送附件')
        if(intent.kind==='stop'&&r.collecting&&!pending(r)){r.collecting=null;return}
        control(s,{...b,command:intent.kind});s.idleToken=null;return
      }
      if(['record','collect'].includes(intent.kind)){
        check(!b.attachments?.length&&!b.fileIds?.length&&!b.replyTo,'仅记录支持文字，请先移除附件或引用')
        if(pending(r)){
          control(s,{...b,command:'opinion'})
          if(r.run.status==='running'){finish(r.run,'paused','等待用户补充');s.idleToken=null}
          return
        }
        if(intent.kind==='collect'&&!r.collecting)r.collecting={tokens:intent.tokens,access:'project'}
        if(r.collecting){const cap=fileMode(b.text,r);if(cap==='chat'||cap==='inspect'&&r.collecting.access==='project')r.collecting.access=cap}
        b={...b,action:'opinion'}
      }else if(intent.kind==='start')b=collected(r,b)
    }
    const handler=Object.hasOwn(mutateHandlers,b.action)?mutateHandlers[b.action]:null
    check(handler,'未知操作')
    handler(s,r,ws,b)
  }
  function privateTool({sessionId,callId,humanText,humanTurn,action,args={}}){
    check(!closed,'插件已停用')
    const parsed=parseDmId(sessionId)
    check(parsed,'此会话不是 Relay Room 成员私聊')
    const {roomId,memberId,generation}=parsed
    const expectedAnchor=makeAnchorId(roomId)
    const ws=rooms.has(roomId)?{id:rooms.get(roomId).r.workspaceId}:store.list().find(w=>w.enabled&&w.rooms.some(x=>x.id===roomId&&x.anchorId===expectedAnchor))
    check(ws,'群聊未开启或已解散')
    const s=open(ws.id,roomId),r=s.r,from=member(r,memberId)
    check(!r.dissolved&&!r.dissolving&&!r.archived&&r.anchorId===expectedAnchor,'群聊已归档或无法使用')
    check(from.generation===generation&&from.sessionId===sessionId,'此会话已不再绑定当前成员')
    if(action==='rosterContext')return rosterPrompt(r,from)+(r.settings.privateLookup!==false?' '+lookupHint:' 私聊查阅群资料已关闭。')
    const boundary=pending(r)&&r.run.channel==='public'&&r.run.participants.includes(from.id)?r.run:null
    const can=readable(r,from,boundary)
    if(action==='goal')return goalView(r,from,can)
    if(Object.hasOwn(lookupActions,action)){
      check(r.settings.privateLookup!==false&&boundary?.mode!=='blind','私聊查阅已关闭或本轮隔离中')
      return lookup(r,from,can,store,action,args)
    }
    if(action==='members'){
      check(Object.keys(args).length===0,'members 不接受参数')
      return directory(r)
    }
    if(action==='publish_files'){
      check(!Object.keys(args).length,'发布附件不接受模型提供的路径或正文')
      const paths=namedAttachments(humanText)
      const op=`dm-files:${from.id}:${from.generation}:${number(humanTurn,1,Number.MAX_SAFE_INTEGER)}`
      str(callId,128)
      const prior=r.messages.find(x=>x.relayOpId===op)
      if(prior)return {status:'已发布，不会重复发送',seq:prior.seq}
      check(!pending(r)&&!s.live.size&&!s.driving&&!s.opening,'请在群讨论结束后重新确认分享')
      const files=store.references(ws.id,paths,true)
      const before=structuredClone(r)
      try{
        const names=files.map(f=>f.name)
        const {seq}=broadcast(r,'共享文件：'+names.join('、'),{author:from.id,name:from.name,fileIds:files.map(f=>f.id),relayOpId:op})
        for(const f of files)r.files.push({...f,seq})
        save(s)
        return {status:'已发布到当前群，未召集成员',seq,names}
      }catch(err){Object.assign(r,before);throw err}
    }
    check(action==='tell_member','未知的私聊协作操作')
    check(r.settings.auto!=='manual','群组设置为仅限人类召集，不能从私聊自动邀请')
    check(Object.keys(args).every(key=>key==='target'||key==='text'),'tell_member 只接受 target 与 text')
    const to=resolve(r,args.target);check(to!==from&&!to.muted,'目标成员不存在、已暂停或不能给自己发起群内请求')
    check(from.canInvite&&to.allowInvites,'成员邀请权限未开启')
    check(explicitRelayIntent(humanText,to.handle),'只有本轮用户明确要求转达给该成员时才能发送群内消息')
    const text=str(args.text,3000)
    check(speech(r,text).kind==='talk'&&!speech(r,text).directed,'请只提供公开正文，接收对象由 target 指定')
    const turn=number(humanTurn,1,Number.MAX_SAFE_INTEGER),op=`dm:${from.id}:${from.generation}:${turn}`
    str(callId,128)
    if(r.ops.includes(op))return {status:'该转达请求已处理，不会重复发送。'}
    check(op.length<=128,'转达请求编号无效')
    check(!pending(r)&&!s.live.size&&!s.driving&&!s.opening,'群聊已有讨论或成员调用正在运行，请结束后再试')
    const before=structuredClone(r)
    try{
      const next=begin(r,{text,targets:[to.handle],channel:'public',mode:'once',access:'chat'},new Set(),{author:from.id,name:from.name,mention:to.handle,relayOpId:op})
      next.nativeTools&&=fileMode(humanText)==='project'
      if(r.settings.auto==='confirm'){
        next.queue=[];next.status='paused';next.reason='请处理成员邀请'
        r.invites.push({id:uuid(),runId:next.id,seq:next.seq,from:from.id,to:to.id,epoch:to.epoch,status:'pending',action:'invite',question:text,back:false,relayed:true})
      }
      r.ops.push(op);r.ops=r.ops.slice(-1000);save(s);schedule(s)
      return {status:r.settings.auto==='confirm'?'已在群内登记转达，等待你确认后才会召集目标成员。':'已在群内发布给目标成员，并排入一次回复；这不代表对方已回复或完成。',seq:next.seq}
    }catch(err){
      for(const key of Object.keys(r))delete r[key]
      Object.assign(r,before);throw err
    }
  }
  const globalActions={
    activeRooms(){
      return [...rooms.values()].filter(s=>s.r.anchorId&&!s.r.dissolved&&!s.r.archived&&s.live.size).map(s=>s.r.anchorId)
    },
    roomIndex(){
      const linked=[...rooms.values()].filter(s=>s.r.anchorId&&!s.r.dissolved&&!s.r.archived)
      const active=linked.filter(s=>s.live.size).map(s=>s.r.anchorId)
      const listed=store.list?.()||[]
      const stamp=listed.map(w=>`${w.id}:${w.enabled?1:0}:${(w.rooms||[]).map(x=>`${x.id}=${x.name}@${x.archived?1:0}`).join(',')}`).join('|')+`#r${releasedSet.size}`
      return {active,anchors:linked.map(s=>s.r.anchorId),stamp}
    },
    async importCandidates(b,ws){
      const rows=await native.importCandidates?.()||[]
      return rows.map(item=>({...item,sameWorkspace:Boolean(ws&&item.workspaceId===ws)}))
    },
    chatWidth(b){return store.chatWidth(b.width)},
    templates(){return store.templates?.({mode:'list'})??[]},
    saveTemplate(b){check(typeof store.templates==='function','当前环境不支持模板管理');return store.templates({mode:'save',template:b.template})},
    deleteTemplate(b){check(typeof store.templates==='function','当前环境不支持模板管理');return store.templates({mode:'delete',id:b.id})},
    resetTemplates(){check(typeof store.templates==='function','当前环境不支持模板管理');return store.templates({mode:'reset'})},
    catalog(){return {workspaces:store.list(),releasedSessions:[...releasedSet]}},
    async list(){
      const workspaces=store.list()
      if(typeof native.workspaceSessionIds==='function'){
        for(const w of workspaces)w.sessionIds=native.workspaceSessionIds(w.id)
      }
      return {workspaces,models:await native.models(),presets:await presetList(),releasedSessions:[...releasedSet]}
    },
    enable(b,ws){
      check(typeof b.enabled==='boolean','无效开关')
      for(const s of rooms.values())if(s.r.workspaceId===ws)check(!pending(s.r)&&!s.live.size&&!s.cleaning&&!s.opening,'请先结束工作区内的操作')
      store.enable(ws,b.enabled);for(const [id,s] of rooms)if(s.r.workspaceId===ws)rooms.delete(id);return true
    },
    async create(b,ws){
      if(b.opId)for(const s of rooms.values())if(s.r.workspaceId===ws&&s.r.ops.includes(b.opId))return view(s)
      const specs=Array.isArray(b.members)?b.members:[]
      const imports=[],prepared=[]
      for(let i=0;i<specs.length;i++){
        const item=specs[i]||{}
        if(item.sourceSessionId){
          check(typeof native.forkMemberSession==='function','当前环境不支持导入对话分支')
          const info=native.inspectImportSource?await native.inspectImportSource(item.sourceSessionId):null
          imports.push({index:i,sourceSessionId:item.sourceSessionId})
          prepared.push({...item,provider:item.provider||info?.model?.provider||'',model:item.model||info?.model?.model||'',effort:item.effort??info?.model?.effort??''})
        }else prepared.push(item)
      }
      if(prepared.some(m=>m.agentPreset))await checkPresets(prepared)
      const r=createRoom(ws,{...b,members:prepared})
      if(b[launchAuth]&&b.settings)settings(r,b.settings)
      b[launchAuth]?.()
      for(const {index} of imports)r.members[index].fresh=false // never replace an interrupted fork with a blank Session
      if(b.opId)r.ops.push(str(b.opId,128));store.save(ws,r);const s=slot(r);await link(s)
      if(imports.length){
        check(r.anchorId&&!r.linkError,r.linkError||'群聊入口绑定失败，未能导入分支')
        s.opening=(s.opening||0)+1
        try{
          for(const {index,sourceSessionId} of imports){
            const m=r.members[index]
            b[launchAuth]?.()
            const forked=await native.forkMemberSession({sourceSessionId,sessionId:m.sessionId,parentSession:r.anchorId,workspaceId:ws,cwd:store.cwd(ws),member:{...m},title:`私聊 · ${m.name} ｜ ${r.name}`,boundary:b[launchAuth]?specs[index].boundary:undefined,validate:b[launchAuth]})
            m.fresh=false;m.provider=forked.provider;m.model=forked.model;m.effort=forked.effort||'';m.agentPreset=forked.agentPreset||m.agentPreset||''
            m.importedFrom={sessionId:sourceSessionId,title:forked.sourceTitle||'',atSeq:forked.atSeq??0,workspaceId:forked.sourceWorkspaceId||'',workspaceTitle:forked.sourceWorkspaceTitle||''}
            save(s)
          }
        }catch(err){
          const failed=imports.map(x=>r.members[x.index]).filter(m=>!m.importedFrom)
          for(const m of failed)m.removed=true
          save(s)
          throw Error(`群「${r.name}」已创建 (${r.id})；已导入：${r.members.filter(m=>m.importedFrom).map(m=>m.name).join('、')||'无'}；未完成：${failed.map(m=>m.name).join('、')}。未发起讨论，请检查已有群，不要重复建群。${err.message}`)
        }finally{s.opening--}
      }
      return view(s)
    },
    async memberHistory(b){return handleMemberSessionRead(b)},
    async memberImage(b){return handleMemberSessionRead(b)},
  }
  async function handleMemberSessionRead(b){
    const parsed=parseDmId(b.sessionId)
    check(parsed,'无效私聊')
    const {roomId,memberId,generation}=parsed
    const expectedAnchor=makeAnchorId(roomId)
    const w=store.list().find(w=>w.enabled&&w.rooms.some(x=>x.id===roomId&&x.anchorId===expectedAnchor))
    check(w,'群聊未开启或已解散')
    const s=open(w.id,roomId),r=s.r,m=member(r,memberId,true)
    if(b.action==='memberHistory'&&b.includeStatus===true&&!r.dissolved&&!r.dissolving&&generation<m.generation)
      return {historical:true,generation,current:m.generation,rows:[],legacy:false}
    check(!m.removed,'成员已退出')
    check(!r.dissolved&&!r.dissolving&&m.generation===generation,'该私聊已不再绑定当前成员')
    if(b.action==='memberImage'){
      check(m.sessionId===b.sessionId,'成员会话不匹配')
      const text=await native.memberReply(m.sessionId,number(b.seq,0,Number.MAX_SAFE_INTEGER))
      check(!closed&&!m.removed&&!r.dissolved&&!r.dissolving&&m.sessionId===b.sessionId,'成员会话已失效')
      return store.generatedImage(text,b.offset)
    }
    const etag=`${r.rev}:${s.version}`
    if(b.since===etag&&!b.before)return null
    if(!m.legacyThrough)return {etag,name:m.name,room:r.name,anchorId:r.anchorId,rows:[],legacy:false}
    const runs=new Set(),asks=new Map()
    if(r.run?.channel==='public'&&r.run.participants.includes(m.id))runs.add(r.run.id)
    for(const x of r.messages)if(x.runId&&x.author===m.id&&visible(m,x))runs.add(x.runId)
    // Legacy invitations predate membership epochs; never carry them into a rejoin.
    for(const i of r.invites)if(i.to===m.id&&(i.epoch??1)===m.epoch&&i.action==='invite'&&i.status==='accepted'&&visible(m,r.messages[i.seq-1])){
      runs.add(i.runId);const list=asks.get(i.seq)||[];list.push(i.question);asks.set(i.seq,list)
    }
    const rows=[]
    for(const x of r.messages){
      if(x.seq>m.legacyThrough||!visible(m,x)||!runs.has(x.runId)||x.seq>=(b.before??Infinity))continue
      if(x.author!=='user'&&x.author!==m.id&&!asks.has(x.seq))continue
      rows.push({seq:x.seq,at:x.at,name:x.name,text:x.text,mine:x.author==='user',requests:asks.get(x.seq),
        files:(x.fileIds||[]).map(id=>r.files.find(f=>f.id===id&&visible(m,r.messages[f.seq-1]))?.name).filter(Boolean)})
    }
    return {etag,name:m.name,room:r.name,anchorId:r.anchorId,rows:rows.slice(-50),more:rows.length>50,legacy:true}
  }
  async function handleDissolve(s,r,ws,b){
    check(!s.cleaning&&!pending(r)&&!s.live.size&&!s.driving&&!s.opening,'请先结束讨论及正在打开的会话')
    s.cleaning=true
    try{
      const ids=await native.ownedSessions(r,store.cwd(ws),releasedSet)
      const anchor=makeAnchorId(r.id)
      const memberIds=ids.filter(id=>id!==anchor)
      if(b.action==='dissolvePreview')return {ids,anchorId:anchor,memberIds,rev:r.rev}
      check(b.rev===r.rev&&!closed,'群聊已变化，请重新确认')
      if(b.action==='dissolveStart'){
        const mode=b.mode??'delete'
        check(['delete','show','archive'].includes(mode),'无效的成员私聊处理方式')
        const expected=mode==='delete'?ids:ids.filter(id=>id===anchor)
        check(b.confirmed===true&&JSON.stringify(expected)===JSON.stringify(b.ids),'删除范围变化，请重新确认')
        if(mode!=='delete'&&memberIds.length){
          const titles={}
          for(const m of r.members){
            if(m.sessionId&&memberIds.includes(m.sessionId))titles[m.sessionId]=`${m.name}（原「${r.name}」成员）`
          }
          const released=await native.releaseSessions?.({workspaceId:ws,cwd:store.cwd(ws),sessionIds:memberIds,titles})??memberIds
          addReleased(released)
        }
        r.dissolveMode=mode
        r.dissolving=true;save(s);return {rev:r.rev,releasedSessions:[...releasedSet]}
      }
      check(r.dissolving&&!ids.length,'仍有群会话未删除，请重新进入管理继续解散')
      const retained={...r,dissolved:true,dissolving:false,archived:true,members:[],deletedSessions:[],messages:r.messages.filter(x=>x.channel==='public'),waits:[],invites:[],run:null}
      store.save(ws,retained);Object.assign(r,retained);return {dissolved:true,releasedSessions:[...releasedSet]}
    }finally{s.cleaning=false}
  }
  const roomReadActions={
    cancelRecognition(s,r,ws,b){
      if(b.requestId&&b.requestId===s.recognitionId){s.recognizing?.abort();s.proposal=null}
      return {cancelled:!!b.requestId&&b.requestId===s.recognitionId}
    },
    async recognize(s,r,ws,b){
      check(b.rev===r.rev&&!r.archived&&!s.recognizing&&(!pending(r)||r.run.channel==='public'),'群聊已变化或正在识别')
      check((b.channel??'public')==='public'&&!b.access&&!String(b.text).trimStart().startsWith('/private'),'请进入私聊')
      const controller=s.recognizing=new AbortController(),run=r.run
      s.recognitionId=b.requestId
      s.proposal=null
      try{
        if(run?.status==='stopping'){
          try{await bounded(controller.signal,2500,()=>s.driveJob)}catch{controller.signal.throwIfAborted();return {clarify:true,reason:'上轮仍在停止，草稿已保留，请在停止完成后重试'}}
        }
        controller.signal.throwIfAborted()
        const stamp=routeStamp(r)
        const proposal=await infer(native,r,b,{text:str(b.text||'',64000,true),access:b.toolPolicy??r.settings.defaultPolicy??'project'},controller.signal)
        controller.signal.throwIfAborted()
        check(!closed&&stamp===routeStamp(r)&&rooms.get(r.id)===s&&!r.dissolving&&!r.dissolved,'群聊已变化，请重新发送')
        if(proposal.clarify||proposal.manual||proposal.goalDraft)return proposal
        if(b.selection==='opinion'&&proposal.action!=='record')return {clarify:true,reason:'已选择仅发表意见，识别结果不一致'}
        if(!proposal.action)plan(r,{...b,action:'send',previewOnly:true,[approved]:proposal})
        const ticket=uuid()
        s.proposal={ticket,stamp,key:intentKey(b),until:Date.now()+120000,proposal}
        return {...proposal,ticket}
      }finally{s.recognizing=null}
    },
    preview(s,r,ws,b){
      check(b.rev===r.rev,'群聊已更新，请刷新后重试')
      if(String(b.text).trimStart().startsWith('/private'))return {kind:'private'}
      if(native.classify)return b.manual?{kind:'manual'}:{smart:true}
      const intent=speech(r,b.text)
      if(b.intentOnly||!['start','talk'].includes(intent.kind))return {kind:intent.kind,memberId:intent.id}
      const base=plan(r,{...(intent.kind==='start'?collected(r,b):b),action:'send',channel:'public',previewOnly:true})
      return {...base,messageLimit:fileMode(base.text,r)}
    },
    async pastSessions(s,r,ws,b){
      const m=member(r,b.id,true),generation=m.generation
      if(!m.removed&&generation<=1)return []
      const rows=await native.pastSessions({workspaceId:ws,cwd:store.cwd(ws),roomId:r.id,memberId:m.id,generation,includeCurrent:!!m.removed})
      check(!closed&&rooms.get(r.id)===s&&!r.dissolving&&!r.dissolved&&generation===m.generation,'群聊或成员会话已变化，请刷新')
      const byId=new Map((m.pastSessions||[]).map(x=>[x.id,{...x,status:'missing'}]))
      for(const row of rows)byId.set(row.id,{...(row.generation===m.generation?{name:m.name,model:m.model}:{}),...byId.get(row.id),...row})
      return [...byId.values()].sort((a,b)=>b.generation-a.generation)
    },
    async privateSession(s,r,ws,b){
      const m=member(r,b.id)
      check(!r.archived && r.anchorId===makeAnchorId(r.id),'群聊已归档或尚未绑定')
      return {sessionId:await bind(s,m)}
    },
    async link(s){await link(s);return view(s)},
    heartbeat(s){s.beat=Date.now();return true},
    async verifyOutput(s,r,ws,b){
      const row=shared(r,b.seq)
      check(row.output&&(b.index==null||Number.isSafeInteger(b.index)),'原生记录已变化或不可用，请回到成员会话核对')
      const file=b.index==null?null:row.output.files?.[b.index]
      check(b.index==null||file,'原生记录已变化或不可用，请回到成员会话核对')
      try{
        check(await native.verifyOutput(row.output,row.turn,b.index),'原生记录已变化或不可用，请回到成员会话核对')
        return file?{mode:'native',path:file.path}:{mode:'native'}
      }catch(err){
        if(err?.message==='原生记录已变化或不可用，请回到成员会话核对')throw err
        if(!file)throw Error('成员原生会话日志损坏或不可用，无法查看变更差异')
        check(typeof store.deliveredFile==='function','成员原生会话日志损坏或不可用，无法核对原文件')
        return {mode:'fallback',path:store.deliveredFile(ws,file.path)}
      }
    },
    generatedImage(s,r,ws,b){
      const row=shared(r,b.seq)
      check(row.author!=='user'&&row.author!=='system'&&row.turn!=null,'仅预览成员已发布的图片')
      return store.generatedImage(row.text,b.offset)
    },
    resolveReferences(s,r,ws,b){
      check(Array.isArray(b.items)&&b.items.length<=8,'一次最多选择 8 个文件')
      return store.references(ws,b.items.map(x=>x.name),true,b.items).map(f=>f.path)
    },
    referencePath(s,r,ws,b){
      const f=r.files.find(x=>x.id===b.id&&x.kind==='reference');check(f,'文件引用不可用')
      const [current]=store.references(ws,[f.path]);return path.join(store.cwd(ws),current.path)
    },
    download(s,r,ws,b){const f=r.files.find(x=>x.id===b.id);check(f,'文件不存在');return {name:f.name,base64:store.getFile(ws,r.id,f).toString('base64')}},
    export(s,r,ws){
      const content=r.messages.filter(x=>x.channel==='public').map(x=>`### #${x.seq} ${x.name} · ${new Date(x.at).toISOString()}\n\n${x.text}`).join('\n\n')
      return {path:store.exportFile(ws,r.id,`chat-${Date.now()}.md`,content)}
    },
  }
  async function rpc(b){
    check(!closed,'插件已停用')
    const ws=b.workspaceId
    if(Object.hasOwn(globalActions,b.action))return globalActions[b.action](b,ws)
    const s=open(ws,b.roomId),r=s.r
    check(!r.dissolved,'此群已解散')
    if(b.action==='memberSessions'){
      const m=member(r,b.id,true)
      const ids=await native.memberOwnedSessions?.({roomId:r.id,memberId:m.id,generation:m.generation,cwd:store.cwd(ws),exclude:releasedSet})??[]
      return {ids,rev:r.rev,busy:ids.some(id=>native.busy?.(id))}
    }
    if(b.action==='dissolvePreview'||b.action==='dissolveStart'||b.action==='dissolveFinish')return handleDissolve(s,r,ws,b)
    if(b.action==='get')return view(s,b.since)
    check(!s.cleaning&&!r.dissolving,'正在解散，请从群管理继续完成清理')
    if(Object.hasOwn(roomReadActions,b.action))return roomReadActions[b.action](s,r,ws,b)
    check(b.action==='quickImport'||b.action==='recoverMember'||Object.hasOwn(mutateHandlers,b.action),'未知操作，请重载插件或刷新页面后重试')
    const op=str(b.opId,128)
    if(b.action==='recoverMember'){
      if(r.ops.includes(op))return view(s)
      check(!r.archived&&!r.dissolving&&!r.dissolved,'群聊已归档或正在解散')
      const q=r.run
      check(q&&q.id===b.runId&&q.status==='paused','当前讨论状态已变化，请刷新后重试')
      check(!s.live.size&&!s.driving&&!s.opening,'请等待当前发言完成后再操作')
      check(!q.deadline||Date.now()<q.deadline,'讨论已超时，请停止后重新发起')
      const m=member(r,b.memberId)
      const entry=(q.failures||[]).find(f=>f.memberId===m.id)
      check(entry,'该成员当前无需恢复')
      const mode=b.mode
      check(['retry','switchModel','skip','reset'].includes(mode),'未知恢复操作')
      let selectedRoute=null,selectedEffort=''
      if(mode==='switchModel'||(mode==='reset'&&b.provider&&b.model)){
        check(b.provider&&b.model,'请选择要切换的模型')
        const catalog=await native.models()
        selectedRoute=catalog.find(x=>x.provider===b.provider&&x.model===b.model)
        check(selectedRoute,'所选模型当前不可用')
        selectedEffort=str(b.effort||'',256,true)
        check(!selectedEffort||selectedRoute.efforts.includes(selectedEffort),'所选推理强度不支持该模型')
      }
      if(mode==='switchModel'){
        check(!m.muted,'成员已静音，请先取消静音或选择跳过')
        if(!m.fresh&&native.selectMemberModel){
          s.opening=(s.opening||0)+1
          try{
            await native.selectMemberModel(r,m,{provider:selectedRoute.provider,model:selectedRoute.model,effort:selectedEffort},()=>check(!closed&&rooms.get(r.id)===s&&r.run===q&&q.status==='paused'&&!s.live.size&&!s.driving&&!m.removed,'群聊状态已变化'))
          }catch(err){
            if(/SESSION_DATA_CORRUPT|SessionFormatError|stored log is corrupt|skips its policy attempt sequence/i.test(String(err?.message||''))){
              throw Error('该成员底层会话日志已损坏，无法直接切换模型，请点击「重置会话并重试」创建新会话。')
            }
            throw err
          }finally{s.opening--}
        }
        check(!closed&&rooms.get(r.id)===s&&r.run===q&&q.status==='paused'&&!s.live.size&&!s.driving&&!m.removed,'群聊状态已变化，请刷新后重试')
        m.provider=selectedRoute.provider;m.model=selectedRoute.model;m.effort=selectedEffort
        resolveFailureRow(r,entry,'switched',`已切换为 ${selectedRoute.model} 并重试`)
        q.failures=q.failures.filter(f=>f.memberId!==m.id)
        q.queue=[m.id,...q.queue.filter(id=>id!==m.id)]
        q.status='running';q.reason='';s.idleToken=null
      }else if(mode==='retry'){
        check(!m.muted,'成员已静音，请先取消静音或选择跳过')
        resolveFailureRow(r,entry,'retried','已重新尝试')
        q.failures=q.failures.filter(f=>f.memberId!==m.id)
        q.queue=[m.id,...q.queue.filter(id=>id!==m.id)]
        q.status='running';q.reason='';s.idleToken=null
      }else if(mode==='reset'){
        check(!m.muted,'成员已静音，请先取消静音或选择跳过')
        check(!native.busy?.(m.sessionId),'成员私聊正在运行或排队，请稍后再重置')
        if(m.sessionId&&!m.fresh){
          m.pastSessions=[...(m.pastSessions||[]),{id:m.sessionId,generation:m.generation,endedAt:Date.now(),name:m.name,model:m.model}]
        }
        m.generation++
        Object.assign(m,{sessionId:makeDmId(r.id,m.id,m.generation),fresh:true,cursor:0,ledger:[],legacyThrough:0})
        if(selectedRoute){m.provider=selectedRoute.provider;m.model=selectedRoute.model;m.effort=selectedEffort}
        if(q.epochs)q.epochs[m.id]=m.epoch+':'+m.generation
        resolveFailureRow(r,entry,'reset',selectedRoute?`已重置会话并切换为 ${selectedRoute.model} 重试`:'已重置会话并重试')
        q.failures=q.failures.filter(f=>f.memberId!==m.id)
        q.queue=[m.id,...q.queue.filter(id=>id!==m.id)]
        q.status='running';q.reason='';s.idleToken=null
      }else if(mode==='skip'){
        resolveFailureRow(r,entry,'skipped','已跳过本轮发言')
        q.failures=q.failures.filter(f=>f.memberId!==m.id)
        q.queue=q.queue.filter(id=>id!==m.id)
        q.initial=q.initial.filter(id=>id!==m.id)
        q.skipped=[...new Set([...(q.skipped||[]),m.id])]
        if(!q.passed.includes(m.id))q.passed.push(m.id)
        if(['read','write'].includes(q.access)&&!q.queue.some(id=>q.initial.includes(id))&&!q.failures.some(f=>q.initial.includes(f.memberId))){q.access='chat';q.paths=[]}
        if(q.failures.length){
          q.reason=pauseReasonForFailures(r,q)
        }else{
          const activeOther=id=>id!==m.id&&!q.blocked?.includes(id)&&!q.skipped?.includes(id)&&r.members.some(x=>x.id===id&&!x.removed&&(!x.muted||q.initial.includes(id)))
          const hasNextStage=Boolean(q.stages&&q.stages.slice(q.stage+1).some(st=>st.ids.some(activeOther)))
          const hasMoreRounds=multi(q.mode)&&q.participants.some(id=>activeOther(id)&&!q.passed.includes(id))
          if(q.queue.some(activeOther)||hasNextStage||hasMoreRounds){
            q.status='running';q.reason='';s.idleToken=null
          }else{
            finish(q,'done',`已跳过 ${m.name}，本轮结束`)
          }
        }
      }
      r.ops.push(op);r.ops=r.ops.slice(-1000);save(s)
      if(q.status==='running'){
        if(q.goalRevision&&q.goalRevision===r.goal?.revision&&['blocked','paused'].includes(r.goal.status)){r.goal.status='active';save(s)}
        schedule(s)
      }
      return view(s)
    }
    if(b.action==='add'&&b.member?.agentPreset)await checkPresets([b.member])
    if(b.action==='member'&&b.patch?.agentPreset)await checkPresets([b.patch])
    if(b.action==='quickImport'&&b.agentPreset)await checkPresets([b])
    if(b.action==='quickImport'){
      if(r.ops.includes(op)){
        const found=r.members.find(x=>!x.removed&&x.importedFrom?.opId===op)||r.members.findLast(x=>!x.removed&&x.importedFrom?.sessionId===b.sourceSessionId)
        return {room:view(s),member:found?{id:found.id,name:found.name,provider:found.provider,model:found.model,effort:found.effort||''}:null}
      }
      check(!r.archived&&r.anchorId===makeAnchorId(r.id),'群聊已归档或尚未绑定')
      check(typeof native.forkMemberSession==='function','当前环境不支持导入对话分支')
      const sourceSessionId=str(b.sourceSessionId,128)
      const info=native.inspectImportSource?await native.inspectImportSource(sourceSessionId):null
      const id=uuid(),sessionId=makeDmId(r.id,id,1)
      const initialName=uniqueMemberName(r,b.name||info?.title||info?.model?.model||'分支成员')
      s.opening=(s.opening||0)+1
      try{
        const forked=await native.forkMemberSession({sourceSessionId,sessionId,parentSession:r.anchorId,workspaceId:ws,cwd:store.cwd(ws),member:{name:initialName,agentPreset:b.agentPreset,provider:b.provider||info?.model?.provider||'',model:b.model||info?.model?.model||'',effort:b.effort??info?.model?.effort??''},title:`私聊 · ${initialName} ｜ ${r.name}`})
        check(!closed&&rooms.get(r.id)===s&&!r.archived&&!r.dissolving&&!r.dissolved,'群聊状态已变化，请重试')
        if(r.ops.includes(op)){
          const found=r.members.find(x=>!x.removed&&x.importedFrom?.opId===op)||r.members.findLast(x=>!x.removed&&x.importedFrom?.sessionId===sourceSessionId)
          return {room:view(s),member:found?{id:found.id,name:found.name,provider:found.provider,model:found.model,effort:found.effort||''}:null}
        }
        const finalName=uniqueMemberName(r,initialName)
        const added=addMember(r,{id,member:{name:finalName,agentPreset:forked.agentPreset||b.agentPreset,provider:forked.provider,model:forked.model,effort:forked.effort||''},history:'none',shareGoal:true,shareGoalHistory:false,imported:{sessionId:sourceSessionId,title:forked.sourceTitle||'',atSeq:forked.atSeq??0,workspaceId:forked.sourceWorkspaceId||'',workspaceTitle:forked.sourceWorkspaceTitle||'',opId:op}})
        r.ops.push(op);r.ops=r.ops.slice(-1000);save(s)
        return {room:view(s),member:{id:added.id,name:added.name,provider:added.provider,model:added.model,effort:added.effort||''}}
      }finally{s.opening--}
    }
    if(r.ops.includes(op)||b.action==='post'&&r.messages.some(x=>x.delivery?.opId===op))return view(s)
    if(b.action==='add'&&b.sourceSessionId){
      check(b.rev===r.rev,'群聊已更新，请刷新后重试')
      check(!r.archived&&r.anchorId===makeAnchorId(r.id)&&!b.restoreId,'群聊已归档、未绑定或不支持与重新加入同时导入分支')
      check(typeof native.forkMemberSession==='function','当前环境不支持导入对话分支')
      const sourceSessionId=str(b.sourceSessionId,128)
      const id=uuid(),sessionId=makeDmId(r.id,id,1)
      const draftMember={...(b.member||{}),provider:b.member?.provider||'',model:b.member?.model||''}
      addMember(structuredClone(r),{...b,id,member:draftMember})
      s.opening=(s.opening||0)+1
      try{
        const forked=await native.forkMemberSession({sourceSessionId,sessionId,parentSession:r.anchorId,workspaceId:ws,cwd:store.cwd(ws),member:draftMember,title:`私聊 · ${str(draftMember.name,32)} ｜ ${r.name}`,boundary:b[launchAuth]?draftMember.boundary:undefined,validate:b[launchAuth]})
        check(!closed&&rooms.get(r.id)===s&&!r.archived&&!r.dissolving&&!r.dissolved&&b.rev===r.rev,'群聊状态已变化，请刷新后重试')
        addMember(r,{...b,id,member:{...draftMember,agentPreset:forked.agentPreset||draftMember.agentPreset,provider:forked.provider,model:forked.model,effort:forked.effort||''},imported:{sessionId:sourceSessionId,title:forked.sourceTitle||'',atSeq:forked.atSeq??0,workspaceId:forked.sourceWorkspaceId||'',workspaceTitle:forked.sourceWorkspaceTitle||''}})
        r.ops.push(op);r.ops=r.ops.slice(-1000);save(s)
        return view(s)
      }finally{s.opening--}
    }
    if(b.action==='send'&&native.classify&&(b.channel??'public')==='public'){
      if(b.manual){
        check(!b.ticket&&!b.access&&!String(b.text).trimStart().startsWith('/private'),'手动发送参数不正确')
        b={...b,asReply:false,topicId:null,[approved]:manualPlan(r,b)}
      }else check(b.ticket,'请先智能识别本条消息')
    }
    if(b.ticket){
      const p=s.proposal
      check(b.action==='send'&&p&&p.ticket===b.ticket&&p.key===intentKey(b)&&p.until>Date.now()&&p.stamp===routeStamp(r),'识别计划已过期或内容已更改，请重新发送')
      const proposal=b.order?{...p.proposal,stages:reorder(p.proposal.stages,b.order)}:p.proposal
      b={...b,rev:r.rev,asReply:false,topicId:null,[approved]:proposal};s.proposal=null
    }
    check(b.rev===r.rev || b.action==='post'||b.action==='delivery'&&['cancel','retry'].includes(b.command)||(b.action==='control'&&['stop','respond','opinion','supplement'].includes(b.command)&&b.runId&&b.runId===r.run?.id),'群聊已更新，请刷新后重试')
    let deleteTarget=null,deleteSessionIds=[]
    if(b.action==='deleteMember'){
      const m=member(r,b.id,true)
      check(m.removed,'仅可删除已移出的历史成员')
      const mode=b.sessionAction??'none'
      check(['none','delete','show','archive'].includes(mode),'无效的私聊处理方式')
      deleteSessionIds=await native.memberOwnedSessions?.({roomId:r.id,memberId:m.id,generation:m.generation,cwd:store.cwd(ws),exclude:releasedSet})??[]
      check(!closed&&rooms.get(r.id)===s&&!r.dissolving&&!r.dissolved&&b.rev===r.rev,'群聊已更新，请刷新后重试')
      if(mode==='none')check(!deleteSessionIds.length,'该历史成员仍有未处理的私聊会话，请刷新后重试')
      if(mode==='delete')check(!deleteSessionIds.some(id=>native.busy?.(id)),'该成员私聊正在运行或排队中，请先停止后再删除')
      deleteTarget={id:m.id,name:m.name,sessionId:m.sessionId,mode}
    }
    const before=structuredClone(r)
    try{
        mutate(s,b)
        if(deleteTarget?.mode==='delete'&&deleteSessionIds.length){
          r.deletedSessions=[...new Set([...(r.deletedSessions||[]),...deleteSessionIds])]
        }
        r.ops.push(op);r.ops=r.ops.slice(-1000);save(s)
        if(b.action==='control'&&['resume','implement','pause'].includes(b.command))s.idleToken=null
    }catch(e){
      // Preserve references held by in-flight turns while rolling back rejected edits.
      for(const m of before.members){const orig=r.members.find(x=>x.id===m.id);if(orig)Object.assign(orig,m)}
      before.members=before.members.map(m=>r.members.find(x=>x.id===m.id)||m)
      if(before.run && before.run.id===r.run?.id)before.run=Object.assign(r.run,before.run)
      Object.assign(r,before);throw e
    }
    if(r.name!==before.name)await link(s)
    if(b.action==='settings'&&b.patch?.archived!==undefined&&r.anchorId===makeAnchorId(r.id)){
      await native.setSessionArchived?.(r.anchorId,!!r.archived)
    }
    let handledSessions=[]
    if(b.action==='member'&&b.patch?.removed&&['show','archive'].includes(b.patch.sessionAction)){
      const m=member(r,b.id,true)
      const ids=await native.memberOwnedSessions?.({roomId:r.id,memberId:m.id,generation:m.generation,cwd:store.cwd(ws),exclude:releasedSet})??[]
      if(ids.length){
        const titles={[m.sessionId]:`${m.name}（原「${r.name}」成员）`}
        const released=await native.releaseSessions?.({workspaceId:ws,cwd:store.cwd(ws),sessionIds:ids,titles})??ids
        addReleased(released)
        handledSessions=released
        m.sessionReleased=true;save(s)
      }
    }else if(b.action==='member'&&b.patch?.removed&&b.patch.sessionAction==='delete'){
      const m=member(r,b.id,true)
      m.sessionReleased=true;save(s)
    }else if(deleteTarget&&['show','archive'].includes(deleteTarget.mode)&&deleteSessionIds.length){
      const titles={[deleteTarget.sessionId]:`${deleteTarget.name}（原「${r.name}」成员）`}
      const released=await native.releaseSessions?.({workspaceId:ws,cwd:store.cwd(ws),sessionIds:deleteSessionIds,titles})??deleteSessionIds
      addReleased(released)
      handledSessions=released
    }
    if(b.command!=='apply')s.beat=Date.now()
    s.wake?.();schedule(s);drain(s);return handledSessions.length?{...view(s),releasedSessions:[...releasedSet],handledSessions}:view(s)
  }
  async function dispose(){closed=true;for(const s of rooms.values()){s.recognizing?.abort();s.dispatch?.abort()}for(const s of rooms.values())if(pending(s.r)){stop(s);try{save(s)}catch{}}
    await Promise.allSettled([...jobs]);await native.dispose();store.dispose()}
  const proposals=new Map()
  const visibleConfig=m=>{
    const live=m.sessionId&&native.memberRoute?.(m.sessionId)
    return {name:m.name,agentPreset:live?.agentPreset||m.agentPreset||'',provider:live?.provider??m.provider,model:live?.model??m.model,effort:live?live.reasoningEffort||'':m.effort||'',hint:m.hint||''}
  }
  const memberOptions=['name','provider','model','effort','hint','muted','canInvite','allowInvites','canDirect']
  function checkedRoute(m,catalog){
    const route=catalog.find(x=>x.provider===m.provider&&x.model===m.model)
    check(route,'请从 catalog 选择实际可用模型')
    check(!m.effort||route.efforts?.includes(m.effort),'所选模型不支持该推理强度')
  }
  async function resolveMembers(input,sessionId,r,catalog,validate,lookup){
    check(!(input.templateId&&input.reuseRoomId),'模板和复用群只能选择一种')
    let specs=[]
    if(input.templateId){
      const tpl=store.templates?.({mode:'list'})?.find(t=>t.id===input.templateId)
      check(tpl,'模板不可用');specs=tpl.members.map(visibleConfig)
    }else if(input.reuseRoomId)specs=lookup(input.reuseRoomId).members.filter(m=>!m.removed).map(visibleConfig)
    const replaced=new Set(),baseCount=specs.length
    for(const item of input.members||[]){
      check(item&&Object.keys(item).every(k=>[...memberOptions,'agentPreset','source','sourceSessionId','replace'].includes(k)),'成员字段无效')
      if(!item.replace){specs.push(item);continue}
      const i=specs.findIndex((m,j)=>j<baseCount&&m.name===item.replace)
      check(i>=0&&!replaced.has(i),'找不到可替换的成员或重复指定');replaced.add(i)
      const {replace,...patch}=item
      const branch=patch.sourceSessionId||['current','session'].includes(patch.source)
      specs[i]={...(branch?{name:replace,hint:specs[i].hint}:specs[i]),...(patch.model?{effort:''}:{}),...patch}
    }
    const sources=new Map(),taken={members:[...(r?.members||[])]},out=[],presets=await presetList()
    for(const [i,spec] of specs.entries()){
      const source=spec.source??(spec.sourceSessionId?'session':'new')
      check(['new','current','session'].includes(source)&&(!spec.sourceSessionId||source==='session'),'成员来源冲突')
      const id=source==='current'?sessionId:source==='session'?str(spec.sourceSessionId,128):null
      if(id&&!sources.has(id)){
        check(native.inspectImportSource&&native.forkMemberSession,'当前环境不支持原生分支')
        sources.set(id,await native.inspectImportSource(id));validate()
      }
      const info=sources.get(id)
      if(id)check(info&&Number.isSafeInteger(info.atSeq),'来源会话没有安全分支点')
      check(!!spec.model===!!spec.provider,'提供方和模型须成对指定')
      const route=spec.model?spec:info?.model||catalog[i%catalog.length]
      check(route,'没有可用模型')
      const name=spec.name?str(spec.name,32):uniqueMemberName(taken,info?.title||route.model)
      const m={name:taken.members.some(x=>x.handle.toLowerCase()===name.toLowerCase())?uniqueMemberName(taken,name):name,
        source,provider:route.provider,model:route.model,effort:spec.effort??(info?.model?.model===route.model&&info.model.provider===route.provider?info.model.effort:'')??'',hint:spec.hint??''}
      for(const key of memberOptions.slice(5))if(spec[key]!==undefined){check(typeof spec[key]==='boolean','成员权限须为开关');m[key]=spec[key]}
      if(info)Object.assign(m,{sourceSessionId:id,sourceTitle:info.title,sourceWorkspaceTitle:info.sourceWorkspaceTitle,boundary:{atSeq:info.atSeq,preset:info.preset,sourceWorkspaceId:info.sourceWorkspaceId}})
      m.agentPreset=spec.agentPreset||(presets.length?info?.preset||presets.find(x=>x.isDefault)?.id:'')||''
      if(m.agentPreset)check(presets.some(p=>p.id===m.agentPreset),'请从 catalog.presets 选择可用的会话模式')
      checkedRoute(m,catalog);taken.members.push({handle:m.name});out.push(m)
    }
    return out
  }
  async function launch({workspaceId,sessionId,text,turn,callId,validate,input={}}){
    validate()
    const catalog=await native.models()
    validate()
    const scope=JSON.stringify([workspaceId,sessionId])
    const confirmed=input.action==='confirm'
    const previous=proposals.get(scope)
    if(previous&&turn>previous.turn&&text.trim()!==previous.phrase)proposals.delete(scope)
    if(!confirmed&&!['catalog','sessions','inspect_session','room_info'].includes(input.action))proposals.delete(scope)
    if(confirmed){
      const saved=proposals.get(scope)
      check(saved&&saved.until>Date.now()&&text.trim()===saved.phrase&&turn>saved.turn,'需要本人在本会话回复有效确认短语')
      proposals.delete(scope);input=saved.input
    }
    const origin=workspaceId,workspaces=store.list()
    workspaceId=input.workspaceId||origin
    const ws=workspaces.find(w=>w.id===workspaceId)
    check(ws&&!ws.error,ws?.error||'工作区不可用')
    const opId=str('launch:'+sessionId+':'+number(turn,0,Number.MAX_SAFE_INTEGER),128)
    const lookup=id=>{
      const room=ws.enabled&&ws.rooms.some(x=>x.id===id)&&open(workspaceId,id).r
      check(room&&!room.dissolved&&!room.dissolving,'当前工作区未找到此群');return room
    }
    const explicitModes=['once','sequence','parallel','discuss','refine','collab']
    const policyLevels=['chat','inspect','project']
    const {action,roomId}=input
    if(['catalog','sessions','inspect_session','room_info'].includes(action)){
      check(/群|模型|成员|模板|会话|分支|对话|relay room|session|group/iu.test(text),'请明确要求查询群聊、会话、模板或模型')
      if(workspaceId!==origin)check(/跨|其他|其它|别的|工作区|workspace/iu.test(text)||ws.title&&text.includes(ws.title),'请明确授权查询其他工作区')
      if(action==='catalog')return {workspaceId,workspaces:workspaces.map(({id,title})=>({id,title})),models:catalog,presets:await presetList(),templates:store.templates?.({mode:'list'})??[],rooms:!ws.enabled?[]:ws.rooms.map(({id,name})=>{
        const r=rooms.get(id)?.r??store.load(workspaceId,id)
        return {id,name,archived:r.archived,status:r.run?.status,members:r.members.filter(m=>!m.removed).map(m=>{const {name,provider,model,effort,agentPreset}=visibleConfig(m);return {name,provider,model,effort,agentPreset}})}
      })}
      if(action==='room_info'){
        const r=lookup(roomId)
        return {roomId,name:r.name,settings:r.settings,members:directory(r).map(x=>({...x,...visibleConfig(member(r,x.id))}))}
      }
      const id=input.sourceSessionId||sessionId
      if(action==='inspect_session'){
        const info=await native.inspectImportSource(id);validate()
        check(id===sessionId||info.sourceWorkspaceId===workspaceId,'请明确指定来源工作区')
        return {id,...info}
      }
      const offset=number(input.offset??0,0,Number.MAX_SAFE_INTEGER),query=str(input.query??'',160,true).toLowerCase()
      const list=(await native.importCandidates()).filter(x=>x.workspaceId===workspaceId),items=[]
      let next=offset
      while(next<list.length&&next-offset<40&&items.length<12){
        validate();const item=list[next++]
        try{
          const info=await native.inspectImportSource(item.id)
          if(info.sourceWorkspaceId!==workspaceId||![info.title,item.id,info.model?.model].some(v=>String(v||'').toLowerCase().includes(query)))continue
          items.push({id:item.id,current:item.id===sessionId,createdAt:item.createdAt,...info})
        }catch{/* blank, deleted or unavailable */}
      }
      validate();return {workspaceId,items,nextOffset:next<list.length?next:null}
    }
    let parsed,selectedMode,selectedPolicy
    if(action){
      check(['create','send','add','remove','results','pause','resume','stop','update_member','grant','settings'].includes(action),'无效群聊操作')
      const r=action==='create'?null:lookup(roomId)
      if(!confirmed&&workspaceId!==origin)check(/跨|其他|其它|别的|工作区|workspace/iu.test(text)||ws.title&&text.includes(ws.title),'请明确指定目标工作区')
      const stamp=()=>r?JSON.stringify([['pause','stop','resume','results'].includes(action)?null:r.rev,r.run?.id,r.members.map(m=>[m.id,m.epoch,m.generation,m.removed,m.muted,visibleConfig(m)])]):null
      if(confirmed)check(input.stamp===stamp()&&input.path===store.cwd(workspaceId),'参与者、工作区或讨论已改变，请重新确认')
      if(!confirmed){
        check(!input.members&&!input.templateId&&!input.reuseRoomId||['create','add'].includes(action),'请将成员配置用于 create 或 add，修改单人使用 update_member 和 patch')
        check(!input.sourceSessionId,'请在 members 内指定分支来源')
        check(!(input.topic||input.text)||['create','send'].includes(action),'正文或主题仅适用于建群或群消息')
        check(input.toolPolicy===undefined||['create','send'].includes(action),'工具权限仅适用于建群或群消息')
        if(input.toolPolicy!==undefined)check(policyLevels.includes(input.toolPolicy),'无效工具权限，可选 project / inspect / chat')
      }
      const members=confirmed?input.members:['create','add'].includes(action)?await resolveMembers(input,sessionId,r,catalog,validate,lookup):[]
      validate()
      const rawTargets=(input.targets||[]).map(n=>str(n,32))
      const targets=['send','create'].includes(action)
        ?[...new Set(rawTargets.flatMap(n=>/^@?all$/i.test(n)
          ?(r?r.members.filter(m=>!m.removed&&!m.muted).map(m=>m.name):members.filter(m=>!m.muted).map(m=>m.name))
          :[r?resolve(r,n).name:n]))]
        :rawTargets.map(n=>r?resolve(r,n).name:n)
      for(const m of members){
        checkedRoute(m,catalog)
        if(!confirmed&&m.sourceSessionId&&m.sourceSessionId!==sessionId&&m.boundary.sourceWorkspaceId!==origin)check(/跨|其他|其它|别的|工作区|workspace/iu.test(text)||m.sourceWorkspaceTitle&&text.includes(m.sourceWorkspaceTitle),'请明确授权跨工作区导入')
        if(confirmed&&m.sourceSessionId){
          const info=await native.inspectImportSource(m.sourceSessionId);validate()
          check(info.atSeq>=m.boundary.atSeq&&info.sourceWorkspaceId===m.boundary.sourceWorkspaceId&&info.preset===m.boundary.preset,'来源分支已变化，请重新确认')
        }
      }
      const config=input.settings||{}
      if(input.settings){
        check(['settings','create'].includes(action)&&Object.keys(config).every(k=>['description','notice','subject','rounds','budget','background','hidePrivateSessions','privateLookup','liveUpdates','historyIndex','adaptive','syncTokens','recent','reserve','syncMode','auto','sticky','pinned','muted','defaultPolicy','routerModel','routerEffort'].includes(k)||k==='name'&&r),'不支持的群设置')
        if(config.routerModel)check(catalog.some(x=>JSON.stringify([x.provider,x.model])===config.routerModel&&(!config.routerEffort||x.efforts?.includes(config.routerEffort))),'识别模型或强度不可用')
      }
      let op,topic
      if(action==='add'){
        check(members.length===1,'一次添加一位成员')
        const {history='none',ranges,count,summary,shareGoal,shareGoalHistory}=input
        check(['none','all','summary','recent','selected'].includes(history),'无效历史范围')
        op={action,member:members[0],sourceSessionId:members[0].sourceSessionId,history,ranges,count,summary,shareGoal,shareGoalHistory}
        addMember(structuredClone(r),op)
      }else if(['remove','grant','update_member'].includes(action)){
        check(targets.length===1,'请指定一位成员')
        const m=resolve(r,targets[0]),id=m.id
        if(action==='grant'){
          ranges(input.ranges,r.messages.length);op={action,id,ranges:input.ranges}
        }else{
          const patch=action==='remove'?{removed:true}:{...input.patch}
          if(action==='update_member'){
            check(Object.keys(patch).length&&Object.keys(patch).every(k=>memberOptions.includes(k)&&patch[k]!=null),'无效成员配置，不能重置或删除会话')
            check(!pending(r)||Object.keys(patch).every(k=>k==='muted'),'请先停止讨论再修改成员')
            if('muted' in patch)check(typeof patch.muted==='boolean','静音须为开关')
            if(['model','provider','effort'].some(k=>k in patch)){
              check(('provider' in patch)===('model' in patch),'模型与提供方须成对指定')
              const live=visibleConfig(m)
              Object.assign(patch,{provider:patch.provider??live.provider,model:patch.model??live.model,effort:patch.effort??''})
              checkedRoute(patch,catalog)
            }
          }
          op={action:'member',id,patch};updateMember(structuredClone(r),op)
        }
      }else if(action==='settings'){
        check(Object.keys(config).length,'请输入群设置');settings(structuredClone(r),config);op={action,patch:config}
      }else if(action==='send'||action==='create'){
        const rawText=input.text??input.topic
        topic=action==='create'&&!rawText?.trim()?undefined:str(rawText,16000)
        selectedPolicy=input.toolPolicy??(r?r.settings.defaultPolicy:config.defaultPolicy)??'project'
        if(!r){
          check(members.length,'请至少选择一名成员')
          parsed={name:str(input.name||topic?.slice(0,32)||'AI 群聊',80),members,topic,targets,settings:config}
          const draft=createRoom(workspaceId,parsed);settings(draft,config)
          for(const n of targets)resolve(draft,n)
        }
        if(topic){
          check(!privateAddress(r||{members:[]},topic),'禁止发布私聊')
          if(action==='send'){
            check(explicitModes.includes(input.mode),'普通会话发送群消息必须明确指定具体模式（once / parallel / sequence / discuss / refine / collab），不支持 auto')
            selectedMode=input.mode
            if(!targets.length){
              const leading=addresses(r,topic).tokens
              const allActive=r.members.filter(m=>!m.removed&&!m.muted).map(m=>m.name)
              const resolved=leading.length?[...new Set(leading.flatMap(n=>n==='all'?allActive:[resolve(r,n).name]))]:allActive
              targets.push(...resolved)
            }
            check(targets.length>=(multi(selectedMode)?2:1),'参与成员不足')
          }else{
            if(input.mode!==undefined)check(explicitModes.includes(input.mode),'首轮主题必须指定具体模式（once / parallel / sequence / discuss / refine / collab），不支持 auto')
            const activeCount=targets.length||members.filter(m=>!m.muted).length
            selectedMode=input.mode||(activeCount===1?'once':'discuss')
            check(activeCount>=(multi(selectedMode)?2:1),'参与成员不足')
          }
          op={action:'send',manual:true,text:topic,targets,mode:selectedMode,toolPolicy:selectedPolicy}
        }
      }else op={action:'control',command:action,runId:r.run?.id}
      if(action==='send'){
        check(!/^(?:不要|别|如果|假设|举例)/u.test(text.trim()),'没有明确操作授权')
        validate()
        const sendOpId=str('send:'+sessionId+':'+number(turn,0,Number.MAX_SAFE_INTEGER)+':'+(callId||uuid()),128)
        const result=await rpc({...op,workspaceId,roomId,rev:r.rev,opId:sendOpId,[launchAuth]:validate})
        return {action:'send',workspaceId,roomId,name:r.name,mode:selectedMode,targets,toolPolicy:selectedPolicy,runId:result.run?.id,status:result.run?.status,applied:true}
      }
      if(!confirmed){
        check(!/^(?:不要|别|如果|假设|举例)/u.test(text.trim()),'没有明确操作授权')
        const phrase='确认群聊操作 '+uuid().slice(0,8)
        for(const [k,v] of proposals)if(v.until<Date.now())proposals.delete(k)
        const data={...input,workspaceId,path:store.cwd(workspaceId),name:parsed?.name,members,targets,topic,mode:selectedMode,toolPolicy:topic?selectedPolicy:undefined,stamp:stamp()}
        proposals.set(scope,{phrase,turn,until:Date.now()+300000,input:structuredClone(data)})
        return {status:'尚未执行。展示全部配置、来源与分支点、权限及公开正文，5 分钟内本人回复确认短语。分支继承历史但不自动广播，跨模型时可能将历史发送给新提供方。',action,workspaceId,workspace:ws.title,roomId,room:r?.name||parsed?.name,members,targets,publicText:topic,mode:selectedMode,toolPolicy:topic?selectedPolicy:undefined,settings:input.settings,operation:r?op:undefined,startsDiscussion:!!topic,phrase}
      }
      if(r){
        check(input.stamp===stamp(),'群聊状态已变化，请重新确认')
        if(action==='results')return {room:r.name,status:r.run?.status,publicReplies:r.messages.filter(m=>m.channel==='public'&&m.author!=='system'&&m.author!=='user'&&(!r.run||m.runId===r.run.id)).slice(-10).map(m=>({seq:m.seq,name:m.name,text:m.text.slice(0,2000)}))}
        const rev=r.rev
        if(action==='update_member'&&op.patch.model&&!member(r,op.id).fresh){
          check(!r.archived&&!r.dissolving&&native.selectMemberModel,'无法安全切换原生模型')
          await native.selectMemberModel(r,member(r,op.id),op.patch,()=>{validate();check(input.stamp===stamp(),'群聊已变化')})
        }
        validate()
        const result=await rpc({...op,workspaceId,roomId,rev,opId,[launchAuth]:validate})
        return {action,roomId,name:r.name,status:result.run?.status,applied:true}
      }
    }else{
      check(!Object.keys(input).length,'请指定 action');parsed=launchRequest(text,catalog)
    }
    if(parsed.needsTopic)return parsed
    if(parsed.missing)return {status:'尚未建群，请用 catalog 核对配置，再用 create 提交拟选模型和主题供本人确认',unresolved:parsed.missing}
    const {members,name,topic}=parsed
    const draft=createRoom(workspaceId,{name,members})
    if(parsed.settings)settings(draft,parsed.settings)
    const activeNames=members.filter(m=>!m.muted).map(m=>m.name)
    const createPolicy=selectedPolicy??parsed.settings?.defaultPolicy??'project'
    const createMode=selectedMode||(activeNames.length>1?'discuss':'once')
    const payload={action:'send',manual:true,workspaceId,text:topic,targets:parsed.targets?.length?parsed.targets:activeNames,mode:createMode,toolPolicy:createPolicy}
    if(topic)manualPlan(draft,payload)
    validate()
    if(!ws.enabled)await rpc({action:'enable',workspaceId,enabled:true})
    validate()
    const room=await rpc({action:'create',workspaceId,name,members,settings:parsed.settings,opId,[launchAuth]:validate})
    const result={workspaceId,roomId:room.id,sessionId:room.anchorId,name:room.name,members:room.members.map(({name,provider,model,effort,agentPreset,importedFrom})=>({name,provider,model,effort,agentPreset,branchAt:importedFrom?.atSeq}))}
    if(!room.anchorId||room.linkError)return {...result,status:'群已创建，入口绑定失败，未发起讨论',error:room.linkError}
    if(!topic)return {...result,status:'群已创建，未发布主题，未启动讨论'}
    if(room.messages.length||room.run)return {...result,status:'此轮已建群，不重复发送'}
    try{
      validate()
      const sent=await rpc({...payload,roomId:room.id,rev:room.rev,opId:'first:'+room.id})
      return {...result,status:'已发布主题并提交讨论，成员回复请在工作区群聊查看',runId:sent.run?.id,topic}
    }catch(e){return {...result,status:'群已创建，首次发送未确认，请检查群聊，勿重复建群',error:e.message}}
  }
  async function templateTool({input={}}){
    check(!closed,'插件已停用')
    check(typeof store.templates==='function','当前环境不支持模板管理')
    const action=input.action
    check(['list','save','delete','reset'].includes(action),'无效模板操作，可选 list / save / delete / reset')
    if(action==='list'){
      const catalog=await native.models()
      return {templates:store.templates({mode:'list'}),models:catalog}
    }
    if(action==='save'){
      check(input.template&&typeof input.template==='object','请提供 template 对象')
      const catalog=await native.models()
      const members=(Array.isArray(input.template.members)?input.template.members:[]).map(m=>{
        const provider=typeof m?.provider==='string'?m.provider.trim():''
        const model=typeof m?.model==='string'?m.model.trim():''
        const effort=typeof m?.effort==='string'?m.effort.trim():''
        check(Boolean(provider)===Boolean(model),'提供方和模型须同时提供或同时留空')
        if(model){
          const found=catalog.find(x=>x.provider===provider&&x.model===model)
          check(found,`模型 ${provider}/${model} 不可用，请先用 action=list 查看可用模型`)
          if(effort)check(found.efforts?.includes(effort),`模型 ${model} 不支持推理强度 ${effort}`)
        }
        return {name:m?.name,provider,model,effort:model?effort:'',hint:m?.hint??''}
      })
      const templates=store.templates({mode:'save',template:{...input.template,members}})
      const saved=input.template.id?templates.find(x=>x.id===input.template.id):templates[0]
      return {saved,templates,status:'已保存群聊模板，可在 Relay Room「从模板 / 已有群建群」中直接使用或修改'}
    }
    if(action==='delete'){
      const id=str(input.id,64)
      const before=store.templates({mode:'list'})
      check(before.some(x=>x.id===id),'未找到指定模板')
      const templates=store.templates({mode:'delete',id})
      return {deleted:id,templates,status:'已删除群聊模板'}
    }
    const templates=store.templates({mode:'reset'})
    return {templates,status:'已恢复默认群聊模板'}
  }
  return {rpc,privateTool,launch,templateTool,isReleased,dispose}
}
