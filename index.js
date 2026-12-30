import {createStore,decodeImage} from './store.js'
import {createNative,imageSaveFailureMessage} from './native.js'
import {createEngine} from './engine.js'
import {createAnchor} from './anchor.js'
import {API_VERSION,checkImageBatch} from './protocol.js'

export const name='relay-room'
export const inject=['connection','fs','sandboxPolicy','agents','agentPresets','modelController','workspaceRegistry','tools','attachments','sessionPersistence','workingDirectory','sessionQuery','sessionTitle']

export function apply(ctx){
  const store=createStore(ctx)
  const native=createNative(ctx)
  const engine=createEngine(store,native,createAnchor(ctx))
  native.bindHost({
    privateTool:engine.privateTool,
    launch:engine.launch,
    templateTool:engine.templateTool,
    isReleased:engine.isReleased,
  })
  ctx.effect(()=>()=>engine.dispose(),'relay-room: release native handles')
  ctx.effect(()=>ctx.connection.fetch.register({
    path:'/api/relay-room',methods:['POST'],requestBody:'buffered',
    async fetch(req){
      const headers={'Cache-Control':'no-store'}
      try{
        if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))throw Error('仅支持 JSON')
        const body=await req.json()
        const uploads=body.action==='shareReference'&&body.image?[body.image]:
          Array.isArray(body.attachments)?body.attachments.filter(x=>x?.kind==='image'):[]
        if(uploads.length){
          const limits=ctx.attachments.imageLimits
          checkImageBatch(uploads.map(({name,base64})=>({name,bytes:typeof base64==='string'?Buffer.byteLength(base64,'base64'):0})),limits)
          for(const item of uploads){
            const image=decodeImage(item)
            try{await ctx.attachments.validateImage(image)}catch(err){
              const reason=ctx.attachments.isAttachmentError?.(err)?imageSaveFailureMessage(err,limits,image.mediaType):err.message
              throw Error(`图片「${image.name}」未通过 DSH 校验：${reason}`)
            }
          }
        }
        const value=await engine.rpc(body)
        return Response.json({value,apiVersion:API_VERSION},{headers})
      }catch(err){return Response.json({error:String(err.message).slice(0,1024),apiVersion:API_VERSION},{status:400,headers})}
    }
  }),'relay-room: owner only')
}
