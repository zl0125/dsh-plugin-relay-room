        const channels={public:'群内公开',direct:'成员单聊',private:'独立私聊',temp:'临时私聊'};
        const modes={auto:'自动协作',discuss:'自由讨论',parallel:'独立回答',sequence:'顺序发言',once:'单次回答',refine:'共同完善',collab:'持续协作'};
        const levels={chat:'仅聊天',inspect:'只读检查',project:'允许执行'};
        const policyTips={chat:'只使用群聊资料，不调用项目工具。',inspect:'可列出和读取项目文件，不开放写入或终端。',project:'可使用成员已有的原生工具，仍受宿主权限与审批限制。'};
        const choices=(labels,value,set)=>row(...Object.entries(labels).map(([k,v])=>btn(v,()=>set(k),value===k?'sel':'bare',false,{key:k,'aria-pressed':value===k})));
        const workLabels={assigned:'待提交',submitted:'已提交 · 待复查',unconfirmed:'运行结束 · 未确认完成',pass:'成员认可',rework:'要求返工',blocked:'等待人类决定',cancelled:'已取消'};
        const modeTips={once:'每人一次 · 不参考本轮其他回答',sequence:'依次回答一次 · 可参考前面发言',parallel:'独立分析 · 隔离本轮回答',discuss:'多轮互评',refine:'多轮修订 · 人工采纳',collab:'委派、等待与复查'};
        const keptModes=new Map();
        modeTips.auto='句首点名优先：一人回答，多人默认只在点名成员间讨论。可指定独立、顺序或每人一次。';
        const describe=q=>q.mode==='auto'?((q.ids||q.participants).length>1?'同时回答':'单人回答'):modes[q.mode]||q.mode;
        const roundLabel=q=>`第 ${q.round||1} 轮${q.roundLimit?' / '+q.roundLimit+' 轮':''}`;
        const states={running:'进行中',paused:'已暂停',stopping:'正在停止',stopped:'已停止',done:'已结束',failed:'出现异常',waiting:'等待中',cancelled:'已取消',triggered:'已触发'};
        const tabs={memory:'群记忆',goal:'群聊目标',members:'群聊信息',member:'成员详情',add:'添加成员',settings:'群设置',files:'群文件',search:'查找聊天记录',run:'协作详情',versions:'方案记录',tasks:'任务与成果'};
        const goalStates={active:'共享中',paused:'已暂停',ready:'待确认完成',blocked:'等待决定',completed:'已完成',ended:'已结束'};
        const strategies=[['context','仅作长期共享背景'],['discussion','随讨论推进'],['auto','有界自动推进']];
        const goalLabel=r=>r.goal?.status==='active'&&r.run?.goalRun&&active(r)?(r.run.status==='paused'?'已暂停':'推进中'):goalStates[r.goal?.status];
        const time=at=>new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        function CopyAction({text,fail}){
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
        }
        function Manage(props){
          const {room:r,ws,fail,navigate}=props,[tab,open]=state('members'),[who,choose]=state('');
          const by=id=>r.members.find(m=>m.id===id),members=r.members.filter(m=>!m.removed);
          const jump=action=>enter(r,action).catch(fail);
          const side={...props,tab,open,view:(t,m)=>{choose(m?.id);open(t)},person:by(who),members,by,name:id=>by(id)?.name||'已退出',live:active(r),
            talk:(channel,id)=>jump({channel,id}),find:seq=>jump({seq}),pub:true,list:r.messages.filter(x=>x.channel==='public'),files:[],attach:ids=>jump({files:ids}),
            pending:r.invites.filter(i=>i.status==='pending'),ctl:(command,data)=>props.act('control',{command,runId:r.run?.id,...data})};
          return h(Fragment,null,div('bar',ib('back','返回',()=>tab==='members'?navigate(ws.id):open('members')),title(tab==='members'?`${r.name} (${members.length})`:tabs[tab]),grow(),!r.archived&&mount.getSnapshot()!==r.anchorId&&btn('打开群聊',()=>jump(),'solid')),
            div('scroll',h(Side,{key:tab+who,...side})));
        }
        function PhaseOrder({stages,order,name,onChange,start=0,disabled=false}){
          const [indices,setIndices]=state(order)
          const current=start?order:indices
          return stack(...current.map((index,i)=>row(div('grow',`${i+1}. ${stages[index].ids.map(name).join('、')} · ${stages[index].task}`),i>start&&btn('上移',()=>{
            const next=[...current];next.splice(i-1,0,...next.splice(i,1));setIndices(next);onChange(next)
          },'bare accent',disabled,{title:'仅调整阶段顺序，不增加成员或发言次数'}))))
        }
        function Chat(props){
          const {ws,room:r,busy,act,fail,confirm,notify,source,clearSource,toggleRail}=props;
          const picker=ref(null),sending=ref(false),[staging,setStaging]=state(false);
          const [tab,open]=state(''),[person,choose]=state(''),[ch,scope]=state({channel:'public'});
          const [reply,quote]=state(null),[files,attach]=state([]),[limit,show]=state(75),[flash,mark]=state(null),[jump,locate]=state(null);
          const scroll=ref(null),box=ref(null),bottom=ref(true),[fresh,more]=state(false);
          const {channel,id}=ch, pub=channel==='public',key=[ws.id,r.id,channel,id].join(':'),[text,edit]=state(()=>drafts.get(key)||'');
          const members=r.members.filter(m=>!m.removed), by=k=>r.members.find(m=>m.id===k),name=k=>by(k)?.name||'历史成员';
          const run=r.run,live=active(r),pending=(r.invites||[]).filter(i=>i.status==='pending');
          const privateMatches=m=>m.channel===channel&&(pub||m.target===id||m.author===id);
          const list=r.messages.filter(privateMatches),streams=(r.live||[]).filter(x=>x.channel===channel&&(pub||x.id===id));
          const previews=streams.map(x=>x.text?.length||0).join(',');
          const [override,setMode]=state(()=>keptModes.get(key)),[duration,remember]=state(()=>keptModes.has(key)?'keep':'once');
          const [tool,setPolicy]=state(null),[picking,expand]=state(false);
          const policy=tool??r.settings.defaultPolicy??'project';
          const [memorySource,rememberFrom]=state(null),[implementation,enableWork]=state(null);
          const mode=override??r.settings.defaultMode??'auto';
          function chooseMode(next,scope){
            setMode(next);remember(scope);
            if(scope==='keep')keptModes.set(key,next);else keptModes.delete(key);
          }
          const chosen=pub?[]:[id];
          function mention(m){if(!handles.includes(m.handle.toLowerCase()))pickHandle(m.handle);else box.current?.focus()}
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
          const change=v=>{edit(v);if(v)drafts.set(key,v);else drafts.delete(key)};
          const [queued,queue]=state([]);
          const topic=pub&&!live&&r.topic?.status==='done'?r.topic:null;
          const [dismissed,dismiss]=state(null);
          const completed=pub&&!r.archived&&run?.channel==='public'&&run.status==='done'&&dismissed!==run.id;
          const [intent,setIntent]=state(null),scopeKey=live?run.id:topic?.runId||run?.id||'idle';
          const chooseIntent=value=>{setIntent({scopeKey,live,value});enableWork(null);expand(false);defer('')};
          const draftRun=ref(null);
          if(live&&pub&&text.trim())draftRun.current=run.id;
          if(!text.trim())draftRun.current=null;
          const directed=!!parsed;
          const handles=[...new Set(picked)];
          const namedDiscussion=mode==='auto'&&handles.length>1&&!handles.includes('all');
          const inAll=m=>!m.muted&&(!live||run.participants.includes(m.id));
          function pickHandle(handle){
            const key=handle.toLowerCase();
            const selected=[...new Set(handles.flatMap(n=>n==='all'?members.filter(inAll).map(m=>m.handle.toLowerCase()):[n]))];
            const next=!key?[]:key==='all'?(handles.includes('all')?[]:['all']):toggle(selected,key);
            if(!silent&&intentValue!=='new')setIntent(null);
            change(next.map(n=>'@'+(members.find(m=>m.handle.toLowerCase()===n)?.handle||n)+' ').join('')+text.trimStart().slice(parsed?.length||0));
            box.current?.focus();
          }
          effect(()=>{expand(false);enableWork(null)},[live,scopeKey,key]);
          const fallback=live?(directed?'respond':'supplement'):draftRun.current?'opinion':r.collecting?'new':topic?(namedDiscussion?'new':parsed?'respond':'continue'):r.topic?.status==='stopped'&&!directed?'opinion':'new';
          const explicit=intent?.scopeKey===scopeKey&&intent.live===live?intent.value:null;
          const intentValue=!pub?'new':!live&&!topic&&['continue','respond'].includes(explicit)?fallback:explicit==='continue'&&directed?'respond':explicit||fallback;
          const silent=intentValue==='opinion',follow=intentValue==='continue',targeted=intentValue==='respond';
          const actionable=pub&&!live&&!silent;
          const goalDraft=actionable&&!files.length&&!queued.length&&!reply&&text.trim().match(/^(?:请)?(?:将|把)?(?:本群|群聊|群|这个群的)(?:长期|共享)?目标(?:设置为|设为|是|[:：])\s*([\s\S]+)$/u)?.[1];
          const options={text,targets:follow||targeted?[]:chosen,channel,replyTo:reply||undefined,fileIds:files,...(pub?{mode:follow?topic.mode:targeted?'once':mode,toolPolicy:policy,saveDefault:intentValue==='new'&&duration==='default',topicId:follow?topic.id:undefined,asReply:targeted}:{})};
          if(topic&&namedDiscussion&&!explicit&&!tool&&policy!=='chat'&&topic.access!=='project')options.toolPolicy=topic.access;
          const hasInput=!!(text.trim()||files.length||queued.length);
          if(follow&&topic.access!=='project'&&implementation===topic.runId)Object.assign(options,{implement:true,confirmed:true,toolPolicy:'project'});
          const request=pub&&!goalDraft&&!r.archived&&hasInput?JSON.stringify({action:'preview',workspaceId:ws.id,roomId:r.id,rev:r.rev,...options,intentOnly:!actionable,previewAttachment:!!queued.length}):'';
          const [preview,receive]=state(null),[deferred,defer]=state('');
          const result=request&&preview?.request===request?preview:null;
          effect(()=>{
            if(!request){receive(null);return}
            let valid=true;
            const timer=setTimeout(()=>rpc(JSON.parse(request)).then(value=>{if(valid)receive({request,...value})},err=>{if(valid)receive({request,error:err.message})}),160);
            return ()=>{valid=false;clearTimeout(timer)};
          },[request]);
          effect(()=>{
            if(!deferred)return;
            if(deferred!==request||result){defer('');if(deferred===request&&result&&!result.error)send()}
          },[deferred,request,result]);
          effect(()=>{box.current?.focus()},[key]);
          function stage(items){
            if(!pub||live||busy||staging||r.archived)return;
            const added=Array.from(items);
            if(added.length+queued.length>8)return fail('一次最多 8 个工作区文件');
            queue([...queued,...added]);box.current?.focus();
          }
          function talk(channel,id){
            if(busy)return;
            scope({channel,id});edit(drafts.get([ws.id,r.id,channel,id].join(':'))||'');open('');quote(null);attach([]);queue([]);show(75);bottom.current=true;more(false);
          }
          function view(t,m){open(t);if(m)choose(m.id)}
          effect(()=>{
            const anchor=r.anchorId;
            const receive=a=>{
              if(a.channel)talk(a.channel,a.id);
              if(a.files||a.quote||a.seq){
                if(!pub)talk('public');
                if(a.files)attach(a.files);
                if(a.quote){const k=[ws.id,r.id,'public',''].join(':');const v=[drafts.get(k),a.quote].filter(Boolean).join('\n');drafts.set(k,v);edit(v)}
                if(a.seq){bottom.current=false;show(r.messages.length);locate({seq:a.seq})}
              }
            };
            events.set(anchor,receive);if(pendingActions.has(anchor)){receive(pendingActions.get(anchor));pendingActions.delete(anchor)}
            return ()=>events.delete(anchor);
          },[r.rev,key]);
          function find(seq){
            const i=list.findIndex(m=>m.seq===seq);if(i<0)return fail('当前会话中没有此消息');
            bottom.current=false;show(n=>Math.max(n,list.length-i+8));locate({seq});open('');
          }
          effect(()=>{if(!jump)return;const node=scroll.current?.querySelector(`[data-seq="${jump.seq}"]`);node?.scrollIntoView({block:'center'});mark(jump.seq);const t=setTimeout(()=>mark(null),2200);return ()=>clearTimeout(t)},[jump]);
          React.useLayoutEffect(()=>{if(bottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight},[!!tab]);
          effect(()=>{if(!scroll.current)return;if(bottom.current){scroll.current.scrollTop=scroll.current.scrollHeight;more(false)}else more(true)},[list.length,previews,key]);
          effect(()=>{if(pub)seen.set(r.id,list.at(-1)?.seq||0)},[r.id,pub,list.length]);
          function ctl(command,data){return act('control',{command,runId:run?.id,...data})}
          async function send(){
            if(busy||sending.current||(!text.trim()&&!files.length&&!queued.length)||r.archived||locked)return;
            const prior=text;
            if(goalDraft){open('goal');return}
            if(pub&&!result){defer(request);return}
            if(result?.error)return fail(result.error);
            if(result?.kind==='private'){
              const m=by(result.memberId);
              if(!m)return fail('消息尚未公开。请点击目标成员头像进入私聊。');
              if(await confirm(`转到 ${m.name} 私聊？`,'不会公开或自动转发，群内文字草稿将清空。请在私聊中单独输入内容。')){
                if(drafts.get(key)===prior)change('');
                await privateChat(r,m,fail);
              }
              return;
            }
            if(targeted&&!parsed&&(!result?.kind||result.kind==='talk'))return fail('请在句首 @ 指定回应成员');
            if(live||silent){
              if(!pub||files.length||queued.length||reply||live&&(run.channel!=='public'||run.status==='stopping'))return fail('补充或仅发表意见只支持公开文字，请先移除引用或附件');
              const sent=live?await ctl(intentValue,{text}):await act('opinion',{text});
              if(sent){if(drafts.get(key)===prior)change('');setIntent(null);expand(false);bottom.current=true}return;
            }
            sending.current=true;setStaging(true);
            let value,usedLocal='';
            try{
              if(result?.smart){
                const ai=await rpc({...JSON.parse(request),action:'recognize'});
                if(drafts.get(key)!==prior)return fail('草稿已变化，未发送。');
                if(ai.clarify)return fail((ai.reason||'无法确定本次要求')+'，尚未发送。请明确 @ 成员或手动选择交流方式。');
                if(ai.fallback){
                  usedLocal=ai.reason||'识别模型不可用';
                }else{
                  const phases=ai.stages&&h(PhaseOrder,{stages:ai.stages,order:ai.stages.map((_,i)=>i),name,onChange:order=>{options.order=order}});
                  const detail=stack(`群内公开 · ${levels[ai.access]} · ${ai.model}`,phases||`${describe(ai)}：${ai.ids.map(name).join(' → ')}`,ai.rounds?`每人最多 ${ai.rounds} 轮`:'',ai.usage?`识别消耗：输入 ${ai.usage.inputTokens} / 输出 ${ai.usage.outputTokens} Token`:'',sub('取消将保留草稿，不召集成员。'));
                  if(!await confirm('按智能识别的计划发送？',detail))return;
                  options.ticket=ai.ticket;
                }
                if(drafts.get(key)!==prior)return fail('草稿已变化，未发送。');
              }
              if(queued.length){
                const paths=await resolveFiles(r,queued);
                if(!pub||!await confirm('确认分享匹配到的工作区文件？',paths.join('\n')+'\n'+referenceNotice))return;
                options.attachments=paths.map(path=>({path}));
              }
              value=await act('send',options);
            }catch(err){fail(err.message)}finally{sending.current=false;setStaging(false);requestAnimationFrame(()=>box.current?.focus())}
            if(!value)return;
            if(usedLocal)notify(usedLocal+'，本条已按本地规则发送 · '+describe(result)+' · '+audience);
            if(pub){
              setIntent(null);if(duration!=='keep')chooseMode(undefined,'once');
              setPolicy(null);expand(false);enableWork(null);
            }
            queue([]);
            if(drafts.get(key)===prior)change('');
            bottom.current=true;quote(null);attach([]);
          }
          const upload=()=>open('files');
          const sideProps={...props,open,view,by,name,members,person:by(person),talk,list,find,files,attach,pub,live,pending,ctl,goalDraft,memorySource,clearGoalDraft:()=>{if(drafts.get(key)===text)change('')}};
          const dropdown=(e)=>{
            if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();send()}
          };
          const message=m=>{
            const mine=m.author==='user',system=m.author==='system',who=by(m.author);
            const attached=(m.fileIds||[]).map(id=>r.files.find(f=>f.id===id));
            const refs=attached.filter(f=>f?.kind==='reference');
            const autoShare=refs.length>0&&refs.length===attached.length&&refs.every(f=>f.seq===m.seq)&&m.text==='共享文件：'+refs.map(f=>f.name).join('、');
            return h('article',{key:m.seq,'data-seq':m.seq,className:'msg'+(mine?' mine':'')+(flash===m.seq?' flash':'')},
              who&&(who.removed?avatar(m.name):face(r,who,fail,view)),
              div('grow',row(pub&&who&&!who.removed?btn(m.name,()=>mention(who),'bare accent',busy,{title:'@'+who.name}):h('strong',null,mine?'你':m.name),who?.removed&&sub('已退出'),sub(time(m.at)+' · #'+m.seq),r.pins.includes(m.seq)&&icon('pin',13)),
                m.replyTo&&btn('回复 #'+m.replyTo,()=>find(m.replyTo),'bare accent'),
                !autoShare&&(system?sub(m.text):pub&&who&&m.turn!=null?replyBody(m.text,{workspaceId:ws.id,roomId:r.id,seq:m.seq}):markdown(m.text)),m.mention&&sub(`定向给 @${m.mention}`),
                refs.length>0&&div('rrResults rrReferences',div('rrDocuments',...refs.map(file=>h(ReferenceCard,{key:file.id,room:r,file})))),
                ...attached.map((file,i)=>{
                  if(file?.kind==='reference')return null;
                  const k=m.fileIds[i],filename=file?.name;
                  return /\.(png|jpe?g|gif|webp)$/i.test(filename||'')?h(ChatImage,{key:k,id:k,workspaceId:ws.id,roomId:r.id,alt:filename}):btn('附件 · '+(filename||'不可用'),upload,'bare accent',false,{key:k});
                }),
                m.lookups?.length>0&&h('details',null,h('summary',null,`查阅群资料 · ${m.lookups.length} 次`),m.lookups.map(({kind,seqs},i)=>h('div',{className:'sub',key:i},({history:'查询历史',history_search:'搜索历史',history_around:'查看前后文',history_read:'读取原文页',history_unread:'查看未读',history_updates:'查看新消息',memory:'共同记忆',work:'工作交接',revisions:'方案版本',files:'查找文件',file:'读取文件页'})[kind]||kind,' · ',seqs.length?seqs.map(n=>'#'+n).join('、'):'没有匹配记录'))),
                m.tools?.length>0&&h('details',null,h('summary',null,`执行记录 · ${m.tools.length} 条`),sub('工具返回不代表验证通过。'),m.tools.map((s,i)=>h('div',{className:'sub',key:i},String(s)))),
                m.sourceSeq&&btn('关联执行 #'+m.sourceSeq,()=>find(m.sourceSeq),'bare accent'),
                pub&&m.output&&h(TurnFiles,{key:m.output.inputId,message:m,workspaceId:ws.id,roomId:r.id}),
                div('row mini',h(CopyAction,{text:m.text,fail}),pub? h(Fragment,null,
                  btn('引用',()=>{quote(m.seq);box.current?.focus()},'bare',live||r.archived),
                  btn(r.pins.includes(m.seq)?'取消固定':'固定',()=>act('pin',{seq:m.seq}),'bare',busy||r.archived),
                  !system&&btn('加入群记忆',()=>{rememberFrom(m.seq);open('memory')},'bare',busy||r.archived),
                  !system&&btn('交给成员',()=>{quote(m.seq);if(silent)chooseIntent(topic?'respond':'new');expand('members');box.current?.focus()},'bare',live||r.archived||busy),
                  who&&!who.removed&&btn('@'+who.name,()=>{if(live)chooseIntent('respond');mention(who)},'bare',locked||r.archived)):
                  btn('分享至群聊',async()=>{if(await confirm('公开这条单聊消息？',m.text))act('share',{seq:m.seq},'已发布至群聊')},'bare',busy||r.archived))));
          };
          const suggestions=pub&&text.match(/(?:^|\s)[@＠]([^\s@＠]*)$/u);
          const showSuggestions=suggestions&&!members.some(m=>m.handle.toLowerCase()===suggestions[1].toLowerCase())&&!/^all$/i.test(suggestions[1]);
          const query=(suggestions?.[1]??'').toLowerCase();
          const locked=live&&(!pub||run.legacyFiles||run.channel!=='public'||run.status==='stopping');
          const cannot=busy||staging||r.archived||(!pub&&by(id)?.removed)||!members.length||locked;
          const rank=k=>['chat','inspect','project'].indexOf(k);
          const restriction=k=>rank(k)>rank(r.toolCeiling??'project')?'受群限制':rank(k)>rank(result?.messageLimit??'project')?'受正文限制':
            topic&&(follow||targeted)&&!options.implement&&rank(k)>rank(topic.access)?'受主题限制':'';
          const effective=result?.access||Object.keys(levels).reverse().find(k=>rank(k)<=rank(live?run.access:options.toolPolicy)&&!restriction(k));
          const canImplement=follow&&topic.access!=='project'&&r.toolCeiling==='project'&&(result?.messageLimit??'project')==='project';
          const chip=silent?'仅发表意见':live?(targeted?'指定回应':'补充讨论'):follow?'继续讨论':targeted?'指定回应':modes[mode];
          const intentOptions=live?[['supplement','补充当前讨论'],['respond','指定回应'],['opinion','仅发表意见']]:[...(topic?[['continue','继续上次讨论'],['respond','指定回应']]:[]),['new','新交流'],['opinion','仅发表意见']];
          const audience=result?.ids&&`${result.ids.length} 人：${result.ids.map(name).join(result.mode==='sequence'?' → ':'、')}`;
          const special={private:result?.memberId?`转到 ${name(result.memberId)} 私聊 · 不公开本条内容`:'未公开 · 请点成员头像进入私聊',skip:`暂停 ${name(result?.memberId)} 本次后续发言`,record:'群内仅记录 · 不召集成员',collect:'群内记录，等你说「开始讨论」再回答',stop:'停止讨论 · 不发送消息',pause:'暂停后续发言',resume:'恢复当前讨论'}[result?.kind];
          const explain=result?.finalId?`先独立分析，再由 ${name(result.finalId)} 总结`:({discuss:'互相讨论',once:'各答一次',parallel:'分别回答，互不参考',sequence:'依次回答',collab:'分工协作'})[result?.mode];
          const routeHint=result?.error||special||(locked?'当前批次不允许插话':silent?'仅保存到公开历史，不召集成员':targeted&&!parsed?'请在句首 @ 指定成员':live?(targeted?`请求 ${parsed.trim()} 回应 · 已安排的发言不会取消`:'供后续发言参考，不额外安排回应'):!result?(request?'正在识别…':follow?`${modes[topic.mode]} · 沿用原主题及剩余额度`:modeTips[mode]):[
            describe(result),audience,levels[result.access],
            result.access!==options.toolPolicy?'已按目标、公告、主题或正文收紧范围':options.implement?'本次确认开始执行':'',
            result.carry?`续第 ${result.carry.round} 轮 · 截至 ${time(result.carry.deadline)}`:['discuss','collab','refine'].includes(result.mode)?`最长 ${r.settings.minutes} 分钟${r.settings.rounds?' · '+r.settings.rounds+' 轮':''}`:'',
            result.carry?(result.carry.limit?`剩 ${result.carry.limit-result.carry.used} 次发言`:''):r.settings.budget?`最多 ${r.settings.budget} 次发言`:'',
            result.mode==='collab'&&r.settings.auto==='manual'?'仅人类可召集':'',
            options.saveDefault?'发送成功后设为群默认':''
          ].filter(Boolean).join(' · '));
          const chooseNew=v=>{if(intentValue!=='new')setIntent({scopeKey,live,value:'new'});chooseMode(v,duration);enableWork(null)};
          const modePanel=picking==='mode'&&pub&&!locked&&div('rrChoices',
            row(title(live?'插话方式':'交流方式'),grow(),ib('close','关闭选项',()=>expand(false))),
            (live||topic||silent)&&choices(Object.fromEntries(intentOptions),intentValue,chooseIntent),
            !live&&!silent&&h(Fragment,null,
              choices({auto:modes.auto,discuss:modes.discuss,parallel:modes.parallel,sequence:modes.sequence},intentValue==='new'?mode:null,chooseNew),
              sub(intentValue==='new'?modeTips[mode]:'选择新的交流方式将开始新交流，不延续旧主题。'),
              title('工具范围'),row(...Object.entries(levels).map(([k,label])=>{
                const reason=restriction(k);
                return btn(reason?label+' · '+reason:label,()=>{setPolicy(k);enableWork(null)},effective===k?'sel':'bare',!!reason,{key:k,'aria-pressed':effective===k});
              })),sub(policyTips[effective]||'工具受限'),
              (canImplement||options.implement)&&check('确认开始执行，解除原主题的临时限制',!!options.implement,v=>enableWork(v?topic.runId:null)),
              h('details',null,h('summary',null,'高级选项'),
                intentValue==='new'&&stack(choices({once:modes.once,refine:modes.refine,collab:modes.collab},mode,chooseNew),
                  title('交流方式的生效范围'),choices({once:'仅本条消息',keep:'保持交流方式',default:'设为群默认'},duration,v=>chooseMode(mode,v)),
                  sub(duration==='default'?`发送后保存：${modes[mode]} · ${levels[effective]}。`:'保持仅适用于交流方式。临时工具范围随讨论生效，下次新交流恢复群默认。')),
                !topic&&btn('仅发表意见',()=>chooseIntent('opinion'),'bare'))),
            live&&sub('本轮沿用当前交流方式和工具限制。'),routeHint&&sub(routeHint),
            topic&&btn('结束主题',()=>act('endTopic',{topicId:topic.id}),'bare',busy));
          return h('div',{className:'rrSplit'+(tab?' hasPanel':''),onKeyDown:e=>{if(e.key==='Escape'&&!e.target.closest('dialog'))picking?expand(false):open('')}},
            h(ChatColumn,{fail},div('bar',!pub&&ib('back','回到群聊',()=>talk('public')),
              div('grow',h('h3',{className:'cut'},pub?`${r.name} (${members.length})`:`${name(id)} · ${channels[channel]}`),h('div',{className:'sub cut',title:ws.path},ws.title+' / '+(r.archived?'已归档':pub?['群内公开',r.settings.subject].filter(Boolean).join(' · '):r.name))),
              ib('search','查找聊天记录',()=>open('search')),pub&&ib('files','群文件',upload),ib('group','群成员与群聊信息',toggleRail)),
              pub&&r.settings.notice&&h('details',{className:'hint',style:{maxHeight:'19%',overflow:'auto'}},h('summary',{className:'cut'},'群公告 · '+r.settings.notice),r.settings.notice),
              pub&&h(HistoryRail,{list,scroll,find,limit}),
              !pub&&div('hint',channel==='direct'?'沿用原会话，内容可能影响未来的公开回答。':'单独使用模型会话，不自动公开。临时会话不等于删除聊天记录。'),
              pub&&source?.quote&&div('row hint','已选中原生会话文本',btn('插入公开草稿',()=>{change(text+'\n'+source.quote.split('\n').map(s=>'> '+s).join('\n')+'\n');clearSource()},'bare'),ib('close','放弃',clearSource)),
              h('div',{className:'scroll',ref:scroll,onScroll:e=>{const n=e.currentTarget;bottom.current=n.scrollHeight-n.clientHeight-n.scrollTop<55;if(bottom.current)more(false)}},
                div('flow',list.length>limit&&btn('加载更早记录',e=>{const n=scroll.current;const old=n.scrollHeight;show(limit+100);requestAnimationFrame(()=>{n.scrollTop+=n.scrollHeight-old})}),
                  !list.length&&!streams.length&&div('center',div('stack groupEmpty',h('h2',null,pub?r.name:`与 ${name(id)} 交流`),
                    sub(pub?'直接在下方发送群消息，点头像私聊，点名字 @ 成员。':'仅在你选择分享时将这条消息发布到群聊。'),
                     pub&&div('row emptyPeople',...members.map(m=>h('div',{className:'tile',key:m.id},face(r,m,fail,view),btn('@'+m.name,()=>pickHandle(m.handle),'caption',false,{title:'召集 '+m.name}))),div('tile',btn('＋',()=>view('add'),'tileAdd',false,{'aria-label':'添加成员'}),sub('添加'))))),
                  ...list.slice(-limit).map(message),...streams.map(x=>h('article',{key:'live'+x.id,className:'msg'},by(x.id)&&face(r,by(x.id),fail,view),div('grow',row(title(name(x.id)),sub(x.activity?'正在调用 '+x.activity:'回答中…')),markdown(x.text,true)))))),
              div('dock',div('flow',fresh&&btn('↓ 最新消息',()=>{bottom.current=true;scroll.current.scrollTop=scroll.current.scrollHeight;more(false)},'bare accent'),
                pub&&pending.length>0&&btn(`有 ${pending.length} 项邀请等待确认`,()=>open('run'),'bare accent'),
                (completed||topic&&!r.archived)&&div('row rrRecap',
                  completed&&h('span',{role:'status'},'本轮已结束'),completed&&btn('查看',()=>open('run'),'bare'),
                  topic&&h(Fragment,null,btn(`上次讨论：${modes[topic.mode]} · #${topic.originSeq}`,()=>find(topic.originSeq),'bare cut'),grow(),
                    btn('继续',()=>{chooseIntent('continue');box.current?.focus()},follow?'bare sel':'bare',busy||directed,{title:directed?'请先移除句首 @':'延续原主题和剩余额度'}),
                    btn('新开',()=>{chooseIntent('new');box.current?.focus()},intentValue==='new'?'bare sel':'bare',busy)),
                  completed&&ib('close','关闭本轮结束提示',()=>dismiss(run.id))),
                pub&&['blocked','ready','paused'].includes(r.goal?.status)&&btn(h(Fragment,null,icon('goal'),h('span',{className:'grow cut'},r.goal.objective),h('small',null,goalLabel(r)+' ›')),()=>open('goal'),'settingRow accent'),
                run&&(live||run.status==='failed')&&div('row rrProgress',btn(h(Fragment,null,icon('run'),h('span',{className:'cut'},[states[run.status],...streams.map(x=>name(x.id)+' · '+(x.activity||'发言中')),run.queue.length?`等待 ${run.queue.map(name).join('、')}`:'',roundLabel(run),run.reason].filter(Boolean).join(' · ')),'›'),()=>open('run'),'grow bare accent',false,{title:describe(run)+' · 查看协作详情'}),
                  live&&run.status==='paused'&&!run.goalRun&&run.access!=='project'&&r.topic?.runId===run.id&&btn('开始执行',async()=>{if(await confirm('按当前讨论开始执行？','解除本主题的临时只读或仅聊天限制，允许使用原生工具并互相复查。保留原时限和额度，不覆盖目标与公告。'))ctl('implement',{confirmed:true})},'bare accent',busy||r.live?.length>0),
                  live&&run.status!=='stopping'&&btn(run.status==='paused'?'继续':'暂停',()=>ctl(run.status==='paused'?'resume':'pause'),'bare',busy,{title:run.status==='paused'?'恢复已暂停的讨论':'暂不安排新发言，之后可继续'}),
                  live&&btn('停止',()=>ctl('stop'),'bare danger',busy||run.status==='stopping',{title:'结束本次讨论并请求中断当前回答'})),
                pub&&r.collecting&&sub('正在接收文字资料 · 群内公开，不召集成员。发送「开始讨论」启动，或「停止」取消。'),
                r.archived?btn('解除归档',()=>act('settings',{patch:{archived:false}}),'',busy):div('compose',
                  reply&&row(sub('引用 #'+reply),ib('close','取消引用',()=>quote(null))),
                  pub&&div('chips',...files.map(k=>btn((r.files.find(f=>f.id===k)?.name||'附件')+' ×',()=>attach(toggle(files,k)),'sel',busy,{key:k}))),
                  !picking&&showSuggestions&&div('row suggest',...['all',...members.map(m=>m.handle)].filter(s=>s.toLowerCase().includes(query)).map(s=>btn('@'+s,()=>{change(text.slice(0,-suggestions[1].length-1)+'@'+s+' ');box.current.focus()},'bare accent',false,{key:s})),
                    ...r.files.filter(f=>!live&&f.name.toLowerCase().includes(query)).slice(-8).map(f=>btn('文件 · '+f.name,()=>{attach([...new Set([...files,f.id])]);change(text.slice(0,-suggestions[1].length-1));box.current.focus()},'bare',false,{key:f.id}))),
                  queued.length>0&&div('staged',...queued.map((f,i)=>h(Attachment,{key:i+f.name,file:f,remove:()=>queue(queued.filter((_,j)=>i!==j))}))),
                  area(text,change,live?'随时补充消息，或在句首 @ 成员回应…':pub?'输入消息，@ 成员或引用资料…':'输入单聊消息…',{ref:box,rows:2,className:'draft',disabled:!pub&&cannot,onKeyDown:dropdown,maxLength:live?12000:64000,'aria-label':'消息',onPaste:e=>{if(pub&&!live&&e.clipboardData.files.length){e.preventDefault();stage(e.clipboardData.files)}},onDragOver:e=>{if(pub&&!live)e.preventDefault()},onDrop:e=>{if(pub&&!live&&e.dataTransfer.files.length){e.preventDefault();stage(e.dataTransfer.files)}}}),
                  pub&&picking==='members'&&div('sendOptions',btn('自动选择',()=>pickHandle(''),!parsed?'sel':'',cannot),btn('@all',()=>pickHandle('all'),handles.includes('all')?'sel':'',cannot),
                    ...members.map(m=>{const on=handles.includes(m.handle.toLowerCase())||handles.includes('all')&&inAll(m);return btn('@'+m.name+(m.muted?' · 静音':''),()=>pickHandle(m.handle),on?'sel':'',cannot||live&&!on&&(m.muted||run.goalRun&&!run.participants.includes(m.id)),{key:m.id,'aria-pressed':on})}),
                    reply&&!live&&btn('请复查',()=>{const body=text.trimStart().slice(parsed?.length||0);change((parsed?.trim()||'')+(parsed?' ':'')+'请对照原始要求复查引用的内容，列出问题、依据和未验证项。'+(body?'\n'+body:''));setPolicy(policy==='chat'?'chat':'inspect');enableWork(null);expand(false);box.current?.focus()},'bare accent',cannot||!parsed,{title:'选择成员后生成复查草稿，不自动发送'}),grow(),btn('完成',()=>expand(false),'accent')),
                  modePanel,
                  pub&&hasInput&&(!modePanel||result?.error||goalDraft||result?.smart)&&h('div',{className:'routeHint'+(result?.error?' danger':''),role:'status',title:routeHint},goalDraft?'打开群目标草稿 · 确认前不公开、不召集':result?.smart?(staging?'正在识别或等待确认…':'智能识别 · 可能消耗额度 · '+(result.risk?result.risk+'，不可用时保留草稿':'不可用时按本地预判发送：'+audience)):result?.ids?['本地规则',topic&&namedDiscussion&&!explicit?'新交流':'',explain||describe(result),audience,result.rounds?`最多 ${result.rounds} 轮`:'',levels[result.access],options.implement?'确认开始执行':'',options.saveDefault?'将保存为群默认':''].filter(Boolean).join(' · '):routeHint),
                  div('toolbar',actionable&&h(Fragment,null,h('input',{ref:picker,type:'file',multiple:true,hidden:true,style:{display:'none'},onChange:e=>{stage(e.target.files);e.target.value=''}}),ib('plus','添加附件',()=>picker.current?.click(),'bare',cannot)),
                    pub&&!locked&&!silent&&btn('@',()=>expand(picking==='members'?false:'members'),'bare',cannot,{'aria-label':'指定成员','aria-expanded':picking==='members'}),
                    pub&&!locked&&btn(h(Fragment,null,h('span',{className:'cut'},chip),!silent&&h('span',{className:'rrScope'},'· '+(levels[effective]||'受限')),'▾'),()=>expand(picking==='mode'?false:'mode'),'bare modeChip',busy,{'aria-expanded':picking==='mode',title:chip+(silent?'':' · '+(levels[effective]||'受限')),'aria-label':'交流方式与工具范围：'+chip+(silent?'':' · '+(levels[effective]||'受限'))}),
                    !pub&&btn('返回群聊',()=>talk('public'),'bare',busy),grow(),ib('send',silent?'发表意见':targeted?'请求回应':live?'补充':'发送',send,'solid',cannot||!hasInput||!!result?.error)))))),
            tab&&h('aside',{className:'side stack','aria-label':tabs[tab]},div('row rrPanelTitle',tab!=='members'&&ib('back','群聊信息',()=>open('members')),title(tabs[tab]),grow(),ib('close','关闭侧栏',()=>open(''))),h(Side,{key:tab+person,...sideProps,tab})));
        }
        function Attachment({file,remove}){
          const [url,set]=state('');
          effect(()=>{if(!/^image\/(png|jpe?g|webp|gif)$/.test(file.type))return;const u=URL.createObjectURL(file);set(u);return ()=>URL.revokeObjectURL(u)},[file]);
          return btn(h(Fragment,null,url?h('img',{alt:file.name,src:url}):h('span',{className:'cut'},file.name),'×'),remove,'bare',false,{title:'移除 '+file.name});
        }
