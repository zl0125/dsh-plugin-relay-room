import { randomUUID as uuid } from 'node:crypto'
import path from 'node:path'
import {recordSync,syncLimits,readable,frozen,lookupHint} from './room.js'
import {lookup,lookupActions} from './lookup.js'
import { check,str,number,member,resolve,route,visible,context,broadcast,settings,createRoom,addMember,updateMember,ranges,fileMode,directory,rosterPrompt,collaborative,currentGoal,goalView,setGoal,roomLimit } from './room.js'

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
  check(!/^@/u.test((b.text||'').trimStart()),'要定向回复请选「指定回应」，继续整个主题请移除句首 @')
  const ids=topic.people.filter(p=>r.members.some(m=>m.id===p.id&&!m.removed&&!m.muted&&m.epoch===p.epoch&&m.generation===p.generation)).map(p=>p.id)
  check(ids.length>=2,'原主题可参与成员不足，请开始新交流')
  const limit=Math.min(topic.limit||Infinity,r.settings.budget||Infinity)
  const rounds=Math.min(topic.roundLimit||Infinity,r.settings.rounds||Infinity)
  const deadline=Math.min(topic.deadline,topic.started+r.settings.minutes*60000)
  check(deadline>Date.now()&&topic.used<limit&&topic.round<rounds,'原主题时限或额度已用完，请明确选择「新交流」重新授权')
  const levels=['chat','inspect','project']
  const implement=b.implement===true&&b.confirmed===true
  if(implement)check(roomLimit(r)==='project'&&fileMode(b.text,r)==='project','当前目标、公告或消息仍有限制，不能进入实施')
  const cap=levels[Math.min(levels.indexOf(implement?'project':topic.access),levels.indexOf(b.toolPolicy??r.settings.defaultPolicy??'project'))]
  check(cap&&!b.access,'无效的延续权限')
  return {ids,cap,carry:{topicId:topic.id,originSeq:topic.originSeq,used:topic.used,round:topic.round+1,started:topic.started,deadline,limit:Number.isFinite(limit)?limit:null,roundLimit:Number.isFinite(rounds)?rounds:0}}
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
  if(denied||!name)return false
  // Handles are validated by identity(); never match B as a prefix of Bob.
  const boundary=/[a-z0-9_-]$/i.test(name)?'(?![a-z0-9_-])':''
  const target=`\\s*@?${name}${boundary}`
  const group='\\s*群聊?[里中]?的?'
  return new RegExp(`(?:告诉|转告|通知|传达|转达给?|联系|发给|\\b(?:tell|inform|message|send to|ask|ping|relay to)\\s+)(?:${group})?${target}|让${group}${target}|让${target}\\s*(?:去|帮)`,'iu').test(value)
}
function shared(r,seq){const x=message(r,seq); check(x.channel==='public','仅支持公开消息');return x}
const channelOf = run=>({channel:run.channel,target:run.channel==='public'?undefined:run.participants[0],runId:run.id})
function finish(q,status,reason){q.reason=reason;q.status=status;if(status!=='paused') q.queue=[]}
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
  if(fixed(r.run)||w.runId&&w.runId!==r.run.id||r.run.mode==='collab'&&!r.run.eligible.includes(w.memberId))return
  const m=member(r,w.memberId)
  if(!visible(m,r.messages[x.seq-1])||m.muted||w.last===x.id)return
  note(r.run,m.id,`请检查 ${member(r,w.target).name} 提交的「${w.label}」：${x.text}`,x.seq)
  w.last=x.id;if(!w.repeat)w.status='triggered'
}
function plan(r,b,attached=new Set()){
  check(!pending(r),'已有进行中或暂停的讨论，请补充消息或先停止')
  const next=b.topicId?continuation(r,b):null
  if(b.asReply)check(!next&&r.topic?.status==='done'&&b.mode==='once'&&!b.access&&/^@[\p{L}\p{N}_-]+(?=$|[\s,，:：])/u.test(b.text.trimStart()),'请在句首 @ 指定回应成员')
  const replyPolicy=b.asReply&&r.topic.access!=='project'?((b.toolPolicy??r.settings.defaultPolicy)==='chat'?'chat':r.topic.access):b.toolPolicy
  const mode=next&&(collaborative(b.text)||b.implement===true&&b.confirmed===true)?'collab':r.topic?.mode
  const result=route(r,next?{...b,mode,targets:next.ids,toolPolicy:next.cap}:{...b,toolPolicy:replyPolicy}),{ids,channel,text}=result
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
  const {ids,channel,mode,access,paths,text,eligible,selected,fileIds,carry}=plan(r,{...b,previewOnly:false},attached)
  if(selected&&!attribution&&!b.asReply&&b.action==='send')r.selectedMember=selected
  if(b.saveDefault&&channel==='public'&&b.action==='send')settings(r,{defaultMode:b.mode,defaultPolicy:access})
  const q=r.run={id:uuid(),mode,channel,access,paths,participants:ids,eligible:[...eligible],queue:[...ids],used:0,limit:r.settings.budget||null,round:1,roundLimit:r.settings.rounds||0,spoken:[],status:'running',reason:'',started:Date.now(),deadline:Date.now()+r.settings.minutes*60000,notes:[],passed:[],tickets:[],tools:0,transfers:0}
  q.initial=[...ids]
  if(channel==='public'&&currentGoal(r))q.goalRevision=r.goal.revision
  q.legacyFiles=['read','write'].includes(access)
  q.nativeTools=access==='project'||((channel!=='public'||!!attribution&&roomLimit(r)==='project')&&fileMode(r.settings.notice+'\n'+text)==='project')
  if(carry&&b.implement===true&&b.confirmed===true)q.implementation=true
  q.seq=broadcast(r,text||'请分析附件',{...channelOf(q),author:attribution?.author||'user',name:attribution?.name||'你',...(attribution?.mention?{mention:attribution.mention}:{}),...(attribution?.relayOpId?{relayOpId:attribution.relayOpId}:{}),replyTo:b.replyTo,fileIds}).seq
  if(channel==='public'&&b.action==='send'&&!attribution){
    if(multi(mode)){
      Object.assign(q,carry||{topicId:q.id,originSeq:q.seq})
      r.messages[q.seq-1].topicId=q.topicId
      r.topic={id:q.topicId,runId:q.id,originSeq:q.originSeq,mode,status:'running',people:ids.map(id=>{const {epoch,generation}=member(r,id);return {id,epoch,generation}})}
    }else if(b.asReply){q.originSeq=r.topic.originSeq;r.messages[q.seq-1].topicId=r.topic.id}
    else r.topic=null
  }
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
      check(!/^@[\p{L}\p{N}_-]+(?:$|[\s,，:：])/u.test(text),'内容不要以 @成员 开头，接收对象由 target 指定')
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
      if(action==='wait')checkCycle(r,m.id,t.id)
      if(['collab','refine'].includes(q.mode))check(q.eligible.includes(t.id),'不在本次参与名单内')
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

export function createEngine(store,native,ensure){
  const rooms=new Map(),writers=new Set(), jobs=new Set()
  let closed=false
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
      const base=`relay-dm-${r.id}-${m.id}-${m.generation}-side`
      if(m.sessionId===base||m.sessionId===base+'2'||m.sessionId===`relay-dm-${r.id}-${m.id}-${m.generation}-main`)continue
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
    if(r.settings.rounds===undefined){
      r.settings.rounds=0
      // Replace the old factory cap, but preserve customized safety limits.
      if(r.settings.budget===12)r.settings.budget=0
      if(!r.messages.length&&r.settings.auto==='confirm')r.settings.auto='auto'
    }
    const s=slot(r)
    if(pending(r)){
      if(r.run.inflight?.length || r.run.status==='stopping')finish(r.run,'stopped','宿主重启，未确认操作请核对，不自动重试')
      else finish(r.run,'paused','宿主重启，请确认后继续')
      save(s)
    }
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
    const valid=()=>!closed && r.run===q && ['running','paused'].includes(q.status) && !controller.signal.aborted && !m.removed && m.epoch===epoch && Date.now()<q.deadline
    const timer=setTimeout(()=>controller.abort(),Math.max(1,q.deadline-Date.now()))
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
        broadcast(r,`${m.name}：${String(err.message).slice(0,1000)}`,{...channelOf(q),status:'error',tools})
        finish(q,'failed','发言失败，已停止后续召集')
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
        const active=id=>r.members.some(m=>m.id===id&&!m.removed&&(!m.muted||q.initial.includes(id)))
        q.queue=q.queue.filter(active)
        const participants=q.participants.filter(active)
        if(q.goalRun&&q.goalRevision===r.goal?.revision&&r.goal.status==='active'&&q.readyBy?.length&&participants.length&&participants.every(id=>q.readyBy.includes(id))&&
          !r.invites.some(i=>i.runId===q.id&&(i.status==='pending'||['assigned','submitted','unconfirmed'].includes(i.work)||i.stale&&i.work==='pass'))&&!r.waits.some(w=>w.runId===q.id&&w.status==='waiting')){
          r.goal.status='ready';finish(q,'done','参与成员提议完成，待人类确认');break
        }
        if(Date.now()>=q.deadline||q.limit&&q.used>=q.limit){finish(q,'done',Date.now()>=q.deadline?'达到讨论时限':'达到发言额度');break}
        if(!r.settings.background && Date.now()-s.beat>18000 && q.used){finish(q,'paused','群聊已离开前台');break}
        if(!q.queue.length){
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
          q.round++;q.spoken=[]
        }else q.queue=[...left,...q.queue.filter(id=>q.spoken.includes(id))]
        const count=concurrent(q)?Math.min(4,left.length||q.queue.length,q.limit?q.limit-q.used:4):1
        if(count>1){
          const candidates=q.queue.slice(0,left.length||q.queue.length)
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
            if(!lane||error||closed||q.status!=='running'||Date.now()>=q.deadline||q.goalRun)continue
            for(const id of [...q.queue]){
              if(running.size>=4||q.limit&&q.used>=q.limit)break
              if(!active(id)||running.has(id)||native.busy?.(member(r,id).sessionId))continue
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
        q.initial=q.initial.filter(id=>!batch.includes(id))
        if(['read','write'].includes(q.access)&&!q.queue.some(id=>q.initial.includes(id))){q.access='chat';q.paths=[]}
        if(error)throw error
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
    const job=drive(s).catch(err=>{finish(s.r.run,'failed',String(err.message));s.version++}).finally(()=>jobs.delete(job));jobs.add(job)
  }
  function stop(s){
    const q=s.r.run
    s.idleToken=null
    finish(q,s.live.size?'stopping':'stopped','停止自动发言')
    for(const h of s.live.values())h.controller.abort()
    for(const i of s.r.invites)if(i.runId===q.id&&i.status==='pending')i.status='cancelled'
    for(const w of s.r.waits)if(w.status==='waiting')w.status='cancelled'
  }
  function control(s,b){
    const r=s.r,q=r.run
    if(b.runId!=null)check(q?.id===b.runId,'讨论已切换，请刷新后重试')
    if(b.command==='summary')return begin(r,{targets:[b.id],text:'请总结当前公开讨论，区分共识、分歧和未验证事项。'})
    check(pending(r),'没有正在进行的讨论')
    switch(b.command){
      case 'stop':stop(s);break
      case 'interrupt':{const h=s.live.get(b.id);check(h,'成员当前未运行');h.controller.abort();break}
      case 'pause':check(q.status==='running','不可暂停');finish(q,'paused','手动暂停');break
      case 'implement':{
        check(b.confirmed===true&&q.status==='paused'&&!s.live.size&&!s.driving&&q.channel==='public'&&multi(q.mode)&&!q.goalRun&&r.topic?.runId===q.id,'请先暂停普通多轮讨论并等待当前成员结束')
        check(roomLimit(r)==='project'&&Date.now()<q.deadline,'目标或公告仍有限制，或讨论已超时')
        check(!r.invites.some(i=>i.runId===q.id&&i.status==='pending'),'请先处理待确认邀请')
        const text='我确认结束本主题之前的临时工具限制，按已讨论的范围进入实施并互相复查。保留其他要求。'
        const row=broadcast(r,text,{author:'user',name:'你',runId:q.id,topicId:q.topicId,intent:'implement'})
        Object.assign(q,{mode:'collab',nativeTools:true,access:'project',implementation:true,passed:[],status:'running',reason:''})
        r.topic.mode='collab'
        for(const id of q.participants)if(!member(r,id).muted)note(q,id,text,row.seq)
        break
      }
      case 'resume':check(q.status==='paused' && Date.now()<q.deadline,'无法恢复，请停止后重新发送');if(q.goalRevision&&q.goalRevision===r.goal?.revision&&['blocked','paused'].includes(r.goal.status))r.goal.status='active';q.status='running';q.reason='';break
      case 'supplement':case 'respond':case 'opinion':{
        check(q.channel==='public' && !q.legacyFiles && q.status!=='stopping','当前批次不允许插话')
        const text=str(b.text,12000),direct=b.command==='respond'
        let ids=[]
        if(direct){
          check(/^@[\p{L}\p{N}_-]+(?=$|[\s,，:：])/u.test(text),'请在句首 @ 指定成员')
          const request=route(r,{text,mode:'once',targets:[]})
          ids=request.ids
          if(/^@all(?=$|[\s,，:：])/iu.test(text))ids=ids.filter(id=>q.participants.includes(id))
          const original=r.messages[q.seq-1]
          check(original.author==='user'&&ids.length,'成员转达不能追加召集')
          for(const id of ids){
            const m=member(r,id)
            check(!m.muted&&visible(m,original)&&(!original.replyTo||visible(m,shared(r,original.replyTo)))&&(!q.originSeq||visible(m,shared(r,q.originSeq)))&&
              (original.fileIds||[]).every(fid=>{const f=r.files.find(x=>x.id===fid);return f&&visible(m,shared(r,f.seq))}),'成员已静音或无权查看本轮资料')
            check(!q.goalRun||q.participants.includes(id),'目标推进仅允许已参与成员')
          }
          check(Date.now()<q.deadline&&(!q.limit||q.used+ids.length<=q.limit),'时限或剩余发言额度不足')
          check(!q.roundLimit||q.round<q.roundLimit||ids.every(id=>!q.spoken.includes(id)),'本轮已发言，无法超过轮数上限')
        }
        const row=broadcast(r,text,{author:'user',name:'你',runId:q.id,topicId:q.topicId,intent:b.command})
        if(b.command!=='opinion')q.readyBy=[]
        const restriction=fileMode(text,r)
        if(restriction!=='project')q.nativeTools=false
        if(restriction==='chat'||restriction==='inspect'&&q.access==='project')q.access=restriction
        if(direct){
          for(const id of ids){
            note(q,id,`用户请你回应：${text}`,row.seq);q.notes.at(-1).direct=true
            if(!q.eligible.includes(id))q.eligible.push(id)
          }
          q.queue=[...ids,...q.queue.filter(id=>!ids.includes(id))]
          q.passed=q.passed.filter(id=>!ids.includes(id))
        }else if(b.command==='supplement'){
          if(multi(q.mode)&&r.topic?.runId===q.id&&collaborative(text)&&q.participants.length>1){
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
  function mutate(s,b){
    const r=s.r,ws=r.workspaceId
    check(!s.live.size||pending(r),'上一轮仍在结束，请稍后重试')
    check(!r.archived||b.action==='settings','请先取消归档')
    switch(b.action){
      case 'remember':{
        const source=shared(r,b.source)
        check(['决定','偏好','已否决','待核对'].includes(b.kind),'请选择记忆类型')
        const text=str(b.text,500),items=r.memory??=[]
        check(items.filter(x=>!x.retired).length<40,'最多保留 40 条有效记忆，请先停用旧记录')
        check(!items.some(x=>!x.retired&&x.source===source.seq&&x.text===text&&x.kind===b.kind),'该记录已保存')
        const seq=broadcast(r,`已确认共同记忆 · ${b.kind} · 来源 #${source.seq}`).seq
        items.push({source:source.seq,kind:b.kind,text,seq});break
      }
      case 'forget':{
        const item=r.memory?.find(x=>x.seq===b.seq&&!x.retired);check(item,'记忆已失效')
        item.retired=broadcast(r,`已停用共同记忆 #${item.seq}`).seq;break
      }
      case 'goalSave':check(!pending(r),'请先停止当前讨论再更新目标');setGoal(r,b);break
      case 'goalState':{
        const g=currentGoal(r)
        check(g&&g.revision===b.revision,'群目标已变化')
        check(['active','paused','completed','ended'].includes(b.status),'目标状态无效')
        if(pending(r)){
          check(r.run.goalRevision===g.revision&&r.run.status!=='stopping'&&b.status==='paused','请先停止当前讨论')
          s.idleToken=null;finish(r.run,'paused','群目标已暂停')
        }
        g.status=b.status
        broadcast(r,`群目标 V${g.revision} · ${{active:'恢复共享',paused:'暂停推进',completed:'人类确认完成',ended:'已结束'}[g.status]}`)
        break
      }
      case 'goalStart':{
        const g=currentGoal(r)
        check(g&&g.revision===b.revision&&g.status==='active'&&g.strategy!=='context'&&b.confirmed===true,'请确认当前目标与推进方式')
        const targets=r.members.filter(m=>!m.removed&&!m.muted&&currentGoal(r,m)).map(m=>m.id)
        check(targets.length,'没有可参与目标的成员')
        const q=begin(r,{text:'请在群目标范围内推进本次工作，核对未解决问题与实际证据，不扩大授权。',targets,mode:targets.length>1?'collab':'auto',toolPolicy:fileMode([g.objective,g.requirements,g.criteria].join('\n'),r)})
        q.goalRun=true;q.mode='collab';q.topicId=q.id;q.originSeq=q.seq
        q.limit=Math.min(q.limit||Infinity,g.turns);q.roundLimit=Math.min(q.roundLimit||Infinity,g.rounds)
        q.deadline=Math.min(q.deadline,q.started+g.minutes*60000)
        // The goal run has its own budget, not ownership of the previous topic.
        break
      }
      case 'opinion':{
        check(!pending(r),'讨论状态已变化，请重新发送')
        const text=str(b.text,64000)
        broadcast(r,text,{author:'user',name:'你',intent:'opinion',topicId:r.topic?.status==='done'?r.topic.id:undefined})
        if(r.topic?.status==='done'){
          const restriction=fileMode(text)
          if(restriction==='chat'||restriction==='inspect'&&r.topic.access==='project')r.topic.access=restriction
        }
        break
      }
      case 'endTopic':check(!pending(r)&&r.topic&&r.topic.id===b.topicId,'请先停止当前讨论');r.topic=null;break
      case 'add':addMember(r,b);break
      case 'member':{
        if(pending(r))check(b.patch.removed||Object.keys(b.patch).every(k=>k==='muted'),'请先停止讨论再修改成员')
        if(b.patch.reset){
          const m=member(r,b.id)
          check(!s.opening&&!s.live.has(m.id)&&!native.busy?.(m.sessionId),'成员会话正在打开、运行或排队，请结束后再重置')
        }
        updateMember(r,b)
        if(pending(r)&&(b.patch.removed||b.patch.muted)){
          r.run.readyBy=[]
          if(s.idleToken){s.idleToken=null;r.run.reason='成员状态已变，请核对后继续'}
        }
        if(b.patch.removed)s.live.get(b.id)?.controller.abort()
        break
      }
      case 'grant':{const m=member(r,b.id);m.grants.push(...ranges(b.ranges,r.messages.length));m.cursor=0;break}
      case 'settings':if(b.patch.archived)check(!pending(r),'请先停止讨论');settings(r,b.patch);break
      case 'send':{
        const items=b.attachments??[]
        check(Array.isArray(items)&&items.length<=8,'一次最多发送 8 个附件')
        if(!items.length){begin(r,b);break}
        check((b.channel??'public')==='public'&&!pending(r),'附件仅支持公开群消息')
        const added=store.references(ws,items.map(item=>item.path))
        for(const f of added){f.seq=r.messages.length+1;r.files.push(f)}
        begin(r,{...b,fileIds:[...(b.fileIds||[]),...added.map(f=>f.id)]},new Set(added.map(f=>f.id)))
        break
      }
      case 'control':control(s,b);break
      case 'pin':shared(r,b.seq);r.pins=r.pins.includes(b.seq)?r.pins.filter(n=>n!==b.seq):[...r.pins,b.seq];break
      case 'share':{const x=message(r,b.seq);check(x.channel!=='public','已经公开');broadcast(r,x.text,{author:'user',name:'你'});break}
      case 'shareReference':{
        const [f]=store.references(ws,[b.path])
        f.seq=broadcast(r,`共享文件：${f.name}`,{name:'你',author:'user',fileIds:[f.id]}).seq
        r.files.push(f);break
      }
      case 'adopt':{const v=r.revisions.find(v=>v.id===b.id);check(v,'版本不存在');r.adopted=v.id;broadcast(r,`已采纳 #${v.seq} 的候选方案`);break}
      case 'wait':{
        const w=wait(r,b.id,b.target,b.label,b.repeat)
        const x=r.outcomes.findLast(x=>x.author===w.target&&x.epoch===member(r,w.target).epoch&&x.label===w.label&&visible(member(r,w.memberId),r.messages[x.seq-1]))
        if(x&&!pending(r)){begin(r,{text:`检查已提交的「${w.label}」`,targets:[w.memberId]});wake(r,w,x)}
        break
      }
      case 'cancelWait':{const w=r.waits.find(w=>w.id===b.id);check(w,'等待不存在');w.status='cancelled';break}
      case 'invite':{
        const i=r.invites.find(x=>x.id===b.id&&x.status==='pending');check(i&&pending(r)&&i.runId===r.run.id,'邀请已失效')
        if(b.accept)accept(r,i);else i.status='rejected'
        if(r.run.reason==='请处理成员邀请'){r.run.status='running';r.run.reason=''}break
      }
      default:throw Error('未知操作')
    }
  }
  function privateTool({sessionId,callId,humanText,humanTurn,action,args={}}){
    check(!closed,'插件已停用')
    const match=/^relay-dm-([a-f0-9-]{36})-([a-f0-9-]{36})-(\d+)-(?:main|side2?)$/.exec(sessionId||'')
    check(match,'此会话不是 Relay Room 成员私聊')
    const [,roomId,memberId,generation]=match
    const ws=rooms.has(roomId)?{id:rooms.get(roomId).r.workspaceId}:store.list().find(w=>w.enabled&&w.rooms.some(x=>x.id===roomId&&x.anchorId===`relay-room-nav-${roomId}`))
    check(ws,'群聊未开启或已解散')
    const s=open(ws.id,roomId),r=s.r,from=member(r,memberId)
    check(!r.dissolved&&!r.dissolving&&!r.archived&&r.anchorId===`relay-room-nav-${roomId}`,'群聊已归档或无法使用')
    check(from.generation===Number(generation)&&from.sessionId===sessionId,'此会话已不再绑定当前成员')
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
    check(!/^@[\p{L}\p{N}_-]+(?:$|[\s,，:：])/u.test(text),'内容不要以 @成员 开头，接收对象由 target 指定')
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
  async function rpc(b){
    check(!closed,'插件已停用')
    const ws=b.workspaceId
    if(b.action==='activeRooms')return [...rooms.values()].filter(s=>s.live.size&&s.r.anchorId&&!s.r.dissolved).map(s=>s.r.anchorId)
    if(b.action==='chatWidth')return store.chatWidth(b.width)
    if(b.action==='catalog')return {workspaces:store.list()}
    if(b.action==='list')return {workspaces:store.list(),models:await native.models()}
    if(b.action==='enable'){
      check(typeof b.enabled==='boolean','无效开关')
      for(const s of rooms.values())if(s.r.workspaceId===ws)check(!pending(s.r)&&!s.live.size&&!s.cleaning&&!s.opening,'请先结束工作区内的操作')
      store.enable(ws,b.enabled);for(const [id,s] of rooms)if(s.r.workspaceId===ws)rooms.delete(id);return true
    }
    if(b.action==='create'){
      if(b.opId)for(const s of rooms.values())if(s.r.workspaceId===ws&&s.r.ops.includes(b.opId))return view(s)
      const r=createRoom(ws,b);if(b.opId)r.ops.push(str(b.opId,128));store.save(ws,r);const s=slot(r);await link(s);return view(s)
    }
    if(b.action==='memberHistory'||b.action==='memberImage'){
      const match=/^relay-dm-([a-f0-9-]{36})-([a-f0-9-]{36})-(\d+)-(?:main|side2?)$/.exec(b.sessionId)
      check(match,'无效私聊')
      const w=store.list().find(w=>w.enabled&&w.rooms.some(x=>x.id===match[1]&&x.anchorId==='relay-room-nav-'+match[1]))
      check(w,'群聊未开启或已解散')
      const s=open(w.id,match[1]),r=s.r,m=member(r,match[2],true)
      if(b.action==='memberHistory'&&b.includeStatus===true&&!r.dissolved&&!r.dissolving&&Number(match[3])<m.generation)
        return {historical:true,generation:Number(match[3]),current:m.generation,rows:[],legacy:false}
      check(!m.removed,'成员已退出')
      check(!r.dissolved&&!r.dissolving&&m.generation===Number(match[3]),'该私聊已不再绑定当前成员')
      if(b.action==='memberImage'){
        check(m.sessionId===b.sessionId,'成员会话不匹配')
        const text=await native.memberReply(m.sessionId,number(b.seq,0,Number.MAX_SAFE_INTEGER))
        check(!closed&&!m.removed&&!r.dissolved&&!r.dissolving&&m.sessionId===b.sessionId,'成员会话已失效')
        return store.generatedImage(text,b.offset)
      }
      const etag=`${r.rev}:${s.version}`
      if(b.since===etag&&!b.before)return null
      if(!m.legacyThrough)return {etag,rows:[],legacy:false}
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
      return {etag,name:m.name,room:r.name,rows:rows.slice(-50),more:rows.length>50,legacy:true}
    }
    const s=open(ws,b.roomId),r=s.r
    check(!r.dissolved,'此群已解散')
    if(b.action==='dissolvePreview'||b.action==='dissolveStart'||b.action==='dissolveFinish'){
      check(!s.cleaning&&!pending(r)&&!s.live.size&&!s.driving&&!s.opening,'请先结束讨论及正在打开的会话')
      s.cleaning=true
      try{
        const ids=await native.ownedSessions(r,store.cwd(ws))
        if(b.action==='dissolvePreview')return {ids,rev:r.rev}
        check(b.rev===r.rev&&!closed,'群聊已变化，请重新确认')
        if(b.action==='dissolveStart'){
          check(b.confirmed===true&&JSON.stringify(ids)===JSON.stringify(b.ids),'删除范围变化，请重新确认')
          r.dissolving=true;save(s);return {rev:r.rev}
        }
        check(r.dissolving&&!ids.length,'仍有群会话未删除，请重新进入管理继续解散')
        const retained={...r,dissolved:true,dissolving:false,archived:true,members:[],messages:r.messages.filter(x=>x.channel==='public'),waits:[],invites:[],run:null}
        store.save(ws,retained);Object.assign(r,retained);return {dissolved:true}
      }finally{s.cleaning=false}
    }
    if(b.action==='get')return view(s,b.since)
    check(!s.cleaning&&!r.dissolving,'正在解散，请从群管理继续完成清理')
    if(b.action==='preview'){
      check(b.rev===r.rev,'群聊已更新，请刷新后重试')
      const {mode,ids,access,carry,text}=plan(r,{...b,action:'send',channel:'public',previewOnly:true})
      return {mode,ids,access,carry,messageLimit:fileMode(text,r)}
    }
    if(b.action==='pastSessions'){
      const m=member(r,b.id,true),generation=m.generation
      if(generation<=1)return []
      const rows=await native.pastSessions({workspaceId:ws,cwd:store.cwd(ws),roomId:r.id,memberId:m.id,generation})
      check(!closed&&rooms.get(r.id)===s&&!r.dissolving&&!r.dissolved&&generation===m.generation,'群聊或成员会话已变化，请刷新')
      const byId=new Map((m.pastSessions||[]).map(x=>[x.id,{...x,status:'missing'}]))
      for(const row of rows)byId.set(row.id,{...byId.get(row.id),...row})
      return [...byId.values()].sort((a,b)=>b.generation-a.generation)
    }
    if(b.action==='privateSession'){
      const m=member(r,b.id)
      check(!r.archived && r.anchorId===`relay-room-nav-${r.id}`,'群聊已归档或尚未绑定')
      return {sessionId:await bind(s,m)}
    }
    if(b.action==='link'){await link(s);return view(s)}
    if(b.action==='heartbeat'){s.beat=Date.now();return true}
    if(b.action==='verifyOutput'){
      const row=shared(r,b.seq)
      check(row.output&&(b.index==null||Number.isSafeInteger(b.index))&&await native.verifyOutput(row.output,row.turn,b.index),'原生记录已变化或不可用，请回到成员会话核对')
      return true
    }
    if(b.action==='generatedImage'){
      const row=shared(r,b.seq)
      check(r.members.some(m=>m.id===row.author)&&row.turn!=null,'仅预览成员已发布的图片')
      return store.generatedImage(row.text,b.offset)
    }
    if(b.action==='resolveReferences'){
      check(Array.isArray(b.items)&&b.items.length<=8,'一次最多选择 8 个文件')
      return store.references(ws,b.items.map(x=>x.name),true,b.items).map(f=>f.path)
    }
    if(b.action==='referencePath'){
      const f=r.files.find(x=>x.id===b.id&&x.kind==='reference');check(f,'文件引用不可用')
      const [current]=store.references(ws,[f.path]);return path.join(store.cwd(ws),current.path)
    }
    if(b.action==='download'){const f=r.files.find(x=>x.id===b.id);check(f,'文件不存在');return {name:f.name,base64:store.getFile(ws,r.id,f).toString('base64')}}
    if(b.action==='export'){
      const content=r.messages.filter(x=>x.channel==='public').map(x=>`### #${x.seq} ${x.name} · ${new Date(x.at).toISOString()}\n\n${x.text}`).join('\n\n')
      return {path:store.exportFile(ws,r.id,`chat-${Date.now()}.md`,content)}
    }
    const op=str(b.opId,128)
    if(r.ops.includes(op))return view(s)
    check(b.rev===r.rev || (b.action==='control'&&['stop','respond','opinion','supplement'].includes(b.command)&&b.runId&&b.runId===r.run?.id),'群聊已更新，请刷新后重试')
    const before=structuredClone(r)
    try{
        mutate(s,b);r.ops.push(op);r.ops=r.ops.slice(-1000);save(s)
        if(b.action==='control'&&['resume','implement','pause'].includes(b.command))s.idleToken=null
    }catch(e){
      // Preserve references held by in-flight turns while rolling back rejected edits.
      for(const m of before.members){const orig=r.members.find(x=>x.id===m.id);if(orig)Object.assign(orig,m)}
      before.members=before.members.map(m=>r.members.find(x=>x.id===m.id)||m)
      if(before.run && before.run.id===r.run?.id)before.run=Object.assign(r.run,before.run)
      Object.assign(r,before);throw e
    }
    if(r.name!==before.name)await link(s)
    s.beat=Date.now();s.wake?.();schedule(s);return view(s)
  }
  async function dispose(){closed=true;for(const s of rooms.values())if(pending(s.r)){stop(s);try{save(s)}catch{}}
    await Promise.allSettled([...jobs]);await native.dispose();store.dispose()}
  return {rpc,privateTool,dispose}
}
