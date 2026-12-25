        // Use the same Session-scoped composer as DSH. No duplicate answer protocol,
        // custom approval buttons, or copying member transcripts into the room.
        const noTranscript=()=>null;
        const memberSeat='relay-room.member-composer';
        function memberRequests(r,status){
          if(!r||r.archived||r.dissolving||!status)return [];
          const live=new Set((r.live||[]).filter(x=>x.channel==='public').map(x=>x.id));
          return r.members.filter(m=>{
            if(!live.has(m.id)||m.removed||m.fresh||!isDmId(m.sessionId)||dmRoomId(m.sessionId)!==r.id)return false;
            const pending=status.get(m.sessionId)?.pendingInteraction;
            return pending?.sessionId===m.sessionId&&pending.review===undefined;
          });
        }
        function openMemberTools(sessionId){
          if(!isDmId(sessionId))return;
          const fallback=()=>ctx.uiWorkspace.openSession(sessionId);
          try{
            return Promise.resolve(ctx.sidebarRight.openResource('dsh-resource://subagentchat/session/'+encodeURIComponent(sessionId),{kind:'subagentchat',destination:'sidebar'})).catch(fallback);
          }catch{return fallback()}
        }
        register(memberSeat,{},function NativeComposer({sessionId,useSessionStatus,renderFactorySlot}){
          const pending=useSessionStatus(s=>s.get(sessionId)?.pendingInteraction);
          if(!pending||pending.sessionId!==sessionId||pending.review!==undefined)return null;
          return renderFactorySlot('conversation.content',{variant:'embedded',phase:'active',hero:false,
            onWorkspaceSelected:(id,adopt)=>ctx.uiWorkspace.openWorkspace(id,adopt)},
            {slots:{views:noTranscript},fallback:btn('在原生会话处理',()=>openMemberTools(sessionId))});
        });
        function PendingMember({member:m,seat}){
          const [binding,setBinding]=state(null);
          effect(()=>{
            let current=true,handle;
            try{
              handle=ctx.sessions.retain(m.sessionId,{source:'sidebarChat',facets:{conversation:true}});
              handle.ready.then(()=>{if(current)setBinding(handle)},()=>{if(current)setBinding(false)});
            }catch{setBinding(false)}
            return ()=>{current=false;handle?.release()};
          },[m.sessionId]);
          return h('section',{'aria-label':m.name+' 的待处理交互'},
            row(title(m.name),grow(),btn('查看原生会话',()=>openMemberTools(m.sessionId),'bare accent')),
            binding&&binding.sessionId===m.sessionId&&seat.SessionProvider&&seat.renderSlot?
              h('div',{className:'rrNativeComposer rrMarkdown',style:{height:'min(36vh,340px)',position:'relative'}},
                h(seat.SessionProvider,{session:binding},seat.renderSlot(memberSeat,{}))):
              sub(binding===null?'正在连接成员会话…':'请在原生会话处理'));
        }
        function MemberInteractions({room,seat}){
          const status=seat.useSessionStatus(s=>s);
          const members=memberRequests(room,status);
          return members.length?h('div',{style:{maxHeight:'46vh',overflow:'auto',overscrollBehavior:'contain'}},
            ...members.map(m=>h(PendingMember,{key:m.sessionId,member:m,seat}))):null;
        }
