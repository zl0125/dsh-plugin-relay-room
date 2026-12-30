import {check,number,str,sharedMemory} from './room.js'
import {recall,briefing} from './recall.js'
import {knowledge} from './knowledge.js'
import {compareFiles} from './versions.js'
import {readDocument} from './documents.js'
import {checkImageBatch} from './protocol.js'

export const lookupActions={
  recall:'{query,limit?} 关联历史、远期要求与证据链，按 seq 查原文',
  knowledge:'{query?,kind?,includeOld?,offset?,limit?} 自动长期记录，注意来源和状态；非授权',
  briefing:'{after?} 上次参与后可见的变化和待办',
  evidence:'{seq,offset?} 公开执行摘要、文件指纹、复查与交付证据，不等于验收通过',
  image_read:'{ids:[群文件ID]} 查看或对比共享历史图片，数量及大小遵循 DSH 限制',
  document_read:'{id,page?,sheet?,range?,listOnly?,offset?,limit?} PDF 页码从1开始；XLSX/CSV 表名与 A1 范围，公式只读缓存',
  file_versions:'{id,offset?} 列出同源共享版本，动态引用不代表旧内容',
  file_compare:'{beforeId,afterId,offset?,limit?} 两份共享文件的文本差异或二进制变化',
  history:'{query?,seq?,author?,before?} 兼容旧查询',
  history_search:'{query?,keywords?:任一关键词数组,member?:ID或昵称,dateFrom?,dateTo?:本机日期YYYY-MM-DD,human?,pinned?,topicId?,thread?:消息号,before?,after?,limit?:1-30} 从新到旧，用 nextBefore 续查',
  history_read:'{seq,offset?,limit?} 原文分页，用 nextOffset 续读；含可用执行记录',
  history_around:'{seq,radius?:1-10} 前后文',
  history_unread:'同搜索，未完整同步到群聊轮次的记录',
  history_updates:'同搜索，本次发言开始后新增的公开记录',
  memory:'{kind?,query?} 有效共同记忆：决定、偏好、已否决、待核对；source 为原文编号',
  work:'{id?,mine?,pending?,status?,offset?} 每页12项委派、提交、复查；按 id 查文件版本，非验证结论',
  revisions:'{query?,before?} 最近12条方案版本与采纳状态，按 seq 读原文',
  files:'{query?,type?:扩展名,member?,dateFrom?,dateTo?,offset?} 群文件按分享时间倒序，同名不代表采纳',
  file:'{id,offset?} 群文件文本分页',
}
const lower=s=>s.toLowerCase()
function date(value,end){
  if(value==null)return end?Infinity:-Infinity
  const d=new Date(value+'T00:00:00')
  check(/^\d{4}-\d\d-\d\d$/.test(value)&&d.getDate()===Number(value.slice(-2)),'请使用有效本机日期 YYYY-MM-DD')
  if(end)d.setDate(d.getDate()+1)
  return +d
}
function page(text,args,max){
  const offset=number(args.offset??0,0,text.length),limit=number(args.limit??max,1,max)
  const end=Math.min(text.length,offset+limit)
  return {offset,text:text.slice(offset,end),length:text.length,nextOffset:end<text.length?end:null}
}
// Only full pages (including contiguous segments obtained out of order) count as delivered.
function track(data,seq,p){
  if(!data||data.delivered.includes(seq))return
  const spans=(data.pages??=new Map()).get(seq)||[]
  spans.push([p.offset,p.offset+p.text.length]);data.pages.set(seq,spans)
  let end=0
  for(const [a,b] of spans.sort((a,b)=>a[0]-b[0]))if(a<=end)end=Math.max(end,b)
  if(end===p.length)data.delivered.push(seq)
}
export function lookup(r,m,can,store,action,a,data){
  const at=n=>r.messages[n-1],allowed=n=>can(at(n))
  const query=lower(str(a.query??'',256,true))
  const audit=(rows,kind=action)=>{
    if(data)(data.lookups??=[]).push({kind,seqs:rows.map(x=>x.seq),at:Date.now()})
  }
  const attachments=r.files.filter(f=>allowed(f.seq)&&(!(data?.isolated||data?.blind)||data.files.some(x=>x.id===f.id)))
  const ids=new Set(attachments.map(f=>f.id))
  const resolveFile=id=>{const f=attachments.find(x=>x.id===id);check(f,'群文件不可用');return f}
  const bytes=f=>store.getFile(r.workspaceId,r.id,f)
  if(action==='recall'){
    const items=recall(r,m,can,str(query,256),{limit:number(a.limit??6,1,20)})
    audit(items);return items
  }
  if(action==='knowledge'){
    const result=knowledge(r,can,{query,kind:a.kind,offset:a.offset,limit:number(a.limit??12,1,30),includeOld:a.includeOld===true})
    audit(result.items);return result
  }
  if(action==='briefing'){
    const result=briefing(r,m,can,number(a.after??m.ledger?.at(-1)?.cut??m.cursor??0,0,Number.MAX_SAFE_INTEGER),r.messages.length)
    audit(result.todos);return result
  }
  if(action==='evidence'){
    const x=at(number(a.seq,1,Number.MAX_SAFE_INTEGER));check(can(x),'消息不可用')
    const offset=number(a.offset??0,0,Number.MAX_SAFE_INTEGER),tools=x.tools||[]
    const reviews=r.invites.filter(i=>[i.seq,i.resultSeq,i.reviewSeq].includes(x.seq)&&[i.seq,i.resultSeq,i.reviewSeq].filter(Boolean).every(allowed)).slice(-12)
      .map(({seq,resultSeq,reviewSeq,work,stale})=>({seq,resultSeq,reviewSeq,work,stale}))
    audit([x]);return {seq:x.seq,execution:tools.slice(offset,offset+20).map(s=>String(s).slice(0,600)),nextOffset:tools.length>offset+20?offset+20:null,
      versions:x.versions,files:(x.fileIds||[]).filter(id=>ids.has(id)),presented:x.output?.files?.map(f=>f.path.split(/[\\/]/).pop()),reviews,notice:'仅公开记录；工具返回和成员自述不能证明验证通过。'}
  }
  if(action==='image_read'){
    check(Array.isArray(a.ids)&&a.ids.length>=1,'请提供图片编号')
    const selected=[...new Set(a.ids)].map(resolveFile)
    checkImageBatch(selected,store.imageLimits)
    let total=0
    const images=selected.map(f=>{
      const ext=/\.(png|jpe?g|gif|webp)$/i.exec(f.name)?.[1].toLowerCase()
      check(ext,'仅支持 PNG、JPEG、WebP、GIF 图片')
      const payload=bytes(f);total+=payload.length
      checkImageBatch([{name:f.name,bytes:payload.length}],store.imageLimits)
      if(total>store.imageLimits?.maxMessageImageBytes)throw Error(`读取图片合计 ${total} 字节，超过 DSH 上限 ${store.imageLimits.maxMessageImageBytes} 字节，请分批读取。`)
      return {id:f.id,name:f.name,seq:f.seq,mediaType:'image/'+(ext==='jpg'?'jpeg':ext),base64:payload.toString('base64')}
    });audit(selected);return {images}
  }
  if(action==='document_read'){
    const f=resolveFile(a.id);check(/\.(pdf|xlsx|xlsm|csv|tsv)$/i.test(f.name),'请指定 PDF、XLSX 或 CSV 群文件')
    audit([f]);return readDocument(bytes(f),f.name,{page:a.page,sheet:a.sheet,range:a.range,listOnly:a.listOnly,offset:a.offset,limit:a.limit,colOffset:a.colOffset,colLimit:a.colLimit})
  }
  if(action==='file_versions'){
    const f=resolveFile(a.id),offset=number(a.offset??0,0,Number.MAX_SAFE_INTEGER)
    const key=x=>x.sourceId||x.id
    const rows=attachments.filter(x=>key(x)===key(f)).reverse()
    const items=rows.slice(offset,offset+20).map(({id,name,seq,kind,sha256,bytes})=>({id,name,seq,kind,sha256,bytes,at:at(seq).at}))
    audit(items);return {items,nextOffset:offset+items.length<rows.length?offset+items.length:null}
  }
  if(action==='file_compare'){
    const left=resolveFile(a.beforeId),right=resolveFile(a.afterId)
    audit([left,right]);return compareFiles(bytes(left),bytes(right),{offset:a.offset,limit:a.limit})
  }
  const meta=x=>({seq:x.seq,at:x.at,author:x.author,name:x.name,topicId:x.topicId,
    replyTo:allowed(x.replyTo)?x.replyTo:undefined,source:allowed(x.sourceSeq)?x.sourceSeq:undefined,
    files:(x.fileIds||[]).filter(id=>ids.has(id)),pinned:r.pins.includes(x.seq)})
  if(action==='file'){
    const f=attachments.find(f=>f.id===a.id);check(f,'文件不可用')
    check(!/\.(png|jpe?g|webp|gif)$/i.test(f.name),f.kind==='reference'?'请使用获授权的原生读图工具打开工作区图片：'+f.path:'图片请直接附加')
    const text=store.getFile(r.workspaceId,r.id,f).toString('utf8');check(!text.includes('\0'),'请使用文本文件')
    const p=page(text,a,16000);audit([f]);return {...p,sha256:f.sha256,seq:f.seq}
  }
  if(action==='memory'){
    const rows=sharedMemory(r,can).filter(x=>(!a.kind||a.kind===x.kind)&&lower(x.text).includes(query))
    audit(rows);return rows
  }
  if(action==='work'){
    const offset=number(a.offset??0,0,Number.MAX_SAFE_INTEGER)
    const visible=r.invites.filter(i=>i.work&&allowed(i.seq)&&(!i.resultSeq||allowed(i.resultSeq))&&(!i.reviewSeq||allowed(i.reviewSeq)))
    const rows=visible.filter(i=>
      (!a.id||a.id===i.id)&&(!a.before||i.seq<a.before)&&(!a.mine||[i.from,i.to].includes(m.id))&&(!a.status||i.work===a.status)&&
      (!a.pending||i.stale||['assigned','submitted','unconfirmed','blocked','rework'].includes(i.work)))
      .reverse().slice(offset,offset+12).map(i=>{
        const source=at(i.resultSeq)?.sourceSeq||i.resultSeq
        return {id:i.id,seq:i.seq,from:i.from,to:i.to,task:i.question.slice(0,a.id?3000:500),status:i.work,result:i.resultSeq,review:i.reviewSeq,stale:i.stale,
          parent:i.parentId&&visible.some(v=>v.id===i.parentId)?i.parentId:undefined,
          evidence:allowed(source)?source:undefined,versions:allowed(source)&&a.id?at(source).versions:undefined}
      })
    audit(rows);return rows
  }
  if(action==='revisions'){
    const versions=r.revisions.filter(v=>allowed(v.seq))
    const rows=versions.filter(v=>(!a.before||v.seq<a.before)&&lower(v.title).includes(query)).slice(-12).reverse()
      .map(v=>({id:v.id,seq:v.seq,title:v.title,author:v.author,adopted:v.id===r.adopted,
        base:v.base&&versions.some(b=>b.id===v.base)?v.base:undefined}))
    audit(rows);return rows
  }
  if(action==='history_read'){
    const x=at(number(a.seq,1,Number.MAX_SAFE_INTEGER));check(can(x),'消息不可用')
    const p=page(x.text,a,16000);track(data,x.seq,p);audit([x])
    return {...meta(x),...p,execution:!p.offset?x.tools?.slice(-10).map(s=>s.slice(0,600)):undefined,versions:!p.offset?x.versions:undefined}
  }
  const from=date(a.dateFrom,false),until=date(a.dateTo,true);check(from<until,'日期范围无效')
  const author=lower(str(a.member??a.author??'',128,true).replace(/^@/,''))
  const match=r.members.find(x=>x.id===author)||r.members.find(x=>!x.removed&&[lower(x.handle),lower(x.name)].includes(author))
  const by=x=>x.at>=from&&x.at<until&&(!author||(match?x.author===match.id:lower(x.name)===author||x.author===author))
  if(action==='files'){
    const rows=attachments.filter(f=>by(at(f.seq))&&lower(f.name).includes(query)&&(!a.type||lower(f.name).endsWith('.'+lower(str(a.type,32).replace(/^\./,''))))).reverse()
    const offset=number(a.offset??0,0,Number.MAX_SAFE_INTEGER)
    const items=rows.slice(offset,offset+20).map(({id,name,bytes,seq,sha256,kind,path})=>({id,name,bytes,seq,sha256,...(kind==='reference'?{kind,path}:{}),by:at(seq).name,at:at(seq).at}))
    audit(items);return {items,nextOffset:offset+items.length<rows.length?offset+items.length:null}
  }
  const preview=(x,n=480)=>({...meta(x),text:x.text.slice(0,n),truncated:x.text.length>n})
  if(action==='history_around'){
    const radius=number(a.radius??3,1,10);check(allowed(number(a.seq,1,Number.MAX_SAFE_INTEGER)),'消息不可用')
    const rows=r.messages.filter(can),k=rows.findIndex(x=>x.seq===a.seq)
    const items=rows.slice(Math.max(0,k-radius),k+radius+1).map(x=>preview(x));audit(items);return items
  }
  const words=a.keywords??[];check(Array.isArray(words)&&words.length<=12,'最多 12 个关键词')
  const terms=words.map(w=>lower(str(w,128)))
  const root=a.thread&&at(number(a.thread,1,Number.MAX_SAFE_INTEGER));if(a.thread)check(can(root),'消息不可用')
  const read=m.syncRead?.epoch===m.epoch&&m.syncRead.generation===m.generation?m.syncRead.ranges:[]
  const delivered=new Set(data?.delivered)
  const legacy=action==='history',limit=legacy?12:number(a.limit??12,1,30)
  const after=action==='history_updates'?Math.max(a.after??0,data?.cut??m.cursor??0):a.after??0
  const rows=[]
  for(let k=r.messages.length-1;k>=0;k--){
    const x=r.messages[k]
    if(x.seq<=after)break
    if(!can(x)||!by(x)||a.seq&&x.seq!==a.seq||a.before&&x.seq>=a.before||a.human&&x.author!=='user'||a.pinned&&!r.pins.includes(x.seq)||a.topicId&&a.topicId!==x.topicId)continue
    if(root&&x!==root&&x.replyTo!==root.seq&&x.sourceSeq!==root.seq&&(!root.topicId||root.topicId!==x.topicId)&&(!root.runId||root.runId!==x.runId))continue
    if(action==='history_unread'&&(delivered.has(x.seq)||read.some(([lo,hi])=>lo<=x.seq&&hi>=x.seq)))continue
    if(query||terms.length){const t=lower(x.text);if(!t.includes(query)||terms.length&&!terms.some(w=>t.includes(w)))continue}
    rows.push(preview(x,legacy?(a.seq?32000:1500):480));if(rows.length>limit)break
  }
  const items=rows.slice(0,limit);audit(items)
  if(legacy){if(a.seq&&items.length&&!items[0].truncated)track(data,a.seq,{offset:0,text:items[0].text,length:items[0].text.length});return items.reverse()}
  return {items,nextBefore:rows.length>limit?items.at(-1).seq:null}
}
