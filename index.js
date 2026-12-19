import {createStore} from './store.js'
import {createNative} from './native.js'
import {createEngine} from './engine.js'
import {createAnchor} from './anchor.js'

export const name='relay-room'
export const inject=['connection','fs','sandboxPolicy','agents','agentPresets','modelController','workspaceRegistry','tools','attachments','sessionPersistence','workingDirectory','sessionQuery','sessionTitle']

export function apply(ctx){
  const store=createStore(ctx)
  const native=createNative(ctx)
  const engine=createEngine(store,native,createAnchor(ctx))
  native.setPrivateRelayHandler(engine.privateTool)
  ctx.effect(()=>()=>engine.dispose(),'relay-room: release native handles')
  ctx.effect(()=>ctx.connection.fetch.register({
    path:'/api/relay-room',methods:['POST'],requestBody:'buffered',
    async fetch(req){
      const headers={'Cache-Control':'no-store'}
      try{
        if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))throw Error('仅支持 JSON')
        const body=await req.json()
        const value=await engine.rpc(body)
        if(body.action==='settings'&&body.patch.archived!==undefined&&value.anchorId===`relay-room-nav-${value.id}`){
          if(value.archived)await ctx.workspaceRegistry.archiveSession(value.anchorId)
          else await ctx.workspaceRegistry.unarchiveSession(value.anchorId)
        }
        if(body.action==='list')for(const ws of value.workspaces)ws.sessionIds=ctx.workspaceRegistry.get(ws.id)?.sessionIds||[]
        return Response.json({value},{headers})
      }catch(err){return Response.json({error:String(err.message).slice(0,1024)},{status:400,headers})}
    }
  }),'relay-room: owner only')
}
