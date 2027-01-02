        const channels={public:'群内公开',direct:'成员单聊',private:'独立私聊',temp:'临时私聊'};
        const levels={chat:'仅聊天',inspect:'只读检查',project:'允许执行'};
        const policyTips={chat:'只使用群聊资料，不调用项目工具。',inspect:'可列出和读取项目文件，不开放写入或终端。',project:'可使用成员已有的原生工具，仍受宿主权限与审批限制。'};
        const watchKinds={discussion:'群内发言',member:'指定成员',reply:'回复自己',batch:'独立作答结束',revision:'候选方案',file:'文件共享',outcome:'成果提交',review:'复查结论',user:'人类新消息'};
        const choices=(labels,value,set)=>row(...Object.entries(labels).map(([k,v])=>btn(v,()=>set(k),value===k?'sel':'bare',false,{key:k,'aria-pressed':value===k})));
        const workLabels={assigned:'待提交',submitted:'已提交 · 待复查',unconfirmed:'运行结束 · 未确认完成',pass:'成员认可',rework:'要求返工',blocked:'等待人类决定',cancelled:'已取消'};
        const describe=q=>q.isolated?'独立作答':q.goalRun?'目标推进':'自主协作';
        const states={running:'进行中',paused:'已暂停',stopping:'正在停止',stopped:'已停止',done:'已结束',failed:'出现异常',waiting:'等待中',cancelled:'已取消',triggered:'已触发'};
        const tabs={memory:'群记忆',goal:'群聊目标',members:'群聊信息',member:'成员详情',add:'添加成员',settings:'群设置',files:'群文件',search:'查找聊天记录',run:'协作详情',versions:'方案记录',tasks:'任务与成果'};
        const goalStates={active:'共享中',paused:'已暂停',ready:'待确认完成',blocked:'等待决定',completed:'已完成',ended:'已结束'};
        const strategies=[['context','仅作长期共享背景'],['discussion','随讨论推进'],['auto','有界自动推进']];
        const goalLabel=r=>r.goal?.status==='active'&&r.run?.goalRun&&active(r)?(r.run.status==='paused'?'已暂停':'推进中'):goalStates[r.goal?.status];
        const timeFmt=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const time=at=>timeFmt.format(new Date(at));
        const CopyAction=memo(function CopyAction({text,fail}){
          const [copied,setCopied]=state(false),attempt=ref(0),timer=ref(null);
          effect(()=>()=>{attempt.current++;clearTimeout(timer.current)},[]);
          async function copy(){
            const id=++attempt.current;
            clearTimeout(timer.current);setCopied(false);
            try{await navigator.clipboard.writeText(text)}catch{
              if(id===attempt.current)fail('未能复制，请选中文本后手动复制。');return;
            }
            if(id!==attempt.current)return;
            setCopied(true);timer.current=setTimeout(()=>setCopied(false),1800);
          }
          return h('span',{className:'rrCopy'},btn('复制',copy,'bare'),copied&&h('span',{role:'status'},'已成功复制'));
        });
        function Manage(props){
          const {room:r,ws,fail,navigate}=props,[tab,open]=state('members'),[who,choose]=state('');
          const by=id=>r.members.find(m=>m.id===id),members=r.members.filter(m=>!m.removed);
          const jump=action=>enter(r,action).catch(fail);
          const side={...props,tab,open,view:(t,m)=>{choose(m?.id);open(t)},person:by(who),members,by,name:id=>by(id)?.name||'已退出',live:active(r),
            talk:(channel,id)=>jump({channel,id}),find:seq=>jump({seq}),pub:true,list:r.messages.filter(x=>x.channel==='public'),files:[],attach:ids=>jump({files:ids}),
            pending:(r.invites||[]).filter(i=>i.status==='pending'),ctl:(command,data)=>props.act('control',{command,runId:r.run?.id,controlEpoch:r.run?.controlEpoch||0,...data})};
          return h(Fragment,null,div('bar',ib('back','返回',()=>tab==='members'?navigate(ws.id):open('members')),title(tab==='members'?`${r.name} (${members.length})`:tabs[tab]),grow(),!r.archived&&mount.getSnapshot()!==r.anchorId&&btn('打开群聊',()=>jump(),'solid')),
            div('scroll',h(Side,{key:tab+who,...side})));
        }
        function FailureCard({message:m,room:r,who,models=[],run,act,busy,confirm,fail}){
          const f=m.failure;
          const [panel,setPanel]=state('');
          const currentKey=f.provider&&f.model?`${f.provider}/${f.model}`:(who?.provider&&who?.model?`${who.provider}/${who.model}`:'');
          const defaultPick=()=>{
            if(['quota','auth','rate_limit'].includes(f.kind)){
              const alt=models.find(x=>keyOf(x)!==currentKey);
              if(alt)return alt;
            }
            return models.find(x=>keyOf(x)===currentKey)||models.find(x=>x.default)||models[0]||null;
          };
          const [picked,setPicked]=state(()=>defaultPick());
          const [effort,setEffort]=state(()=>defaultPick()?.effort||'');
          const activeFailure=Boolean(run&&run.id===m.runId&&run.status==='paused'&&!r.archived&&who&&!who.removed&&run.failures?.some(x=>x.memberId===f.memberId&&x.seq===m.seq));
          const pendingInbox=Object.entries(r.inboxes||{}).some(([id,list])=>id!==f.memberId&&list?.length>0);
          const hasOthers=Boolean(run&&(pendingInbox||(r.live||[]).some(x=>x.id!==f.memberId)||run.failures?.some(x=>x.memberId!==f.memberId)||(r.waits||[]).some(w=>w.status==='waiting'&&w.memberId!==f.memberId)));
          const modelText=[f.model||who?.model,f.provider||who?.provider,f.effort||who?.effort].filter(Boolean).join(' · ');
          const progressParts=[];
          if(f.steps>0)progressParts.push(`停止前已执行 ${f.steps} 步`);
          if(f.lastActivity)progressParts.push(`最后操作：${f.lastActivity}`);
          if(f.retryInfo)progressParts.push(f.retryInfo);
          const preferSwitch=['quota','rate_limit','auth','context'].includes(f.kind);
          const preferReset=f.kind==='corrupt';
          const openPanel=next=>{
            if(panel===next){setPanel('');return}
            const p=defaultPick();
            setPicked(p);setEffort(p?.effort||'');setPanel(next);
          };
          const selected=models.find(x=>picked&&keyOf(x)===keyOf(picked))||defaultPick();
          const runRecover=async(mode,extra={})=>{
            const ok=await act('recoverMember',{runId:run.id,memberId:who.id,mode,...extra});
            if(ok)setPanel('');
          };
          const handleReset=async()=>{
            if(!await confirm(`重置 ${who.name} 的会话并继续讨论？`,'仅重置该成员的底层原生会话，群聊记录、其他成员与已交付文件完全不受影响，旧会话保留在历史会话中。'))return;
            await runRecover('reset',selected&&panel==='reset'?{provider:selected.provider,model:selected.model,effort:effort||''}:{});
          };
          return div('rrFailureCard'+(activeFailure?' active':''),
            row(h('span',{className:'badge rrFailureBadge'},f.title||'成员发言异常'),
              modelText&&sub(modelText),
              f.resolved&&h('span',{className:'badge rrFailureResolved'},f.resolved.label)),
            h('div',{className:'rrFailureSummary'},f.summary||m.text),
            progressParts.length>0&&div('rrFailureMeta',progressParts.join(' · ')),
            f.partial&&div('rrFailureQuote',sub('停止前已输出片段：'),h('div',null,f.partial)),
            f.raw&&h('details',{className:'rrFailureRaw'},h('summary',null,'查看技术报错详情'+(f.code?`（${f.code}）`:'')),h('pre',null,f.raw)),
            activeFailure&&div('stack',
              div('row rrFailureActions',
                preferReset&&btn('重置会话并重试',()=>openPanel('reset'),'solid',busy),
                !preferReset&&models.length>0&&btn('切换模型并重试',()=>openPanel('switch'),preferSwitch?'solid':'',busy),
                !preferReset&&btn('重试',()=>runRecover('retry'),preferSwitch?'':'solid',busy),
                f.kind==='context'&&btn('重置会话并重试',()=>openPanel('reset'),'bare danger',busy),
                btn(hasOthers?'跳过并继续其余成员':'跳过并结束本轮',()=>runRecover('skip'),'bare',busy),
                btn('打开私聊',()=>privateChat(r,who,fail),'bare',busy)),
              (panel==='switch'||panel==='reset')&&div('rrFailureSwitch stack',
                sub(panel==='reset'?'将为该成员创建全新底层会话（保留群记录与交付文件），可沿用原模型或改用其他模型：':'选择新模型后将自动切换该成员模型，并立即继续刚才的发言：'),
                models.length>0&&field('选择模型',select(selected?keyOf(selected):'',models.map(x=>[keyOf(x),`${x.model} · ${x.provider}${keyOf(x)===currentKey?'（当前）':''}`]),k=>{const x=models.find(v=>keyOf(v)===k);if(x){setPicked(x);setEffort(x.efforts?.includes(effort)?effort:'')}},'切换模型')),
                selected?.efforts?.length>0&&field('推理强度',select(effort,[['','自动'],...selected.efforts.map(x=>[x,x])],setEffort,'推理强度')),
                row(panel==='reset'
                  ?btn('确认重置并重试',handleReset,'solid',busy)
                  :btn('确认切换并重试',()=>selected&&runRecover('switchModel',{provider:selected.provider,model:selected.model,effort:effort||''}),'solid',busy||!selected),
                  btn('取消',()=>setPanel(''),'bare',busy)))),
            !activeFailure&&who&&!who.removed&&div('row rrFailureActions',btn('打开私聊查看',()=>privateChat(r,who,fail),'bare',busy)));
        }
        const lookupLabels={history:'查询历史',history_search:'搜索历史',history_around:'查看前后文',history_read:'读取原文页',history_unread:'查看未读',history_updates:'查看新消息',memory:'共同记忆',work:'工作交接',revisions:'方案版本',files:'查找文件',file:'读取文件页',image_read:'查看图片',document_read:'读取文档',file_versions:'文件版本',file_compare:'版本对比',recall:'关联历史',knowledge:'长期记忆',briefing:'变化简报',evidence:'公开证据'};
        const MessageRow=memo(function MessageRow({message:m,roomMeta,failureRoom,workspaceId,who,fileById,pinned,flashed,pub,locked,busy,models,run,act,confirm,fail,actions}){
          const isFailure=m.status==='error'&&Boolean(m.failure);
          const mine=m.author==='user',system=m.author==='system'&&!isFailure;
          const displayName=mine?'你':(who?.name||m.failure?.memberName||m.name);
          const attached=useMemo(()=>(m.fileIds||[]).map(fid=>fileById.get(fid)),[m.fileIds,fileById]);
          const refs=useMemo(()=>attached.filter(f=>f?.kind==='reference'),[attached]);
          const autoShare=refs.length>0&&refs.length===attached.length&&refs.every(f=>f.seq===m.seq)&&m.text==='共享文件：'+refs.map(f=>f.name).join('、');
          return h('article',{'data-seq':m.seq,className:'msg'+(mine?' mine':'')+(flashed?' flash':'')},
            who?(who.removed?avatar(displayName):face(roomMeta,who,fail,actions.view)):(isFailure?avatar(displayName):null),
            div('grow',row(pub&&who&&!who.removed?btn(displayName,()=>actions.mention(who),'bare accent',busy,{title:'@'+who.name}):h('strong',null,displayName),who?.removed&&sub('已退出'),sub(time(m.at)+' · #'+m.seq),pinned&&icon('pin',13)),
              m.replyTo&&btn('回复 #'+m.replyTo,()=>actions.find(m.replyTo),'bare accent'),
              isFailure
                ?h(FailureCard,{message:m,room:failureRoom,who,models,run,act,busy:busy||roomMeta.archived,confirm,fail})
                :!autoShare&&(system?sub(m.text):pub&&who&&m.turn!=null?replyBody(m.text,{workspaceId,roomId:roomMeta.id,seq:m.seq,share:roomMeta.archived?null:actions.shareImage}):markdown(m.text)),
              m.mention&&sub(`定向给 @${m.mention}`),
              mine&&m.intent==='opinion'&&sub('仅记录'),
              mine&&m.intent==='collect'&&sub('暂存资料'),
              refs.length>0&&div('rrResults rrReferences',div('rrDocuments',...refs.map(file=>h(ReferenceCard,{key:file.id,room:roomMeta,file})))),
              ...attached.map((file,i)=>{
                if(file?.kind==='reference')return null;
                const k=m.fileIds[i],filename=file?.name;
                return /\.(png|jpe?g|gif|webp)$/i.test(filename||'')?h(ChatImage,{key:k,id:k,workspaceId,roomId:roomMeta.id,alt:filename}):btn('附件 · '+(filename||'不可用'),actions.upload,'bare accent',false,{key:k});
              }),
              m.lookups?.length>0&&h('details',null,h('summary',null,`查阅群资料 · ${m.lookups.length} 次`),m.lookups.map(({kind,seqs},i)=>h('div',{className:'sub',key:i},lookupLabels[kind]||kind,' · ',seqs.length?seqs.map(n=>'#'+n).join('、'):'没有匹配记录'))),
              m.tools?.length>0&&h('details',null,h('summary',null,`执行记录 · ${m.tools.length} 条`),sub('工具返回不代表验证通过。'),m.tools.map((s,i)=>h('div',{className:'sub',key:i},String(s))),who&&!who.removed&&isDmId(m.output?.sessionId||m.originSession||who.sessionId)&&btn('查看原生工具与文件',()=>openMemberTools(m.output?.sessionId||m.originSession||who.sessionId),'bare accent')),
              m.sourceSeq&&btn('关联执行 #'+m.sourceSeq,()=>actions.find(m.sourceSeq),'bare accent'),
              pub&&m.output&&h(TurnFiles,{key:m.output.inputId,message:m,workspaceId,roomId:roomMeta.id,anchorId:roomMeta.anchorId}),
              div('row mini',h(CopyAction,{text:isFailure?(m.failure.raw||m.text):m.text,fail}),pub?h(Fragment,null,
                !isFailure&&btn('引用',()=>actions.quote(m.seq),'bare',locked||roomMeta.archived),
                !isFailure&&btn(pinned?'取消固定':'固定',()=>actions.pin(m.seq),'bare',busy||roomMeta.archived),
                !system&&!isFailure&&btn('加入群记忆',()=>actions.remember(m.seq),'bare',busy||roomMeta.archived),
                !system&&!isFailure&&btn('交给成员',()=>actions.delegate(m.seq),'bare',locked||roomMeta.archived||busy),
                who&&!who.removed&&btn('@'+who.name,()=>actions.mention(who),'bare',locked||roomMeta.archived)):
                !isFailure&&btn('分享至群聊',()=>actions.sharePublic(m),'bare',busy||roomMeta.archived))));
        });
        const MessageList=memo(function MessageList({list,limit,hasStreams,onLoadMore,pub,roomMeta,fullRoom,workspaceId,memberById,fileById,pinSet,flash,locked,busy,models,run,act,confirm,fail,actions,emptyView}){
          const visibleList=useMemo(()=>list.slice(-limit),[list,limit]);
          return h(Fragment,null,
            list.length>limit&&btn('加载更早记录',onLoadMore),
            !list.length&&!hasStreams&&emptyView,
            ...visibleList.map(m=>{
              const isFailure=m.status==='error'&&Boolean(m.failure);
              const who=memberById.get(isFailure?m.failure.memberId:m.author);
              return h(MessageRow,{
                key:m.seq,message:m,roomMeta,
                failureRoom:isFailure?fullRoom:null,
                workspaceId,who,fileById,
                pinned:pinSet.has(m.seq),
                flashed:flash===m.seq,
                pub,locked,busy,
                models:isFailure?models:null,
                run:isFailure?run:null,
                act,confirm,fail,actions,
              });
            }));
        });
        const LiveStreams=memo(function LiveStreams({streams,roomMeta,memberById,fail,onView}){
          if(!streams.length)return null;
          return h(Fragment,null,...streams.map(x=>{
            const who=memberById.get(x.id);
            return h('article',{key:'live'+x.id,className:'msg'},
              who&&face(roomMeta,who,fail,onView),
              div('grow',row(title(who?.name||'历史成员'),sub(x.activity?'正在调用 '+x.activity:'思考中…'),x.activity&&isDmId(who?.sessionId)&&btn('查看原生工具',()=>openMemberTools(who.sessionId),'bare accent')),markdown(x.text,true)));
          }));
        });
        const ChatComposer=memo(function ChatComposer({ws,room:r,channel,id,pub,keyId,members,memberById,fileById,live,run,busy,locked,cannot,isolated,opinionOnly,collecting,collectChecked,awaitingHumanIsolated,isolatedRunning,reply,quote,files,attach,act,confirm,fail,setSendMode,talk,onSent,composerApi}){
          const picker=ref(null),box=ref(null),sending=ref(false);
          const [staging,setStaging]=state(false),[sendError,setSendError]=state('');
          const [text,edit]=state(()=>drafts.get(keyId)||'');
          const [tool,setPolicy]=state(null),[picking,expand]=state(false),[queued,queue]=state([]);
          const policy=tool??r.settings.defaultPolicy??'project';
          const resetOptions=useCallback(()=>{setPolicy(null);expand(false)},[]);
          effect(()=>{
            edit(drafts.get(keyId)||'');
            setSendError('');setPolicy(null);expand(false);queue([]);
            box.current?.focus();
          },[keyId]);
          const head=text.trimStart(),names=['all',...members.map(m=>m.handle)].sort((a,b)=>b.length-a.length);
          const picked=[];
          let rest=head.replace(/^(?:请|麻烦|请让|让|这次只让|麻烦你)\s*(?=[@＠])/u,'');
          while(/^[@＠]/u.test(rest)){
            const n=names.find(n=>rest.slice(1).toLowerCase().startsWith(n.toLowerCase())&&!/[a-z0-9_-]/i.test(rest[n.length+1]||''));
            if(!n)break;
            picked.push(n.toLowerCase());rest=rest.slice(n.length+1);
            if(/^\s*、\s*[^@＠\s]/u.test(rest))rest='@'+rest.replace(/^\s*、\s*/u,'');
            else rest=rest.replace(/^[\s,，:：、]+/u,'').replace(/^[和与及跟]\s*(?=[@＠])/u,'');
          }
          const parsed=picked.length?head.slice(0,head.length-rest.length):'';
          const bodyPicked=[];
          const cleanedBody=rest.replace(/```[\s\S]*?```/g,'\n').replace(/~~~[\s\S]*?~~~/g,'\n').replace(/`[^`\n]*`/g,' ');
          for(const rawLine of cleanedBody.split(/\r?\n/)){
            if(rawLine.trimStart().startsWith('>'))continue;
            for(let i=0;i<rawLine.length;i++){
              const ch=rawLine[i];
              if(ch!=='@'&&ch!=='＠')continue;
              if(i>0&&(rawLine[i-1]==='\\'||/[a-zA-Z0-9._-]/.test(rawLine[i-1])))continue;
              const subRest=rawLine.slice(i+1);
              const hit=names.find(n=>subRest.toLowerCase().startsWith(n.toLowerCase())&&!/[a-z0-9_-]/i.test(subRest[n.length]||''));
              if(!hit)continue;
              bodyPicked.push(hit.toLowerCase());
              i+=hit.length;
            }
          }
          const leadingHandles=[...new Set(picked)];
          const handles=[...new Set([...picked,...bodyPicked])];
          const change=v=>{setSendError('');edit(v);if(v)drafts.set(keyId,v);else drafts.delete(keyId)};
          const inAll=m=>!m.muted;
          function pickHandle(handle){
            const keyH=handle.toLowerCase();
            if(keyH&&keyH!=='all'&&!leadingHandles.includes(keyH)&&bodyPicked.includes(keyH)){box.current?.focus();return}
            const selected=[...new Set(leadingHandles.flatMap(n=>n==='all'?members.filter(inAll).map(m=>m.handle.toLowerCase()):[n]))];
            const next=!keyH?[]:keyH==='all'?(leadingHandles.includes('all')?[]:['all']):toggle(selected,keyH);
            const rawTail=text.trimStart().slice(parsed?.length||0);
            const tail=/^[@＠]\s*$/u.test(rawTail)?'':rawTail;
            change(next.map(n=>'@'+(members.find(m=>m.handle.toLowerCase()===n)?.handle||n)+' ').join('')+tail);
            box.current?.focus();
          }
          function mention(m){if(!handles.includes(m.handle.toLowerCase()))pickHandle(m.handle);else box.current?.focus()}
          const hasInput=!!(text.trim()||files.length||queued.length);
          const isPrivateCmd=pub&&!r.archived&&text.trimStart().startsWith('/private');
          const rank=k=>['chat','inspect','project'].indexOf(k);
          const ceiling=r.toolCeiling??'project';
          const restriction=k=>rank(k)>rank(ceiling)?'群限制':'';
          const textMode=pub&&!live&&!opinionOnly?previewFileMode(text,r):'project';
          const baseCap=live&&r.live?.length?run.access:policy;
          const effective=Object.keys(levels).reverse().find(k=>rank(k)<=rank(baseCap)&&rank(k)<=rank(ceiling)&&rank(k)<=rank(textMode))||'chat';
          const textDowngraded=pub&&!live&&!opinionOnly&&hasInput&&rank(textMode)<Math.min(rank(policy),rank(ceiling));
          function stage(items,entries){
            if(!pub||cannot||opinionOnly)return;
            let added;
            try{added=draftFiles(items,entries)}catch(err){setSendError(err.message);return}
            setSendError('');
            queue(old=>[...old,...added]);box.current?.focus();
          }
          composerApi.current={
            keyId,
            mention,pickHandle,stage,setPolicy,expand,
            focus:()=>box.current?.focus(),
            closePicker:()=>{if(picking){expand(false);return true}return false},
            appendQuote:(qText,asQuoteBlock=false)=>{
              const k=[ws.id,r.id,'public',''].join(':');
              const formatted=asQuoteBlock?qText.split('\n').map(s=>'> '+s).join('\n')+'\n':qText;
              const v=[drafts.get(k),formatted].filter(Boolean).join('\n');
              drafts.set(k,v);
              if(keyId===k)edit(v);
              box.current?.focus();
            },
          };
          async function prepareAttachments(){
            if(!queued.length)return [];
            if(!pub)throw Error('私聊不能自动携带群资料');
            const uploads=queued.filter(f=>!f.hostPath),copies=uploads.filter(documentCopy);
            const limits=r.imageLimits,images=uploads.filter(isImageFile);
            if(images.length>limits?.maxImagesPerMessage)throw Error(`已选择 ${images.length} 张图片，DSH 每条消息最多 ${limits.maxImagesPerMessage} 张，请分批发送。`);
            const large=images.find(f=>f.size>limits?.maxImageBytes);
            if(large)throw Error(`图片「${large.name}」为 ${large.size} 字节，超过 DSH 单图上限 ${limits.maxImageBytes} 字节，请压缩后发送。`);
            const bytes=images.reduce((n,f)=>n+f.size,0);
            if(bytes>limits?.maxMessageImageBytes)throw Error(`图片合计 ${bytes} 字节，超过 DSH 每条消息上限 ${limits.maxMessageImageBytes} 字节，请分批发送。`);
            if(copies.length&&!await confirm('发送文档副本到群聊？',copies.map(f=>f.name).join('\n')+'\n将加密保存完整文件（包括隐藏表格）。只分享位置请改用群文件中的相对路径。'))return null;
            return Promise.all(uploads.map(f=>readImageFile(f,documentCopy(f)?'document':'image')));
          }
          async function startCollected(){
            if(busy||sending.current||live||r.archived)return;
            const prior=text;
            sending.current=true;setStaging('正在启动讨论…');setSendError('');
            let value;
            try{
              const attachments=await prepareAttachments();if(!attachments)return;
              value=await act('start',{text:withDraftPaths(text,queued),fileIds:files,attachments,targets:handles.length?handles:undefined,isolated,toolPolicy:policy});
            }catch(err){setSendError(err.message)}finally{sending.current=false;setStaging(false);requestAnimationFrame(()=>box.current?.focus())}
            if(!value)return;
            resetOptions();queue([]);
            if(drafts.get(keyId)===prior)change('');
            onSent();
          }
          async function send(){
            if(busy||sending.current||(!text.trim()&&!files.length&&!queued.length)||r.archived||locked)return;
            const prior=text;
            if(isPrivateCmd){
              const handle=text.trimStart().slice(8).trim().replace(/^[@＠]/,'').split(/\s+/)[0];
              const m=handle?members.find(x=>x.handle.toLowerCase()===handle.toLowerCase()):null;
              if(!m)return fail('消息尚未公开。请点击目标成员头像进入私聊。');
              if(await confirm(`转到 ${m.name} 私聊？`,'不会公开或自动转发，群内文字草稿将清空。请在私聊中单独输入内容。')){
                if(drafts.get(keyId)===prior)change('');
                await privateChat(r,m,fail);
              }
              return;
            }
            if(pub&&opinionOnly){
              if(files.length||queued.length||reply)return fail('仅记录只支持纯文字，请先移除引用或附件');
              const sent=await act('opinion',{text});
              if(sent){resetOptions();if(drafts.get(keyId)===prior)change('');onSent(true)}
              return;
            }
            if(collecting&&reply)return fail('暂存不包含引用，请先开始讨论或取消暂存再交接。');
            sending.current=true;setStaging('准备发送…');setSendError('');
            let value;
            try{
              const attachments=await prepareAttachments();if(!attachments)return;
              setStaging(collecting?'正在保存资料…':'正在发送…');
              if(collecting){
                value=await act('collect',{text:withDraftPaths(text,queued),fileIds:files,attachments});
              }else{
                value=await act('send',{text:withDraftPaths(text,queued),channel,targets:pub?undefined:[id],replyTo:reply||undefined,fileIds:files,attachments,...(pub?{isolated,toolPolicy:policy}:{})});
              }
            }catch(err){setSendError(err.message)}finally{sending.current=false;setStaging(false);requestAnimationFrame(()=>box.current?.focus())}
            if(!value)return;
            if(!collecting)resetOptions();
            queue([]);
            if(drafts.get(keyId)===prior)change('');
            onSent();
          }
          const dropdown=e=>{
            if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();send()}
          };
          const suggestions=pub&&text.match(/(?:^|[^a-zA-Z0-9._-])[@＠]([^\s@＠]*)$/u);
          const showSuggestions=suggestions&&!members.some(m=>m.handle.toLowerCase()===suggestions[1].toLowerCase())&&!/^all$/i.test(suggestions[1]);
          const query=(suggestions?.[1]??'').toLowerCase();
          const activeParticipants=members.filter(m=>!m.muted&&m.participate!==false);
          const mutedMentions=handles.filter(x=>x!=='all').map(x=>members.find(m=>m.handle.toLowerCase()===x)).filter(m=>m?.muted);
          const downgradeNote=textDowngraded?` 已因消息内容自动收紧为「${levels[effective]}」。`:'';
          const isolatedCutText=r.isolation?.active?`（历史停留在 #${r.isolation.cut}，取消后恢复读取期间历史）`:'（独立作答，互不可见）';
          const routeHint=isPrivateCmd?'请点击成员头像进入私聊'
            :opinionOnly?'仅记录到群聊，不通知任何成员（手动取消后恢复正常发送）。'
            :collecting?'暂存文字或文件资料，暂不召集成员；完成后点「开始讨论」（手动取消后退出暂存模式）。'
            :awaitingHumanIsolated?'独立作答持续隔离中：可直接发送新消息，成员历史仍停留在开启前。'
            :isolatedRunning?'当前独立作答尚未结束，请等待完成或先停止。'
            :mutedMentions.length?`点名包含已静音成员（${mutedMentions.map(m=>'@'+m.name).join('、')}），请先取消静音或调整点名。`
            :handles.includes('all')?`送达全部未静音成员（${members.filter(inAll).length} 位），各自决定是否发言${isolated?isolatedCutText:''}。${downgradeNote}`
            :handles.length?`送达 ${handles.map(x=>'@'+(members.find(m=>m.handle.toLowerCase()===x)?.name||x)).join('、')}${isolated?isolatedCutText:''}。${downgradeNote}`
            :`未写 @：送达全部参与成员（${activeParticipants.length} 位），各自判断是否发言${isolated?isolatedCutText:''}。${downgradeNote}`;
          const policyPanel=picking==='policy'&&pub&&!locked&&!opinionOnly&&div('rrChoices',
            row(title(live&&r.live?.length?'当前讨论的工具权限':'本条工具权限上限'),grow(),ib('close','关闭权限',()=>expand(false))),
            live&&r.live?.length?sub('当前范围：'+(levels[effective]||'受限')+'。成员发言中不可扩大权限。'):row(...Object.entries(levels).map(([k,label])=>{
              const reason=restriction(k);
              return btn(reason?label+' · '+reason:label,()=>{setPolicy(k);expand(false)},effective===k?'sel':'bare',!!reason,{key:k,'aria-pressed':effective===k});
            })),sub(policyTips[effective]||'工具受限'),textDowngraded&&sub('当前输入内容触发只读/仅聊天保护，发送时将按「'+levels[effective]+'」执行。'),!(live&&r.live?.length)&&sub('只限制本次交流，不改变群默认权限或成员个人上限。'));
          function sendChoice(label,hint,selected,update,disabled=false){
            return h('label',{title:hint},h('input',{type:'checkbox',checked:!!selected,disabled:busy||!!staging||r.archived||disabled,'aria-description':hint,onChange:e=>{expand(false);update(e.target.checked)}}),label);
          }
          const sendChoices=pub&&!r.archived&&h('div',{className:'rrSendChoices',role:'group','aria-label':'发送模式选项'},
            sendChoice(r.isolation?.active?`独立作答（#${r.isolation.cut} 前）`:'独立作答',r.isolation?.active?`历史已冻结在 #${r.isolation.cut} 之前；期间不读新历史，手动取消后恢复读取`:'开启后成员历史停留在开启之前，不读开启期间历史，直到手动取消',isolated,v=>setSendMode(v?'isolated':'')),
            sendChoice('仅记录',r.collecting?'请先开始讨论或取消暂存':'写入群聊，不通知任何成员；保持勾选直到手动取消',opinionOnly,v=>setSendMode(v?'opinion':''),!!r.collecting),
            sendChoice('暂存多段资料',live?'讨论进行中；保持勾选，讨论结束后继续暂存资料':'先保存多段资料，点「开始讨论」统一发出；保持勾选直到手动取消',collectChecked,v=>setSendMode(v?'collect':'')));
          return h(Fragment,null,
            pub&&r.collecting&&div('row rrRecap',
              h('span',{className:'grow'},`已暂存 ${r.collecting.seqs?.length||0} 段资料（未召集成员）`),
              btn('开始讨论',startCollected,'solid',busy||live),
              btn('取消暂存',()=>act('cancelCollect'),'bare danger',busy)),
            r.archived?btn('解除归档',()=>act('settings',{patch:{archived:false}}),'',busy):div('compose',
              reply&&row(sub('引用 #'+reply),ib('close','取消引用',()=>quote(null)),pub&&!collecting&&!opinionOnly&&leadingHandles.length>0&&!rest.trim()&&!files.length&&!queued.length&&sub('发送后请所选成员阅读并回应这条引用，可补充具体要求。')),
              pub&&div('chips',...files.map(k=>btn((fileById.get(k)?.name||'附件')+' ×',()=>attach(toggle(files,k)),'sel',busy,{key:k}))),
              !picking&&showSuggestions&&div('row suggest',...['all',...members.map(m=>m.handle)].filter(s=>s.toLowerCase().includes(query)).map(s=>btn('@'+s,()=>{change(text.slice(0,-suggestions[1].length-1)+'@'+s+' ');box.current.focus()},'bare accent',false,{key:s})),
                ...r.files.filter(f=>f.name.toLowerCase().includes(query)).slice(-8).map(f=>btn('文件 · '+f.name,()=>{attach([...new Set([...files,f.id])]);change(text.slice(0,-suggestions[1].length-1));box.current.focus()},'bare',false,{key:f.id}))),
              queued.length>0&&div('staged',...queued.map((f,i)=>h(Attachment,{key:i+f.name,file:f,remove:()=>{if(!sending.current){setSendError('');queue(queued.filter((_,j)=>i!==j))}}})),queued.some(f=>!f.hostPath&&isImageFile(f))&&sub('图片随群聊加密保存'+(r.imageLimits?.maxImagesPerMessage!=null?` · DSH 每条最多 ${r.imageLimits.maxImagesPerMessage} 张`:''))),
              area(text,change,collecting?'输入要暂存的资料段…':live?'随时补充消息，或 @ 指定成员…':pub?'输入消息（不写 @ 由全员接收并自主判断）…':'输入单聊消息…',{ref:box,rows:2,className:'draft',disabled:!pub&&cannot,onKeyDown:dropdown,maxLength:64000,'aria-label':'消息',onPaste:e=>{if(pub&&!cannot&&!opinionOnly&&e.clipboardData.files.length){e.preventDefault();stage(e.clipboardData.files,e.clipboardData.items)}}}),
              pub&&picking==='members'&&div('sendOptions',btn('全体参与成员',()=>pickHandle(''),!handles.length?'sel':'',cannot),btn('@all',()=>pickHandle('all'),handles.includes('all')?'sel':'',cannot),
                ...members.map(m=>{const on=handles.includes(m.handle.toLowerCase())||handles.includes('all')&&inAll(m);return btn('@'+m.name+(m.muted?' · 静音':m.participate===false?' · 仅@':''),()=>pickHandle(m.handle),on?'sel':'',cannot||(!on&&m.muted),{key:m.id,'aria-pressed':on})}),
                reply&&btn('请复查',()=>{const body=text.trimStart().slice(parsed?.length||0);change((parsed?.trim()||'')+(parsed?' ':'')+'请对照原始要求复查引用的内容，列出问题、依据和未验证项。'+(body?'\n'+body:''));setPolicy(policy==='chat'?'chat':'inspect');expand(false);box.current?.focus()},'bare accent',cannot||!handles.length,{title:'选择成员后生成复查草稿，不自动发送'}),grow(),btn('完成',()=>expand(false),'accent')),
              staging&&sub(staging),!staging&&sendError&&sub(sendError),
              policyPanel,
              pub&&hasInput&&!staging&&!sendError&&!policyPanel&&h('div',{className:'routeHint',role:'status'},routeHint),
              sendChoices,
              div('toolbar',pub&&!opinionOnly&&h(Fragment,null,h('input',{ref:picker,type:'file',multiple:true,hidden:true,style:{display:'none'},onChange:e=>{stage(e.target.files);e.target.value=''}}),ib('plus','添加附件',()=>picker.current?.click(),'bare',cannot)),
                pub&&!locked&&!opinionOnly&&btn('@',()=>expand(picking==='members'?false:'members'),'bare',cannot,{'aria-label':'指定成员','aria-expanded':picking==='members'}),
                pub&&!locked&&!opinionOnly&&btn((levels[effective]||'受限')+(textDowngraded?' · 已收紧':'')+' ▾',()=>expand(picking==='policy'?false:'policy'),'bare modeChip'+(effective==='project'&&!textDowngraded?' sel':''),busy||!!staging,{title:effective==='project'&&!textDowngraded?'当前为「允许执行」（可读写工作区与调用原生工具），点击可切为只读检查或仅聊天':undefined,'aria-expanded':picking==='policy','aria-label':'工具权限：'+(levels[effective]||'受限')+(textDowngraded?'（已因消息内容收紧）':effective==='project'?'（可随时切为只读检查或仅聊天）':'')}),
                !pub&&btn('返回群聊',()=>talk('public'),'bare',busy),grow(),ib('send',opinionOnly?'仅记录':collecting?'保存资料':live?'发送补充':'发送',send,'solid',cannot||!hasInput))));
        });
        function Chat(props){
          const {ws,room:r,busy,act,fail,confirm,notify,source,clearSource,toggleRail}=props;
          const [tab,open]=state(''),[person,choose]=state(''),[ch,scope]=state({channel:'public'});
          const [reply,quote]=state(null),[files,attach]=state([]),[limit,show]=state(75),[flash,mark]=state(null),[jump,locate]=state(null);
          const scroll=ref(null),bottom=ref(true),composerApi=ref(null),[fresh,more]=state(false);
          const {channel,id}=ch, pub=channel==='public',key=[ws.id,r.id,channel,id].join(':');
          const memberById=useMemo(()=>{const map=new Map();for(const m of r.members)map.set(m.id,m);return map},[r.members]);
          const members=useMemo(()=>r.members.filter(m=>!m.removed),[r.members]);
          const fileById=useMemo(()=>{const map=new Map();for(const f of r.files)map.set(f.id,f);return map},[r.files]);
          const pinSet=useMemo(()=>new Set(r.pins||[]),[r.pins]);
          const by=useCallback(k=>memberById.get(k),[memberById]);
          const name=useCallback(k=>memberById.get(k)?.name||'历史成员',[memberById]);
          const roomMeta=useMemo(()=>({id:r.id,workspaceId:r.workspaceId,anchorId:r.anchorId,archived:r.archived,name:r.name}),[r.id,r.workspaceId,r.anchorId,r.archived,r.name]);
          const run=r.run,live=active(r);
          const pending=useMemo(()=>(r.invites||[]).filter(i=>i.status==='pending'),[r.invites]);
          const activeJobs=useMemo(()=>(r.jobWatches||[]).filter(w=>w.status==='active'),[r.jobWatches]);
          const memberJobs=r.memberJobs||[];
          const runningMemberJobs=useMemo(()=>memberJobs.filter(j=>j.status==='running'||j.status==='stopping'),[memberJobs]);
          const list=useMemo(()=>r.messages.filter(m=>m.channel===channel&&(pub||m.target===id||m.author===id)),[r.messages,channel,pub,id]);
          const streams=useMemo(()=>(r.live||[]).filter(x=>x.channel===channel&&(pub||x.id===id)),[r.live,channel,pub,id]);
          const previews=streams.map(x=>x.text?.length||0).join(',');
          const sendMode=r.sendMode||(r.isolation?.active?'isolated':r.collecting?'collect':'');
          const isolated=sendMode==='isolated',opinionOnly=sendMode==='opinion',collectChecked=sendMode==='collect'||Boolean(r.collecting);
          const [memorySource,rememberFrom]=state(null);
          const [dismissed,dismiss]=state(null);
          const completed=pub&&!r.archived&&!activeJobs.length&&!runningMemberJobs.length&&run?.channel==='public'&&run.status==='done'&&dismissed!==run.id;
          const collecting=Boolean(pub&&!live&&collectChecked);
          const [goalSource,setGoalSource]=state(null);
          const goalDraft=tab==='goal'?goalSource:null;
          const setSendMode=useCallback(mode=>act('setSendMode',{mode}),[act]);
          const awaitingHumanIsolated=Boolean(live&&run?.isolated&&((run.status==='paused'&&run.awaitingHuman)||(run.persistentIsolation&&run.status==='waiting'))&&!(r.live?.length>0));
          const isolatedRunning=Boolean(live&&run?.isolated&&!awaitingHumanIsolated);
          const locked=Boolean(live&&!opinionOnly&&(!pub||run.legacyFiles||run.channel!=='public'||run.status==='stopping'||isolatedRunning));
          const cannot=busy||r.archived||(!pub&&by(id)?.removed)||!members.length||locked;
          const talk=useCallback((nextChannel,nextId)=>{
            if(busy)return;
            scope({channel:nextChannel,id:nextId});open('');quote(null);attach([]);show(75);bottom.current=true;more(false);
          },[busy]);
          const view=useCallback((t,m)=>{open(t);if(m)choose(m.id)},[]);
          const find=useCallback(seq=>{
            const i=list.findIndex(m=>m.seq===seq);if(i<0)return fail('当前会话中没有此消息');
            bottom.current=false;show(n=>Math.max(n,list.length-i+8));locate({seq});open('');
          },[list,fail]);
          effect(()=>{
            const anchor=r.anchorId;
            const receive=a=>{
              if(a.channel)talk(a.channel,a.id);
              if(a.files||a.quote||a.seq){
                if(!pub)talk('public');
                if(a.files)attach(a.files);
                if(a.quote)composerApi.current?.appendQuote(a.quote,false);
                if(a.seq){bottom.current=false;show(r.messages.length);locate({seq:a.seq})}
              }
            };
            events.set(anchor,receive);if(pendingActions.has(anchor)){receive(pendingActions.get(anchor));pendingActions.delete(anchor)}
            return ()=>events.delete(anchor);
          },[r.rev,key,talk,pub]);
          effect(()=>{if(!jump)return;const node=scroll.current?.querySelector(`[data-seq="${jump.seq}"]`);node?.scrollIntoView({block:'center'});mark(jump.seq);const t=setTimeout(()=>{mark(null);locate(null)},2200);return ()=>clearTimeout(t)},[jump]);
          React.useLayoutEffect(()=>{if(bottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight},[!!tab,limit]);
          effect(()=>{if(!scroll.current)return;if(bottom.current){scroll.current.scrollTop=scroll.current.scrollHeight;more(false)}else more(true)},[list.length,previews,key]);
          effect(()=>{if(pub)seen.set(r.id,list.at(-1)?.seq||0)},[r.id,pub,list.length]);
          const ctl=useCallback((command,data)=>act('control',{command,runId:run?.id,controlEpoch:run?.controlEpoch||0,...data}),[act,run?.id,run?.controlEpoch]);
          const upload=useCallback(()=>open('files'),[]);
          const onSent=useCallback((keepAttachments=false)=>{
            bottom.current=true;
            if(!keepAttachments){quote(null);attach([])}
            if(limit>100)show(75);
          },[limit]);
          const onLoadMore=useCallback(()=>{
            const n=scroll.current;if(!n)return;
            const old=n.scrollHeight;
            show(l=>l+100);
            requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop+=scroll.current.scrollHeight-old});
          },[]);
          const actionsRef=ref(null);
          actionsRef.current={
            mention:who=>composerApi.current?.mention(who),
            find,
            quote:seq=>{quote(seq);composerApi.current?.focus()},
            pin:seq=>act('pin',{seq}),
            remember:seq=>{rememberFrom(seq);open('memory')},
            delegate:async seq=>{
              if(r.collecting)return fail('请先开始讨论或取消已有暂存，再交给成员。');
              if((opinionOnly||collectChecked)&&!await setSendMode(''))return;
              if(composerApi.current?.keyId!==key)return;
              quote(seq);composerApi.current?.expand('members');composerApi.current?.focus();
            },
            sharePublic:async m=>{if(await confirm('公开这条单聊消息？',m.text))act('share',{seq:m.seq},'已发布至群聊')},
            shareImage:async(imgName,base64)=>{if(await confirm('公开保存这张图片？',imgName+' · 群成员可查询和对比该副本。'))await act('shareReference',{image:{name:imgName,base64}},'已保存至群文件')},
            upload,view,
          };
          const actions=useMemo(()=>({
            mention:who=>actionsRef.current.mention(who),
            find:seq=>actionsRef.current.find(seq),
            quote:seq=>actionsRef.current.quote(seq),
            pin:seq=>actionsRef.current.pin(seq),
            remember:seq=>actionsRef.current.remember(seq),
            delegate:seq=>actionsRef.current.delegate(seq),
            sharePublic:m=>actionsRef.current.sharePublic(m),
            shareImage:(n,b)=>actionsRef.current.shareImage(n,b),
            upload:()=>actionsRef.current.upload(),
            view:(t,m)=>actionsRef.current.view(t,m),
          }),[]);
          const sideProps={...props,open,view,by,name,members,person:by(person),talk,list,find,files,attach,pub,live,pending,ctl,goalDraft,memorySource,clearGoalDraft:()=>setGoalSource(null)};
          const pendingInboxIds=useMemo(()=>Object.entries(r.inboxes||{}).filter(([,v])=>v?.length>0).map(([k])=>k),[r.inboxes]);
          const defaultEffective=useMemo(()=>{
            const rank=k=>['chat','inspect','project'].indexOf(k);
            const cap=r.settings.defaultPolicy??'project',ceil=r.toolCeiling??'project';
            return Object.keys(levels).reverse().find(k=>rank(k)<=rank(cap)&&rank(k)<=rank(ceil))||'chat';
          },[r.settings.defaultPolicy,r.toolCeiling]);
          const emptyView=useMemo(()=>div('center',div('stack groupEmpty',h('h2',null,pub?r.name:`与 ${name(id)} 交流`),
            sub(pub?'直接发消息即可由全体参与成员自主判断回应；消息中写 @ 则只发给指定成员；点头像私聊。':'仅在你选择分享时将这条消息发布到群聊。'),
            pub&&div('hint row',div('grow',defaultEffective==='project'?h(Fragment,null,'当前工具权限为「',h('strong',{className:'accent'},'允许执行'),'」（可读写工作区并调用成员原生工具）；若仅讨论或粘贴外部材料，可先切换为只读检查。'):`当前工具权限：${levels[defaultEffective]||'受限'}`),defaultEffective==='project'&&btn('切为只读检查',()=>composerApi.current?.setPolicy('inspect'),'bare accent',busy),btn('切换权限',()=>composerApi.current?.expand('policy'),'bare',busy)),
            pub&&div('row emptyPeople',...members.map(m=>h('div',{className:'tile',key:m.id},face(roomMeta,m,fail,view),btn('@'+m.name,()=>composerApi.current?.pickHandle(m.handle),'caption',false,{title:'@ '+m.name}))),div('tile',btn('＋',()=>view('add'),'tileAdd',false,{'aria-label':'添加成员'}),sub('添加'))))),[pub,r.name,id,name,defaultEffective,busy,members,roomMeta,fail,view]);
          const jumpToBottom=useCallback(()=>{
            bottom.current=true;
            more(false);
            if(limit>100)show(75);
            else if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;
          },[limit]);
          const handleScroll=useCallback(e=>{
            const n=e.currentTarget;
            const gap=n.scrollHeight-n.clientHeight-n.scrollTop;
            bottom.current=gap<55;
            if(bottom.current){
              more(false);
              if(gap<12&&limit>120&&!jump)show(75);
            }
          },[limit,jump]);
          return h('div',{className:'rrSplit'+(tab?' hasPanel':''),onKeyDown:e=>{if(e.key==='Escape'&&!e.target.closest('dialog')){if(!composerApi.current?.closePicker())open('')}},
            onDragOver:e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()},
            onDrop:e=>{if(e.defaultPrevented||!e.dataTransfer.files.length)return;e.preventDefault();composerApi.current?.stage(e.dataTransfer.files,e.dataTransfer.items)}},
            h(ChatColumn,null,div('bar',!pub&&ib('back','回到群聊',()=>talk('public')),
              div('grow',h('h3',{className:'cut'},pub?`${r.name} (${members.length})`:`${name(id)} · ${channels[channel]}`),h('div',{className:'sub cut',title:ws.path},ws.title+' / '+(r.archived?'已归档':pub?['群内公开',r.settings.subject].filter(Boolean).join(' · '):r.name))),
              pub&&(memberJobs.length>0||activeJobs.length>0)&&btn(h(Fragment,null,h('span',{className:'rrJobDot '+(runningMemberJobs.length||activeJobs.length?'running':'completed')}),h('span',null,(runningMemberJobs.length||activeJobs.length)?`后台任务 ${runningMemberJobs.length+activeJobs.length}`:`后台任务 ${memberJobs.length}`)),()=>open('run'),'bare'+(runningMemberJobs.length||activeJobs.length?' accent':''),false,{title:'查看成员后台任务与自动监听详情'}),
              ib('search','查找聊天记录',()=>open('search')),pub&&ib('files','群文件',upload),ib('group','群成员与群聊信息',toggleRail)),
              pub&&r.settings.notice&&h('details',{className:'hint',style:{maxHeight:'19%',overflow:'auto'}},h('summary',{className:'cut'},'群公告 · '+r.settings.notice),r.settings.notice),
              pub&&r.migration?.needsReview&&div('note line accent',div('grow',`已自动升级至自主群聊（已备份原文件）：${r.migration.reason||'未完成状态已整理，请核对后继续。'}`),btn('知道了',()=>act('dismissMigration'),'bare accent',busy)),
              pub&&h(HistoryRail,{list,scroll,find,limit}),
              !pub&&div('hint',channel==='direct'?'沿用原会话，内容可能影响未来的公开回答。':'单独使用模型会话，不自动公开。临时会话不等于删除聊天记录。'),
              pub&&source?.quote&&div('row hint','已选中原生会话文本',btn('插入公开草稿',()=>{composerApi.current?.appendQuote(source.quote,true);clearSource()},'bare'),ib('close','放弃',clearSource)),
              h('div',{className:'scroll','data-conversation-scroll':'',ref:scroll,onScroll:handleScroll},
                div('flow',
                  h(MessageList,{list,limit,hasStreams:streams.length>0,onLoadMore,pub,roomMeta,fullRoom:r,workspaceId:ws.id,memberById,fileById,pinSet,flash,locked,busy,models:props.models,run,act,confirm,fail,actions,emptyView}),
                  h(LiveStreams,{streams,roomMeta,memberById,fail,onView:view}))),
              div('dock',div('flow',fresh&&btn('↓ 最新消息',jumpToBottom,'bare accent'),
                pub&&props.seat?.useSessionStatus&&h(MemberInteractions,{room:r,seat:props.seat}),
                pub&&pending.length>0&&btn(`有 ${pending.length} 项邀请等待确认`,()=>open('run'),'bare accent'),
                completed&&div('row rrRecap',
                  h('span',{role:'status'},'本轮交流已结束'),btn('查看详情',()=>open('run'),'bare'),grow(),
                  ib('close','关闭本轮结束提示',()=>dismiss(run.id))),
                pub&&!r.archived&&(runningMemberJobs.length>0||activeJobs.length>0)&&h(MemberJobsDock,{room:r,runningJobs:runningMemberJobs,activeWatches:activeJobs,act,busy,open,confirm,fail}),
                pub&&['blocked','ready','paused'].includes(r.goal?.status)&&btn(h(Fragment,null,icon('goal'),h('span',{className:'grow cut'},r.goal.objective),h('small',null,goalLabel(r)+' ›')),()=>open('goal'),'settingRow accent'),
                run&&(live||run.status==='failed')&&div('row rrProgress',btn(h(Fragment,null,icon('run'),h('span',{className:'cut'},[run.manualPause&&streams.length?'正在中断':states[run.status],run.isolated?'独立作答':'',...streams.map(x=>name(x.id)+' · '+(x.activity||'思考中')),pendingInboxIds.length?`待唤醒 ${pendingInboxIds.map(name).join('、')}`:'',run.autoUsed>0?`自动 ${run.autoUsed}/${run.autoLimit}`:'',run.reason].filter(Boolean).join(' · ')),'›'),()=>open('run'),'grow bare accent',false,{title:describe(run)+' · 查看协作详情'}),
                  live&&run.status==='paused'&&run.failures?.length>0&&btn('处理异常',()=>find(run.failures[0].seq),'bare accent',busy),
                  live&&run.status==='paused'&&run.limitPaused&&btn('提高上限 +20',()=>ctl('adjustAutoLimit',{autoLimit:Math.min(1000,(run.autoLimit||50)+20)}),'bare accent',busy),
                  live&&['running','paused','waiting'].includes(run.status)&&btn(run.status==='paused'?(streams.length?'正在中断…':run.failures?.length?'重试继续':run.limitPaused?'继续交流':'继续'):'暂停',()=>ctl(run.status==='paused'?'resume':'pause'),'bare',busy||Boolean(run.status==='paused'&&streams.length),{title:run.status==='paused'?'确认已有操作后继续未完成的讨论':'立即中断当前回答，保留待发言队列；不终止独立后台进程'}),
                  live&&btn('停止',()=>ctl('stop'),'bare danger',busy||run.status==='stopping',{title:'结束本次讨论并中断当前回答'})),
                h(ChatComposer,{ws,room:r,channel,id,pub,keyId:key,members,memberById,fileById,live,run,busy,locked,cannot,isolated,opinionOnly,collecting,collectChecked,awaitingHumanIsolated,isolatedRunning,reply,quote,files,attach,act,confirm,fail,setSendMode,talk,onSent,composerApi})))),
            tab&&h('aside',{className:'side stack','aria-label':tabs[tab]},div('row rrPanelTitle',tab!=='members'&&ib('back','群聊信息',()=>open('members')),title(tabs[tab]),grow(),ib('close','关闭侧栏',()=>open(''))),h(Side,{key:tab+person,...sideProps,tab})));
        }
        function Attachment({file,remove}){
          const [url,set]=state('');
          effect(()=>{if(!/^image\/(png|jpe?g|webp|gif)$/.test(file.type))return;const u=URL.createObjectURL(file);set(u);return ()=>URL.revokeObjectURL(u)},[file]);
          if(file.hostPath){
            const hint=file.hostPath+'\n发送后群内可见完整本机路径，不上传原件';
            const glyph=file.directory?icon('files',16):h('svg',{width:16,height:16,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeLinecap:'round','aria-hidden':true},h('rect',{x:3.5,y:2.5,width:9,height:11,rx:1.5}),h('path',{d:'M6 6h4'}));
            return h('span',{className:'rrPathRef',title:hint},glyph,h('span',{className:'cut',dir:'auto'},file.name),
              btn(icon('close',14),remove,'bare',false,{title:'移除引用','aria-label':'移除引用 '+file.name,'aria-description':hint}));
          }
          return btn(h(Fragment,null,url?h('img',{alt:file.name,src:url}):h('span',{className:'cut'},file.name),'×'),remove,'bare',false,{title:'移除 '+file.name});
        }
        const jobRunStatusLabel={running:'运行中',stopping:'停止中',completed:'已完成',failed:'执行失败',killed:'已终止'};
        function formatJobDuration(ms){
          const total=Math.max(0,Math.floor(ms/1000));
          const hr=Math.floor(total/3600),min=Math.floor((total%3600)/60),sec=total%60;
          if(hr>0)return `${hr}小时${min}分`;
          if(min>0)return `${min}分${sec}秒`;
          return `${sec}秒`;
        }
        function formatJobBytes(n){
          const v=Number(n)||0;
          if(v<1024)return `${v} B`;
          if(v<1024*1024)return `${(v/1024).toFixed(1)} KB`;
          return `${(v/1024/1024).toFixed(2)} MB`;
        }
        function MemberJobItem({room:r,job,now,confirm,fail,compact}){
          const [openDetail,setOpenDetail]=state(false);
          const [loading,setLoading]=state(false);
          const [output,setOutput]=state(null);
          const [killing,setKilling]=state(false);
          const isLive=job.status==='running'||job.status==='stopping';
          async function loadOutput(){
            setLoading(true);
            try{
              const res=await rpc({action:'memberJobOutput',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
              setOutput(res);
            }catch(e){fail?.(e.message)}finally{setLoading(false)}
          }
          effect(()=>{
            if(!openDetail)return;
            let activeFlag=true;
            const pull=async()=>{
              setLoading(true);
              try{
                const res=await rpc({action:'memberJobOutput',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
                if(activeFlag)setOutput(res);
              }catch(e){if(activeFlag)fail?.(e.message)}finally{if(activeFlag)setLoading(false)}
            };
            pull();
            if(!isLive)return ()=>{activeFlag=false};
            const timer=setInterval(pull,2500);
            return ()=>{activeFlag=false;clearInterval(timer)};
          },[openDetail,job.id,isLive]);
          async function stopJob(){
            if(killing)return;
            if(!await confirm('停止成员后台任务？',`成员：${job.memberName}\n任务：${job.id}\n${job.label.slice(0,220)}`))return;
            setKilling(true);
            try{
              const res=await rpc({action:'memberJobKill',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
              if(res?.room)publishRoom(r.workspaceId,r.id,res.room);
              if(openDetail)await loadOutput();
            }catch(e){fail?.(e.message)}finally{setKilling(false)}
          }
          const latest=output?.job||job;
          const timeText=isLive
            ?formatJobDuration(Math.max(0,(now||Date.now())-(job.startedAt||now||Date.now())))
            :(job.finishedAt?time(job.finishedAt):(jobRunStatusLabel[job.status]||job.status));
          return div('rrJobItem',
            h('button',{type:'button',className:'rrJobHead bare',onClick:()=>setOpenDetail(v=>!v),'aria-expanded':openDetail},
              avatar(job.memberName),
              h('span',{className:'rrJobDot '+job.status,title:jobRunStatusLabel[job.status]||job.status}),
              h('span',{className:'cut',style:{fontWeight:500,flex:'0 1 auto',maxWidth:compact?112:124}},job.memberName+(job.memberRemoved?'（已退出）':'')),
              h('span',{className:'cut grow',style:{color:'var(--dim)',fontSize:12},title:job.label},job.label),
              h('span',{className:'rrJobTime'},timeText),
              h('span',{className:'rrJobTime'},openDetail?'▴':'▾')),
            openDetail&&div('rrJobBody',
              div('rrJobMeta',
                h('span',{className:'badge'},jobRunStatusLabel[latest.status]||latest.status),
                h('span',null,job.id),
                h('span',null,'类型 '+job.kind),
                latest.exitCode!=null&&h('span',null,'退出码 '+latest.exitCode),
                h('span',null,'输出 '+formatJobBytes(latest.outputBytes??job.outputBytes))),
              div('rrJobCmd',job.label),
              latest.progress&&sub('进度：'+latest.progress),
              latest.detail&&sub('说明：'+latest.detail),
              h('pre',{className:'rrJobLog'},loading&&!output?'正在读取输出…':(output?.text?output.text:'暂无输出日志')),
              output?.truncated&&sub('仅展示最新尾部输出（只读模式，不干扰成员读取）'),
              row(
                btn(loading?'刷新中…':'刷新输出',loadOutput,'bare accent',loading),
                isDmId(job.sessionId)&&btn('查看私聊',()=>openMemberTools(job.sessionId),'bare'),
                grow(),
                isLive&&btn(killing?'停止中…':'停止任务',stopJob,'bare danger',killing))));
        }
        function MemberJobsDock({room:r,runningJobs,activeWatches,act,busy,open,confirm,fail}){
          const [expanded,setExpanded]=state(false);
          const [now,setNow]=state(()=>Date.now());
          const MAX_DOCK_JOBS=10,MAX_DOCK_WATCHES=10;
          effect(()=>{
            if(!runningJobs.length)return;
            const t=setInterval(()=>setNow(Date.now()),1000);
            return ()=>clearInterval(t);
          },[runningJobs.length>0]);
          const shownJobs=runningJobs.slice(0,MAX_DOCK_JOBS);
          const shownWatches=activeWatches.slice(0,MAX_DOCK_WATCHES);
          const totalCount=runningJobs.length+activeWatches.length;
          const headParts=[];
          if(runningJobs.length&&activeWatches.length)headParts.push(`后台运行中 · 进程 ${runningJobs.length} / 监听 ${activeWatches.length}`);
          else if(runningJobs.length)headParts.push(`成员后台任务运行中 · ${runningJobs.length} 项`);
          else headParts.push(`后台监听等待中 · ${activeWatches.length} 项 · 满足条件后自动继续`);
          if(runningJobs.length){
            const j=runningJobs[0];
            headParts.push(`${j.memberName}：${j.label.slice(0,26)}${j.label.length>26?'…':''} (${formatJobDuration(Math.max(0,now-(j.startedAt||now)))})`);
          }else if(activeWatches.length){
            const w=activeWatches[0];
            headParts.push(`${w.label}${w.progress?' · '+w.progress:''}`);
          }
          return div('rrJobsDock',
            div('rrJobsDockHead',
              runningJobs.length>0?h('span',{className:'rrJobDot running'}):icon('run',15),
              btn(h('span',{className:'cut',role:'status'},headParts.join(' · ')),()=>setExpanded(v=>!v),'grow bare accent rrJobsSummary',false,{title:'点击展开或收起后台进程与监听列表'}),
              activeWatches.length>0&&btn('立即检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',busy),
              btn(expanded?'收起':(totalCount>1?`展开 (${totalCount})`:'展开'),()=>setExpanded(v=>!v),'bare accent'),
              btn('全部详情',()=>open('run'),'bare')),
            expanded&&div('rrJobsDockBody',
              runningJobs.length>0&&div('rrJobsSection',
                div('rrJobsSectionHead',h('span',null,`运行中进程 · ${runningJobs.length}${runningJobs.length>MAX_DOCK_JOBS?`（最多展示 ${MAX_DOCK_JOBS} 条）`:''}`)),
                div('rrJobList',...shownJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail,compact:true}))),
                runningJobs.length>MAX_DOCK_JOBS&&row(sub(`还有 ${runningJobs.length-MAX_DOCK_JOBS} 条运行中进程未展开`),grow(),btn('在右侧查看全部',()=>open('run'),'bare accent'))),
              activeWatches.length>0&&div('rrJobsSection',
                div('rrJobsSectionHead',
                  h('span',null,`自动唤醒监听 · ${activeWatches.length}${activeWatches.length>MAX_DOCK_WATCHES?`（最多展示 ${MAX_DOCK_WATCHES} 条）`:''}`),
                  grow(),
                  btn('全部检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',busy),
                  btn('全部取消',()=>act('jobWatchCancel',{},'已取消全部后台监听'),'bare danger',busy)),
                div('rrJobList',...shownWatches.map(w=>h('div',{key:w.id,className:'rrWatchItem'},
                  row(h('strong',{className:'cut',style:{fontSize:12.5}},w.label),h('span',{className:'badge'},w.id),grow(),
                    btn('检查',()=>act('jobWatchCheck',{id:w.id},'已检查「'+w.label+'」'),'bare accent',busy),
                    btn('取消',()=>act('jobWatchCancel',{id:w.id},'已取消「'+w.label+'」'),'bare danger',busy)),
                  sub(`唤醒 @${w.wakeTargetName} · ${w.condition}${w.failureCondition?' · 异常：'+w.failureCondition:''}`),
                  sub(`${w.progress||'等待首次检测'}${w.deadline?' · 时限 '+time(w.deadline):''}`)))),
                activeWatches.length>MAX_DOCK_WATCHES&&row(sub(`还有 ${activeWatches.length-MAX_DOCK_WATCHES} 条监听未展开`),grow(),btn('在右侧查看全部',()=>open('run'),'bare accent')))));
        }
