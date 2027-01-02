        function Side(p){
          const {ws,room:r,tab,view,open,person,members,busy,act,talk,source,confirm,live}=p;
          const memberButton=m=>btn([avatar(m.name),h('span',{className:'grow cut',key:'label'},m.name,h('span',{className:'sub cut'},m.model)),h('small',{key:'status'},m.removed?'已退出':r.live?.some(x=>x.id===m.id)?'思考中':m.muted?'已静音':m.participate===false?'仅@':'›')],()=>view('member',m),'nav',false,{key:m.id});
          switch(tab){
            case 'memory':return h(MemoryPanel,{...p,key:p.memorySource||0});
            case 'goal':return h(GoalPanel,{...p,key:r.goal?.revision||0});
            case 'add':return h(Member,{...p,key:'add'});
            case 'member':return person?h(Member,{...p,key:`${person.id}:${person.epoch}:${person.generation}:${person.removed}`}):h(GroupInfo,{...p,memberButton});
            case 'settings':return h(Settings,p);
            case 'tasks':return h(Tasks,p);
            case 'files':return h(Files,p);
            case 'search':return h(Search,p);
            case 'run':return h(Discussion,p);
            case 'versions':return h(Versions,p);
            default:return h(GroupInfo,{...p,memberButton});
          }
        }
        function GroupInfo({ws,room:r,view,open,members,busy,act,confirm,live,fail,memberButton,dissolve,removeMember}){
          const [query,setQuery]=state(''),[removing,remove]=state(false);
          const filter=m=>[m.name,m.handle,m.model].join(' ').toLowerCase().includes(query.trim().toLowerCase());
          const shown=members.filter(filter),past=r.members.filter(m=>m.removed&&filter(m));
          const line=(label,value,tab)=>btn(h(Fragment,null,h('span',null,label),h('small',{className:'cut'},value||'','  ›')),()=>open(tab),'settingRow');
          return div('gridWrap',input(query,setQuery,'搜索群成员',{type:'search',className:'memberSearch','aria-label':'搜索群成员'}),
            div('roster',...shown.map(m=>h('div',{key:m.id,className:'tile',title:modelLabel(m)},removing?btn('−',()=>{void removeMember(m)},'tileAdd danger',busy,{title:'移出 '+m.name}):face(r,m,fail,view),btn(m.name,()=>view('member',m),'caption',false,{title:m.name+' · 成员设置'}),h('small',{className:'cut',style:{maxWidth:'100%'}},m.model))),
              !query&&!r.archived&&div('tile',btn('＋',()=>view('add'),'tileAdd',busy,{'aria-label':'添加群成员'}),sub('添加')),
              (!query||removing)&&!r.archived&&div('tile',btn(removing?'✓':'−',()=>remove(!removing),'tileAdd',busy,{'aria-label':removing?'完成移出':'移出群成员'}),sub(removing?'完成':'移出'))),
              sub(query&&!shown.length?'未找到当前成员':removing?'点减号选择要移出的成员。':'点头像私聊 · 点昵称设置成员'),
              past.length>0&&h('details',{open:!!query||undefined},h('summary',null,'历史成员 · '+past.length),...past.map(memberButton)),
              div('groupBlock',line('群文件',r.files.length+' 项','files'),line('任务与成果',goalLabel(r)||states[r.run?.status]||'','tasks'),line('群记忆',(r.memory||[]).filter(x=>!x.retired).length+' 条','memory'),line('群设置','权限与偏好','settings')));
        }
        function Tasks({room:r,open,find}){
          const history=r.messages.filter(m=>m.channel==='public'&&m.author==='user'&&m.runId&&m.runId!==r.run?.id);
          const runs=new Map();
          for(const m of history)if(!runs.has(m.runId))runs.set(m.runId,m);
          const link=(label,value,tab)=>btn(h(Fragment,null,label,h('small',{className:'cut'},value+' ›')),()=>open(tab),'settingRow');
          return stack(r.goal&&sub(r.goal.objective),link('群聊目标',goalLabel(r)||'未设置','goal'),
            link('协作详情',states[r.run?.status]||'关注与等待','run'),link('方案记录',r.revisions.length+' 个版本','versions'),
            h('details',{className:'groupBlock'},h('summary',null,'历史交流 · '+runs.size),...[...runs.values()].reverse().map(m=>btn(h(Fragment,null,sub('#'+m.seq),h('span',{className:'cut grow'},m.text||'附件')),()=>find(m.seq),'nav',false,{key:m.seq}))));
        }
        function RoomActions({ws,room:r,act,busy,live,confirm,members,dissolve}){
          const activeWatches=(r.jobWatches||[]).filter(w=>w.status==='active').length;
          const topicLive=live||(r.live?.length>0)||activeWatches>0;
          const liveLabel=r.run?.status==='waiting'&&activeWatches>0?'后台任务等待中':(states[r.run?.status]||(activeWatches>0?'后台监听活跃':'进行中'));
          return stack(
              h('details',{className:'groupBlock',open:true},h('summary',null,'导出与归档'),sub(ws.title+' · .relay-room/'),row(btn('导出公开记录',async()=>{if(await confirm('导出公开记录？','公开消息将以明文 Markdown 保存至工作区，不包含单聊记录和附件正文。'))act('export')},'bare',busy),
              btn(r.archived?'解除归档':'归档群聊',async()=>{if(r.archived||await confirm('归档群聊？','保留群聊记录和资料，归档期间不能发言。'))act('settings',{patch:{archived:!r.archived}})},'bare',busy||live))),
              h('details',{className:'groupBlock'},h('summary',null,'危险操作'),
                topicLive&&sub(`当前有活动中的话题（${liveLabel}），点击解散后可选择先停止话题再解散。`),
                !r.dissolving&&members.some(m=>/-side2?$/.test(m.sessionId))&&btn('重建为普通会话并删除旧群',()=>dissolve(true),'bare danger',busy||r.archived),
                btn(r.dissolving?'继续解散群聊':'解散群聊',()=>dissolve(),'bare danger',busy)));
        }
        function KnowledgeList({room:r,act,confirm,busy,find}){
          const [query,search]=state(''),[offset,page]=state(0),[result,show]=state(null),[old,include]=state(false);
          effect(()=>{
            const cancel=new AbortController();
            const timer=setTimeout(()=>rpc({action:'knowledgeList',workspaceId:r.workspaceId,roomId:r.id,query,offset,includeOld:old},cancel.signal)
              .then(value=>{if(!cancel.signal.aborted)show(value)}).catch(e=>{if(!cancel.signal.aborted)show({error:e.message})}),180);
            return ()=>{clearTimeout(timer);cancel.abort()};
          },[r.id,r.rev,query,offset,old]);
          const labels={active:'有效',pending:'待核实',conflict:'有冲突',retired:'已停用',superseded:'已替代'};
          return stack(title('自动整理'),sub('从公开记录提取，按成员可见范围分别计算。复核影响该来源整条消息，不会修改原文。'),
            input(query,v=>{search(v);page(0)},'查找要求、决定、问题、验证…',{type:'search',maxLength:256}),
            check('包含已替代和停用的记录',old,v=>{include(v);page(0)}),
            result?.error&&sub(result.error),result?.items?.length===0&&sub('未找到相关记录'),
            ...(result?.items||[]).map((x,i)=>h('div',{key:x.seq+':'+i,className:'slab'},
              row(title(x.kind),sub(labels[x.status]||x.status),grow(),btn('#'+x.seq+' '+x.source.name,()=>find(x.seq),'bare accent')),
              x.text,sub(({human_confirmed:'本人确认',human_stated:'本人提出',member_report:'成员自述',structured_record:'协作记录'})[x.confidence]||'未核实'),
              x.supersededBy&&btn('替代记录 #'+x.supersededBy,()=>find(x.supersededBy),'bare accent'),
              ...(x.conflictsWith||[]).map(n=>btn('冲突 #'+n,()=>find(n),'bare accent',false,{key:n})),
              row(...[['confirmed','确认'],['pending','待核实'],['retired','停用']].map(([status,label])=>btn(label,async()=>{
                if(await confirm(`${label}来源 #${x.seq} 的自动记录？`,x.text))await act('reviewKnowledge',{seq:x.seq,status});
              },'bare',busy||r.archived,{key:status}))))),
            row(offset>0&&btn('上一页',()=>page(Math.max(0,offset-15)),'bare'),result?.nextOffset!=null&&btn('下一页',()=>page(result.nextOffset),'bare')));
        }
        function MemoryPanel({room:r,act,confirm,busy,memorySource,find}){
          const [source,setSource]=state(memorySource||''),[kind,setKind]=state('决定');
          const [text,setText]=state(r.messages[memorySource-1]?.text?.slice(0,500)||'');
          const disabled=busy||r.archived,items=(r.memory||[]).slice().reverse();
          const entry=x=>h('div',{className:'slab',key:x.seq},row(title(x.kind),grow(),btn('来源 #'+x.source,()=>find(x.source),'bare accent')),x.text,!x.retired&&btn('停用',async()=>{if(await confirm('停止后续注入？','保留来源和记录，不能撤回已被成员接收的内容。'))act('forget',{seq:x.seq})},'bare danger',disabled));
          return stack(sub('从公开消息点「加入群记忆」。仅能查看来源和确认记录的成员可获取。最近 16 条随群聊提供，其余按需查询。'),
            field('来源消息编号',input(source,v=>{setSource(v);const m=r.messages[Number(v)-1];setText(m?.channel==='public'?m.text.slice(0,500):'')},'例如 18',{type:'number',min:1})),
            select(kind,['决定','偏好','已否决','待核对'].map(x=>[x,x]),setKind,'记忆类型'),
            area(text,setText,'请核对或改写为简短结论，最多 500 字',{maxLength:500,rows:4}),
            btn('确认记住',async()=>{if(await act('remember',{source:Number(source),kind,text},'已加入群记忆')){setText('');setSource('')}},'solid',disabled||!source||!text.trim()),
            ...items.filter(x=>!x.retired).map(entry),items.some(x=>x.retired)&&h('details',null,h('summary',null,'已停用'),...items.filter(x=>x.retired).map(entry)),h(KnowledgeList,{room:r,act,confirm,busy,find}));
        }
        function GoalPanel({room:r,act,confirm,busy,live,goalDraft,clearGoalDraft,find,name,ctl}){
          const g=r.goal,revision=g?.revision||0,closed=['completed','ended'].includes(g?.status);
          const base=closed?null:g;
          const initialDraft=()=>({objective:goalDraft||base?.objective||'',requirements:base?.requirements||'',criteria:base?.criteria||'',strategy:base?.strategy||'context',refs:base?.refs.join(', ')||'',files:base?.files||[],turns:base?.turns||16,minutes:base?.minutes||30});
          const [seed]=state(goalDraft),[editing,editGoal]=state(!g||!!goalDraft),[draft,setDraft]=state(initialDraft);
          const update=k=>v=>setDraft(d=>({...d,[k]:v})),disabled=busy||r.archived,locked=disabled||live;
          const limits=g=>`每次最多 ${g.turns} 次发言、${g.minutes} 分钟，仍受群设置限制`;
          async function save(){
            const refs=draft.refs.split(/[,，\s]+/).filter(Boolean).map(x=>Number(x.replace(/^#/,'')));
            if(await act('goalSave',{...draft,refs,revision,minutes:+draft.minutes,turns:+draft.turns},'目标已保存，未启动模型')){if(seed&&goalDraft===seed)clearGoalDraft?.();editGoal(false)}
          }
          async function transition(status){
            if(['completed','ended'].includes(status)&&!await confirm(status==='completed'?'确认目标已完成？':'结束目标？','保留历史记录，后续不再注入此目标。'))return;
            await act('goalState',{revision,status});
          }
          const history=h('details',null,h('summary',null,'历史版本 · '+(r.goalHistory?.length||0)),...(r.goalHistory||[]).slice().reverse().map(x=>h('div',{key:x.revision,className:'slab'},title('V'+x.revision+' · '+time(x.at)),x.objective,sub(x.requirements),sub(x.criteria),sub('记录 '+x.reports.length+' 条'),btn('恢复为新版',async()=>{if(await confirm('重新共享旧版目标？','目标正文重新向全群公开，引用仍按历史权限过滤。不会启动模型。'))await act('goalSave',{revision,restore:x.revision})},'bare',locked))));
          if(editing)return stack(title(g?'修改目标 · 保留原版':'设置共享目标'),sub('目标正文、要求和完成条件将向全群共享。保存不调用模型，也不更改个人目标。'),
            field('长期目标',area(draft.objective,update('objective'),'希望大家长期围绕什么工作？',{rows:5,maxLength:6000})),
            field('必要要求与禁止事项',area(draft.requirements,update('requirements'),'可选',{maxLength:3000})),field('完成条件',area(draft.criteria,update('criteria'),'如何核对成果？',{maxLength:2000})),
            field('推进方式',select(draft.strategy,strategies,update('strategy'),'推进方式')),sub(draft.strategy==='context'?'只提供背景，普通聊天照常进行。':draft.strategy==='auto'?'明确启动后，有新进展时可继续核对，最终由你确认。':'随当前讨论核对目标，不自动开启下一次讨论。'),
            h('details',null,h('summary',null,'关联群消息与文件 · 按历史权限提供'),field('消息编号',input(draft.refs,update('refs'),'例如 12, 18, 23')),...r.files.map(f=>h('div',{key:f.id},check(f.name,draft.files.includes(f.id),()=>update('files')(toggle(draft.files,f.id)))))),
            draft.strategy!=='context'&&h('details',null,h('summary',null,'单次推进上限'),...[['turns','发言次数',120],['minutes','分钟',240]].map(([k,label,max])=>h('div',{key:k},field(label,input(draft[k],update(k),'',{type:'number',min:1,max}))))),
            live&&sub('请先结束当前讨论再保存。'),row(g&&btn('取消',()=>{setDraft(initialDraft());editGoal(false)},'bare'),btn('保存共享目标',save,'solid',locked||!draft.objective.trim())),history);
          return stack(row(title(`V${revision} · ${goalLabel(r)}`),grow(),btn(closed?'新建目标':'编辑',()=>editGoal(true),'bare',locked)),
            h('div',{className:'slab',style:{whiteSpace:'pre-wrap'}},g.objective),g.requirements&&field('必要要求',div('sub',g.requirements)),g.criteria&&field('完成条件',div('sub',g.criteria)),
            sub(strategies.find(x=>x[0]===g.strategy)?.[1]),row(...g.refs.map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq}))),...r.files.filter(f=>g.files.includes(f.id)).map(f=>btn(f.name,()=>find(f.seq),'bare',false,{key:f.id})),
            !closed&&row(g.strategy!=='context'&&g.status==='active'&&btn('开始推进',async()=>{if(await confirm('召集所有共享目标的非静音成员？',limits(g)+'。将调用模型并可按目标执行实际工作，原生审批仍生效。'))await act('goalStart',{revision,confirmed:true})},'solid',locked),
              live&&r.run.goalRevision===revision&&r.run.status==='paused'?btn('继续讨论',()=>ctl('resume'),'',disabled):btn(g.status==='active'?'暂停推进':'恢复共享',()=>transition(g.status==='active'?'paused':'active'),'',disabled||live&&r.run.goalRevision!==revision),
              live&&r.run.goalRevision===revision&&btn('停止讨论',()=>ctl('stop'),'bare danger',disabled),btn('确认完成',()=>transition('completed'),'bare',locked),btn('结束目标',()=>transition('ended'),'bare danger',locked)),
            g.strategy!=='context'&&sub(limits(g)),sub(`本版目标专项推进 · 累计 ${g.usage?.turns||0} 次发言`),g.lastRun?.reason&&sub(g.lastRun.reason),
            h('details',null,h('summary',null,'本版目标期间的交接记录'),sub('含普通讨论，不代表目标验收。'),...r.invites.filter(i=>i.goalRevision===revision&&i.work).reverse().map(i=>h('div',{key:i.id,className:'slab'},sub(`${name(i.from)} → ${name(i.to)} · ${i.stale?'原版本需重新核对':workLabels[i.work]}`),i.question,row(...[i.seq,i.resultSeq,i.reviewSeq].filter(Boolean).map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq})))))),
            title('成员报告 · 不代表验收'),!g.reports.length&&sub('暂无成员进展报告。'),...g.reports.slice().reverse().map((x,i)=>h('div',{key:x.seq+':'+i,className:'slab'},row(sub(`${name(x.by)} · ${x.type==='goal_ready'?'提议完成':x.type==='goal_blocked'?'需要人类决定':'进展报告'}`),grow(),btn('#'+x.seq,()=>find(x.seq),'bare accent')),x.text)),history);
        }
        function SessionHistory({room:r,member:old,rows,error,refresh,openItem}){
          const list=rows||[],has=list.length>0;
          if(!has&&!error&&rows!==null&&old.generation<=1&&!old.removed)return null;
          return h('details',{className:'groupBlock',open:Boolean(old.removed||error||has)},
            h('summary',null,`历史会话${rows?` · ${list.length}`:''}`),
            stack(
              sub(old.removed?'已移出成员的私聊会话保留在此，可直接打开或重新入群后恢复。':'重置成员后保留的旧会话可随时查看，但不再参与本群自动同步。'),
              error&&div('danger',error),
              rows===null&&!error&&sub('正在读取历史会话…'),
              ...list.map(item=>h('div',{key:item.id,className:'slab'},
                row(h('strong',null,`第 ${item.generation} 代${item.current?'（最近）':''}`),sub(item.model||''),grow(),
                  item.status==='available'||item.status==='archived'
                    ?btn(item.status==='archived'?'解除归档并打开':'打开私聊',()=>openItem(item),'bare accent')
                    :sub(item.status==='other_workspace'?'其他工作区':item.status==='missing'?'已删除':'不可打开')),
                sub([item.title,item.at&&time(item.at),item.status==='archived'?'已归档':item.released?'已转为工作区普通会话':''].filter(Boolean).join(' · ')))),
              rows&&!list.length&&!error&&sub('暂无可打开的历史会话。'),
              btn('刷新列表',refresh,'bare')));
        }
        function MemberModel({person,models,disabled,act,running}){
          const [pending,setPending]=state(false);
          const current=models.find(x=>x.provider===person.provider&&x.model===person.model);
          const choices=models.map((x,i)=>[String(i),`${x.model} · ${x.provider}`]);
          if(!current)choices.unshift(['',`${modelLabel(person)}（不可用）`]);
          const change=async(route,effort)=>{
            if(!route||disabled||pending||(route===current&&effort===(person.effort||'')))return;
            setPending(true);
            try{
              await act('selectMemberModel',{id:person.id,sessionId:person.sessionId,generation:person.generation,modelEpoch:person.modelEpoch||0,provider:route.provider,model:route.model,effort},'已同步到成员会话');
            }finally{setPending(false)}
          };
          const efforts=current?.efforts||[];
          return div('slab',title('会话模型'),
            h('fieldset',{disabled:disabled||pending||!models.length,style:{border:0,padding:0,margin:0,minWidth:0}},
              select(current?String(models.indexOf(current)):'',choices,i=>i!==''&&change(models[+i],''),'成员会话模型'),
              efforts.length>0&&field('推理强度',select(person.effort||'',[['','默认强度'],...efforts.map(e=>[e,e])],e=>change(current,e),'成员推理强度'))),
            sub(pending?'正在同步到成员会话…':!models.length?'暂未获取可用模型，请刷新群管理。':running?'选择后立即同步，下一次模型请求生效，不中断当前回答。':'选择后立即同步到私聊，无需保存设置。'));
        }
        function Member(p){
          const {room:r,person,models,busy,act,open,view,live,confirm,talk,source,tab,name}=p;
          const old=tab==='member'?person:null,adding=!old||old.removed;
          const [edits,updateEdits]=state({});
          const [addMode,setAddMode]=state('fresh'),[branch,setBranch]=state(null);
          const [shareGoal,share]=state(true),[shareGoalHistory,shareHistory]=state(false);
          const [historyRows,setHistoryRows]=state(null),[historyError,setHistoryError]=state(''),[historyReload,setHistoryReload]=state(0);
          const base=old?pickMember(old):makeMember(models,memberName(r.members),source?.model);
          const m={...base,...edits};
          const set=next=>updateEdits(Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==base[k])));
          const [history,scope]=state('none'),[ranges,range]=state(''),[count,amount]=state(20),[summary,summarize]=state(''),[reuse,keep]=state(false);
          const disabled=busy||r.archived;
          const bound=old&&(!adding||reuse)&&(!old.fresh||old.legacyThrough);
          const importing=adding&&!old&&addMode==='branch';
          const myWatches=old?(r.watches||[]).filter(w=>w.memberId===old.id&&w.status==='active'):[];
          const myWaits=old?(r.waits||[]).filter(w=>w.memberId===old.id&&w.status==='waiting'):[];
          effect(()=>{
            if(!old)return;
            let closed=false;setHistoryError('');setHistoryRows(null);
            rpc({action:'pastSessions',workspaceId:r.workspaceId,roomId:r.id,id:old.id}).then(items=>{if(!closed)setHistoryRows(items)},e=>{if(!closed)setHistoryError(e.message)});
            return ()=>{closed=true};
          },[r.id,old?.id,old?.generation,old?.removed,historyReload]);
          async function openSavedSession(item){
            if(!old||!item)return;
            const ticket=++navigation,start=mount.getSnapshot();
            setHistoryError('');
            try{
              if(item.status==='archived'){
                if(!await confirm('解除归档并进入私聊？','该历史成员的私聊会话目前处于归档状态，解除归档后将显示在工作区并打开。'))return;
                await ctx.workspaces.unarchiveSession?.(item.id);
              }
              await ctx.sessions.refresh();
              const latest=await rpc({action:'pastSessions',workspaceId:r.workspaceId,roomId:r.id,id:old.id});
              setHistoryRows(latest);
              const current=latest.find(x=>x.id===item.id);
              if(!current||current.status!=='available')throw Error('历史会话已变化或未关联到当前工作区，请刷新列表');
              if(ticket===navigation&&start===mount.getSnapshot())await ctx.uiWorkspace.openSession(item.id);
            }catch(e){setHistoryError(e.message);p.fail?.(e.message)}
          }
          const primarySession=old&&old.removed?((historyRows||[]).find(x=>x.status==='available')||(historyRows||[]).find(x=>x.status==='archived')||null):null;
          function chooseBranch(item){
            setBranch(item);
            const next={...m,name:cleanNick(r.members,item.title||item.model?.model)};
            if(item.model){next.provider=item.model.provider;next.model=item.model.model;next.effort=item.model.effort||''}
            set(next);
          }
          const liveEditableKeys=['name','participate','canWatch','autoReply','canInvite','allowInvites','canDirect','allowDelegation','toolPolicy',...memberRights.map(([k])=>k)];
          async function save(){
            const member=adding?(bound?{...pickRights(m),name:m.name.trim(),hint:m.hint||'',participate:m.participate,canWatch:m.canWatch,autoReply:m.autoReply,canInvite:m.canInvite,allowInvites:m.allowInvites,canDirect:m.canDirect,allowDelegation:m.allowDelegation,toolPolicy:m.toolPolicy}:pickMember(m)):
              Object.fromEntries(Object.entries(pickMember(m)).filter(([k])=>k in edits&&(!bound||k==='name'||k==='hint'||liveEditableKeys.includes(k))));
            const value=adding?await act('add',{member,restoreId:old?.id,reuse,history,ranges,count:+count,summary,shareGoal,shareGoalHistory,...(importing&&branch?{sourceSessionId:branch.sessionId}:{})},importing?'已导入对话分支作为群成员':''):await act('member',{id:old.id,patch:member},'已保存成员设置');
            if(value)open('members');
          }
          const rights=field('授权公开消息编号',input(ranges,range,'例如 20-38,42'));
          const needsIdleForEdits=Object.keys(edits).some(k=>!liveEditableKeys.includes(k));
          return stack(old&&div('line',avatar(old.name),title('@'+old.handle),sub(old.removed?'已退出':old.muted?'已静音':old.participate===false?'仅被 @ 参与':'在群中')),
            old&&old.removed&&div('slab',
              title('历史成员管理'),
              row(
                btn(primarySession?.status==='archived'?'解除归档并进入私聊':'进入私聊',()=>openSavedSession(primarySession),'solid',busy||!primarySession),
                btn('删除用户',async()=>{if(await p.deleteMember(old))open('members')},'bare danger',disabled)),
              historyRows===null&&!historyError&&sub('正在查找该成员的私聊会话…'),
              historyRows!==null&&!primarySession&&sub('暂无可打开的私聊会话（移出前未建立私聊或私聊会话已删除）。'),
              primarySession&&sub(primarySession.released?'该私聊已转为工作区普通对话，点击可直接进入。':primarySession.status==='archived'?'该私聊已绑定工作区并归档，点击可解除归档并进入。':'点击可直接打开该历史成员的私聊会话。')),
            !adding&&h(Fragment,null,
               row(sub(`当前会话 · 第 ${old.generation} 代${old.fresh?' · 尚未启用':''}`),btn('打开当前会话',()=>privateChat(r,old,p.fail),'bare accent',disabled)),
               div('slab',title('会话与上下文'),
                 old.importedFrom?.sessionId&&sub(`分支来源：${old.importedFrom.title||old.importedFrom.sessionId}${old.importedFrom.workspaceTitle?' · '+old.importedFrom.workspaceTitle:''}`),
                 sub(`加入边界 #${old.joined} · 扫描至 #${old.cursor}`),sub('加入前历史授权：'+(old.grants.map(a=>a.join('–')).join(', ')||'无')),sub(`输入 ${old.usage?.inputTokens||0} · 输出 ${old.usage?.outputTokens||0} Token`))),
            !adding&&(myWatches.length>0||myWaits.length>0)&&div('slab',title('当前关注与等待'),
              ...myWatches.map(w=>h('div',{key:w.id,className:'row'},sub(`关注：${watchKinds[w.kind]||w.kind}${w.target?' · '+name(w.target):''}${w.label?' · '+w.label:''}`),grow(),btn('取消',()=>act('cancelWatch',{id:w.id}),'bare danger',disabled))),
              ...myWaits.map(w=>h('div',{key:w.id,className:'row'},sub(`等待 ${name(w.target)}：${w.label}`),grow(),btn('取消',()=>act('cancelWait',{id:w.id}),'bare danger',disabled)))),
            old&&h(SessionHistory,{room:r,member:old,rows:historyRows,error:historyError,refresh:()=>setHistoryReload(n=>n+1),openItem:openSavedSession}),
            adding&&!old&&choices({fresh:'新建空白成员',branch:'导入普通对话分支'},addMode,next=>{setAddMode(next);if(next==='fresh')setBranch(null)}),
            importing&&h(BranchPicker,{workspaceId:r.workspaceId,models,selectedId:branch?.sessionId||'',onPick:chooseBranch}),
            importing&&branch&&div('hint',`已选分支：${branch.title}${branch.workspaceTitle?' · '+branch.workspaceTitle:''}（原对话不受影响，也不会自动公开给其他群成员）`),
            adding&&r.goal&&check('共享当前目标正文（后续新版全群共享）',shareGoal,share),
            adding&&shareGoal&&r.goalHistory?.length>0&&check('允许查询历史范围内的旧版目标',shareGoalHistory,shareHistory),
            adding&&old&&!old.sessionReleased&&check('恢复原有会话',reuse,keep),reuse&&div('hint','原会话可能保留旧记忆。更改历史范围无法撤回已经接收的内容。'),
            bound&&(adding?div('slab',title('会话模型'),sub(modelLabel(old))):h(MemberModel,{key:old.sessionId,person:old,models,disabled,act,running:r.live?.some(x=>x.id===old.id)})),
            !old&&!importing&&source?.model&&sub('已填入来源会话的模型配置，不继承历史。'),editor(models,m,set,bound,p.presets,importing),sub('昵称仅限文字、数字、短横线和下划线，最多 32 字。'),
            h('details',{className:'groupBlock'},h('summary',null,'参与与协作权限'),stack(
              field('成员工具权限上限',select(m.toolPolicy||'project',Object.entries(levels),toolPolicy=>set({...m,toolPolicy}),'成员工具权限上限',controlHints.toolPolicy),controlHints.toolPolicy),
              div('permissionSwitches',
                check('接收未 @ 全员消息',m.participate!==false,participate=>set({...m,participate}),controlHints.participate),
                check('允许关注后续进展',m.canWatch!==false,canWatch=>set({...m,canWatch}),controlHints.canWatch),
                check('允许自动回应事件',m.autoReply!==false,autoReply=>set({...m,autoReply}),controlHints.autoReply),
                check('允许接受委派',m.allowDelegation!==false,allowDelegation=>set({...m,allowDelegation}),controlHints.allowDelegation),
                ...memberRights.map(([key,label])=>check(label,m[key]!==false,v=>set({...m,[key]:v}),controlHints[key])),
                check('可邀请成员',m.canInvite!==false,canInvite=>set({...m,canInvite}),controlHints.canInvite),
                check('可被成员邀请',m.allowInvites!==false,allowInvites=>set({...m,allowInvites}),controlHints.allowInvites),
                check('可委派任务',m.canDirect!==false,canDirect=>set({...m,canDirect}),controlHints.canDirect)))),
            adding&&h(Fragment,null,field('历史范围',select(history,[['none','仅加入后'],['recent','最近消息'],['selected','指定消息及附件'],['summary','仅以下摘要'],['all','全部公开历史']],scope,'加入前历史')),
              history==='selected'&&rights,history==='summary'&&area(summary,summarize,'输入允许成员查看的背景'),history==='recent'&&input(count,amount,'条数',{type:'number',min:1,max:10000}),sub('群公告与当前讨论对象对所有有效成员可见。')),
            btn(adding?old?'重新加入':importing?'导入分支成员':'添加成员':'保存设置',save,'solid',disabled||!m.name.trim()||(!adding&&live&&needsIdleForEdits)||!m.model||(importing&&!branch)),
            !adding&&h(Fragment,null,h('details',{className:'groupBlock'},h('summary',null,'高级设置与故障恢复'),stack(
              sub('仅在会话异常或需要全新上下文时使用。不是刷新或重新连接。'),
              btn('重置成员会话（保留群聊记录）',async()=>{
                if(await confirm(`重置 ${old.name} 的第 ${old.generation} 代会话？`,`保留群聊记录和已保存的旧会话，可从「历史会话」打开。新会话沿用 ${modelLabel(old)}，仅按授权获取群资料，不继承旧私聊记忆。相关等待和未处理邀请会取消。`))
                  await act('member',{id:old.id,patch:{reset:true,provider:old.provider,model:old.model,effort:old.effort||''}},'已重置，旧对话可在历史会话中查看');
              },'bare danger',disabled||live||Object.keys(edits).length>0),Object.keys(edits).length>0&&sub('请先保存成员设置。'))),
              btn('移出群聊',async()=>{if(await p.removeMember(old))open('members')},'bare danger',disabled)));
        }
        function Settings(p){
          const {ws,room:r,members,act,busy,open,view,confirm,live,fail,dissolve}=p;
          const [values,set]=state({}),[section,selectSection]=state('profile');
          const [ranges,setRanges]=state({});const val=n=>values[n]??(n==='name'?r.name:r.settings[n]);const update=n=>v=>set({...values,[n]:v});
          const num=(n,title,min,max)=>field(title,input(val(n),v=>update(n)(v===''?'':+v),'',{type:'number',min,max}));
          const recent=val('recent'),tokens=val('syncTokens'),mode=val('syncMode')??'delta',reserve=val('reserve')??8192,autoLimit=val('autoLimit')??50;
          const limits=r.syncLimits,contextDirty=['recent','syncTokens','syncMode','adaptive','reserve'].some(k=>k in values);
          const autoLimitError=!Number.isSafeInteger(autoLimit)||autoLimit<1||autoLimit>1000?'自动唤醒保护上限请填 1 至 1000 的整数':'';
          const contextError=!limits?(contextDirty?'后台尚未加载新版同步规则，请完整重启 DSH 后再保存。':''):
            !Number.isSafeInteger(recent)||recent<1||recent>limits.recent?`近期历史请填 1 至 ${limits.recent} 的整数`:
            !Number.isSafeInteger(tokens)||tokens<limits.min||tokens>limits.max?`历史预算请填 ${limits.min} 至 ${limits.max} 的整数`:
            !Number.isSafeInteger(reserve)||reserve<1024||reserve>128000?'预留空间请填 1024 至 128000 的整数':'';
          const preset=(label,n,t)=>btn(label,()=>{fail('');set({...values,recent:n,syncTokens:t})},recent===n&&tokens===t?'sel':'',!limits||busy||r.archived,{title:`${n} 条 · ${t.toLocaleString()} Token`});
          const patchMember=(m,patch)=>act('member',{id:m.id,patch});
          async function togglePermission(m,key,label){
            if(busy||r.archived)return;
            const current=key==='muted'?!!m.muted:m[key]!==false;
            const next=!current;
            await patchMember(m,{[key]:next});
          }
          async function grant(m){
            const text=(ranges[m.id]||'').trim();if(!text)return;
            if(await confirm(`向 ${m.name} 追加历史授权？`,'只允许访问所选公开消息及其可见资料。已经被模型读过的信息无法撤回。')&&await act('grant',{id:m.id,ranges:text},'已追加历史授权'))setRanges({...ranges,[m.id]:''});
          }
          const permissionCard=m=>h('article',{key:m.id,className:'permissionCard'},
            row(avatar(m.name),div('grow',h('strong',null,m.name),sub(modelLabel(m)),m.muted&&sub('已静音')),btn('详情',()=>view('member',m),'bare',busy)),
            field('工具上限',select(m.toolPolicy||'project',Object.entries(levels),toolPolicy=>patchMember(m,{toolPolicy}),'成员工具上限',controlHints.toolPolicy),controlHints.toolPolicy),
            div('permissionSwitches',
              check('参与全员消息',m.participate!==false,()=>togglePermission(m,'participate','参与全员消息'),controlHints.participate),
              check('允许关注进展',m.canWatch!==false,()=>togglePermission(m,'canWatch','允许关注进展'),controlHints.canWatch),
              check('允许自动回应',m.autoReply!==false,()=>togglePermission(m,'autoReply','允许自动回应'),controlHints.autoReply),
              check('接受委派任务',m.allowDelegation!==false,()=>togglePermission(m,'allowDelegation','接受委派任务'),controlHints.allowDelegation),
              check('可邀请成员',m.canInvite!==false,()=>togglePermission(m,'canInvite','可邀请成员'),controlHints.canInvite),
              check('可被成员邀请',m.allowInvites!==false,()=>togglePermission(m,'allowInvites','可被成员邀请'),controlHints.allowInvites),
              check('可委派任务',m.canDirect!==false,()=>togglePermission(m,'canDirect','可委派任务'),controlHints.canDirect),
              check('静音',!!m.muted,()=>togglePermission(m,'muted','静音'),controlHints.muted)),
            sub(r.settings.allowMemberManage===false?'群管理 · 总开关已关闭，以下设置暂不生效':'群管理 · 独立于项目读写权限'),
            div('permissionSwitches',...memberRights.map(([key,label])=>check(label,m[key]!==false,()=>togglePermission(m,key,label),controlHints[key]))),
            h('details',null,h('summary',null,`历史访问 · 加入后 #${m.joined}${m.grants.length?' · 有额外授权':''}`),stack(
              sub('加入前额外授权：'+(m.grants.map(a=>a.join('–')).join(', ')||'无')),field('公开消息编号',input(ranges[m.id]||'',text=>setRanges({...ranges,[m.id]:text}),'例如 #20-38,42')),
              btn('确认授权给 '+m.name,()=>grant(m),'bare accent',busy||r.archived||live||!(ranges[m.id]||'').trim()),
              sub('撤销访问不能让已读过的模型忘记内容。'))));
          const pages={
            profile:['基本资料',stack(
              field('群名称',input(val('name'),update('name'))),
              field('群公告',area(val('notice'),update('notice'))),
              field('群描述',area(val('description'),update('description'))),
              field('当前讨论主题 · 全群可见',area(val('subject'),update('subject'))))],
            collab:['协作与自主',stack(
              field('群消息默认工具范围',select(val('defaultPolicy')??'project',Object.entries(levels),update('defaultPolicy'),'群消息默认工具范围',controlHints.defaultPolicy),controlHints.defaultPolicy),
              sub('成员单次实际权限取群默认、本条上限与成员个人上限三者中最严格的一项。'),
              field('成员互邀策略',select(val('auto')??'confirm',[['auto','权限允许时自动'],['confirm','每次由我确认'],['manual','仅限人类召集']],update('auto'),'成员互邀策略',controlHints.auto),controlHints.auto),
              check('允许成员关注后续事件（watch）',val('allowWatch')!==false,update('allowWatch'),controlHints.allowWatch),
              check('允许成员间委派任务（delegate）',val('allowDelegate')!==false,update('allowDelegate'),controlHints.allowDelegate),
              check('允许成员提交成果与复查（outcome / review）',val('allowReview')!==false,update('allowReview'),controlHints.allowReview),
              check('群管理总开关 · 具体能力在成员权限中设置',val('allowMemberManage')!==false,update('allowMemberManage'),controlHints.allowMemberManage),
              num('autoLimit','自动唤醒保护上限（1–1000，默认 50）',1,1000),
              sub('成员无实质新信息时应自行静默；此上限仅作防失控保护，达到后暂停并可随时继续或调整。'),
              autoLimitError&&h('div',{className:'danger',role:'alert'},autoLimitError),
              check('允许离开页面后继续讨论',val('background')!==false,update('background'),controlHints.background),
              sub(`当前状态：${states[r.run?.status]||'空闲'}`))],
            permissions:['成员权限',stack(
              sub('不写 @ 时送达所有未静音且开启「参与全员消息」的成员；点名 @ 则直达指定成员。'),
              !r.archived&&row(btn('＋ 添加 / 导入分支成员',()=>view('add'),'bare accent',busy)),
              members.map(permissionCard),members.length===0&&sub('没有有效成员。'))],
            context:['上下文同步',stack(
              !limits&&div('hint','当前后台未报告新版预算范围。请在讨论结束后完整退出并重启 DSH。'),
              field('历史同步方式',select(mode,[['delta','智能增量 · 推荐'],['recent','最近消息'],['deep','深度回顾']],update('syncMode'),'历史同步方式',controlHints.syncMode),controlHints.syncMode),
              r.lookupEnabled&&stack(
                check('自动关联远期要求与相关历史',val('autoRecall')??true,update('autoRecall'),controlHints.autoRecall),
                check('附上长期记忆与待核实结论',val('autoKnowledge')??true,update('autoKnowledge'),controlHints.autoKnowledge),
                check('提供上次参与后的变化与待办简报',val('autoBriefing')??true,update('autoBriefing'),controlHints.autoBriefing),
                sub('本地整理，不额外调用模型。共享历史预算；关闭自动附加不影响有权查阅的原文。'),
                check('提供未同步消息索引',val('historyIndex')??true,update('historyIndex'),controlHints.historyIndex),
                check('讨论中提示其他成员的新回复',val('liveUpdates')??true,update('liveUpdates'),controlHints.liveUpdates),
                check('头像私聊可查已授权的群记录和文件',val('privateLookup')??true,update('privateLookup'),controlHints.privateLookup),
                sub('成员可按需查阅。独立作答期间隔离同批回答；关闭私聊查阅不会清除原生会话已有记忆。')),
              sub(({delta:'按成员跳过已送达的历史，优先固定消息和未读的人类要求。没放下的原文下次仍可补入。',recent:'每次重新提供最近的可见历史，固定消息另外优先。',deep:'从新到旧回顾可见历史，仅按预算筛选，不限制条数。'})[mode]),
              div('contextPresets',preset('精简',6,4000),preset('均衡',20,16000),preset('详细',60,48000),preset('长对话',120,100000)),
              sub(`${mode==='deep'?'不限条数':`常规历史 ${recent} 条`} · 每次约 ${tokens.toLocaleString()} Token 上限，不改变模型容量或聊天记录保存范围。`),
              check('按成员可用空间自动缩减预算',val('adaptive')??true,update('adaptive'),controlHints.adaptive),
              sub('按最近一次原生请求估算，另留工具与回答空间。取不到同模型用量时使用手动上限。'),
              limits&&h('details',null,h('summary',null,'高级设置 · 自定义条数和预算'),stack(
                mode!=='deep'&&num('recent',`常规历史 · 1–${limits.recent} 条`,1,limits.recent),
                num('syncTokens',`历史预算 · ${limits.min}–${limits.max} Token`,limits.min,limits.max),
                num('reserve','预留空间 · 1024–128000 Token',1024,128000))),
              contextError&&h('div',{className:'danger',role:'alert'},contextError),
              !contextError&&tokens>32000&&div('hint','长历史可能增加费用、延迟或超过部分模型的上下文窗口。请为原生历史和回答留出空间。'),
              h('details',null,h('summary',null,'各成员上次同步情况'),...members.map(m=>{const last=m.ledger?.at(-1),s=last?.stats;return h('div',{className:'slab',key:m.id},m.name+' · '+(last?`送达 ${last.delivered.length} 条（含请求）`:'暂无记录'),s&&sub(`历史约 ${s.used} / ${s.limit} Token · ${s.adaptive?'已按容量估算':'手动上限'}${s.recovering?' · 已回补背景':''}`),s&&sub(`去重 ${s.duplicates} · 未完整同步 ${s.skipped} · 附节选 ${s.excerpts}`))})) )],
            security:['安全与管理',stack(
              check('在工作区隐藏成员私聊',val('hidePrivateSessions')!==false,update('hidePrivateSessions'),controlHints.hidePrivateSessions),
              sub('默认隐藏。取消勾选并保存后，本群私聊会显示在工作区会话列表。隐藏不影响头像入口、记录或未读状态。'),
              h(RoomActions,p))]
          };
          const anyError=contextError||autoLimitError;
          return stack(div('permissionNav',...['profile','collab','permissions','context','security'].map(key=>btn(pages[key][0],()=>{fail('');selectSection(key)},section===key?'sel':'',false,{key}))),
            div('stack',pages[section][1]),
            section!=='context'&&contextError&&sub('上下文：'+contextError),
            section!=='collab'&&autoLimitError&&sub('协作：'+autoLimitError),
            Object.keys(values).length>0&&btn('保存所有更改',async()=>{if(values.background||values.auto==='auto')if(!await confirm('更新群组协作设置？','邀请与关注行为仍受各成员权限、历史可见性和宿主安全策略约束。'))return;if(await act('settings',{patch:values},'设置已保存'))set(current=>Object.fromEntries(Object.entries(current).filter(([k,v])=>v!==values[k])))},'solid',busy||r.archived||!!anyError));
        }
        function Search({room:r,list,find,pub}){
          const [q,set]=state(''),[author,filter]=state(''),[day,date]=state(''),[kind,type]=state(''),[limit,show]=state(50);
          const matches=list.filter(m=>{
            const d=new Date(m.at),files=r.files.filter(f=>m.fileIds?.includes(f.id));
            if(author&&author!==m.author||day&&new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)!==day)return false;
            if(![m.name,m.text,'#'+m.seq,...(m.tools||[]),...files.map(f=>f.name)].join(' ').toLowerCase().includes(q.toLowerCase()))return false;
            return !kind||({pin:r.pins.includes(m.seq),file:files.length,image:files.some(f=>/\.(png|webp|gif|jpe?g)$/i.test(f.name)),code:m.text.includes('```'),link:/https?:\/\//.test(m.text),tool:m.tools?.length,version:r.revisions.some(v=>v.seq===m.seq)})[kind];
          }).reverse();
          return stack(sub(pub?'仅搜索群内公开记录':'仅搜索当前单聊'),input(q,set,'关键词、#编号或文件名',{type:'search'}),
            select(author,[['','全部成员'],['user','你'],['system','系统'],...r.members.map(m=>[m.id,m.name+(m.removed?'（已退出）':'')])],filter,'发言人'),
            select(kind,[['','全部内容'],['pin','固定消息'],['file','文件'],['image','图片'],['code','代码'],['link','链接'],['tool','执行摘要'],['version','方案版本']],type,'内容类型'),input(day,date,'',{type:'date','aria-label':'日期'}),sub(`${matches.length} 条记录`),
            ...matches.slice(0,limit).map(m=>btn(stack(sub(`#${m.seq} · ${m.name} · ${time(m.at)}`),div('',m.text.slice(0,100))),()=>find(m.seq),'nav',false,{key:m.seq})),matches.length>limit&&btn('查看更多',()=>show(limit+50)));
        }
        function Files({room:r,files,attach,act,confirm,fail,busy,pub,find,live}){
          const [base,choose]=state(null),[diff,compare]=state(null);
          async function compareWith(f,offset=0){
            load(true);try{
              const result=await rpc({action:'compareFiles',roomId:r.id,workspaceId:r.workspaceId,beforeId:base.id,afterId:f.id,offset});
              compare({result,f});
            }catch(e){fail(e.message)}finally{load(false)}
          }
          const [q,set]=state(''),[path,bind]=state(''),[image,preview]=state(null),[reading,load]=state(false);
          const disabled=busy||r.archived||reading;
          async function upload(file,copy=false){
            if(!file)return;
            load(true);try{
              if(copy||documentCopy(file)){
                if(await confirm('公开分享文档副本？',file.name+' · 加密保存，含隐藏工作表及现有公式缓存。'))await act('shareReference',{document:await readImageFile(file,'document')},'已分享文档');
                return;
              }
              if(isImageFile(file)){
                if(await confirm('分享图片副本到群聊？',file.name+' · 图片将随群聊加密保存。'))await act('shareReference',{image:await readImageFile(file)},'已分享图片');
                return;
              }
              const [path]=await resolveFiles(r,[file]);
              if(await confirm('确认分享匹配到的工作区文件？',path+'\n'+referenceNotice))await act('shareReference',{path},'已分享文件位置');
            }catch(e){fail(e.message)}finally{load(false)}
          }
          async function download(f,display=false){
            const item=await act('download',{id:f.id});if(!item)return;
            if(display){const ext=f.name.split('.').at(-1).toLowerCase();return preview({id:f.id,src:`data:image/${ext==='jpg'?'jpeg':ext};base64,${item.base64}`})}
            const data=Uint8Array.from(atob(item.base64),s=>s.charCodeAt(0));
            const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));link.download=item.name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
          }
          return stack(input(q,set,'查找文件名',{type:'search'}),pub&&div('slab',title('分享至群聊'),sub(referenceNotice),h('input',{type:'file','aria-label':'选择工作区文件',disabled,onChange:e=>{const f=e.target.files?.[0];e.target.value='';upload(f)}}),
            input(path,bind,'工作区相对路径，如 results/报告.pdf'),btn('分享文件位置',async()=>{if(await confirm('公开分享文件位置？',path+'\n'+referenceNotice)&&await act('shareReference',{path},'已分享文件位置'))bind('')},'',disabled||!path.trim()),
            field('加密文档副本 · PDF / XLSX / CSV / TXT / MD，最多 8 MiB',h('input',{type:'file',accept:'.pdf,.xlsx,.csv,.txt,.md',disabled,onChange:e=>{const f=e.target.files?.[0];e.target.value='';upload(f,true)}}))),
            base&&row(sub('对比基准：#'+base.seq+' '+base.name),btn('取消对比',()=>{choose(null);compare(null)},'bare')),
            diff&&div('slab',title('对比 #'+diff.f.seq+' · '+(diff.result.equal?'内容相同':'内容不同')),sub(`${diff.result.before.bytes} → ${diff.result.after.bytes} 字节`),
              diff.result.kind==='text'?h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:300,overflow:'auto'}},(diff.result.approximate?'近似差异\n':'')+diff.result.lines.map(x=>({add:'+ ',del:'− ',context:'  '})[x.type]+x.text+(x.clipped?'…':'')).join('\n')):sub('二进制文件仅比较字节，不代表内容含义相同。'),
              diff.result.nextOffset!=null&&btn('继续查看',()=>compareWith(diff.f,diff.result.nextOffset),'bare',disabled)),
            ...r.files.filter(f=>f.name.toLowerCase().includes(q.toLowerCase())).reverse().map(f=>h('div',{className:'slab',key:f.id,onContextMenu:f.kind==='reference'?fileMenu(r.anchorId,()=>referencePath(r,f)):undefined},
              f.kind==='reference'?h(ReferenceCard,{room:r,file:f,panel:true}):h('strong',null,f.name),
              f.kind!=='reference'&&sub(`${f.kind==='image'?'图片副本':f.kind==='snapshot'?'文件快照':'旧附件'} · ${f.bytes.toLocaleString()} 字节`),
              pub&&row(f.kind==='reference'&&btn('保存当前版本',async()=>{if(await confirm('将当前文件保存为新的群文件？',f.path+' · 副本公开给当前群，原位置仍指向最新内容。'))await act('snapshotFile',{id:f.id})},'bare',disabled),
                !base?btn('选为对比基准',()=>choose(f),'bare',disabled):base.id!==f.id&&btn('与基准比较',()=>compareWith(f),'bare accent',disabled)),
              image?.id===f.id&&h('img',{src:image.src,alt:f.name}),row(pub&&btn(files.includes(f.id)?'移出草稿':'引用',()=>attach(toggle(files,f.id)),'',disabled),
                f.kind==='reference'?btn('打开文件位置',()=>revealReference(r,f).catch(e=>fail(e.message)),'bare',busy):btn('下载',()=>download(f),'bare',busy),
                f.kind!=='reference'&&/\.(png|webp|gif|jpe?g)$/i.test(f.name)&&btn('预览',()=>download(f,true),'bare',busy),pub&&btn(`定位消息 #${f.seq}`,()=>find(f.seq),'bare')))),!r.files.length&&sub('还没有共享文件。'));
        }
        function Discussion({room:r,live,pending,ctl,act,busy,members,name,find,confirm,fail}){
          const [selected,waiter]=state(''),[requested,who]=state(''),[label,desc]=state(''),[repeat,again]=state(false);
          const [nextLimit,setNextLimit]=state(()=>String(r.run?.autoLimit||r.settings.autoLimit||50));
          const [now,setNow]=state(()=>Date.now());
          const id=members.find(m=>m.id===selected)?.id||members[0]?.id||'';
          const others=members.filter(m=>m.id!==id);
          const target=others.find(m=>m.id===requested)?.id||others[0]?.id||'';
          const memberChoices=members.map(m=>[m.id,m.name]),q=r.run,disabled=busy||r.archived;
          const inboxEntries=Object.entries(r.inboxes||{}).filter(([,list])=>list?.length>0);
          const watches=(r.watches||[]).filter(w=>w.status==='active'),claims=(r.claims||[]).filter(c=>c.active);
          const jobWatches=r.jobWatches||[],activeJobs=jobWatches.filter(w=>w.status==='active'),pastJobs=jobWatches.filter(w=>w.status!=='active').slice(-8).reverse();
          const memberJobs=r.memberJobs||[],runningMemberJobs=memberJobs.filter(j=>j.status==='running'||j.status==='stopping'),settledMemberJobs=memberJobs.filter(j=>j.status!=='running'&&j.status!=='stopping');
          effect(()=>{
            if(!runningMemberJobs.length)return;
            const t=setInterval(()=>setNow(Date.now()),1000);
            return ()=>clearInterval(t);
          },[runningMemberJobs.length>0]);
          const jobStatusLabel={active:'监听中',triggered:'已唤醒',failed:'命中异常',expired:'已超时',cancelled:'已取消',invalid:'目标不可用'};
          const MAX_SIDE_LIVE=20,MAX_SIDE_SETTLED=12;
          const visibleLiveJobs=runningMemberJobs.slice(0,MAX_SIDE_LIVE);
          const visibleSettledJobs=settledMemberJobs.slice(0,MAX_SIDE_SETTLED);
          return stack(
            memberJobs.length>0&&div('slab',
              row(title(`成员后台任务 · ${runningMemberJobs.length>0?`运行中 ${runningMemberJobs.length} / 共 ${memberJobs.length}`:`共 ${memberJobs.length}`}`),grow(),sub('只读聚合各成员私聊任务')),
              visibleLiveJobs.length>0&&div('rrJobList',...visibleLiveJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail}))),
              runningMemberJobs.length>MAX_SIDE_LIVE&&sub(`运行中任务已达展示上限（最多 ${MAX_SIDE_LIVE} 条），其余 ${runningMemberJobs.length-MAX_SIDE_LIVE} 条请在对应成员私聊查看`),
              settledMemberJobs.length>0&&(runningMemberJobs.length>0
                ?h('details',null,h('summary',null,`已结束后台任务 · ${settledMemberJobs.length}${settledMemberJobs.length>MAX_SIDE_SETTLED?`（显示最近 ${MAX_SIDE_SETTLED} 条）`:''}`),h('div',{className:'rrJobList',style:{marginTop:8}},...visibleSettledJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail}))))
                :h('div',{className:'rrJobList'},...visibleSettledJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail})),settledMemberJobs.length>MAX_SIDE_SETTLED&&sub(`仅展示最近 ${MAX_SIDE_SETTLED} 条已结束任务`)))),
            q?div('slab',title(describe(q)+' · '+(q.status==='waiting'&&activeJobs.length?'后台任务等待中':states[q.status])),
            sub(`已发言 ${q.used||0} 次 · 自动唤醒 ${q.autoUsed||0}/${q.autoLimit||r.settings.autoLimit||50} · ${channels[q.channel]||q.channel} · ${levels[q.access]||q.access}`),
            sub('参与者：'+(q.participants||[]).map(name).join('、')),
            q.reason&&sub(q.reason),
            inboxEntries.length>0&&sub('待唤醒收件箱：'+inboxEntries.map(([mid,list])=>`${name(mid)}(${list.length})`).join('、')),
            q.failures?.length>0&&stack(...q.failures.map(f=>row(sub(`${name(f.memberId)} · ${f.title}`),grow(),btn('定位处理',()=>find(f.seq),'bare accent')))),
            live&&row(input(nextLimit,setNextLimit,'自动唤醒上限',{type:'number',min:1,max:1000,style:{width:100}}),btn('调整保护上限',()=>ctl('adjustAutoLimit',{autoLimit:+nextLimit}),'bare accent',disabled||!(+nextLimit>=1&&+nextLimit<=1000))),
            ...(r.live||[]).map(x=>btn('中断 '+name(x.id),()=>ctl('interrupt',{id:x.id}),'bare danger',busy,{key:x.id}))):sub('当前没有运行中的讨论'),
            activeJobs.length>0&&div('slab',row(title(`后台任务监听 · ${activeJobs.length}`),grow(),btn('全部立即检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',disabled)),
              ...activeJobs.map(w=>h('div',{key:w.id,className:'stack',style:{gap:4,borderTop:'1px solid var(--line)',paddingTop:8}},
                row(h('strong',null,w.label),h('span',{className:'badge'},w.id),grow(),btn('立即检查',()=>act('jobWatchCheck',{id:w.id},'已检查「'+w.label+'」'),'bare accent',disabled),btn('取消',()=>act('jobWatchCancel',{id:w.id},'已取消「'+w.label+'」'),'bare danger',disabled)),
                sub(`条件：${w.condition}${w.failureCondition?' · 异常：'+w.failureCondition:''}`),
                sub(`唤醒：@${w.wakeTargetName} · ${w.progress||'等待首次检测'}${w.deadline?' · 时限 '+time(w.deadline):''}`)))),
            pastJobs.length>0&&h('details',{className:'slab'},h('summary',null,`历史后台监听 · ${pastJobs.length}`),
              ...pastJobs.map(w=>h('div',{key:w.id,className:'sub',style:{borderTop:'1px solid var(--line)',paddingTop:6}},`${w.label} (${w.id}) · ${jobStatusLabel[w.status]||w.status}${w.progress?' · '+w.progress:''}`))),
            ...pending.map(i=>h('div',{key:i.id,className:'slab'},title(name(i.from)+(i.action==='wait'?' 等待 ':' → ')+name(i.to)),i.question,row(btn('拒绝',()=>act('invite',{id:i.id,accept:false}),'',disabled),btn(i.action==='wait'?'允许等待':'允许回应',()=>act('invite',{id:i.id,accept:true}),'solid',disabled)))),
            watches.length>0&&div('slab',title(`事件关注 · ${watches.length}`),...watches.map(w=>h('div',{key:w.id,className:'row'},sub(`${name(w.memberId)} 关注「${watchKinds[w.kind]||w.kind}」${w.target?' · '+name(w.target):''}${w.label?' · '+w.label:''}${w.repeat?'（持续）':'（一次）'}`),grow(),btn('取消',()=>act('cancelWatch',{id:w.id}),'bare danger',disabled)))),
            claims.length>0&&div('slab',title(`操作认领 · ${claims.length}`),...claims.map(c=>h('div',{key:c.id||c.scope,className:'sub'},`${name(c.memberId)}：${c.scope}`))),
            ...r.invites.filter(i=>i.work&&i.runId===q?.id).reverse().map(i=>h('div',{key:i.id,className:'slab'},title(`${name(i.from)} → ${name(i.to)} · ${i.stale?'版本有变化，需复查':workLabels[i.work]}`),i.question,sub([`来源 #${i.seq}`,i.resultSeq&&`反馈 #${i.resultSeq}`,i.reviewSeq&&`复查 #${i.reviewSeq}`].filter(Boolean).join(' · ')),!live&&['assigned','submitted','unconfirmed'].includes(i.work)&&sub('本轮已结束，未验收'))),
            h('details',null,h('summary',null,'按成员统计 · Token'),...r.members.map(m=>h('div',{key:m.id,className:'sub'},`${m.name} · 输入 ${m.usage?.inputTokens||0} / 输出 ${m.usage?.outputTokens||0}`)),sub('仅计入原生返回的可用数据。')),
            memberChoices.length>0&&field('选择成员',select(id,memberChoices,waiter,'成员')),btn('请该成员总结公开讨论',()=>ctl('summary',{id}),'',disabled||!id||live),
            memberChoices.length>1&&div('slab',title('等待结果'),field(name(id)+' 等待谁提交？',select(target,others.map(m=>[m.id,m.name]),who,'提交成员')),input(label,desc,'结果名称，需与提交时完全匹配'),check('持续复查新提交',repeat,again),sub('存在匹配成果时可能立即唤醒等待者。'),btn('登记等待',async()=>{if(await act('wait',{id,target,label,repeat}))desc(current=>current===label?'':current)},'solid',disabled||!target||target===id||!label.trim())),
            ...(r.waits||[]).slice().reverse().map(w=>h('div',{key:w.id,className:'slab'},name(w.memberId)+' 等待 '+name(w.target),sub(w.label+' · '+(states[w.status]||w.status)),w.status==='waiting'&&btn('取消等待',()=>act('cancelWait',{id:w.id}),'bare danger',disabled))));
        }
        function Versions({room:r,busy,act,confirm,find,pub,fail}){
          return stack(sub('成员可在讨论中提交候选修订。采纳将更新共同参考版本，不会直接覆盖项目文件。'),
            !r.revisions.length&&title('暂无候选方案'),...r.revisions.slice().reverse().map(v=>h('div',{className:'slab',key:v.id},title(v.title),sub(`#${v.seq} · ${r.adopted===v.id?'当前版本':'候选版本'}`),v.base&&sub('基于 '+v.base),
              h('details',null,h('summary',null,'查看方案'),markdown(v.text)),row(pub&&btn('定位',()=>find(v.seq),'bare'),h(CopyAction,{text:v.text,fail}),r.adopted!==v.id&&btn('采纳',async()=>{if(await confirm('采纳此版本？',v.title))act('adopt',{id:v.id})},'solid',busy||r.archived)))));
        }
