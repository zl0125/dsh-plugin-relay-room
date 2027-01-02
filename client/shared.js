    const CLIENT_API_VERSION = 3;
    const ANCHOR_PREFIX = 'relay-room-nav-';
    const DM_PREFIX = 'relay-dm-';
    const isRoom = id => /^relay-room-nav-[0-9a-f-]{36}$/i.test(id || '');
    const DM_RE = /^relay-dm-([a-f0-9-]{36})-[a-f0-9-]{36}-\d+-(?:main|side2?)$/i;
    const isDmId = id => typeof id === 'string' && DM_RE.test(id);
    const dmRoomId = id => (typeof id === 'string' ? DM_RE.exec(id)?.[1] : null) || null;
    const iconPaths = {
      group:'M3 18l1-4a7 7 0 1 1 4 3z M14 19a6 6 0 0 0 4 .2l3 1-1-3a6 6 0 0 0-.4-7 M8 10h.1m3.5 0h.1',
      createGroup:'M3 18l1-4a7 7 0 1 1 8.5 2.4L8 17z M17 13v8M13 17h8',
      branch:'M6 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 9v6M18 10a5 5 0 0 1-5 5H8',
      plus:'M5 12h14M12 5v14', menu:'M4 6h16M4 12h16M4 18h16', close:'M6 6l12 12M6 18L18 6',
      settings:'M4 7h4m4 0h8M4 17h8m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
      search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',files:'M3 19V5h7l2 3h9v11z',
      send:'M12 20V4m-7 7 7-7 7 7',refresh:'M20 10a8 8 0 1 0-.7 6M20 5v5h-5',
      goal:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9M17 3h4v4',run:'M3 12h5l3-8 4 16 2-8h4',back:'M15 5l-7 7 7 7',pin:'M7 3h10l-1 8 3 3H5l3-3zM12 14v7'
    };
    const icon = (name='group',size=17) => h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.75,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:iconPaths[name]}));
    const div = (className,...children) => h('div',{className},...children);
    const row = (...nodes) => div('row',...nodes), stack = (...nodes) => div('stack',...nodes), sub = (...nodes) => div('sub',...nodes);
    const grow = () => div('grow'), title = text => h('h3',null,text);
    const btn = (label,onClick,className='',disabled=false,props={}) => h('button',{type:'button',className,onClick,disabled,...props},Array.isArray(label)?React.Children.toArray(label):label);
    const ib = (name,label,fn,cls='bare',disabled=false) => btn(icon(name),fn,cls,disabled,{title:label,'aria-label':label});
    const field = (label,input,hint='') => h('label',{className:'field',...(hint?{title:hint}:{})},label,input);
    const input = (value,fn,placeholder='',opts={}) => h('input',{value:value??'',placeholder,onChange:e=>fn(e.target.value),...opts});
    const area = (value,fn,placeholder='',opts={}) => h('textarea',{value:value??'',placeholder,onChange:e=>fn(e.target.value),...opts});
    const select = (value,choices,fn,name,hint='') => h('select',{value:value??'',onChange:e=>fn(e.target.value),'aria-label':name,title:hint||name},choices.map(([v,l])=>h('option',{key:v,value:v},l)));
    const check = (label,value,set,hint='') => h('label',{className:'check',...(hint?{title:hint}:{})},h('input',{type:'checkbox',checked:!!value,'aria-description':hint||undefined,onChange:e=>set(e.target.checked)}),label);
    const avatar = name => h('span',{className:'ava',style:{'--person':['var(--accent)','var(--dsw-alias-state-success-primary)','var(--dsw-alias-label-primary-bluish)'][(name?.codePointAt(0)||0)%3]}},Array.from(name||'?')[0]);
    function previewFileMode(text,r){
      text=String(text||'');
      if(/纯聊天|随便聊聊|光说思路|不要碰文件|别碰我的东西|不(?:用|要)查文件|只是交流|只聊思路/u.test(text)&&!/(?:看看|检查|读取|审查)(?:一下)?(?:代码|文件|项目|日志)/u.test(text))return 'chat';
      if(/(?:不要|禁止|不得|不允许|不)(?:再)?(?:访问|读取|查看)(?:任何|项目|工作区)*(?:文件|项目目录|工作区)/u.test(text))return 'chat';
      text=text.replace(/(?:不只是|不要只|不能只|不仅仅?|别只)(?=讨论|分析|检查|审查)/gu,'');
      const scopedBan=/(?:不要|别|不能|禁止|不得|不许|无需|不用|不允许|暂不)(?:去|再|实际|直接)?(?:改|修改|更改|改动|编辑|删除|删掉|动|碰|触碰|写入)(?:任何)?(?:其他|其余|无关|多余|原有|已有|既有|外部|别处|历史|测试|数据库|配置|公共|核心|前端|后端|模块|接口|页面|样式|文档|依赖)(?:[\p{L}\p{N}_./-]{0,16})/gu;
      const stripped=text.replace(scopedBan,' ');
      if(/(?:不要|别|不用|禁止|不许|无需|暂不)(?:真的|实际|去|再|直接|任何)*(?:碰|动手|下手|操作|做|改动|写入)|只给(?:我)?建议|只说思路|先聊聊|先商量|暂时不改/u.test(stripped))return 'inspect';
      let checked=stripped;
      if(r?.members){
        const names=new Set(r.members.filter(m=>!m.removed).map(m=>m.handle.toLowerCase()));
        const writers=[...checked.matchAll(/(?:^|[\s,，。；;、])@?([\p{L}\p{N}_-]{1,32}?)\s*(?:负责|来|进行|直接)(?:实际)?(?:修改|实施|实现|修复|改写)/gu)]
          .map(x=>x[1].toLowerCase()).filter(x=>names.has(x));
        if(writers.length)checked=checked.replace(/(^|[\s,，。；;、])@?([\p{L}\p{N}_-]{1,32}?)\s*(?:只|仅)(?:负责)?(?:检查|复查|审查|分析)/gu,
          (all,sep,name)=>names.has(name.toLowerCase())&&writers.some(w=>w!==name.toLowerCase())?sep:all);
      }
      const hasScopedWrite=/(?:修复|修改|改写|实现|重构|更新|补充|可改|只改|仅改|仅修改|只修改|只修复|仅修复)(?!.{0,6}(?:方案|思路|建议|说明))/u.test(checked);
      const globalBan=/只读|read[ -]?only|(?:不要|别|不能|禁止|不得|不许|无需|不用|不允许|暂不)(?:真的|实际|去|再|直接)?(?:改|更改|修改|改动|写|写入|编辑|删除|删掉|动|碰|动手|下手)(?:任何|所有|项目|工作区)?(?:文件|代码|源码|目录|仓库)?(?=$|[\s,，。；;、！!？?）)])|(?:仅|只)(?:进行)?(?:讨论|分析|审查|设计|检查|查看)(?!.{0,12}(?:修复|修改|实现|重构|更新|补充))|(?:do not|don't|no)\s+(?:edit|modif|chang|writ|delet)(?:\s+(?:any|the|files?|code))?\b/iu;
      if(hasScopedWrite&&!globalBan.test(checked))return 'project';
      return /只读|(?:仅|只)(?:进行)?(?:讨论|分析|审查|设计|检查|查看)|(?:不要|不能|无需|禁止|不许|不得|别|不允许|不)(?:再|实际|进行|直接|做|对.{1,12})?(?:改|更改|修改|写|编辑|删除|动|执行|变更|开发)|read[ -]?only|(?:do not|don't|no) (?:edit|modif|chang|writ|delet)/iu.test(checked)?'inspect':'project';
    }
    const toggle = (a,k)=>a.includes(k)?a.filter(v=>v!==k):[...a,k];
    const keyOf = m=>`${m.provider}/${m.model}`;
    const modelLabel=m=>`${m.model} · ${m.provider} · ${m.effort||'默认强度'}`;
    const makeMember = (models,name,source)=>{const model=source||models.find(m=>m.default)||models[0];return {name,provider:model?.provider||'',model:model?.model||'',effort:model?.effort||'',hint:'',participate:true,canWatch:true,autoReply:true,canInvite:true,allowInvites:true,canDirect:true,allowDelegation:true,toolPolicy:'project'}};
    const memberName = list=>Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(n=>!list.some(m=>m.name===n))||'AI'+(list.length+1);
    const memberRights=Object.entries({canCreateGoal:'创建群目标',canUpdateGoal:'更新群目标',canPublishNotice:'发布与修改公告',canEditInfo:'编辑主题与描述',canAddMemory:'写入群记忆'});
    const controlHints={
      toolPolicy:'限制该成员最多可使用的工具级别：允许执行（可读写工作区并调用原生工具）、只读检查（仅查看不修改）、仅聊天（禁用文件与原生工具）。实际取群默认、本条与个人三者最严项。',
      participate:'开启：发消息不写 @ 时自动唤醒该成员；关闭：仅在被 @ 点名、@all 或队友邀请时出场，适合按需召唤省额度。',
      canWatch:'允许该成员登记关注（watch）后续发言、文件共享或独立作答结束，触发后自动收到通知。',
      autoReply:'允许该成员被非人类发消息的自动事件唤醒（如队友 @ 邀请、关注触发、成果复查或返工）；关闭后只有你亲自发消息才会唤醒它。',
      allowDelegation:'允许其他成员给它派发正式任务（delegate）或打回返工；总导演/决策者可关闭以避免被反向派活。',
      canInvite:'允许它在发言中 @ 其他成员或调用 invite 拉队友接力发言。',
      allowInvites:'允许其他成员 @ 它或邀请它接力发言；关闭后只能由你亲自点名唤醒。',
      canDirect:'允许它调用 delegate 给其他成员派发任务、要求回传成果，或复查打回返工。',
      muted:'静音后彻底不参与发言（含 @all 与成员邀请），保留在群内与历史记录，随时可取消静音。',
      canCreateGoal:'允许通过 relay goal_set 首次创建本群长期目标（需先开启「群管理总开关」才生效）。',
      canUpdateGoal:'允许修改已有群目标的正文与阶段，并可管理群内后台任务监听（需先开启「群管理总开关」才生效）。',
      canPublishNotice:'允许发布或修改顶部群公告（需先开启「群管理总开关」才生效）。',
      canEditInfo:'允许修改当前讨论主题与群简介（需先开启「群管理总开关」才生效）。',
      canAddMemory:'允许通过 memory_add 将关键结论、规范或待办写入共享群记忆（需先开启「群管理总开关」才生效）。',
      defaultPolicy:'群内新消息默认允许的工具上限；实际权限取群默认、本条上限与成员个人上限三者中最严格项。',
      auto:'控制成员之间互相 @ 或邀请接力的执行方式：自动放行、每次由你确认，或仅限人类亲自召集。',
      allowWatch:'群总开关：是否允许成员登记 watch 关注后续发言、文件变更或独立作答结束。',
      allowDelegate:'群总开关：是否允许成员之间派发正式任务（delegate）并追踪交付。',
      allowReview:'群总开关：是否允许成员提交具名成果（outcome）并进行复查（review）与返工流转。',
      allowMemberManage:'群管理总开关：开启后，成员权限中勾选的群目标、公告、主题与群记忆能力才会生效。',
      background:'开启后，切换到其他会话或离开本群页面时，群内讨论与自动接力仍继续在后台推进。',
      syncMode:'控制每次唤醒成员时如何带入群历史：智能增量跳过已送达记录，最近消息按条数重发，深度回顾按预算尽量回溯。',
      autoRecall:'唤醒成员时自动检索与当前话题相关的早期要求与历史节选，不额外消耗模型调用。',
      autoKnowledge:'唤醒成员时自动附上系统提取的长期结论、决定与冲突待核实项。',
      autoBriefing:'唤醒成员时自动附上该成员上次参与之后的新变化与待办简报。',
      historyIndex:'预算放不下全部历史时，向成员提供未同步消息的编号索引，方便按需查阅原文。',
      liveUpdates:'成员正在长任务执行过程中，同步提示其他成员新发布的公开回复。',
      privateLookup:'允许成员在头像私聊中按权限查询已授权的群记录与群文件。',
      adaptive:'根据成员模型剩余上下文窗口自动缩减每次同步的历史预算，避免超出上下文上限。',
      hidePrivateSessions:'默认隐藏成员私聊会话，避免左侧工作区列表杂乱；取消勾选后可在工作区直接看到全部成员私聊。',
    };
    const pickRights=m=>Object.fromEntries(memberRights.map(([k])=>[k,m[k]!==false]));
    const pickMember = m=>({...pickRights(m),name:m.name.trim(),provider:m.provider,model:m.model,effort:m.effort||'',hint:m.hint||'',agentPreset:m.agentPreset||'',participate:m.participate!==false,canWatch:m.canWatch!==false,autoReply:m.autoReply!==false,canInvite:m.canInvite!==false,allowInvites:m.allowInvites!==false,canDirect:m.canDirect!==false,allowDelegation:m.allowDelegation!==false,toolPolicy:m.toolPolicy||'project'});
    const presetCopy=new Map([
      ['standard',['标准模式','处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。']],
      ['chat',['聊天模式','接近 DeepSeek 网页端的对话体验：按需联网搜索、阅读链接后作答。不读写文件，也不运行命令。']],
      ['ptc',['PTC 模式','包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。']],
      ['minimal',['极简模式','Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。']],
      ['cordis',['创造模式','用对话定制 DSH：让 Agent 编写插件、添加新功能或界面；也能组合工具和提示词，创建自己的模式。']]
    ]);
    function presetText(p){
      const builtIn=presetCopy.get(p.id);
      return {name:builtIn?.[0]||p.name||'自定义模式',description:builtIn?.[1]||p.description||'暂无描述。'};
    }
    function MemberPresetPicker({presets,value,set,branch}){
      const [open,toggleOpen]=state(false);
      const def=presets.find(p=>p.isDefault);
      const selectedId=value||'';
      const options=presets.map(p=>({id:p.id,...presetText(p)}));
      if(branch)options.unshift({id:'',name:'继承来源会话',description:'沿用原对话的模式，不修改来源会话。'});
      else options.unshift({id:'',name:def?`跟随默认（${presetText(def).name}）`:'跟随默认',description:'创建会话时使用 DSH 默认模式；选择具体模式可固定。'});
      const current=options.find(p=>p.id===selectedId);
      const label=current?.name||(value?`${value}（不可用，请重新选择）`:'请选择会话模式');
      const items=options.map(({id,name,description})=>({id,label:h('span',{style:{display:'flex',flexDirection:'column',gap:2,maxWidth:'min(280px, 72vw)',textAlign:'start'}},
        h('span',{style:{fontSize:13,lineHeight:'20px',color:'var(--dsw-alias-label-primary)'}},name),
        h('span',{style:{fontSize:12,lineHeight:'16px',whiteSpace:'normal',overflowWrap:'anywhere',color:'var(--dsw-alias-label-caption)'}},description))}));
      const anchor=btn([h(IconAgentPresetOutlineRegular,{style:{width:16,height:16}}),h('span',{className:'cut'},label),h(IconChevronDownOutlineRegular,{style:{width:14,height:14}})],()=>toggleOpen(v=>!v),'bare',!presets.length,{'aria-label':'会话模式：'+label,'aria-haspopup':'menu','aria-expanded':open});
      return div('field','会话模式',h(Menu,{anchor,items,open,selectedId,align:'start',portal:true,onClose:()=>toggleOpen(false),onSelect:id=>{toggleOpen(false);set(id)}}),
        !presets.length&&sub('未获取到 DSH 预设目录，请重载 Relay Room 后重新打开群管理。'));
    }
    const presetField=(presets,value,set,branch)=>h(MemberPresetPicker,{presets,value,set,branch});
    function editor(models,m,set,bound=false,presets=[],branch=false) {
      const selected=models.find(x=>keyOf(x)===keyOf(m));
      return stack(field('成员名',input(m.name,name=>set({...m,name}),'例如 A')),
        bound?sub('会话模式：'+(m.agentPreset?presetText(presets.find(x=>x.id===m.agentPreset)||{id:m.agentPreset,name:'原会话模式'}).name:'沿用原会话')+' · 已绑定'):presetField(presets,m.agentPreset,agentPreset=>set({...m,agentPreset}),branch),
        !bound&&field('初始模型',select(keyOf(m),[...(!selected?[[keyOf(m),m.model?`${m.model}（当前不可用）`:'请选择模型']]:[]),...models.map(x=>[keyOf(x),`${x.model} · ${x.provider}`])],key=>{const x=models.find(v=>keyOf(v)===key);if(x)set({...m,model:x.model,provider:x.provider,effort:''})},'模型')),
        !bound&&selected?.efforts?.length>0&&field('推理强度',select(m.effort,[['','自动'],...selected.efforts.map(x=>[x,x])],effort=>set({...m,effort}),'推理强度')),
        h('details',null,h('summary',null,'补充提示（可选）'),area(m.hint,hint=>set({...m,hint}),'例如：多用实际案例说明')));
    }
    function Dialog({question,finish}) {
      const node=ref(null);
      const [choice,setChoice]=state(()=>question.choices?.[0]?.value??'');
      effect(()=>{const box=node.current;box.showModal();return ()=>box.close()},[]);
      if(question.choices){
        const picked=question.choices.find(c=>c.value===choice)||question.choices[0];
        return h('dialog',{ref:node,onCancel:e=>{e.preventDefault();finish(null)},'aria-label':question.title},
          stack(
            title(question.title),
            question.detail&&div('',question.detail),
            stack(...question.choices.map(c=>h('label',{key:c.value,className:'slab choiceCard'+(choice===c.value?' sel':'')},
              h('div',{className:'line',style:{alignItems:'flex-start'}},h('input',{type:'radio',name:'rr-dialog-choice',checked:choice===c.value,onChange:()=>setChoice(c.value),style:{marginTop:3}}),
                div('grow',h('strong',null,c.label),c.detail&&sub(c.detail)))))),
            row(grow(),btn('取消',()=>finish(null)),btn(picked?.confirmLabel||'确认',()=>finish(choice),picked?.danger?'solid danger':'solid'))));
      }
      return h('dialog',{ref:node,onCancel:e=>{e.preventDefault();finish(false)},'aria-label':question.title},stack(title(question.title),div('',question.detail),row(grow(),btn('取消',()=>finish(false)),btn('确认',()=>finish(true),'solid'))));
    }
