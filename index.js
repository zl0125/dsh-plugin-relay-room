import {createStore,decodeImage} from './store.js'
import {createNative} from './native.js'
import {createEngine} from './engine.js'
import {createAnchor} from './anchor.js'
import {API_VERSION} from './protocol.js'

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
          if(uploads.length>Math.min(8,limits.maxImagesPerMessage))throw Error('图片数量超过上限，请分开发送')
          let total=0
          for(const item of uploads){
            const image=decodeImage(item)
            total+=image.data.length
            if(total>Math.min(8*1024*1024,limits.maxMessageImageBytes))throw Error('图片合计超过上限，请分开发送')
            await ctx.attachments.validateImage(image)
          }
        }
        const value=await engine.rpc(body)
        return Response.json({value,apiVersion:API_VERSION},{headers})
      }catch(err){return Response.json({error:String(err.message).slice(0,1024),apiVersion:API_VERSION},{status:400,headers})}
    }
  }),'relay-room: owner only')
}
