        function ImportToRoom({workspaces,sourceWsId,source,sourceSessionId,fail,notify,navigate,onDone,presets=[]}){
          const [agentPreset,setPreset]=state('');
          const [query,setQuery]=state(''),[picked,setPicked]=state(null),[nick,setNick]=state(()=>cleanNick([],source?.title||source?.model?.model||'')),[submitting,setSubmitting]=state(false);
          const edited=ref(false);
          effect(()=>{
            if(edited.current||!source)return;
            const suggested=cleanNick([],source.title||source.model?.model||'');
            if(suggested)setNick(suggested);
          },[source?.title,source?.model?.model]);
          const rows=[];
          for(const w of workspaces||[]){
            if(!w.enabled)continue;
            for(const r of w.rooms||[]){
              if(r.archived)continue;
              rows.push({ws:w,room:r,crossWorkspace:Boolean(sourceWsId&&w.id!==sourceWsId)});
            }
          }
          rows.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
          const q=query.trim().toLowerCase();
          const shown=rows.filter(item=>!q||[item.room.name,item.ws.title,item.ws.path].join(' ').toLowerCase().includes(q));
          async function submit(){
            if(!picked||submitting)return;
            setSubmitting(true);fail('');notify('');
            try{
              const res=await quickImportBranch(picked.ws.id,picked.room,sourceSessionId,nick,agentPreset);
              await onDone(picked.ws.id,res);
            }catch(e){fail(e?.message||'导入分支失败')}
            finally{setSubmitting(false)}
          }
          return stack(
            row(ib('back','返回',()=>navigate(sourceWsId)),h('h2',null,'导入分支到已有群聊')),
            div('slab',
              title('来源普通对话'),
              h('strong',{className:'cut',style:{display:'block'}},source?.title||sourceSessionId),
              sub([source?.workspaceTitle,source?.model?.model].filter(Boolean).join(' · ')||'当前会话分支'),
              sub('使用 DSH 原生分支复制截至最近已完成轮次的上下文，原对话不受影响，也不会自动公开给其他群成员。')),
            field('导入后的成员昵称（可改）',input(nick,v=>{edited.current=true;setNick(v)},'留空则自动生成',{maxLength:32})),
            presetField(presets,agentPreset,setPreset,true),
            div('slab',
              row(title(`选择目标群聊 · 共 ${rows.length} 个`),grow()),
              input(query,setQuery,'搜索群聊名称或工作区',{type:'search',className:'memberSearch'}),
              !rows.length&&stack(sub('当前没有可导入的已有群聊。'),btn('改为新建群聊并导入此分支',()=>openCreateFromBranch(sourceSessionId).catch(e=>fail(e.message)),'solid',submitting)),
              rows.length>0&&!shown.length&&sub('没有匹配的群聊'),
              rows.length>0&&shown.length>0&&h('div',{className:'stack',style:{maxHeight:280,overflow:'auto'}},
                ...shown.map(item=>{
                  const active=picked?.room.id===item.room.id&&picked?.ws.id===item.ws.id;
                  return row(
                    div('grow',
                      h('strong',{className:'cut',style:{display:'block'}},item.room.name),
                      sub([item.crossWorkspace?'跨工作区 · '+(item.ws.title||item.ws.path):'当前工作区',item.room.memberCount!=null?`${item.room.memberCount} 位成员`:''].filter(Boolean).join(' · '))),
                    btn(active?'✓ 已选':'选择',()=>setPicked(item),active?'sel':'bare accent',submitting,{key:item.ws.id+':'+item.room.id}));
                }))),
            row(grow(),btn('取消',()=>navigate(sourceWsId),'bare',submitting),btn(submitting?'导入中…':picked?`导入到「${picked.room.name}」`:'请先选择目标群聊',submit,'solid',submitting||!picked)));
        }
        function BranchPicker({workspaceId,models,onPick,onCancel,selectedId=''}){
          const [rows,setRows]=state(null),[error,setError]=state(''),[query,setQuery]=state(''),[loading,setLoading]=state('');
          effect(()=>{
            let closed=false;setError('');setRows(null);
            rpc({action:'importCandidates',workspaceId}).then(list=>{
              if(closed)return;
              const snap=ctx.sessions.list.getSnapshot();
              const enriched=(list||[]).map(item=>{
                const meta=snap.byId[item.id];
                const sel=snap.projectionsBySession[item.id]?.values?.modelSelection;
                const modelVal=sel?.next||sel?.lastUsed;
                return {
                  ...item,
                  title:meta?.title||item.id.slice(0,16),
                  blank:Boolean(meta?.blank),
                  updatedAt:meta?.updatedAt||item.createdAt||0,
                  model:modelVal&&models.some(x=>keyOf(x)===keyOf(modelVal))?{...modelVal,effort:modelVal.reasoningEffort||''}:null,
                };
              }).filter(x=>!x.blank).sort((a,b)=>Number(!!b.sameWorkspace)-Number(!!a.sameWorkspace)||b.updatedAt-a.updatedAt);
              setRows(enriched);
            },e=>{if(!closed)setError(e.message)});
            return ()=>{closed=true};
          },[workspaceId]);
          const q=query.trim().toLowerCase();
          const shown=(rows||[]).filter(x=>!q||[x.title,x.workspaceTitle,x.id,x.model?.model].join(' ').toLowerCase().includes(q));
          async function pick(item){
            setLoading(item.id);
            try{
              let model=item.model;
              if(!model){
                await ctx.sessions.refreshProjections(item.id).catch(()=>{});
                const sel=ctx.sessions.list.getSnapshot().projectionsBySession[item.id]?.values?.modelSelection;
                const val=sel?.next||sel?.lastUsed;
                if(val&&models.some(x=>keyOf(x)===keyOf(val)))model={...val,effort:val.reasoningEffort||''};
              }
              onPick({sessionId:item.id,title:item.title,workspaceId:item.workspaceId,workspaceTitle:item.workspaceTitle,sameWorkspace:item.sameWorkspace,model});
            }finally{setLoading('')}
          }
          return div('slab',
            row(title('选择要导入分支的普通对话'),grow(),onCancel&&btn('收起',onCancel,'bare')),
            input(query,setQuery,'搜索对话标题、工作区或模型',{type:'search',className:'memberSearch'}),
            error&&h('small',{role:'alert',className:'danger'},error),
            !rows&&!error&&sub('正在读取可导入的普通对话…'),
            rows&&!shown.length&&sub(q?'没有匹配的普通对话':'暂无可导入分支的已完成普通对话'),
            rows&&shown.length>0&&h('div',{className:'stack',style:{maxHeight:240,overflow:'auto'}},
              ...shown.slice(0,40).map(item=>row(
                div('grow',
                  h('strong',{className:'cut',style:{display:'block'}},item.title),
                  sub([item.sameWorkspace?'当前工作区':(item.workspaceTitle?'跨工作区 · '+item.workspaceTitle:'未绑定工作区'),item.model?.model].filter(Boolean).join(' · '))
                ),
                btn(selectedId===item.id?'已选':loading===item.id?'读取中…':'选择',()=>pick(item),selectedId===item.id?'sel':'bare accent',Boolean(loading),{key:item.id})
              ))
            ),
            sub('将使用 DSH 原生分支（fork）复制最近已完成的对话上下文，原对话不受影响。'));
        }
        function pickDiverseModels(models,count){
          if(!models.length)return Array.from({length:count},()=>null);
          const picked=[],usedKeys=new Set(),usedProviders=new Set();
          const add=m=>{if(!m||picked.length>=count)return;picked.push(m);usedKeys.add(keyOf(m));usedProviders.add(m.provider)};
          add(models.find(m=>m.default)||models[0]);
          for(const m of models)if(!usedProviders.has(m.provider))add(m);
          for(const m of models)if(!usedKeys.has(keyOf(m)))add(m);
          const distinct=picked.length;
          while(picked.length<count)picked.push(picked[picked.length%distinct]);
          return picked;
        }
        function templateMember(m,route){
          return {...pickMember(m),provider:route?.provider||'',model:route?.model||'',effort:route?.efforts?.includes(m.effort)?m.effort:''};
        }
        function QuickTemplates({ws,workspaces,models,presets=[],busy,fail,notify,confirm,navigate,onApply}){
          const unavailable=m=>m.agentPreset&&!presets.some(p=>p.id===m.agentPreset);
          const modeLabel=m=>!m.agentPreset?'跟随默认':unavailable(m)?`${m.agentPreset}（不可用）`:presetText(presets.find(p=>p.id===m.agentPreset)).name;
          const [query,setQuery]=state(''),[loading,setLoading]=state('');
          const [templates,setTemplates]=state(null),[saving,setSaving]=state(false),[draft,setDraft]=state(null),[reloadTpl,refreshTpl]=state(0);
          effect(()=>{
            let closed=false;
            rpc({action:'templates'}).then(list=>{if(!closed)setTemplates(list||[])},e=>{if(!closed){setTemplates([]);fail(e?.message||'读取模板失败')}});
            return ()=>{closed=true};
          },[reloadTpl]);
          const resolveTemplateMembers=tpl=>{
            const autoCount=tpl.members.filter(m=>!m.model).length;
            const autoModels=pickDiverseModels(models,Math.max(1,autoCount));
            let autoIdx=0,fallbackCount=0;
            const members=tpl.members.map(m=>{
              if(m.provider&&m.model){
                const valid=models.find(x=>keyOf(x)===keyOf(m));
                if(valid)return templateMember(m,valid);
                fallbackCount++;
              }
              const picked=autoModels[autoIdx++]||models.find(x=>x.default)||models[0];
              return templateMember(m,picked);
            });
            return {members,fallbackCount};
          };
          const applyTemplate=tpl=>{
            const {members,fallbackCount}=resolveTemplateMembers(tpl);
            const note=`已载入「${tpl.name}」模板（${members.length} 位成员）${fallbackCount?`，其中 ${fallbackCount} 个指定模型当前不可用已自动替换为可用模型`:''}，可自由修改后创建。`;
            onApply({key:`tpl:${tpl.id}:${Date.now()}`,name:tpl.name,members,note});
          };
          const openNewTemplate=()=>setDraft({id:'',name:'',desc:'',members:[{name:'A',provider:'',model:'',effort:'',hint:''},{name:'B',provider:'',model:'',effort:'',hint:''}]});
          const openEditTemplate=(tpl,copy=false)=>setDraft({id:copy?'':tpl.id,name:copy?`${tpl.name} · 副本`.slice(0,80):tpl.name,desc:tpl.desc||'',members:tpl.members.map(pickMember)});
          async function saveDraft(){
            if(!draft||saving)return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'saveTemplate',template:draft});
              setTemplates(next);setDraft(null);
              notify(draft.members.some(unavailable)?'已保留不可用模式，使用前请启用预设或重新选择。':draft.id?'已保存模板修改':'已添加新模板');
            }catch(e){fail(e?.message||'保存模板失败')}
            finally{setSaving(false)}
          }
          async function removeTemplate(tpl){
            if(saving||!await confirm(`删除模板「${tpl.name}」？`,'仅删除该群聊模板，不会影响已创建的群聊。'))return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'deleteTemplate',id:tpl.id});
              setTemplates(next);
              notify(`已删除模板「${tpl.name}」`);
            }catch(e){fail(e?.message||'删除模板失败')}
            finally{setSaving(false)}
          }
          async function resetDefaults(){
            if(saving||!await confirm('恢复默认模板？','将重置为内置的 4 个默认模板，你自定义的模板修改将会被清除。'))return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'resetTemplates'});
              setTemplates(next);setDraft(null);
              notify('已恢复默认模板');
            }catch(e){fail(e?.message||'恢复默认模板失败')}
            finally{setSaving(false)}
          }
          const rooms=[];
          for(const w of workspaces||[]){
            if(!w.enabled)continue;
            for(const r of w.rooms||[]){
              rooms.push({ws:w,room:r,crossWorkspace:w.id!==ws.id});
            }
          }
          rooms.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!a.room.archived)-Number(!!b.room.archived)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
          const q=query.trim().toLowerCase();
          const shown=rooms.filter(item=>!q||[item.room.name,item.ws.title,item.ws.path].join(' ').toLowerCase().includes(q));
          async function cloneRoom(item,asTemplate=false){
            if(loading)return;
            const key=item.ws.id+':'+item.room.id+(asTemplate?':tpl':'');
            setLoading(key);fail('');
            try{
              const detail=await rpc({action:'get',workspaceId:item.ws.id,roomId:item.room.id});
              const activeMembers=(detail?.members||[]).filter(m=>!m.removed);
              await Promise.allSettled(activeMembers.filter(m=>!m.fresh&&m.sessionId).map(m=>ctx.sessions.refreshProjections(m.sessionId)));
              const projections=ctx.sessions.list.getSnapshot().projectionsBySession;
              for(const m of activeMembers){
                const values=!m.fresh&&projections[m.sessionId]?.values;
                const current=values?.agentPreset,route=values?.modelSelection?.next;
                if(route?.provider&&route.model)Object.assign(m,{provider:route.provider,model:route.model,effort:route.reasoningEffort||''});
                if(typeof current==='string'&&current)m.agentPreset=current;
              }
              if(!activeMembers.length)throw Error('该群当前没有可复用的有效成员');
              if(asTemplate){
                const members=activeMembers.map(m=>{
                  const valid=models.find(x=>keyOf(x)===keyOf(m));
                  return templateMember(m,valid);
                });
                setDraft({id:'',name:`${item.room.name}模板`.slice(0,80),desc:`复用自「${item.room.name}」的成员配置`,members});
                return;
              }
              let fallbackCount=0;
              const members=activeMembers.map(m=>{
                const valid=models.find(x=>keyOf(x)===keyOf(m));
                if(valid)return templateMember(m,valid);
                fallbackCount++;
                return templateMember(m,models.find(x=>x.default)||models[0]);
              });
              const note=`已复用「${item.room.name}」的 ${members.length} 位成员配置（不复制历史记录）${fallbackCount?`，其中 ${fallbackCount} 个原模型当前不可用已自动替换为默认模型`:''}。`;
              onApply({key:`clone:${item.room.id}:${Date.now()}`,name:`${item.room.name} · 副本`.slice(0,80),members,note});
            }catch(e){fail(e?.message||'读取群配置失败')}
            finally{setLoading('')}
          }
          if(draft){
            const setMember=(i,patch)=>setDraft(d=>({...d,members:d.members.map((x,j)=>j===i?{...x,...patch}:x)}));
            const addDraftMember=()=>setDraft(d=>({...d,members:[...d.members,{name:memberName(d.members),provider:'',model:'',effort:'',hint:''}]}));
            const delDraftMember=i=>setDraft(d=>({...d,members:d.members.filter((_,j)=>j!==i)}));
            return stack(
              row(ib('back','返回模板列表',()=>setDraft(null)),h('h2',null,draft.id?'编辑群聊模板':'新建群聊模板')),
              field('模板名称',input(draft.name,name=>setDraft(d=>({...d,name})),'例如：我的多模型开发组',{maxLength:80})),
              field('模板说明（可选）',input(draft.desc,desc=>setDraft(d=>({...d,desc})),'简述适用场景或协作方式',{maxLength:300})),
              ...draft.members.map((m,i)=>{
                const selected=m.model?models.find(x=>keyOf(x)===keyOf(m)):null;
                const modelVal=m.model?keyOf(m):'';
                const modelChoices=[['','自动搭配可用模型'],...(m.model&&!selected?[[modelVal,`${m.model}（当前不可用）`]]:[]),...models.map(x=>[keyOf(x),`${x.model} · ${x.provider}`])];
                return h('div',{key:i,className:'slab'},
                  row(avatar(m.name),title(`成员 ${i+1}`),grow(),draft.members.length>1&&ib('close','删除此成员',()=>delDraftMember(i))),
                  field('成员名',input(m.name,name=>setMember(i,{name}),'例如 主审',{maxLength:32})),
                  presetField(presets,m.agentPreset,agentPreset=>setMember(i,{agentPreset}),false),
                  field('初始模型',select(modelVal,modelChoices,val=>{
                    if(!val)return setMember(i,{provider:'',model:'',effort:''});
                    const found=models.find(x=>keyOf(x)===val);
                    if(found)setMember(i,{provider:found.provider,model:found.model,effort:''});
                  },'初始模型')),
                  selected?.efforts?.length>0&&field('推理强度',select(m.effort,[['','自动'],...selected.efforts.map(x=>[x,x])],effort=>setMember(i,{effort}),'推理强度')),
                  field('补充提示（可选）',area(m.hint,hint=>setMember(i,{hint}),'例如：重点检查边界条件与回归风险',{maxLength:3000})));
              }),
              row(btn('＋ 添加成员',addDraftMember,'',saving||draft.members.length>=20)),
              sub('模型选「自动搭配可用模型」时，使用模板会自动优先挑选不同提供方的可用模型。'),
              row(grow(),btn('取消',()=>setDraft(null),'bare',saving),btn(saving?'保存中…':'保存模板',saveDraft,'solid',saving||!draft.name.trim()||!draft.members.length||draft.members.some(m=>!m.name.trim()))));
          }
          return stack(
            row(ib('back','返回',()=>navigate(ws.id)),h('h2',null,'从模板 / 已有群建群')),
            sub(ws.title+' · '+ws.path),
            !models.length&&div('hint','没有可用的模型，请在 DSH 设置中选择模型并刷新。'),
            div('slab',
              row(title('群聊模板'+(templates?` · ${templates.length}`:'')),grow(),
                btn('刷新',()=>refreshTpl(n=>n+1),'bare',busy||saving),
                btn('＋ 新建模板',openNewTemplate,'soft',busy||saving),
                btn('恢复默认',resetDefaults,'bare',busy||saving)),
              sub('可自定义增删改模板；成员既可指定具体模型，也可设为自动搭配可用模型。'),
              !templates&&sub('正在读取模板…'),
              templates&&!templates.length&&sub('当前没有已保存的模板，可点右上角「＋ 新建模板」或「恢复默认」。'),
              ...(templates||[]).map(tpl=>{
                const {members:resolved}=resolveTemplateMembers(tpl);
                const modelSummary=tpl.members.map((m,i)=>m.model?m.model:`自动(${resolved[i]?.model||'默认'})`);
                return h('div',{key:tpl.id,className:'slab'},
                  row(h('strong',{className:'grow'},tpl.name),h('span',{className:'badge'},`${tpl.members.length} 位成员`),
                    btn('编辑',()=>openEditTemplate(tpl),'bare',busy||saving),
                    btn('复制',()=>openEditTemplate(tpl,true),'bare',busy||saving),
                    btn('删除',()=>removeTemplate(tpl),'bare danger',busy||saving)),
                  tpl.desc&&sub(tpl.desc),
                  sub(`成员：${tpl.members.map(m=>`${m.name}（${modeLabel(m)}）`).join('、')} · 模型：${modelSummary.join(' / ')}`),
                  row(grow(),btn('使用此模板',()=>applyTemplate(tpl),'soft',busy||saving||!models.length)));
              })),
            div('slab',
              row(title(`复用已有群配置 · ${rooms.length}`),grow()),
              sub('仅复制群成员昵称、模型、推理强度与补充提示，不复制聊天记录和原私聊。'),
              rooms.length>3&&input(query,setQuery,'搜索群名称或工作区',{type:'search',className:'memberSearch'}),
              !rooms.length&&sub('暂无可复用的已有群聊。'),
              rooms.length>0&&!shown.length&&sub('没有匹配的群聊'),
              shown.length>0&&h('div',{className:'stack',style:{maxHeight:260,overflow:'auto'}},
                ...shown.map(item=>{
                  const k=item.ws.id+':'+item.room.id;
                  return h('div',{key:k,className:'row'},
                    div('grow',
                      h('strong',{className:'cut',style:{display:'block'}},item.room.name),
                      sub([item.crossWorkspace?'跨工作区 · '+(item.ws.title||item.ws.path):'当前工作区',item.room.archived?'已归档':''].filter(Boolean).join(' · '))),
                    btn(loading===k?'读取中…':'复用建群',()=>cloneRoom(item,false),'soft',busy||Boolean(loading)),
                    btn(loading===k+':tpl'?'读取中…':'存为模板',()=>cloneRoom(item,true),'bare',busy||Boolean(loading)));
                }))));
        }
        function Create({ws,source,models,busy,act,navigate,preset,fail,notify,presets}){
          const branchId=source?.importBranch||'';
          const [name,setName]=state(()=>preset?.name||(branchId&&source?.title?`${source.title.slice(0,24)} · 讨论`:''));
          const [members,set]=state(()=>preset?.members?.length?preset.members:branchId?[{...makeMember(models,cleanNick([],source?.title||source?.model?.model),source?.model),sourceSessionId:branchId,sourceTitle:source?.title||'',sourceWorkspaceTitle:source?.workspaceTitle||''}]:[makeMember(models,'A',source?.model)]);
          const [picking,setPicking]=state(false),[savingTpl,setSavingTpl]=state(false),synced=ref(false);
          effect(()=>{
            if(!branchId||preset||synced.current||!source?.model)return;
            synced.current=true;
            set(list=>list.map((x,i)=>i===0&&x.sourceSessionId===branchId?{...x,provider:source.model.provider,model:source.model.model,effort:source.model.effort||''}:x));
          },[branchId,preset,source?.model]);
          function addBranch(item){
            set(list=>[...list,{...makeMember(models,cleanNick(list,item.title||item.model?.model),item.model),sourceSessionId:item.sessionId,sourceTitle:item.title,sourceWorkspaceTitle:item.workspaceTitle}]);
            setPicking(false);
          }
          async function saveAsTemplate(){
            if(savingTpl)return;
            setSavingTpl(true);fail('');notify('');
            try{
              const tplName=(name.trim()||`${members.map(m=>m.name.trim()).filter(Boolean).slice(0,3).join('+')||'自定义'}模板`).slice(0,80);
              await rpc({action:'saveTemplate',template:{name:tplName,desc:'',members:members.map(m=>pickMember(m))}});
              notify(`已保存模板「${tplName}」，可在「从模板 / 已有群建群」中随时使用或编辑`);
            }catch(e){fail(e?.message||'保存模板失败')}
            finally{setSavingTpl(false)}
          }
          return stack(row(ib('back','返回',()=>navigate(ws.id)),h('h2',null,'新建群聊')),sub(ws.title+' · '+ws.path),
            preset?.note&&div('hint',preset.note),
            field('群名称',input(name,setName,'例如：方案讨论',{maxLength:80})),
            !models.length&&div('hint','没有可用的模型，请在 DSH 设置中选择模型并刷新。'),
            members.map((m,i)=>h('div',{key:i,className:'slab'},
              row(avatar(m.name),title(`成员 ${i+1}`),m.sourceSessionId&&sub('导入分支'),grow(),members.length>1&&ib('close','删除此成员',()=>set(members.filter((_,j)=>i!==j)))),
              m.sourceSessionId&&div('hint',`分支来源：${m.sourceTitle||m.sourceSessionId}${m.sourceWorkspaceTitle?' · '+m.sourceWorkspaceTitle:''}（不修改原对话，仅作该成员私聊记忆）`),
              editor(models,m,v=>set(members.map((x,j)=>i===j?{...x,...v}:x)),false,presets,!!m.sourceSessionId))),
            row(btn('＋ 添加成员',()=>set([...members,makeMember(models,memberName(members))])),
              btn(picking?'收起对话列表':'＋ 导入对话分支',()=>setPicking(x=>!x),'soft')),
            picking&&h(BranchPicker,{workspaceId:ws.id,models,onPick:addBranch,onCancel:()=>setPicking(false)}),
            sub('每位成员使用独立 DSH 会话。默认可访问项目文件，项目外沿用各成员独立会话的文件权限。'),
            row(btn(savingTpl?'保存中…':'存为模板',saveAsTemplate,'bare',busy||savingTpl||members.some(m=>!m.name.trim())),grow(),btn('取消',()=>navigate(ws.id),'bare',busy),btn(busy?'创建中…':'创建群聊',()=>act('create',{name,members:members.map(m=>({...pickMember(m),...(m.sourceSessionId?{sourceSessionId:m.sourceSessionId}:{})}))}),'solid',busy||!name.trim()||members.some(m=>!m.model||!m.name.trim()))));
        }
