        function Side(p){
          const {ws,room:r,tab,view,open,person,members,busy,act,talk,source,confirm,live}=p;
          const memberButton=m=>btn([avatar(m.name),h('span',{className:'grow cut',key:'label'},m.name,h('span',{className:'sub cut'},m.model)),h('small',{key:'status'},m.removed?'已退出':r.live?.some(x=>x.id===m.id)?'回答中':m.muted?'已静音':'›')],()=>view('member',m),'nav',false,{key:m.id});
          switch(tab){
            case 'memory':return h(MemoryPanel,{...p,key:p.memorySource||0});
            case 'goal':return h(GoalPanel,{...p,key:r.goal?.revision||0});
            case 'add':return h(Member,{...p,key:'add'});
            case 'member':return person?h(Member,{...p,key:`${person.id}:${person.epoch}:${person.generation}:${person.removed}`}):h(GroupInfo,{...p,memberButton});
            case 'settings':return stack(h(Settings,p),h(RoomActions,p));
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
          const line=(label,value,tab)=>btn(h(Fragment,null,h('span',null,label),h('small',{className:'cut'},value||'', '  ›')),()=>open(tab),'settingRow');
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
            link('协作详情',states[r.run?.status]||'等待与总结','run'),link('方案记录',r.revisions.length+' 个版本','versions'),
            h('details',{className:'groupBlock'},h('summary',null,'历史交流 · '+runs.size),...[...runs.values()].reverse().map(m=>btn(h(Fragment,null,sub('#'+m.seq),h('span',{className:'cut grow'},m.text||'附件')),()=>find(m.seq),'nav',false,{key:m.seq}))));
        }
        function RoomActions({ws,room:r,act,busy,live,confirm,members,dissolve}){
          return stack(
              h('details',{className:'groupBlock'},h('summary',null,'导出与归档'),sub(ws.title+' · .relay-room/'),row(btn('导出公开记录',async()=>{if(await confirm('导出公开记录？','公开消息将以明文 Markdown 保存至工作区，不包含单聊记录和附件正文。'))act('export')},'bare',busy),
              btn(r.archived?'解除归档':'归档群聊',async()=>{if(r.archived||await confirm('归档群聊？','保留群聊记录和资料，归档期间不能发言。'))act('settings',{patch:{archived:!r.archived}})},'bare',busy||live))),
              h('details',{className:'groupBlock'},h('summary',{className:'danger'},'危险操作'),!r.dissolving&&members.some(m=>/-side2?$/.test(m.sessionId))&&btn('重建为普通会话并删除旧群',()=>dissolve(true),'bare danger',busy||live||r.archived),btn(r.dissolving?'继续解散群聊':'解散群聊',()=>dissolve(),'bare danger',busy||live)));
        }
        function MemoryPanel({room:r,act,confirm,busy,memorySource,find}){
          const [source,setSource]=state(memorySource||''),[kind,setKind]=state('决定');
          const [text,setText]=state(r.messages[memorySource-1]?.text?.slice(0,500)||'');
          const disabled=busy||r.archived,items=(r.memory||[]).slice().reverse();
          const entry=x=>h('div',{className:'slab',key:x.seq},row(title(x.kind),grow(),btn('来源 #'+x.source,()=>find(x.source),'bare accent')),x.text,!x.retired&&btn('停用',async()=>{if(await confirm('停止后续注入？','保留来源和记录，不能撤回已被成员接收的内容。'))act('forget',{seq:x.seq})},'bare danger',disabled));
          return stack(sub('从公开消息点「加入群记忆」。仅能查看来源和确认记录的成员可获取。最近 12 条随群聊提供，其余按需查询。'),
            field('来源消息编号',input(source,v=>{setSource(v);const m=r.messages[Number(v)-1];setText(m?.channel==='public'?m.text.slice(0,500):'')},'例如 18',{type:'number',min:1})),
            select(kind,['决定','偏好','已否决','待核对'].map(x=>[x,x]),setKind,'记忆类型'),
            area(text,setText,'请核对或改写为简短结论，最多 500 字',{maxLength:500,rows:4}),
            btn('确认记住',async()=>{if(await act('remember',{source:Number(source),kind,text},'已加入群记忆')){setText('');setSource('')}},'solid',disabled||!source||!text.trim()),
            ...items.filter(x=>!x.retired).map(entry),items.some(x=>x.retired)&&h('details',null,h('summary',null,'已停用'),...items.filter(x=>x.retired).map(entry)));
        }
        function GoalPanel({room:r,act,confirm,busy,live,goalDraft,clearGoalDraft,find,name,ctl}){
          const g=r.goal,revision=g?.revision||0,closed=['completed','ended'].includes(g?.status);
          const base=closed?null:g;
          const initialDraft=()=>({objective:goalDraft||base?.objective||'',requirements:base?.requirements||'',criteria:base?.criteria||'',strategy:base?.strategy||'context',refs:base?.refs.join(', ')||'',files:base?.files||[],turns:base?.turns||16,rounds:base?.rounds||4,minutes:base?.minutes||30});
          const [seed]=state(goalDraft),[editing,editGoal]=state(!g||!!goalDraft),[draft,setDraft]=state(initialDraft);
          const update=k=>v=>setDraft(d=>({...d,[k]:v})),disabled=busy||r.archived,locked=disabled||live;
          const limits=g=>`每次最多 ${g.turns} 次发言、${g.rounds} 轮、${g.minutes} 分钟，仍受群设置限制`;
          async function save(){
            const refs=draft.refs.split(/[,，\s]+/).filter(Boolean).map(x=>Number(x.replace(/^#/,'')));
            if(await act('goalSave',{...draft,refs,revision,rounds:+draft.rounds,minutes:+draft.minutes,turns:+draft.turns},'目标已保存，未启动模型')){if(seed&&goalDraft===seed)clearGoalDraft?.();editGoal(false)}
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
            draft.strategy!=='context'&&h('details',null,h('summary',null,'单次推进上限'),...[['turns','发言次数',120],['rounds','轮数',30],['minutes','分钟',240]].map(([k,label,max])=>h('div',{key:k},field(label,input(draft[k],update(k),'',{type:'number',min:1,max}))))),
            live&&sub('请先结束当前讨论再保存。'),row(g&&btn('取消',()=>{setDraft(initialDraft());editGoal(false)},'bare'),btn('保存共享目标',save,'solid',locked||!draft.objective.trim())),history);
          return stack(row(title(`V${revision} · ${goalLabel(r)}`),grow(),btn(closed?'新建目标':'编辑',()=>editGoal(true),'bare',locked)),
            h('div',{className:'slab',style:{whiteSpace:'pre-wrap'}},g.objective),g.requirements&&field('必要要求',div('sub',g.requirements)),g.criteria&&field('完成条件',div('sub',g.criteria)),
            sub(strategies.find(x=>x[0]===g.strategy)?.[1]),row(...g.refs.map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq}))),...r.files.filter(f=>g.files.includes(f.id)).map(f=>btn(f.name,()=>find(f.seq),'bare',false,{key:f.id})),
            !closed&&row(g.strategy!=='context'&&g.status==='active'&&btn('开始推进',async()=>{if(await confirm('召集所有共享目标的非静音成员？',limits(g)+'。将调用模型并可按目标执行实际工作，原生审批仍生效。'))await act('goalStart',{revision,confirmed:true})},'solid',locked),
              live&&r.run.goalRevision===revision&&r.run.status==='paused'?btn('继续讨论',()=>ctl('resume'),'',disabled):btn(g.status==='active'?'暂停推进':'恢复共享',()=>transition(g.status==='active'?'paused':'active'),'',disabled||live&&r.run.goalRevision!==revision),
              live&&r.run.goalRevision===revision&&btn('停止讨论',()=>ctl('stop'),'bare danger',disabled),btn('确认完成',()=>transition('completed'),'bare',locked),btn('结束目标',()=>transition('ended'),'bare danger',locked)),
            g.strategy!=='context'&&sub(limits(g)),sub(`本版目标专项推进 · 累计 ${g.usage.turns} 次发言 / ${g.usage.rounds} 轮`),g.lastRun?.reason&&sub(g.lastRun.reason),
            h('details',null,h('summary',null,'本版目标期间的交接记录'),sub('含普通讨论，不代表目标验收。'),...r.invites.filter(i=>i.goalRevision===revision&&i.work).reverse().map(i=>h('div',{key:i.id,className:'slab'},sub(`${name(i.from)} → ${name(i.to)} · ${i.stale?'原版本需重新核对':workLabels[i.work]}`),i.question,row(...[i.seq,i.resultSeq,i.reviewSeq].filter(Boolean).map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq})))))),
            title('成员报告 · 不代表验收通过'),!g.reports.length&&sub('暂无进展记录'),...g.reports.slice().reverse().map(x=>h('div',{key:x.seq,className:'slab'},btn(`${name(x.author)} · #${x.seq}`,()=>find(x.seq),'bare accent'),r.messages[x.seq-1]?.text||x.text,btn('关联执行 #'+x.sourceSeq,()=>find(x.sourceSeq),'bare'))),history);
        }
        function SessionHistory({room:r,member:m,rows,error,refresh,openItem}){
          const menu=(e,item)=>{
            e.preventDefault();e.stopPropagation();
            const rect=e.currentTarget.getBoundingClientRect();
            ctx.contextMenus.open({kind:'session',value:{sessionId:item.id,displayTitle:ctx.sessions.list.getSnapshot().byId[item.id]?.title||`私聊 · ${item.name||m.name} · 第 ${item.generation} 代`}},e.type==='click'?{x:rect.left,y:rect.bottom}:{x:e.clientX,y:e.clientY});
          };
          return div('slab',row(title('历史会话'+(rows?` · ${rows.length}`:'')),grow(),btn('刷新',refresh,'bare')),
            sub(m.removed?'打开历史私聊不会恢复群聊权限；已转为工作区普通对话的会话不受群聊解散影响。':'打开旧对话不会更换当前绑定，也不会恢复群聊权限。解散群聊时，历史会话仍属于关联删除范围。'),
            error&&h('small',{role:'alert',className:'danger'},error),!rows&&!error&&sub('正在查找原生会话…'),rows?.length===0&&sub('暂无已保存的历史会话。'),
            ...(rows||[]).map(item=>h('div',{className:'stack',key:item.id,onContextMenu:['available','archived'].includes(item.status)?e=>menu(e,item):undefined},
              row(h('strong',null,`第 ${item.generation} 代`),sub(item.name||m.name),sub(item.released?'已转为普通对话':item.id.endsWith('-main')?'原生会话':'旧版私聊'),grow(),
                item.status==='available'?btn('打开对话',()=>openItem(item),'bare accent'):
                  item.status==='archived'?btn('解除归档并打开',()=>openItem(item),'bare accent'):
                  sub(({detached:'未关联到当前工作区',missing:'未找到原会话'})[item.status]||item.status),
                ['available','archived'].includes(item.status)&&btn('管理',e=>menu(e,item),'bare')),
              sub([item.endedAt&&'替换于 '+new Date(item.endedAt).toLocaleString(),item.model,ctx.sessions.list.getSnapshot().byId[item.id]?.title].filter(Boolean).join(' · ')),
              h('details',null,h('summary',null,'会话编号'),h('small',{style:{overflowWrap:'anywhere',userSelect:'text'}},item.id)))));
        }
         function Member(p){
            const {room:r,person,models,busy,act,open,view,live,confirm,talk,source,tab}=p;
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
          async function save(){
            const member=adding?(bound?{name:m.name.trim(),hint:m.hint||''}:pickMember(m)):
              Object.fromEntries(Object.entries(pickMember(m)).filter(([k])=>k in edits&&(!bound||k==='name'||k==='hint')));
            const value=adding?await act('add',{member,restoreId:old?.id,reuse,history,ranges,count:+count,summary,shareGoal,shareGoalHistory,...(importing&&branch?{sourceSessionId:branch.sessionId}:{})},importing?'已导入对话分支作为群成员':''):await act('member',{id:old.id,patch:member},'已保存成员设置');
            if(value)open('members');
          }
            async function patch(patch){if(await act('member',{id:old.id,patch}))open('members')}
            const rights=field('授权公开消息编号',input(ranges,range,'例如 20-38,42'));
          return stack(old&&div('line',avatar(old.name),title('@'+old.handle),sub(old.removed?'已退出':old.muted?'已静音':'在群中')),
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
            old&&h(SessionHistory,{room:r,member:old,rows:historyRows,error:historyError,refresh:()=>setHistoryReload(n=>n+1),openItem:openSavedSession}),
            adding&&!old&&choices({fresh:'新建空白成员',branch:'导入普通对话分支'},addMode,next=>{setAddMode(next);if(next==='fresh')setBranch(null)}),
            importing&&h(BranchPicker,{workspaceId:r.workspaceId,models,selectedId:branch?.sessionId||'',onPick:chooseBranch}),
            importing&&branch&&div('hint',`已选分支：${branch.title}${branch.workspaceTitle?' · '+branch.workspaceTitle:''}（原对话不受影响，也不会自动公开给其他群成员）`),
            adding&&r.goal&&check('共享当前目标正文（后续新版全群共享）',shareGoal,share),
            adding&&shareGoal&&r.goalHistory?.length>0&&check('允许查询历史范围内的旧版目标',shareGoalHistory,shareHistory),
            adding&&old&&!old.sessionReleased&&check('恢复原有会话',reuse,keep),reuse&&div('hint','原会话可能保留旧记忆。更改历史范围无法撤回已经接收的内容。'),
            bound&&div('slab',title('会话模型'),sub(modelLabel(old))),
            !old&&!importing&&source?.model&&sub('已填入来源会话的模型配置，不继承历史。'),editor(models,m,set,bound),sub('昵称仅限文字、数字、短横线和下划线，最多 32 字。'),
            adding&&h(Fragment,null,field('历史范围',select(history,[['none','仅加入后'],['recent','最近消息'],['selected','指定消息及附件'],['summary','仅以下摘要'],['all','全部公开历史']],scope,'加入前历史')),
              history==='selected'&&rights,history==='summary'&&area(summary,summarize,'输入允许成员查看的背景'),history==='recent'&&input(count,amount,'条数',{type:'number',min:1,max:10000}),sub('群公告与当前讨论对象对所有有效成员可见。')),
            btn(adding?old?'重新加入':importing?'导入分支成员':'添加成员':'保存设置',save,'solid',disabled||!m.name.trim()||(!adding&&live)||!m.model||(importing&&!branch)),
            !adding&&h(Fragment,null,h('details',{className:'groupBlock'},h('summary',null,'高级设置与故障恢复'),stack(
              sub('仅在会话异常或需要全新上下文时使用。不是刷新或重新连接。'),
              btn('重置成员会话（保留群聊记录）',async()=>{
                if(await confirm(`重置 ${old.name} 的第 ${old.generation} 代会话？`,`保留群聊记录和已保存的旧会话，可从「历史会话」打开。新会话沿用 ${modelLabel(old)}，仅按授权获取群资料，不继承旧私聊记忆。相关等待和未处理邀请会取消。`))
                  await act('member',{id:old.id,patch:{reset:true,provider:old.provider,model:old.model,effort:old.effort||''}},'已重置，旧对话可在历史会话中查看');
              },'bare danger',disabled||live||Object.keys(edits).length>0),Object.keys(edits).length>0&&sub('请先保存成员设置。'))),
              btn('移出群聊',async()=>{if(await p.removeMember(old))open('members')},'bare danger',disabled)));
        }
          function Settings({room:r,members,models=[],act,busy,open,view,confirm,live,fail}){
            const [values,set]=state({}),[section,selectSection]=state('profile');
            const [ranges,setRanges]=state({});const val=n=>values[n]??(n==='name'?r.name:r.settings[n]);const update=n=>v=>set({...values,[n]:v});
            const routeKey=m=>JSON.stringify([m.provider,m.model]);
            const router=models.find(m=>val('routerModel')?routeKey(m)===val('routerModel'):m.default);
            const num=(n,title,min,max)=>field(title,input(val(n),v=>update(n)(v===''?'':+v),'',{type:'number',min,max}));
            const recent=val('recent'),tokens=val('syncTokens'),mode=val('syncMode')??'delta',reserve=val('reserve')??8192;
            const limits=r.syncLimits,contextDirty=['recent','syncTokens','syncMode','adaptive','reserve'].some(k=>k in values);
            const contextError=!limits?(contextDirty?'后台尚未加载新版同步规则，请完整重启 DSH 后再保存。':''):
              !Number.isSafeInteger(recent)||recent<1||recent>limits.recent?`近期历史请填 1 至 ${limits.recent} 的整数`:
              !Number.isSafeInteger(tokens)||tokens<limits.min||tokens>limits.max?`历史预算请填 ${limits.min} 至 ${limits.max} 的整数`:
              !Number.isSafeInteger(reserve)||reserve<1024||reserve>128000?'预留空间请填 1024 至 128000 的整数':'';
            const preset=(label,n,t)=>btn(label,()=>{fail('');set({...values,recent:n,syncTokens:t})},recent===n&&tokens===t?'sel':'',!limits||busy||r.archived,{title:`${n} 条 · ${t.toLocaleString()} Token`});
            const patchMember=(m,patch)=>act('member',{id:m.id,patch});
            async function togglePermission(m,key,label){
              if(busy||r.archived)return;
              if(live)return fail('讨论进行中，结束或暂停后再修改成员权限');
              const next=!m[key],detail=next?'允许该成员在群内执行此类协作请求。':'禁止该成员在群内执行此类协作请求。';
              if(await confirm(`${next?'开启':'关闭'}「${label}」？`,detail))await patchMember(m,{[key]:next});
            }
            async function grant(m){
              const text=(ranges[m.id]||'').trim();if(!text)return;
              if(await confirm(`向 ${m.name} 追加历史授权？`,'只允许访问所选公开消息及其可见资料。已经被模型读过的信息无法撤回。')&&await act('grant',{id:m.id,ranges:text},'已追加历史授权'))setRanges({...ranges,[m.id]:''});
            }
            const permissionCard=m=>h('article',{key:m.id,className:'permissionCard'},
              row(avatar(m.name),div('grow',h('strong',null,m.name),sub(modelLabel(m)),m.muted&&sub('已暂停自动参与')),btn('详情',()=>view('member',m),'bare',busy)),
              div('permissionSwitches',
                check('可被成员邀请',!!m.allowInvites,()=>togglePermission(m,'allowInvites','可被邀请')),
                check('可邀请成员',!!m.canInvite,()=>togglePermission(m,'canInvite','可邀请成员')),
                check('可委派任务',!!m.canDirect,()=>togglePermission(m,'canDirect','互相委派')),
                check('暂停自动参与',!!m.muted,()=>togglePermission(m,'muted','暂停自动参与'))),
              h('details',null,h('summary',null,`历史访问 · 加入后 #${m.joined}${m.grants.length?' · 有额外授权':''}`),stack(
                sub('加入前额外授权：'+(m.grants.map(a=>a.join('–')).join(', ')||'无')),field('公开消息编号',input(ranges[m.id]||'',text=>setRanges({...ranges,[m.id]:text}),'例如 #20-38,42')),
                btn('确认授权给 '+m.name,()=>grant(m),'bare accent',busy||r.archived||live||!(ranges[m.id]||'').trim()),
                sub('撤销访问不能让已读过的模型忘记内容。'))));
            const pages={
              permissions:['权限',stack(sub('群聊与转达使用成员自己的 DSH 工具和权限，包括终端和生图。仅讨论或只读时限制为群工具。'),!r.archived&&row(btn('＋ 添加 / 导入分支成员',()=>view('add'),'bare accent',busy)),members.map(permissionCard),members.length===0&&sub('没有有效成员。'))],
              discussion:['协作',stack(
                field('默认交流方式',select(val('defaultMode')??'auto',Object.entries(modes),update('defaultMode'),'默认交流方式')),
                field('群消息默认工具范围',select(val('defaultPolicy')??'project',Object.entries(levels),update('defaultPolicy'),'群消息默认工具范围')),
                sub('用于新交流和续聊。续聊默认取群默认与原主题中更严格的一项，不自动放宽。不会修改正在运行的批次、私聊或独立目标推进。'),
                field('发言轮数上限',select(val('rounds')===0?'none':'limit',[['none','无上限'],['limit','指定轮数']],v=>update('rounds')(v==='none'?0:3),'发言轮数上限')),
                val('rounds')!==0&&num('rounds','轮数',1,10000),
                field('自动邀请成员',select(val('auto'),[['confirm','每次由我确认'],['manual','仅限人类召集'],['auto','权限允许时自动']],update('auto'),'自动邀请成员')),
                num('budget','单次讨论总发言数上限（0 不限）',0,120),num('minutes','单次讨论时限 · 分钟',1,180),
                check('允许离开页面后继续讨论',val('background'),update('background')),
                sub(`每轮每人最多发言一次；无新观点或达到时限时结束。后台运行需 DSH 持续运行。当前：${states[r.run?.status]||'未开始'}`))],
              context:['高级',stack(
                title('意图识别'),
                choices({local:'仅正则',hybrid:'智能混合'},val('routing')==='local'?'local':'hybrid',update('routing')),
                val('routing')==='local'?sub('仅使用本地正则、成员名单和群聊状态，不额外调用识别模型。成员正常回答仍会使用各自的模型。'):stack(
                  field('识别模型',select(val('routerModel')||'',[['','跟随 DSH 默认模型'],...(!router&&val('routerModel')?[[val('routerModel'),'已选模型不可用 · 请重新选择']]:[]),...models.map(m=>[routeKey(m),`${m.model} · ${m.provider}`])],v=>set({...values,routerModel:v,routerEffort:''}),'识别模型')),
                  !router&&sub('当前识别模型不可用，暂用本地正则。'),
                  router&&(router.efforts?.length||val('routerEffort')?field('推理强度',select(val('routerEffort')||'',[['','模型默认'],...(val('routerEffort')&&!router.efforts?.includes(val('routerEffort'))?[[val('routerEffort'),'已选强度不可用 · 请重新选择']]:[]),...(router.efforts||[]).map(e=>[e,e])],update('routerEffort'),'推理强度')):sub('推理强度：该模型未提供可选等级，使用模型默认值。')),
                  check('允许参考最近 6 条候选人共同可见的公开消息',!!val('routerHistory'),update('routerHistory')),
                  sub('发送时才调用识别模型，可能产生费用。AI 计划需确认；不可用时回退本地规则，有歧义则保留草稿。连续失败两次后冷却 30 秒。手动模式和控制指令不调用。')),
                !limits&&div('hint','当前后台未报告新版预算范围。请在讨论结束后完整退出并重启 DSH，避免旧版 32,000 上限。'),
                field('历史同步方式',select(mode,[['delta','智能增量 · 推荐'],['recent','最近消息'],['deep','深度回顾']],update('syncMode'),'历史同步方式')),
                r.lookupEnabled&&stack(check('提供未同步消息索引',val('historyIndex')??true,update('historyIndex')),
                  check('讨论中提示其他成员的新回复',val('liveUpdates')??true,update('liveUpdates')),
                  check('头像私聊可查已授权的群记录和文件',val('privateLookup')??true,update('privateLookup')),
                  sub('成员可按需查阅。独立分析不显示同轮回答；关闭私聊查阅不会清除原生会话已有记忆。')),
                sub(({delta:'按成员跳过已送达的历史，优先固定消息和未读的人类要求。没放下的原文下次仍可补入。',recent:'每次重新提供最近的可见历史，固定消息另外优先。',deep:'从新到旧回顾可见历史，仅按预算筛选，不限制条数。'})[mode]),
                div('contextPresets',preset('精简',6,4000),preset('均衡',20,16000),preset('详细',60,48000),preset('长对话',120,100000)),
                sub(`${mode==='deep'?'不限条数':`常规历史 ${recent} 条`} · 每次约 ${tokens.toLocaleString()} Token 上限，不改变模型容量或聊天记录保存范围。`),
                check('按成员可用空间自动缩减预算',val('adaptive')??true,update('adaptive')),
                sub('按最近一次原生请求估算，另留工具与回答空间。取不到同模型用量时使用手动上限。'),
                limits&&h('details',null,h('summary',null,'高级设置 · 自定义条数和预算'),stack(
                  mode!=='deep'&&num('recent',`常规历史 · 1–${limits.recent} 条`,1,limits.recent),
                  num('syncTokens',`历史预算 · ${limits.min}–${limits.max} Token`,limits.min,limits.max),
                  num('reserve','预留空间 · 1024–128000 Token',1024,128000))),
                contextError&&h('div',{className:'danger',role:'alert'},contextError),
                !contextError&&tokens>32000&&div('hint','长历史可能增加费用、延迟或超过部分模型的上下文窗口。请为原生历史和回答留出空间。'),
                h('details',null,h('summary',null,'各成员上次同步情况'),...members.map(m=>{const last=m.ledger?.at(-1),s=last?.stats;return h('div',{className:'slab',key:m.id},m.name+' · '+(last?`送达 ${last.delivered.length} 条（含请求）`:'暂无记录'),s&&sub(`历史约 ${s.used} / ${s.limit} Token · ${s.adaptive?'已按容量估算':'手动上限'}${s.recovering?' · 已回补背景':''}`),s&&sub(`去重 ${s.duplicates} · 未完整同步 ${s.skipped} · 附节选 ${s.excerpts}`))})),
                field('当前讨论对象 · 全群可见',area(val('subject'),update('subject'))))],
              profile:['基础',stack(
                check('在工作区隐藏成员私聊',val('hidePrivateSessions')!==false,update('hidePrivateSessions')),
                sub('默认隐藏。取消勾选并保存后，本群私聊会显示在工作区会话列表。隐藏不影响头像入口、记录或未读状态。'),
                field('群名称',input(val('name'),update('name'))),field('群公告',area(val('notice'),update('notice'))),
                field('群描述',area(val('description'),update('description'))),
                field('默认对话对象',select(val('sticky'),[['selected','跟随用户选择'],['last','跟随最后回复成员']],update('sticky'),'默认对象')))]
            };
            return stack(div('permissionNav',...['profile','discussion','permissions','context'].map(key=>btn(pages[key][0],()=>{fail('');selectSection(key)},section===key?'sel':'',false,{key}))),
              div('stack',pages[section][1]),
              section!=='context'&&contextError&&sub('上下文：'+contextError),
              Object.keys(values).length>0&&btn('保存所有更改',async()=>{if(values.background||values.auto==='auto')if(!await confirm('更新群组协作设置？','邀请行为仍受各成员权限、历史可见性和宿主安全策略约束。'))return;if(await act('settings',{patch:values},'设置已保存'))set(current=>Object.fromEntries(Object.entries(current).filter(([k,v])=>v!==values[k])))},'solid',busy||r.archived||!!contextError));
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
          const [q,set]=state(''),[path,bind]=state(''),[image,preview]=state(null),[reading,load]=state(false);
          const disabled=busy||r.archived||reading;
          async function upload(file){
            if(!file)return;
            load(true);try{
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
            input(path,bind,'工作区相对路径，如 results/报告.pdf'),btn('分享文件位置',async()=>{if(await confirm('公开分享文件位置？',path+'\n'+referenceNotice)&&await act('shareReference',{path},'已分享文件位置'))bind('')},'',disabled||!path.trim())),
            ...r.files.filter(f=>f.name.toLowerCase().includes(q.toLowerCase())).reverse().map(f=>h('div',{className:'slab',key:f.id,onContextMenu:f.kind==='reference'?fileMenu(r.anchorId,()=>referencePath(r,f)):undefined},
              f.kind==='reference'?h(ReferenceCard,{room:r,file:f,panel:true}):h('strong',null,f.name),
              f.kind!=='reference'&&sub(`旧附件 · ${f.bytes.toLocaleString()} 字节`),
              image?.id===f.id&&h('img',{src:image.src,alt:f.name}),row(pub&&btn(files.includes(f.id)?'移出草稿':'引用',()=>attach(toggle(files,f.id)),'',disabled||live),
                f.kind==='reference'?btn('打开文件位置',()=>revealReference(r,f).catch(e=>fail(e.message)),'bare',busy):btn('下载',()=>download(f),'bare',busy),
                f.kind!=='reference'&&/\.(png|webp|gif|jpe?g)$/i.test(f.name)&&btn('预览',()=>download(f,true),'bare',busy),pub&&btn(`定位消息 #${f.seq}`,()=>find(f.seq),'bare')))),!r.files.length&&sub('还没有共享文件。'));
        }
        function Discussion({room:r,live,pending,ctl,act,busy,members,name}){
          const [selected,waiter]=state(''),[requested,who]=state(''),[label,desc]=state(''),[repeat,again]=state(false);
          const id=members.find(m=>m.id===selected)?.id||members[0]?.id||'';
          const others=members.filter(m=>m.id!==id);
          const target=others.find(m=>m.id===requested)?.id||others[0]?.id||'';
          const choices=members.map(m=>[m.id,m.name]),q=r.run,disabled=busy||r.archived;
            return stack(q?div('slab',title(describe(q)+' · '+states[q.status]),sub(`${roundLabel(q)} · ${q.used} 次发言 · ${channels[q.channel]} · ${levels[q.access]||q.access}`),sub('参与者：'+q.participants.map(name).join('、')),q.reason&&sub(q.reason),q.queue.length>0&&sub('排队：'+q.queue.map(name).join(' → ')),
            q.stages&&h(PhaseOrder,{stages:q.stages,order:q.stages.map((_,i)=>i),name,start:q.stage+1,disabled:busy||q.status!=='paused'||!!r.live?.length,onChange:order=>ctl('reorder',{order})}),
            q.stages&&live&&sub('暂停并等待发言结束后，可上移尚未开始的阶段。'),
            ...(r.live||[]).map(x=>btn('中断 '+name(x.id),()=>ctl('interrupt',{id:x.id}),'bare danger',busy,{key:x.id}))):sub('当前没有运行中的讨论'),
            ...pending.map(i=>h('div',{key:i.id,className:'slab'},title(name(i.from)+(i.action==='wait'?' 等待 ':' → ')+name(i.to)),i.question,row(btn('拒绝',()=>act('invite',{id:i.id,accept:false}),'',disabled),btn(i.action==='wait'?'允许等待':'允许回应',()=>act('invite',{id:i.id,accept:true}),'solid',disabled)))),
            ...r.invites.filter(i=>i.work&&i.runId===q?.id).reverse().map(i=>h('div',{key:i.id,className:'slab'},title(`${name(i.from)} → ${name(i.to)} · ${i.stale?'版本有变化，需复查':workLabels[i.work]}`),i.question,sub([`来源 #${i.seq}`,i.resultSeq&&`反馈 #${i.resultSeq}`,i.reviewSeq&&`复查 #${i.reviewSeq}`].filter(Boolean).join(' · ')),!live&&['assigned','submitted','unconfirmed'].includes(i.work)&&sub('本轮已结束，未验收'))),
            h('details',null,h('summary',null,'按成员统计 · Token'),...r.members.map(m=>h('div',{key:m.id,className:'sub'},`${m.name} · 输入 ${m.usage?.inputTokens||0} / 输出 ${m.usage?.outputTokens||0}`)),sub('仅计入原生返回的可用数据。')),
            choices.length>0&&field('选择成员',select(id,choices,waiter,'成员')),btn('请该成员总结公开讨论',()=>ctl('summary',{id}),'',disabled||!id||live),
            choices.length>1&&div('slab',title('等待结果'),field(name(id)+' 等待谁提交？',select(target,others.map(m=>[m.id,m.name]),who,'提交成员')),input(label,desc,'结果名称，需与提交时完全匹配'),check('持续复查新提交',repeat,again),sub('存在匹配成果时可能立即唤醒等待者。'),btn('登记等待',async()=>{if(await act('wait',{id,target,label,repeat}))desc(current=>current===label?'':current)},'solid',disabled||!target||target===id||!label.trim())),
            ...r.waits.slice().reverse().map(w=>h('div',{key:w.id,className:'slab'},name(w.memberId)+' 等待 '+name(w.target),sub(w.label+' · '+(states[w.status]||w.status)),w.status==='waiting'&&btn('取消等待',()=>act('cancelWait',{id:w.id}),'bare danger',disabled))));
        }
        function Versions({room:r,busy,act,confirm,find,pub,fail}){
          return stack(sub('成员可在讨论中提交候选修订。采纳将更新共同参考版本，不会直接覆盖项目文件。'),
            !r.revisions.length&&title('暂无候选方案'),...r.revisions.slice().reverse().map(v=>h('div',{className:'slab',key:v.id},title(v.title),sub(`#${v.seq} · ${r.adopted===v.id?'当前版本':'候选版本'}`),v.base&&sub('基于 '+v.base),
              h('details',null,h('summary',null,'查看方案'),markdown(v.text)),row(pub&&btn('定位',()=>find(v.seq),'bare'),h(CopyAction,{text:v.text,fail}),r.adopted!==v.id&&btn('采纳',async()=>{if(await confirm('采纳此版本？',v.title))act('adopt',{id:v.id})},'solid',busy||r.archived)))));
        }
