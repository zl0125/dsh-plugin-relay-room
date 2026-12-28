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
        function MemberQuestion({member:m,pending:p,seat,minimized=false,toggleMinimize}){
          const current=seat.useSessionStatus(s=>s.get(p.sessionId)?.pendingInteraction);
          const card=React.useSyncExternalStore(p.subscribe,p.snapshot);
          const [drafts,update]=state([]),[index,setIndex]=state(0),[busy,lock]=state(false),[error,fail]=state('');
          const sent=React.useRef(null);
          effect(()=>()=>p.releaseFocus?.(),[p]);
          effect(()=>{
            if(card.state==='continued'&&sent.current==='waterfall'){
              sent.current=null;lock(false);fail('等待已结束，请重新提交回答。');
            }
          },[card.state,busy]);
          if(current!==p||card.closed||p.review!==undefined)return null;
          const questions=p.questions||[];
          const safeIndex=Math.min(index,Math.max(0,questions.length-1));
          const q=questions[safeIndex];
          if(!q)return null;
          const draft=drafts[safeIndex]||{selected:[],custom:'',skip:false};
          const answered=item=>Boolean(item&&(item.selected?.length>0||item.custom?.trim()));
          const completed=item=>answered(item)||Boolean(item?.skip);
          const change=(i,value)=>{p.engage?.();fail('');update(old=>{const next=old.slice();next[i]=value;return next})};
          const draftAt=(list,i)=>list[i]||{selected:[],custom:'',skip:false};
          async function submitDrafts(values){
            const missing=questions.findIndex((_,i)=>!completed(draftAt(values,i)));
            if(missing>=0){setIndex(missing);fail('请先完成本题或选择跳过。');return}
            const live=p.snapshot();
            if(current!==p||sent.current||live.closed||live.channel==='none')return;
            sent.current=live.channel;lock(true);fail('');
            try{
              await p.answer({answers:questionAnswers(questions,values)});
              if(live.channel==='rpc'){
                try{await p.dismiss?.()}catch{fail('回答已送达，请在原生会话核对。')}
              }
            }catch(e){sent.current=null;lock(false);fail(e.message||'提交失败，请在原生会话中核对。')}
          }
          const isLast=safeIndex>=questions.length-1;
          function continueFlow(){
            if(!answered(draft)){fail('请先选择一个选项或填写自定义回答。');return}
            if(!isLast){setIndex(safeIndex+1);fail('');return}
            void submitDrafts(drafts);
          }
          function skipQuestion(){
            p.engage?.();
            const next=drafts.slice();
            next[safeIndex]={selected:[],custom:'',skip:true};
            update(next);fail('');
            if(!isLast){setIndex(safeIndex+1);return}
            void submitDrafts(next);
          }
          const options=q.options||[];
          const selected=draft.selected||[];
          const custom=draft.custom||'';
          const canSubmit=card.channel!=='none';
          const eyebrow=[m.name,q.header].filter(Boolean).join(' · ');
          const headerEl=h('header',{className:'rrAskHead'},
            h('div',{className:'rrAskHeading'},
              h('div',{className:'rrAskEyebrow'},eyebrow),
              minimized&&h('h2',{className:'rrAskTitle rrAskTitleClamp'},q.question)),
            h('div',{className:'rrAskHeadActions'},
              card.autoReject&&btn(`延长等待（${Math.ceil(card.autoReject.remainingMs/1000)} 秒）`,()=>card.autoReject.hold(),'bare',busy),
              card.countdown&&sub(`剩余 ${Math.ceil(card.countdown.remainingMs/1000)} 秒`),
              btn('查看原生会话',()=>openMemberTools(m.sessionId),'bare accent'),
              toggleMinimize&&btn(minimized?'展开 ▴':'收起 ▾',toggleMinimize,'bare',busy,{
                'aria-expanded':!minimized,
                title:minimized?'展开问题与选项':'最小化问题卡片以查看聊天或发言'
              })));
          return h('section',{
            className:'rrAskCard'+(minimized?' rrAskCardMin':''),
            'aria-label':m.name+' 的待处理交互',
            onMouseMove:card.autoReject?.hold,
            onFocusCapture:card.autoReject?.hold,
            onKeyDownCapture:card.autoReject?.hold,
          },
            headerEl,
            !minimized&&h('div',{className:'rrAskForm',onFocus:()=>p.holdFocus?.(),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))p.releaseFocus?.()}},
              h('div',{className:'rrAskBody'},
                h('h2',{className:'rrAskTitle'},q.question+(q.multiSelect?'（可多选）':'')),
                h('div',{className:'rrAskOptions'},
                  ...options.map(({label,description},optIndex)=>{
                    const picked=selected.includes(label);
                    return h('button',{
                      key:label,type:'button',className:'rrAskOption'+(picked?' sel':''),disabled:busy,'aria-pressed':picked,
                      onClick:()=>change(safeIndex,q.multiSelect
                        ?{selected:picked?selected.filter(x=>x!==label):[...selected,label],custom,skip:false}
                        :{selected:[label],custom:'',skip:false}),
                    },
                      q.multiSelect
                        ?h('span',{className:'rrAskCheck'+(picked?' checked':''),'aria-hidden':true},picked?'✓':'')
                        :h('span',{className:'rrAskNum','aria-hidden':true},String(optIndex+1)),
                      h('span',{className:'rrAskOptText'},
                        h('span',{className:'rrAskOptLabel'},label),
                        description&&h('span',{className:'sub rrAskOptDesc'},description)));
                  }),
                  h('div',{className:'rrAskCustomRow'+(custom.trim()?' filled':'')},
                    q.multiSelect
                      ?h('span',{className:'rrAskCheck'+(custom.trim()?' checked':''),'aria-hidden':true},custom.trim()?'✓':'')
                      :h('span',{className:'rrAskNum','aria-hidden':true},String(options.length+1)),
                    input(custom,value=>change(safeIndex,{custom:value,selected:q.multiSelect?selected:[],skip:false}),'自定义回答…',{
                      disabled:busy,'aria-label':q.question,className:'rrAskInput',
                      onKeyDown:e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();continueFlow()}}
                    })))),
              h('footer',{className:'rrAskFoot'},
                questions.length>1&&h('div',{className:'rrAskPager'},
                  btn('‹',()=>{setIndex(Math.max(0,safeIndex-1));fail('')},'bare',busy||safeIndex===0,{'aria-label':'上一题'}),
                  h('span',{className:'rrAskProgress'},`${safeIndex+1} / ${questions.length}`),
                  btn('›',()=>{setIndex(Math.min(questions.length-1,safeIndex+1));fail('')},'bare',busy||isLast,{'aria-label':'下一题'})),
                h('div',{className:'rrAskFeedback',role:error?'alert':'status'},
                  error||(!busy&&!canSubmit?'等待原生回答通道，可在原生会话中核对。':'')),
                h('div',{className:'rrAskFootActions'},
                  btn('跳过',skipQuestion,'',busy),
                  btn(busy?'已提交，等待确认…':isLast?'提交回答':'下一步',continueFlow,'solid',busy||!answered(draft)||(isLast&&!canSubmit))))));
        }
        function PendingMember({member:m,seat,pending,minimized=false,toggleMinimize}){
          const [binding,setBinding]=state(null);
          effect(()=>{
            let current=true,handle;
            try{
              handle=ctx.sessions.retain(m.sessionId,{source:'sidebarChat',facets:{conversation:true}});
              handle.ready.then(()=>{if(current)setBinding(handle)},()=>{if(current)setBinding(false)});
            }catch{setBinding(false)}
            return ()=>{current=false;handle?.release()};
          },[m.sessionId]);
          const isQuestion=pending?.kind==='question'&&pending.sessionId===m.sessionId&&pending.questions?.length>0;
          if(isQuestion&&typeof pending.answer==='function'&&typeof pending.snapshot==='function'&&typeof pending.subscribe==='function'){
            return h(MemberQuestion,{key:pending.key,member:m,pending,seat,minimized,toggleMinimize});
          }
          return h('section',{className:'rrAskCard'+(minimized?' rrAskCardMin':''),'aria-label':m.name+' 的待处理交互'},
            h('header',{className:'rrAskHead'},
              h('div',{className:'rrAskHeading'},h('div',{className:'rrAskEyebrow'},m.name+' · '+(isQuestion?'待选择':'待处理'))),
              h('div',{className:'rrAskHeadActions'},
                btn('查看原生会话',()=>openMemberTools(m.sessionId),'bare accent'),
                toggleMinimize&&btn(minimized?'展开 ▴':'收起 ▾',toggleMinimize,'bare',false,{'aria-expanded':!minimized}))),
            !minimized&&(isQuestion?
              h('div',{className:'rrAskForm'},
                h('div',{className:'rrAskBody'},...pending.questions.map(q=>h('div',{key:q.id||q.question,className:'rrAskQ'},h('h2',{className:'rrAskTitle'},q.question),...(q.options||[]).map(o=>sub(o.label))))),
                h('footer',{className:'rrAskFoot'},sub('请在原生会话处理'))):
            binding&&binding.sessionId===m.sessionId&&seat.SessionProvider&&seat.renderSlot?
              h('div',{className:'rrAskBody'},
                h('div',{className:'rrNativeComposer rrMarkdown',style:{height:'min(46vh,360px)',position:'relative'}},
                  h(seat.SessionProvider,{session:binding},seat.renderSlot(memberSeat,{})))):
              h('footer',{className:'rrAskFoot'},sub(binding===null?'正在连接成员会话…':'请在原生会话处理'))));
        }
        function MemberInteractions({room,seat}){
          const status=seat.useSessionStatus(s=>s);
          const members=memberRequests(room,status);
          const [minimized,setMinimized]=state(false);
          const [activeId,setActiveId]=state('');
          effect(()=>{if(!members.length&&minimized)setMinimized(false)},[members.length,minimized]);
          if(!members.length)return null;
          const activeMember=members.find(m=>m.sessionId===activeId)||members[0];
          const isMin=minimized;
          return h('div',{className:'rrAskHost'+(isMin?' rrAskMinimized':'')},
            members.length>1&&h('div',{className:'rrAskTabs',role:'tablist','aria-label':'待处理成员'},
              ...members.map(m=>btn(m.name,()=>setActiveId(m.sessionId),m.sessionId===activeMember.sessionId?'sel':'bare',false,{
                key:m.sessionId,role:'tab','aria-selected':m.sessionId===activeMember.sessionId
              }))),
            h(PendingMember,{
              key:activeMember.sessionId,
              member:activeMember,
              seat,
              pending:status.get(activeMember.sessionId).pendingInteraction,
              minimized:isMin,
              toggleMinimize:()=>setMinimized(v=>!v),
            }));
        }
