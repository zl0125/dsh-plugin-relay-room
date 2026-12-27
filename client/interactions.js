        // Render questions from the live carrier, never from tool logs. Other
        // interactions (including approvals) stay in the native composer.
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
        function questionAnswers(questions,drafts){
          return questions.map(({id,options=[]},i)=>{
            const {selected=[],custom=''}=drafts[i]||{};
            return {id,selected:selected.map(label=>{
              const plain=label.replace(/\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i,'');
              return options.some(o=>o.label===plain)?label:plain;
            }),...(custom.trim()?{custom:custom.trim()}:{})};
          });
        }
        function MemberQuestion({pending:p,seat}){
          const current=seat.useSessionStatus(s=>s.get(p.sessionId)?.pendingInteraction);
          const card=React.useSyncExternalStore(p.subscribe,p.snapshot);
          const [drafts,update]=state([]),[busy,lock]=state(false),[error,fail]=state('');
          const sent=React.useRef(null);
          effect(()=>()=>p.releaseFocus?.(),[p]);
          effect(()=>{
            if(card.state==='continued'&&sent.current==='waterfall'){
              sent.current=null;lock(false);fail('等待已结束，请重新提交回答。');
            }
          },[card.state,busy]);
          if(current!==p||card.closed||p.review!==undefined)return null;
          const change=(i,value)=>{p.engage?.();fail('');update(old=>{const next=old.slice();next[i]=value;return next})};
          const answers=questionAnswers(p.questions,drafts);
          async function submit(){
            const live=p.snapshot();
            if(current!==p||sent.current||live.closed||live.channel==='none')return;
            sent.current=live.channel;lock(true);fail('');
            try{
              await p.answer({answers});
              if(live.channel==='rpc'){
                try{await p.dismiss?.()}catch{fail('回答已送达，请在原生会话核对。')}
              }
            }catch(e){sent.current=null;lock(false);fail(e.message||'提交失败，请在原生会话中核对。')}
          }
          return h('div',{className:'stack',onFocus:()=>p.holdFocus?.(),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))p.releaseFocus?.()}},
            ...p.questions.map((q,i)=>{
              const {selected=[],custom='',skip=false}=drafts[i]||{};
              return h('div',{key:q.id,className:'stack'},
                h('strong',null,q.header?`${q.header} · ${q.question}`:q.question),
                ...(q.options||[]).map(({label,description})=>btn(h('span',null,label,description&&sub(description)),()=>change(i,q.multiSelect?
                  {selected:selected.includes(label)?selected.filter(x=>x!==label):[...selected,label],custom}:{selected:[label]}),
                  selected.includes(label)?'soft':'',busy,{key:label,'aria-pressed':selected.includes(label),style:{textAlign:'left',justifyContent:'flex-start',whiteSpace:'normal'}})),
                row(input(custom,value=>change(i,{custom:value,selected:q.multiSelect?selected:[]}), '自定义回答',{disabled:busy,'aria-label':q.question}),
                  btn(skip?'取消跳过':'跳过此题',()=>change(i,{skip:!skip}),'bare',busy)));
            }),
            row(btn(busy?'已提交，等待确认…':'提交回答',submit,'soft',busy||card.channel==='none'||answers.some((a,i)=>!a.selected.length&&!a.custom&&!drafts[i]?.skip)),
              !busy&&card.channel==='none'&&sub('等待原生回答通道，可在原生会话中核对。'),
              card.countdown&&sub(`剩余 ${Math.ceil(card.countdown.remainingMs/1000)} 秒`),
              card.autoReject&&btn(`延长等待（${Math.ceil(card.autoReject.remainingMs/1000)} 秒）`,()=>card.autoReject.hold(),'bare',busy)),
            error&&h('div',{role:'alert'},error));
        }
        function PendingMember({member:m,seat,pending}){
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
            pending?.kind==='question'&&pending.sessionId===m.sessionId&&pending.questions?.length?
              typeof pending.answer==='function'&&typeof pending.snapshot==='function'&&typeof pending.subscribe==='function'?
                h(MemberQuestion,{key:pending.key,pending,seat}):
                stack(...pending.questions.map(q=>div('stack',q.question,...(q.options||[]).map(o=>sub(o.label)))),sub('请在原生会话处理')):
            binding&&binding.sessionId===m.sessionId&&seat.SessionProvider&&seat.renderSlot?
              h('div',{className:'rrNativeComposer rrMarkdown',style:{height:'min(36vh,340px)',position:'relative'}},
                h(seat.SessionProvider,{session:binding},seat.renderSlot(memberSeat,{}))):
              sub(binding===null?'正在连接成员会话…':'请在原生会话处理'));
        }
        function MemberInteractions({room,seat}){
          const status=seat.useSessionStatus(s=>s);
          const members=memberRequests(room,status);
          return members.length?h('div',{style:{maxHeight:'46vh',overflow:'auto',overscrollBehavior:'contain'}},
            ...members.map(m=>h(PendingMember,{key:m.sessionId,member:m,seat,pending:status.get(m.sessionId).pendingInteraction}))):null;
        }
