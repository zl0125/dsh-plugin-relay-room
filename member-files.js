import path from 'node:path'
import { createHash } from 'node:crypto'
import { check } from './room.js'

const internal=/(?:^|[\\/])(?:\.relay-room|\.dsh|\.ssh|\.aws|\.gnupg|\.credentials[^\\/]*|\.env(?:\.[^\\/]*)?|\.npmrc|\.git|[^\\/]+\.asar)(?:[\\/]|$)/i
const modes=['read-only','workspace-write','danger-full-access']
const hash=text=>createHash('sha256').update(text).digest('hex')
const inside=(root,p)=>{const rel=path.relative(root,p);return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)}

function allows(policy,file){
  return policy.mode==='danger-full-access'||policy.mode==='workspace-write'&&[policy.workspaceRoot,...(policy.additionalWritableRoots||[])].some(root=>inside(root,file))
}

export function memberFiles(ctx,o,session){
  const fs=ctx.fs,seen=new Map()
  const safe=p=>!internal.test(p)&&![process.env.DSH_HOME,process.env.DSH_PROFILE_DIR,process.env.DSH_INSTALL_DIR].some(root=>root&&inside(root,p))
  async function resolve(name,signal){
    check(typeof name==='string'&&name.trim()&&!name.includes('\0')&&!/^(?:\\\\|\/\/)/.test(name),'无效的本地路径')
    const full=path.resolve(o.cwd,name)
    check(safe(full)&&!path.relative(path.parse(full).root,full).split(path.sep).some(x=>/:|[. ]$|~\d/.test(x)),'不能访问内部数据或敏感路径')
    const target=await fs.resolve(full,{cwd:o.cwd,signal})
    const physical=fs.processPath(target)
    check(path.isAbsolute(physical)&&safe(physical)&&path.relative(full,physical)==='','不允许通过链接跨越文件边界')
    return {target,full}
  }
  return async (action,args,signal,validate)=>{
    const {target,full}=await resolve(args.path??(action==='list'?'.':''),signal)
    const destination=action==='move'?await resolve(args.destination,signal):null
    // DSH file modes constrain changes, not ordinary local reads.
    function policy(write){
      signal.throwIfAborted();validate()
      const own=ctx.sandboxPolicy.resolve({session})
      check(own.sessionId===o.sessionId&&own.workspaceRoot===o.cwd&&modes.includes(own.mode),'文件策略已失效')
      if(write){
        for(const file of destination?[full,destination.full]:[full])check(allows(own,file),'成员的 DSH 文件权限不允许写入此路径')
      }
      return own
    }
    policy(false)
    const start=Number.isSafeInteger(args.offset)&&args.offset>0?args.offset:0
    if(action==='list'){
      const children=(await fs.listDir(target,signal)).filter(x=>safe(path.join(full,x.name)))
      return {entries:children.slice(start,start+200).map(({name,type,size})=>({name,type,size})),total:children.length}
    }
    if(action==='read'){
      const info=await fs.stat(target,signal)
      check(info?.type==='file','不是普通文件或路径不存在')
      const text=await fs.readText(target,signal)
      check((await fs.stat(target,signal))?.version===info.version,'读取期间文件已变更')
      const sha256=hash(text);seen.set(target.targetKey,{sha256,version:info.version})
      return {text:text.slice(start,start+64000),length:text.length,sha256,truncated:text.length>start+64000}
    }
    check(o.mode==='project','禁止写入')
    if(action==='delete'||action==='move'){
      const base=seen.get(target.targetKey)
      check(base&&base.sha256===args.expectedSha256,'请先读取文件并核对版本')
      if(destination)await fs.moveFile(target,destination.target,{hunks:[],expectedSource:{version:base.version},expectedDestination:{kind:'createIfAbsent'}},signal,policy(true))
      else await fs.deleteFile(target,{version:base.version},signal,policy(true))
      seen.delete(target.targetKey);return {operation:action}
    }
    check(action==='write'&&typeof args.text==='string','禁止写入')
    const base=seen.get(target.targetKey),fresh=args.expectedSha256===''
    check(fresh||base&&base.sha256===args.expectedSha256,'请先读取文件并核对版本')
    const intent=fresh?{kind:'createIfAbsent'}:{kind:'replaceIfVersion',version:base.version}
    const result=await fs.writeText(target,args.text,intent,signal,policy(true))
    seen.delete(target.targetKey)
    return {operation:result.operation,sha256:hash(args.text)}
  }
}
