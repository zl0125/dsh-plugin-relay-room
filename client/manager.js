        function useMemberModels(room){
          const ids=(room?.members||[]).filter(m=>!m.removed&&!m.fresh&&m.sessionId).map(m=>m.sessionId).join('|');
          const [,redraw]=state(0);
          const projections=()=>ctx.sessions.list.getSnapshot().projectionsBySession;
          const selection=(all,id)=>all[id]?.values?.modelSelection?.next;
          effect(()=>{
            if(!ids)return;
            const keys=ids.split('|');let signature;
            const sync=()=>{
              const all=projections(),next=JSON.stringify(keys.map(id=>{
                const x=selection(all,id);return [all[id]?.values?.agentPreset,x?.provider,x?.model,x?.reasoningEffort];
              }));
              if(next!==signature){signature=next;redraw(n=>n+1)}
            };
            const off=ctx.sessions.list.subscribe(sync);sync();
            for(const id of keys)ctx.sessions.refreshProjections(id).catch(()=>{});
            return off;
          },[ids]);
          if(!ids)return room;
          // Native next selection takes precedence over the last completed turn.
          const all=projections();
          return {...room,members:room.members.map(m=>{
            const x=!m.removed&&!m.fresh&&selection(all,m.sessionId);
            const preset=!m.removed&&!m.fresh&&all[m.sessionId]?.values?.agentPreset;
            const current=typeof preset==='string'&&preset?{...m,agentPreset:preset}:m;
            return x?.provider&&x.model?{...current,provider:x.provider,model:x.model,effort:x.reasoningEffort||''}:current;
          })};
        }
        function Manager({sessionId,central=false,seat}){
          let focus=central?{sessionId}:destinations.get(sessionId)||{sessionId};
          const [intent,setIntent]=state(focus),[catalog,setCatalog]=state(null),[room,setRoom]=state(null);
          const [busy,setBusy]=state(false),lock=ref(false),seq=ref(0),current=ref(null),loadId=ref(0);
          const [error,fail]=state(''),[note,notify]=state(''),[question,ask]=state(null),[source,setSource]=state(null);
          const [rail,showRail]=state(false),[query,setQuery]=state('');
          const [location,setLocation]=state({}),{workspaceId,roomId,creating,importingRoom,templating,preset}=location;
          const all=catalog?.workspaces||[],models=catalog?.models||[],ws=all.find(w=>w.id===workspaceId);
          const warn=e=>fail(e?.message||String(e));
          const confirm=(title,detail)=>new Promise(done=>ask({title,detail,done}));
          const chooseDialog=(title,detail,choices)=>new Promise(done=>ask({title,detail,choices,done}));
          function navigate(id,rid,create=false,importTarget='',templateView=false,nextPreset=null){
            seq.current++;
            if(!rid||current.current?.id!==rid||current.current?.workspaceId!==id){current.current=null;setRoom(null)}
            showRail(false);fail('');notify('');
            focus={workspaceId:id,roomId:rid};if(!central)destinations.set(sessionId,focus);setLocation({...focus,creating:create,importingRoom:importTarget,templating:templateView,preset:nextPreset});
          }
          function publish(r){
            if(!r||r.rev<current.current?.rev)return;
            publishRoom(workspaceId,r.id||roomId,r);
            current.current=r;setRoom(r);
          }
          async function refresh(open){
            const ticket=++loadId.current,start=seq.current;
            try{
              const data=await rpc({action:'list'});if(ticket!==loadId.current)return;
              syncVisibility(data.workspaces.flatMap(w=>w.rooms),data.releasedSessions);publishMenu(data.workspaces);setCatalog(data);
              if(!open||start!==seq.current)return;
              const sessions=ctx.workspaces.list.getSnapshot().items;
              const id=open.workspaceId||sessions.find(x=>x.sessionIds?.includes(open.sessionId))?.workspaceId;
              const w=data.workspaces.find(x=>isRoom(open.sessionId)?x.rooms.some(r=>r.anchorId===open.sessionId):x.id===id||x.sessionIds?.includes(open.sessionId));
              const selected=(open.create||open.importToRoom)?null:w?.rooms.find(r=>r.id===open.roomId||(open.sessionId&&r.anchorId===open.sessionId));
              if(central&&(!w?.enabled||!selected)){fail('群聊未开启或已归档，请从工作区右键管理。');return}
              if((open.dissolve||open.moveTarget)&&w?.enabled&&selected&&current.current?.id===selected.id&&current.current?.workspaceId===w.id){
                if(!central)destinations.set(sessionId,{workspaceId:w.id,roomId:selected.id});
                return;
              }
              setSource(null);navigate(w?.id,w?.enabled?selected?.id:null,Boolean(open.create&&w?.enabled),open.importToRoom||'');
              if(selected)return;
              if(!w&&open.sessionId&&!open.importToRoom)fail('该会话不属于已登记的工作区。请先从 DSH 侧栏选择工作区。');
              if((w||open.importToRoom)&&(open.importBranch||open.importToRoom||open.sessionId)){
                const sid=open.importBranch||open.importToRoom||open.sessionId,sourceGeneration=seq.current;
                const snap=ctx.sessions.list.getSnapshot();
                const titleText=snap.byId[sid]?.title||'';
                const sourceWs=sessions.find(x=>x.sessionIds?.includes(sid));
                const baseSource={workspaceId:w?.id||'',quote:open.quote,importBranch:open.importBranch||open.importToRoom||'',title:titleText,workspaceTitle:sourceWs?.title||''};
                setSource(baseSource);
                await ctx.sessions.refreshProjections(sid);
                const p=ctx.sessions.list.getSnapshot().projectionsBySession[sid]?.values?.modelSelection;
                const value=p?.next||p?.lastUsed;
                if(ticket===loadId.current&&sourceGeneration===seq.current&&value&&data.models.some(x=>keyOf(x)===keyOf(value)))setSource({...baseSource,model:{...value,effort:value.reasoningEffort}});
              }
            }catch(e){if(ticket===loadId.current)warn(e)}
          }
          effect(()=>{const receive=(id,value)=>{if(!central&&id===sessionId)setIntent(value)};links.add(receive);return ()=>{links.delete(receive);seq.current++;loadId.current++}},[]);
          effect(()=>{refresh(intent)},[intent]);
          effect(()=>{
            const onCatalog=data=>{
              if(!data?.workspaces)return;
              setCatalog(old=>old?{...old,workspaces:data.workspaces.map(w=>({...w,sessionIds:old.workspaces.find(x=>x.id===w.id)?.sessionIds}))}:old);
            };
            catalogListeners.add(onCatalog);return ()=>{catalogListeners.delete(onCatalog)};
          },[]);
          effect(()=>{
            if(!roomId)return;
            const sync=data=>{
              const next=data.workspaces?.find(w=>w.enabled&&w.rooms.some(x=>x.id===roomId));
              if(next&&next.id!==workspaceId&&!lock.current)navigate(next.id,roomId);
            };
            catalogListeners.add(sync);return ()=>catalogListeners.delete(sync);
          },[roomId,workspaceId]);
          effect(()=>{if(!roomId||!ws?.enabled)return;
            const generation=seq.current,addr={roomId,workspaceId};let ended=false;
            const pulse=()=>{if(central&&!document.hidden)rpc({...addr,action:'heartbeat'}).catch(e=>{if(!ended)warn(e)})};
            const unsub=subscribeRoom(workspaceId,roomId,{
              locked:()=>lock.current,
              onRoom(next){if(!ended&&generation===seq.current&&next&&next.rev>=(current.current?.rev??-1)){current.current=next;setRoom(next)}},
              onError(e){if(!ended&&generation===seq.current)warn(e)},
            });
            const visible=()=>{if(!document.hidden)pulse()};
            pulse();const heart=setInterval(pulse,5000);document.addEventListener('visibilitychange',visible);
            return ()=>{ended=true;unsub();clearInterval(heart);document.removeEventListener('visibilitychange',visible)};
          },[location,ws?.enabled]);
          async function prepareSessionDeletes(ids,verifyError){
            const groups=[];
            for(let i=0;i<ids.length;i+=200){
              const sessionIds=ids.slice(i,i+200);
              const p=await sessionsApi('delete-preview',{sessionIds});
              if(!p?.previewToken||!Array.isArray(p.subagents)||p.subagentCount!==p.subagents.length)throw Error('DSH 删除预览不完整，请刷新后重试');
              const extra=p.subagents.find(s=>!ids.includes(s.id));
              if(extra)throw Error(`${verifyError}：DSH 额外发现子会话 ${extra.id}（父会话 ${extra.parentSession}），请刷新后重新确认范围`);
              groups.push({sessionIds,previewToken:p.previewToken});
            }
            return groups;
          }
          async function applySessionDisposition(mode,targetIds,groups,deleteError){
            if(mode==='delete'&&groups.length){
              for(const group of groups){
                const result=await sessionsApi('batch',{...group,action:'delete'});
                const bad=result.items?.find(i=>i.status!=='success');
                if(bad||result.items?.length!==group.sessionIds.length)throw Error(bad?.error||deleteError);
              }
            }else if(mode==='show'){
              const byId=ctx.sessions.list.getSnapshot().byId;
              for(const id of targetIds)if(byId[id]?.archived)await ctx.workspaces.unarchiveSession?.(id).catch(()=>{});
            }else if(mode==='archive'){
              for(const id of targetIds)await ctx.workspaces.archiveSession?.(id).catch(()=>{});
            }
          }
          async function act(action,params={},success=''){
            if(lock.current)return;
            const generation=seq.current;
            lock.current=true;setBusy(true);fail('');notify('');
            try{
              const value=await rpc({action,workspaceId,roomId,rev:room?.rev,opId:newKey(),...params});
              if(generation!==seq.current)return;
              if(action==='create'){navigate(workspaceId,value.id);publish(value)}
              else if(action==='enable')navigate(workspaceId,null,params.enabled&&!ws.rooms.length);
              else if(action==='export')notify('已导出至 '+value.path);
              else if(action!=='download')publish(value);
              const after=seq.current;
              if(['enable','create','settings','link'].includes(action))await refresh();
              if(after!==seq.current)return;
              if(action==='selectMemberModel'){
                try{await ctx.sessions.refreshProjections(params.sessionId)}
                catch{if(after===seq.current)notify('模型已切换，原生会话显示待刷新');return value}
              }
              if((action==='create'&&params.members?.some(m=>m.sourceSessionId))||(action==='add'&&params.sourceSessionId)||(action==='recoverMember'&&params.mode==='reset'))await ctx.sessions.refresh();
              if(after!==seq.current)return;
              if(['create','link'].includes(action)&&value.anchorId)await enter(value);
              if(action==='settings'&&params.patch.archived!==undefined){await ctx.sessions.refresh();if(after!==seq.current)return;if(params.patch.archived)navigate(workspaceId)}
              if(value?.linkError)fail('工作区入口：'+value.linkError);
              if(success)notify(success);
              return value;
            }catch(e){if(generation===seq.current)warn(e)}finally{setBusy(false);lock.current=false}
          }
          function describeActiveTopic(r,activeWatches){
            const status=r?.run?.status;
            if(status==='running'){
              const n=r.live?.length||0;
              return n>0?`讨论进行中（${n} 位成员发言中）`:'讨论进行中';
            }
            if(status==='waiting')return activeWatches>0?`后台任务等待唤醒中（${activeWatches} 项监听）`:'等待成员回应中';
            if(status==='paused')return r.run?.reason?`话题已暂停（${r.run.reason}）`:'话题已暂停待处理';
            if(status==='stopping')return '话题正在停止中';
            if(activeWatches>0)return `后台任务监听活跃（${activeWatches} 项）`;
            if(r?.live?.length>0)return `成员发言中（${r.live.length} 位）`;
            return '活动中的话题';
          }
          async function dissolve(rebuild=false){
            rebuild=rebuild===true;
            if(lock.current||!room)return;
            const addr={workspaceId,roomId};
            lock.current=true;setBusy(true);fail('');notify('');
            let started=false;
            try{
              let stopActive=false;
              const actionLabel=rebuild?'重建':'解散';
              const activeWatches=(room.jobWatches||[]).filter(w=>w.status==='active').length;
              const hasTopic=active(room)||(room.live?.length>0)||activeWatches>0;
              const askActiveTopic=async(detailText)=>{
                const pickedAction=await chooseDialog('当前群聊有活动中的话题',detailText,[
                  {
                    value:'stop_and_dissolve',
                    label:`停止当前话题并继续${actionLabel}`,
                    detail:`立即停止群内当前讨论${activeWatches>0?'并取消后台监听':''}，等待发言中断后进入${actionLabel}确认。`,
                    confirmLabel:`停止并继续${actionLabel}`,
                    danger:true,
                  },
                  {
                    value:'stop_only',
                    label:'仅停止当前话题，暂不解散',
                    detail:'先停止当前活跃讨论并保留群聊，方便确认结果后再决定是否解散。',
                    confirmLabel:'仅停止话题',
                  },
                ]);
                if(!pickedAction)return null;
                if(pickedAction==='stop_only'){
                  try{
                    const latest=current.current||room;
                    const stopped=await rpc({...addr,action:'control',command:'stop',rev:latest?.rev,opId:newKey(),...(latest?.run?.id?{runId:latest.run.id}:{}),cancelJobWatches:true});
                    publish(stopped);
                    notify('已停止当前话题，现在可以重新点击解散群聊');
                  }catch(err){
                    if(/没有正在进行的讨论/.test(err?.message||''))notify('当前话题已结束，现在可以解散群聊');
                    else throw err;
                  }
                  return 'stopped';
                }
                return 'proceed';
              };
              if(hasTopic){
                const statusText=describeActiveTopic(room,activeWatches);
                const runningJobs=(room.memberJobs||[]).filter(j=>j.status==='running'||j.status==='stopping').length;
                const jobHint=runningJobs>0?` 当前成员私聊中仍有 ${runningJobs} 个运行中的后台任务，停止群话题会取消自动唤醒监听，下一步可选择保留或删除成员私聊。`:'';
                const decision=await askActiveTopic(`「${room.name}」当前处于「${statusText}」，无法在话题活动期间直接${actionLabel}，请选择处理方式：${jobHint}`);
                if(decision!=='proceed')return;
                stopActive=true;
              }
              let preview;
              try{
                preview=await rpc({...addr,action:'dissolvePreview',...(stopActive?{stopActive:true}:{})});
              }catch(err){
                if(!stopActive&&/活动中的话题|请先结束讨论/.test(err?.message||'')){
                  const decision=await askActiveTopic(`「${room.name}」当前仍有活动中的话题或未结束的讨论，无法直接${actionLabel}，请选择处理方式：`);
                  if(decision!=='proceed')return;
                  preview=await rpc({...addr,action:'dissolvePreview',stopActive:true});
                }else throw err;
              }
              if(preview.room)publish(preview.room);
              const {ids,rev}=preview;
              const anchorId=preview.anchorId||(ANCHOR_PREFIX+room.id);
              const sideIds=new Set(preview.sideIds||[]);
              const memberIds=preview.memberIds||ids.filter(id=>id!==anchorId&&!sideIds.has(id));
              const cleanup=sideIds.size?`群聊入口及其 ${sideIds.size} 个附属会话`:'群聊入口';
              const childHint=preview.memberChildIds?.length?`及其 ${preview.memberChildIds.length} 个子会话`:'';
              const current=room.members.filter(m=>!m.removed);
              let mode='delete';
              if(rebuild){
                const detail=`先为 ${current.map(m=>m.name).join('、')} 创建普通独立会话，保留成员配置和群设置。新会话会列在工作区，不迁移旧聊天。随后`;
                if(!await confirm(`重建「${room.name}」？`,`${detail}删除旧群成员私聊和${cleanup}，共 ${ids.length} 个 DSH 会话（含已移出成员及重置前的历史会话）。无法撤销。不会删除项目文件，公开群记录与群文件保留在加密存储中，不再列出。`))return;
              }else{
                const countHint=memberIds.length>0?`（${memberIds.length} 个私聊${childHint}）`:'（当前暂无已建立私聊）';
                const picked=await chooseDialog(`解散「${room.name}」？`,`以下选项均会永久删除${cleanup}。请选择如何处理成员私聊。公开群记录仍保留在加密存储中，不会删除项目文件或导入分支的原普通对话。`,[
                  {value:'delete',label:`删除群聊并删除成员私聊（共 ${ids.length} 个会话）`,detail:`删除${cleanup}与 ${memberIds.length} 个成员私聊${childHint}，无法撤销。`,confirmLabel:'解散并删除私聊',danger:true},
                  {value:'show',label:`保留成员私聊并显示在工作区${countHint}`,detail:`删除${cleanup}，将成员私聊绑定到当前工作区并解除隐藏。`,confirmLabel:'解散并显示私聊'},
                  {value:'archive',label:`将成员私聊绑定工作区并存档${countHint}`,detail:`删除${cleanup}，将成员私聊归档，可在 DSH 归档列表中找回。`,confirmLabel:'解散并归档私聊'},
                ]);
                if(!picked)return;
                mode=picked;
              }
              const deleteIds=mode==='delete'?ids:ids.filter(id=>id===anchorId||sideIds.has(id));
              const groups=await prepareSessionDeletes(deleteIds,'存在未核实的关联会话，不能安全解散');
              let replacement;
              if(rebuild){
                if((preview.room?.rev??room.rev)!==rev||!current.length)throw Error('旧群已变化或没有有效成员');
                replacement=await rpc({action:'create',workspaceId,name:room.name,members:current,opId:'replacement:'+room.id});
                if(!replacement.anchorId||replacement.id===roomId||replacement.members.length!==current.length||replacement.messages.length)throw Error('新群状态异常，旧群未删除');
                const target={workspaceId,roomId:replacement.id};
                await rpc({...target,action:'settings',patch:room.settings,rev:replacement.rev,opId:'copy:'+room.id});
                for(const m of replacement.members){
                  const {sessionId}=await rpc({...target,action:'privateSession',id:m.id});
                  if(!sessionId.endsWith('-main')||ids.includes(sessionId))throw Error('成员会话验证失败，旧群未删除');
                }
                await ctx.sessions.refresh();
                const list=ctx.sessions.list.getSnapshot().byId;
                if(replacement.members.some(m=>!list[m.sessionId]||list[m.sessionId].origin==='side'))throw Error('新成员尚未同步为普通会话，旧群未删除');
              }
              const start=await rpc({...addr,action:'dissolveStart',confirmed:true,rev,ids:deleteIds,mode});started=true;
              if(start.releasedSessions)syncVisibility([],start.releasedSessions);
              await applySessionDisposition('delete',deleteIds,groups,'部分会话未删除');
              if(mode!=='delete')await applySessionDisposition(mode,memberIds,[],'部分会话处理失败');
              const done=await rpc({...addr,action:'dissolveFinish',rev:start.rev});started=false;
              if(done.releasedSessions)syncVisibility([],done.releasedSessions);
              navigate(workspaceId);await refresh();await ctx.sessions.refresh();
              if(replacement){await enter(replacement);notify('已重建为普通成员会话')}
              else notify(mode==='show'?'群聊已解散，成员私聊已转为普通对话显示在工作区':mode==='archive'?'群聊已解散，成员私聊已绑定工作区并归档隐藏':'群聊已解散并删除成员私聊');
            }catch(e){fail(e.message+(started?'。请从群管理继续解散，已删除的会话不会重建。':''))}
            finally{lock.current=false;setBusy(false)}
          }
          async function disposeMember(m,{isDelete}){
            if(lock.current||!room||!m||(isDelete&&!m.removed))return false;
            const addr={workspaceId,roomId};
            lock.current=true;setBusy(true);fail('');notify('');
            try{
              const {ids=[],busy:memberBusy}=await rpc({...addr,action:'memberSessions',id:m.id});
              let mode=isDelete?'none':'keep';
              if(ids.length>0){
                const picked=await chooseDialog(
                  isDelete?`删除历史成员「${m.name}」？`:`移出成员「${m.name}」？`,
                  isDelete?'该历史成员仍有未处理的私聊会话，请选择处理方式（群聊公屏记录、已分享文件及导入分支的原普通对话均不受影响）：':'请选择如何处理该成员的私聊会话（群内历史发言与已分享文件均保留，导入分支的原普通对话不受影响）：',
                  isDelete?[
                    {value:'delete',label:`删除历史成员并删除私聊会话（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，并删除剩余私聊会话，无法撤销。',confirmLabel:'删除用户并删除私聊',danger:true},
                    {value:'show',label:`删除历史成员，保留私聊并显示在工作区（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，将剩余私聊绑定到当前工作区并作为正常普通对话显示。',confirmLabel:'删除用户并显示私聊'},
                    {value:'archive',label:`删除历史成员，将私聊绑定工作区并存档（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，将剩余私聊绑定到当前工作区并归档隐藏。',confirmLabel:'删除用户并归档私聊'},
                  ]:[
                    {value:'delete',label:`移出并删除成员私聊会话（${ids.length} 个）`,detail:'删除该成员的私聊会话，无法撤销。',confirmLabel:'移出并删除私聊',danger:true},
                    {value:'show',label:`移出，保留私聊并显示在工作区（${ids.length} 个）`,detail:'将该成员私聊绑定到当前工作区并解除隐藏，作为正常普通对话显示。',confirmLabel:'移出并显示私聊'},
                    {value:'archive',label:`移出，将私聊绑定工作区并存档（${ids.length} 个）`,detail:'将该成员私聊绑定到当前工作区并归档不显示，可在 DSH 归档列表中找回。',confirmLabel:'移出并归档私聊'},
                  ]);
                if(!picked)return false;
                mode=picked;
              }else if(!await confirm(
                isDelete?`删除历史成员「${m.name}」？`:`移出 ${m.name}？`,
                isDelete?'将从历史成员列表中永久移除该用户记录并释放其昵称。群公屏中的历史发言、已分享文件，以及已保留在工作区的私聊会话均不受影响。':'保留历史发言和已分享的文件，解除相关等待。'
              ))return false;
              let groups=[];
              if(mode==='delete'&&ids.length){
                if(memberBusy)throw Error('该成员私聊正在运行或排队中，请先停止后再删除其会话');
                groups=await prepareSessionDeletes(ids,'存在未核实的关联会话，未能删除成员私聊');
              }
              const value=isDelete
                ?await rpc({...addr,action:'deleteMember',id:m.id,rev:room.rev,opId:newKey(),sessionAction:mode})
                :await rpc({...addr,action:'member',id:m.id,rev:room.rev,opId:newKey(),patch:{removed:true,...(mode!=='keep'?{sessionAction:mode}:{})}});
              publish(value);
              if(value?.releasedSessions)syncVisibility([],value.releasedSessions);
              await applySessionDisposition(mode,value?.handledSessions||ids,groups,isDelete?'历史成员已删除，但部分私聊会话未能删除':'成员已移出，但部分私聊会话未能删除');
              if(mode!==(isDelete?'none':'keep'))await ctx.sessions.refresh();
              notify(isDelete
                ?(mode==='delete'?`已删除历史成员「${m.name}」并删除剩余私聊`:mode==='show'?`已删除历史成员「${m.name}」，其私聊已显示在工作区`:mode==='archive'?`已删除历史成员「${m.name}」，其私聊已绑定工作区并归档`:`已删除历史成员「${m.name}」`)
                :(mode==='delete'?`已移出「${m.name}」并删除成员私聊会话`:mode==='show'?`已移出「${m.name}」，其私聊已转为普通会话显示在工作区`:mode==='archive'?`已移出「${m.name}」，其私聊已绑定工作区并归档隐藏`:`已移出「${m.name}」`));
              return true;
            }catch(e){warn(e);return false}
            finally{lock.current=false;setBusy(false)}
          }
          const removeMember=m=>disposeMember(m,{isDelete:false});
          const deleteMember=m=>disposeMember(m,{isDelete:true});
          const misplaced=room&&all.find(w=>w.id!==workspaceId&&w.sessionIds?.includes(room.anchorId));
          const repairTarget=room?.workspaceMove?.target||misplaced?.id;
          async function moveGroup(targetWorkspaceId,restore=false){
            if(lock.current||!room)return;
            lock.current=true;setBusy(true);fail('');notify('');
            const addr={workspaceId,roomId,targetWorkspaceId,restore,rev:room.rev};
            try{
              const preview=await rpc({...addr,action:'movePreview'});
              const target=restore?workspaceId:targetWorkspaceId;
              const response=await fetch('session-manager/api/workspaces',{cache:'no-store'});
              const data=await response.json();
              const dest=data.result?.workspaces?.find(w=>w.id===target);
              if(!response.ok||!data.ok||!dest||dest.path!==preview.destination)throw Error('目标工作区目录已变化或会话管理器不可用，请刷新后重试');
              const details=`目标：${dest.title} · ${dest.path}\n共 ${preview.ids.length} 个原生会话，需移动 ${preview.pendingIds.length} 个。`+(restore?'\n恢复到群记录所在工作区。':'\n迁移群记录和加密附件，必要时开启目标工作区群聊。项目文件和消息里的绝对路径不移动。'+(preview.refs.length?`\n以下工作区引用将转为加密副本：\n${preview.refs.join('\n')}`:''));
              if(!await confirm(`${restore?'恢复':'迁移'}「${room.name}」？`,details))return;
              const request={...addr,confirmed:true,ids:preview.ids};
              const plan=await rpc({...request,action:'moveStart'});
              for(const sessionId of plan.pendingIds)await sessionsApi('move',{sessionId,targetWorkspaceId:target,targetRevision:dest.moveRevision});
              await rpc({...request,action:'moveFinish',rev:plan.rev,token:plan.token});
              navigate(target,roomId);await ctx.sessions.refresh();await refreshCatalog(true);await refresh();notify(restore?'群聊已恢复原位':'群聊及关联会话已迁移');
            }catch(e){fail(e.message);await refresh()}finally{lock.current=false;setBusy(false)}
          }
          const consumed=ref(null);
          effect(()=>{
            if(central||(!intent.dissolve&&!intent.moveTarget)||consumed.current===intent||busy||!room||room.anchorId!==intent.sessionId||room.id!==roomId||room.workspaceId!==workspaceId)return;
            consumed.current=intent;
            if(intent.moveTarget){void moveGroup(intent.moveTarget);return}
            void dissolve();
          },[intent,room,busy,central,workspaceId,roomId]);
          const common={busy,act,dissolve,removeMember,deleteMember,confirm,fail,notify,ws,models,presets:catalog?.presets||[],navigate,room:useMemberModels(room),source:source?.workspaceId===workspaceId?source:null,clearSource:()=>setSource(null)};
          const choose=id=>{if(id!==workspaceId)setSource(null);navigate(id)};
          const visibleWs=all.filter(w=>(!ws||ws.id===w.id)&&[w.title,w.path,...w.rooms.map(r=>r.name)].join(' ').toLowerCase().includes(query.toLowerCase()));
          const ordered=w=>w.rooms.filter(r=>!r.archived).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
          const badge=r=>r.archived?'归档':r.id===roomId&&active(room)?'运行':r.id!==roomId&&!r.muted&&seen.has(r.id)&&r.lastSeq>seen.get(r.id)?'未读':r.pinned?'置顶':null;
          const left=rail&&h('aside',{className:'side rail stack',style:{position:'absolute',inset:'0 auto 0 0',zIndex:4}},
            row(icon('group',22),title(label()),grow(),ib('refresh','刷新工作区',()=>{fail('');refresh()}),ib('close','关闭',()=>showRail(false),'bare fold')),
            input(query,setQuery,'查找工作区或群聊',{type:'search'}),
            ...visibleWs.map(w=>h('div',{key:w.id},
              btn([icon('files'),h('span',{className:'grow cut',key:'name'},w.title||w.path),h('small',{key:'flag'},w.error?'异常':w.enabled?String(w.rooms.length):'开启')],()=>choose(w.id),'nav '+(w.id===workspaceId&&!roomId&&!creating?'sel':''),busy,{title:w.path}),
              w.enabled&&ordered(w).map(r=>btn([icon('group'),h('span',{className:'grow cut',key:'room'},r.name),h('small',{key:'state'},badge(r))],()=>{if(w.id!==workspaceId)setSource(null);navigate(w.id,r.id)},'nav '+(r.id===roomId?'sel':''),busy,{key:r.id,title:r.name,style:{paddingLeft:24}})),
              w.enabled&&w.id===workspaceId&&btn('＋ 新建群聊',()=>navigate(w.id,null,true),'nav accent',busy,{style:{paddingLeft:24}}))),
            !visibleWs.length&&sub(query?'没有匹配的工作区':catalog?'请在 DSH 侧栏添加工作区。':'读取中…'));
          const toggleRail=()=>showRail(x=>!x);
          const intro=()=>!catalog?title('正在连接工作区…')
            :importingRoom?h(ImportToRoom,{key:importingRoom,presets:common.presets,workspaces:all,sourceWsId:workspaceId,source,sourceSessionId:importingRoom,fail,notify,navigate,onDone:async(wsId,res)=>{await refresh();navigate(wsId,res?.room?.id);if(res?.room?.anchorId)await enter(res.room).catch(()=>{})}})
            :!ws?stack(title('选择工作区'),sub('从侧栏选择一个已登记的 DSH 工作区。'),...all.map(w=>btn(w.title||w.path,()=>choose(w.id),'nav',false,{key:w.id})))
            :templating&&ws.enabled?h(QuickTemplates,{ws,workspaces:all,models,presets:common.presets,busy,fail,notify,confirm,navigate,onApply:p=>navigate(ws.id,null,true,'',false,p)})
            :creating&&ws.enabled?h(Create,{...common,preset,key:ws.id+':'+(common.source?.importBranch||'')+':'+(preset?.key||'')})
            :roomId&&ws.enabled?stack(title('正在打开群聊…'),btn('返回工作区',()=>choose(workspaceId)))
            :stack(div('big',icon('group',31)),div('tag','RELAY ROOM  /  工作区'),h('h2',null,ws.title),sub(ws.path),
              ws.error?div('danger',ws.error):h(Fragment,null,
                h('p',null,ws.enabled?'选择已有群聊，或创建一组独立会话。':'把不同模型邀请到同一个讨论里。开启后不会自动调用模型，也不会修改项目代码。'),
                div('slab',title('群聊数据'),sub('群记录、图片和明确保存的副本加密保存在工作区 .relay-room/。位置引用跟随原件变化。索引、密钥和原生会话由本机管理。'),sub('请避免将内部资料和聊天记录提交到版本库。')),
                common.source&&div('hint',common.source.quote?'已选中文本，进入群聊后可插入公开草稿。':common.source.model?'新建群聊时使用所选会话的模型，不复制其历史。':'该会话未提供可用的模型配置，请手动选择模型。'),
                ws.enabled?stack(row(btn('＋ 新建群聊',()=>navigate(ws.id,null,true),'solid',busy),btn('从模板 / 已有群建群',()=>navigate(ws.id,null,false,'',true),'soft',busy)),
                  ...ordered(ws).map(r=>row(btn(r.name,()=>enter(r,source?.quote?{quote:source.quote}:null).catch(warn),'nav grow',busy,{key:r.id}),btn('管理',()=>navigate(ws.id,r.id),'bare',busy))),
                  ws.rooms.some(r=>r.archived)&&h('details',null,h('summary',null,'已归档'),...ws.rooms.filter(r=>r.archived).map(r=>btn(r.name,()=>navigate(ws.id,r.id),'nav',busy,{key:r.id}))))
                  :btn('开启工作区群聊',()=>act('enable',{enabled:true}),'solid',busy)));
          return h('section',{className:'rr7'+(central?' rrCentral':''),'aria-label':central?'工作区群聊':'群聊管理',onKeyDown:e=>{if(e.key==='Escape')showRail(false)}},h('style',null,css),!central&&left,
            div('column',(error||note)&&h('div',{className:'note line '+(error?'danger':'accent'),role:error?'alert':'status'},div('grow',error||note),ib('close','关闭提示',()=>{fail('');notify('')})),
              repairTarget&&div('hint',sub(`群聊迁移未完成：${ws?.title} → ${all.find(w=>w.id===repairTarget)?.title||repairTarget}`),row(btn('继续迁移',()=>moveGroup(repairTarget),'accent',busy),btn('恢复原工作区',()=>moveGroup(repairTarget,true),'bare',busy))),
              room&&ws?.enabled&&!room.anchorId&&btn('在工作区显示此群聊',()=>act('link'),'bare accent',busy),
              central?(room&&ws?.enabled?h(Chat,{...common,seat,key:workspaceId+':'+roomId,toggleRail:()=>go({workspaceId,sessionId})}):sub(error?'':'正在打开群聊…')):
              room&&ws?.enabled?h(Manage,{...common,key:roomId}):h(Fragment,null,div('bar',ib('menu','群聊列表',toggleRail,'bare fold'),title('群聊管理'),grow(),ib('refresh','重新加载',()=>{fail('');refresh(focus)})),div('scroll',div('center',intro())))),
            question&&h(Dialog,{question,finish:value=>{ask(null);question.done(value)}}));
        }
