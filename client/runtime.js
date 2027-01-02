        const labelsByLanguage={
          zh:{code:{copyLabel:'复制',copiedLabel:'已复制',toolbarLabels:{codeLabel:'代码',wrapLabel:'自动换行',unwrapLabel:'取消换行'}},footnotes:'脚注'},
          en:{code:{copyLabel:'Copy',copiedLabel:'Copied',toolbarLabels:{codeLabel:'Code',wrapLabel:'Wrap lines',unwrapLabel:'Unwrap lines'}},footnotes:'Footnotes'}
        };
        function markdown(text,streaming=false,pathImages){
          const labels=labelsByLanguage[ctx.locale.resolveText({zh:'zh',en:'en'})]||labelsByLanguage.en;
          return div('rrMarkdown',h(MarkdownText,{text:String(text??''),streaming,labels,...(pathImages?{pathImages}:{})}));
        }
        async function rpc(body,signal) {
          const res=await fetch('api/relay-room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
          if(res.status===413)throw Error('本次请求（含编码后的附件）超过 DSH 网关请求体大小限制 HTTP 413，请分批发送或改用文件路径引用。');
          const out=await res.json();
          const mismatch=out.apiVersion!=null&&out.apiVersion!==CLIENT_API_VERSION;
          if(!res.ok||out.error){
            const msg=out.error||String(res.status);
            throw Error(mismatch||(/1 至 128 个字符/.test(msg)&&!body?.opId)?`${msg}（前端与后端插件版本不一致，请重载 Relay Room 插件或重启 DSH）`:msg);
          }
          return out.value;
        }
        function base64ToBlob(base64,type){
          const bin=atob(base64),len=bin.length,bytes=new Uint8Array(len);
          for(let i=0;i<len;i++)bytes[i]=bin.charCodeAt(i);
          return new Blob([bytes],{type});
        }
        function blobToBase64(blob){
          return new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onerror=reader.onabort=()=>reject(Error('图片编码失败'));
            reader.onload=()=>resolve(String(reader.result||'').split(',')[1]||'');
            reader.readAsDataURL(blob);
          });
        }
        const ChatImage=memo(function ChatImage({workspaceId,roomId,sessionId,seq,offset,id,alt,share}){
          const [image,set]=state(null),[error,fail]=state(false),[attempt,retry]=state(0),dialog=ref(null),holder=ref(null);
          const [visible,setVisible]=state(()=>typeof IntersectionObserver==='undefined');
          effect(()=>{
            if(visible||!holder.current||typeof IntersectionObserver==='undefined')return;
            const obs=new IntersectionObserver(entries=>{
              if(entries.some(e=>e.isIntersecting)){setVisible(true);obs.disconnect()}
            },{rootMargin:'600px 0px'});
            obs.observe(holder.current);
            return ()=>obs.disconnect();
          },[visible]);
          effect(()=>{
            if(!visible)return;
            let active=true,blobUrl='';
            rpc({workspaceId,roomId,sessionId,action:sessionId?'memberImage':id?'download':'generatedImage',seq,offset,id}).then(item=>{
              if(!active)return;
              const type=item.mediaType||'image/'+item.name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
              if(!/^image\/(png|jpeg|webp|gif)$/.test(type))throw Error('图片类型不可用');
              const blob=base64ToBlob(item.base64,type);
              blobUrl=URL.createObjectURL(blob);
              set({src:blobUrl,blob,name:item.name});
            }).catch(()=>{if(active)fail(true)});
            return ()=>{active=false;if(blobUrl)URL.revokeObjectURL(blobUrl)};
          },[workspaceId,roomId,sessionId,seq,offset,id,attempt,visible]);
          if(error)return row(sub(alt+' · 图片不可用或已移动'),btn('重试',()=>{set(null);fail(false);retry(n=>n+1)},'bare'));
          if(!image)return h('div',{ref:holder,style:{marginBlock:8}},sub(alt+(visible?' · 加载图片…':' · 滚动到附近时加载图片')));
          return h('div',{ref:holder,style:{marginBlock:8}},
            h('button',{type:'button',className:'bare',style:{display:'block',maxWidth:'100%',border:0,background:'transparent',padding:0,cursor:'zoom-in'},title:'查看原图',onClick:()=>dialog.current.showModal()},
              h('img',{src:image.src,alt,loading:'lazy',decoding:'async',onError:()=>fail(true),style:{display:'block',maxWidth:'100%',maxHeight:'min(55vh,440px)',borderRadius:10}})),
            h('dialog',{ref:dialog,'aria-label':alt,style:{width:'fit-content',maxWidth:'94vw',maxHeight:'94vh',padding:12},onClick:e=>{if(e.target===dialog.current)dialog.current.close()}},
              h('img',{src:image.src,alt,style:{display:'block',maxWidth:'88vw',maxHeight:'78vh',objectFit:'contain'}}),
              row(sub(alt),grow(),share&&!id&&btn('分享至群文件',async()=>{dialog.current.close();try{share(image.name,await blobToBase64(image.blob))}catch{}},'bare accent'),h('a',{href:image.src,download:image.name},'保存原图'),btn('关闭',()=>dialog.current.close(),'bare'))));
        });
        function* localImages(text){
          for(const match of text.matchAll(/```[\s\S]*?(?:```|$)|`[^`\n]*`|!\[([^\]\n]*)\]\((?:<([^<>\r\n]+?\.(?:png|jpe?g|webp|gif))>|((?!https?:|data:|blob:)[^\s()\r\n]+?\.(?:png|jpe?g|webp|gif)))\)/gi)){
            if(match[1]!==undefined)yield match;
          }
        }
        const normImageUrl=u=>{
          let s=String(u||'').trim().replace(/^<|>$/g,'');
          try{s=decodeURIComponent(s)}catch{}
          return s.replace(/^file:\/\/\/?/i,'').replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').toLowerCase();
        };
        const resolveFiles=(r,files)=>rpc({action:'resolveReferences',workspaceId:r.workspaceId,roomId:r.id,items:files.map(({name,size,lastModified})=>({name,size,lastModified}))});
        const referenceNotice='图片按 DSH 限制校验；加密文档副本单份最多 8 MiB。工作区路径仅引用原件，移动或删除后链接失效。';
        const isImageFile=f=>/^image\//i.test(f.type)||/\.(png|jpe?g|webp|gif)$/i.test(f.name);
        const documentCopy=f=>!isImageFile(f)&&f.size<=8*1024*1024&&/\.(pdf|xlsx|csv|txt|md)$/i.test(f.name);
        // Resolve while the native drop still owns the File objects. Never infer a host path from a filename.
        function draftFiles(files,items){
          const entries=Array.from(items||[]).filter(item=>item.kind==='file');
          return Array.from(files,(file,i)=>{
            const directory=entries[i]?.webkitGetAsEntry?.()?.isDirectory===true;
            if(!directory&&(/^(image\/(png|jpeg|webp|gif))$/i.test(file.type)||/\.(png|jpe?g|webp|gif)$/i.test(file.name)))return file;
            const path=globalThis.__DSH_HOST_PATHS__?.pathFor?.(file);
            if(!path){
              if(directory)throw Error('无法获取文件夹路径，请在 DSH 桌面端拖入本地文件夹。');
              if(!documentCopy(file))throw Error(`无法取得「${file.name}」的本机路径，请在桌面端拖入，或从群文件分享工作区相对路径。`);
              return file;
            }
            if(!/^(?:[a-z]:[\\/]|\/|\\\\)/i.test(path)||/["\r\n\0]/.test(path))throw Error('无法引用此路径，请检查文件名。');
            return {hostPath:path,name:file.name,directory};
          });
        }
        function withDraftPaths(text,queued){
          const refs=queued.filter(f=>f.hostPath).map(f=>'@"'+f.hostPath+'"');
          return refs.length?[text,refs.join(' ')].filter(Boolean).join('\n'):text;
        }
        function readImageFile(file,kind='image'){
          return new Promise((resolve,reject)=>{
            if(!file.size&&kind==='image')return reject(Error(`图片「${file.name}」为空`));
            if(kind==='document'&&file.size>8*1024*1024)return reject(Error(`文档「${file.name}」超过群聊单份加密副本上限 8 MiB，请改用路径引用`));
            const reader=new FileReader();
            reader.onerror=reader.onabort=()=>reject(Error('附件读取失败，请重新粘贴或选择'));
            reader.onload=()=>resolve({kind,name:file.name,base64:reader.result.split(',')[1]});
            reader.readAsDataURL(file);
          });
        }
        let desktopFiles;
        ctx.inject(['remote','remote.desktopFiles'],child=>{
          desktopFiles=child.remote.desktopFiles;
          child.effect(()=>()=>{desktopFiles=undefined});
        });
        const referencePath=(r,f)=>rpc({action:'referencePath',workspaceId:r.workspaceId,roomId:r.id,id:f.id});
        const revealReference=async(r,f)=>{
          const path=await referencePath(r,f);
          if(!desktopFiles)throw Error('当前宿主不支持打开文件位置');
          const result=await desktopFiles.open({path,action:'reveal'},new AbortController().signal);
          if(!result.ok)throw Error('无法打开文件位置，请检查原文件和桌面权限');
        };
        let menuRequest=0;
        const fileMenu=(sessionId,resolvePath)=>async e=>{
          e.preventDefault();e.stopPropagation();
          const request=++menuRequest,node=e.currentTarget,point={x:e.clientX,y:e.clientY};
          if(!point.x&&!point.y){const rect=node.getBoundingClientRect();point.x=rect.left;point.y=rect.bottom}
          try{
            if(!sessionId)throw Error('请先将群聊绑定到工作区会话');
            const path=await resolvePath();
            if(request===menuRequest&&node.isConnected)ctx.contextMenus.open({kind:'file',value:{sessionId,path}},point);
          }catch(err){ctx.contextMenus.notify(err.message||'文件不可用')}
        };
        function ReferenceCard({room:r,file:f,panel=false}){
          const [error,setError]=state('');
          const preview=async()=>{
            setError('');
            try{
              const file=await referencePath(r,f);
              if(!r.anchorId)throw Error('请先将群聊绑定到工作区会话');
              const path=file.replace(/\\/g,'/').split('/').map(x=>encodeURIComponent(x).replace(/%3A/gi,':')).join('/');
              await ctx.sidebarRight.openResource(`dsh-resource://file/session/${encodeURIComponent(r.anchorId)}/${path}`);
            }catch(e){setError(e.message||'原文件不可用，请重新分享')}
          };
          const folder=f.path.split(/[\\/]/).slice(0,-1).join('/')||'工作区根目录';
          return h('div',{className:'rrReference',onContextMenu:panel?undefined:fileMenu(r.anchorId,()=>referencePath(r,f))},btn(h(Fragment,null,h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,{path:f.path,size:20}):icon('files')),
            h('span',{className:'rrDocBody'},h('span',{className:'cut'},f.name),h('small',{className:'cut'},folder))),preview,'rrFileLink',false,{title:'预览原文件 · '+f.path,'aria-label':'预览 '+f.path}),error&&sub(error));
        }
        function TurnFiles({message,workspaceId,roomId,anchorId}){
          const {output,turn,seq}=message,{sessionId,changeSeq,files}=output;
          const [error,setError]=state(''),[busy,setBusy]=state(false),[expanded,expand]=state(false);
          const lang=(zh,en)=>ctx.locale.resolveText({zh,en});
          const verify=index=>rpc({action:'verifyOutput',workspaceId,roomId,seq,index});
          const coords=n=>new URLSearchParams({sessionId,seq:String(n)});
          const act=(index,fn)=>async()=>{
            if(busy)return;
            setBusy(true);setError('');
            try{const verified=await verify(index);await fn(verified)}
            catch(err){setError(err?.message||lang('无法打开，请核对原文件及成员会话是否仍可用。','Check whether the original file and member session are still available.'))}
            finally{setBusy(false)}
          };
          const viewSid=encodeURIComponent(anchorId||sessionId),glyph=path=>h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,{path,size:20}):icon('files'));
          const body=(name,info)=>h('span',{className:'rrDocBody'},h('span',{className:'cut'},name),h('small',{className:'cut'},info));
          const encodePath=p=>p.replace(/\\/g,'/').split('/').map(x=>encodeURIComponent(x).replace(/%3A/gi,':')).join('/');
          const documentCard=(f,i)=>{
            const name=f.path.split(/[\\/]/).pop();
            const open=reveal=>act(i,async verified=>{
              const filePath=verified?.path||f.path;
              if(verified?.mode!=='fallback'){
                const params=coords(f.seq);params.set('index',String(f.index));if(reveal)params.set('action','reveal');
                const res=await fetch('api/present.open?'+params,{method:'POST'});
                if(res.ok)return;
                throw Error(res.status===422?'宿主不支持此打开方式':'原生交付文件打开失败，请核对原件或重试');
              }
              if(!desktopFiles)throw Error(lang('当前宿主不支持打开本地文件','Host desktop file opener is unavailable'));
              const result=await desktopFiles.open({path:filePath,...(reveal?{action:'reveal'}:{})},new AbortController().signal);
              if(!result?.ok)throw Error(lang('无法打开原文件，请核对文件位置与桌面权限','Could not open the original file'));
            });
            return h('div',{key:f.seq+':'+f.index,className:'rrCard',onContextMenu:fileMenu(anchorId||sessionId,async()=>{const v=await verify(i);return v?.path||f.path})},
              btn(h(Fragment,null,glyph(f.path),body(name,f.description||name.split('.').pop().toUpperCase())),act(i,verified=>ctx.sidebarRight.openResource(`dsh-resource://file/session/${viewSid}/${encodePath(verified?.path||f.path)}`)),'rrPreview',busy,{title:f.path,'aria-label':lang('预览 ','Preview ')+name}),
              ib('files',lang('打开所在目录','Show in folder'),open(true),'rrOpen',busy),
              btn('↗',open(false),'rrOpen',busy,{title:lang('用默认应用打开','Open with default application'),'aria-label':lang('打开 ','Open ')+name}));
          };
          return div('rrResults',changeSeq!=null&&h(ChangeCard,{address:changeAddress({workspaceId,roomId,seq,sessionId,changeSeq,turn:output.changeTurn??turn}),anchorId,saved:output.changeSummary,versions:message.versions}),
            files.length>0&&div('rrDocuments',...files.slice(0,expanded?files.length:4).map(documentCard)),
            files.length>4&&btn(expanded?lang('收起','Collapse'):lang(`全部 ${files.length} 个文件`,`All ${files.length} files`),()=>expand(!expanded),'bare'),
            error&&h('small',{role:'status',className:'danger'},error));
        }
        const ReplyMarkdown=memo(function ReplyMarkdown({text,workspaceId,roomId,seq,share}){
          const rawText=String(text??'');
          const found=useMemo(()=>[...localImages(rawText)].map(m=>({offset:m.index,alt:m[1]||'图片',url:(m[2]??m[3]??'').trim()})),[rawText]);
          const sig=useMemo(()=>found.map(x=>`${x.offset}:${x.url}`).join('|'),[found]);
          const [visible,setVisible]=state(()=>!found.length||typeof IntersectionObserver==='undefined');
          const [loaded,setLoaded]=state(()=>({byUrl:new Map(),bySrc:new Map(),failed:[],pending:found.length>0}));
          const [attempt,retry]=state(0),[zoom,setZoom]=state(null),dialog=ref(null),holder=ref(null);
          effect(()=>{
            if(!found.length||visible||!holder.current||typeof IntersectionObserver==='undefined')return;
            const obs=new IntersectionObserver(entries=>{
              if(entries.some(e=>e.isIntersecting)){setVisible(true);obs.disconnect()}
            },{rootMargin:'600px 0px'});
            obs.observe(holder.current);
            return ()=>obs.disconnect();
          },[found.length,visible]);
          effect(()=>{
            if(!found.length){setLoaded({byUrl:new Map(),bySrc:new Map(),failed:[],pending:false});return}
            if(!visible)return;
            let active=true;
            const createdUrls=[];
            setLoaded(old=>old.pending&&!old.failed.length?old:{...old,pending:true,failed:[]});
            Promise.all(found.map(async item=>{
              try{
                const res=await rpc({workspaceId,roomId,seq,offset:item.offset,action:'generatedImage'});
                const type=res.mediaType||'image/'+res.name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
                if(!/^image\/(png|jpeg|webp|gif)$/.test(type))throw Error('图片类型不可用');
                const blob=base64ToBlob(res.base64,type);
                const blobUrl=URL.createObjectURL(blob);
                createdUrls.push(blobUrl);
                return {ok:true,item,src:blobUrl,blob,name:res.name};
              }catch{
                return {ok:false,item};
              }
            })).then(results=>{
              if(!active){for(const u of createdUrls)URL.revokeObjectURL(u);return}
              const byUrl=new Map(),bySrc=new Map(),failed=[];
              for(const r of results){
                if(r.ok){
                  const entry={src:r.src,blob:r.blob,name:r.name,alt:r.item.alt};
                  const unescaped=r.item.url.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g,'$1');
                  byUrl.set(r.item.url,entry);
                  byUrl.set(normImageUrl(r.item.url),entry);
                  byUrl.set(unescaped,entry);
                  byUrl.set(normImageUrl(unescaped),entry);
                  bySrc.set(r.src,entry);
                }else failed.push(r.item.alt);
              }
              setLoaded({byUrl,bySrc,failed,pending:false});
            });
            return ()=>{active=false;for(const u of createdUrls)URL.revokeObjectURL(u)};
          },[workspaceId,roomId,seq,sig,attempt,visible]);
          effect(()=>{
            if(zoom&&dialog.current&&!dialog.current.open)dialog.current.showModal();
          },[zoom]);
          const pathImages=useMemo(()=>found.length?{resolve:url=>(loaded.byUrl.get(url)||loaded.byUrl.get(normImageUrl(url)))?.src}:undefined,[found.length,loaded.byUrl]);
          const labels=labelsByLanguage[ctx.locale.resolveText({zh:'zh',en:'en'})]||labelsByLanguage.en;
          return h(Fragment,null,
            h('div',{ref:holder,className:'rrMarkdown',onClick:e=>{
              const img=e.target?.closest?.('img');
              if(!img||img.closest('button'))return;
              const src=img.getAttribute('src');
              const entry=src&&loaded.bySrc.get(src);
              if(entry){e.preventDefault();setZoom(entry)}
            }},h(MarkdownText,{text:rawText,streaming:false,labels,...(pathImages?{pathImages}:{})})),
            visible&&loaded.pending&&found.length>0&&sub('加载图片中…'),
            visible&&!loaded.pending&&loaded.failed.length>0&&row(sub(`${loaded.failed.join('、')} · 图片不可用或已移动`),btn('重试',()=>retry(n=>n+1),'bare')),
            zoom&&h('dialog',{ref:dialog,'aria-label':zoom.alt,style:{width:'fit-content',maxWidth:'94vw',maxHeight:'94vh',padding:12},onClose:()=>setZoom(null),onClick:e=>{if(e.target===dialog.current)dialog.current.close()}},
              h('img',{src:zoom.src,alt:zoom.alt,style:{display:'block',maxWidth:'88vw',maxHeight:'78vh',objectFit:'contain'}}),
              row(sub(zoom.alt),grow(),share&&btn('分享至群文件',async()=>{dialog.current?.close();try{share(zoom.name,await blobToBase64(zoom.blob))}catch{}},'bare accent'),h('a',{href:zoom.src,download:zoom.name},'保存原图'),btn('关闭',()=>dialog.current?.close(),'bare'))));
        });
        function replyBody(text,props){
          return h(ReplyMarkdown,{text,...props});
        }
        const HistoryRail=memo(function HistoryRail({list,scroll,find,limit}){
          const turns=useMemo(()=>list.filter(m=>m.author==='user'),[list]);
          const turnsRef=ref(turns);turnsRef.current=turns;
          const [current,setCurrent]=state(0),[expanded,expand]=state(false),menu=ref(null);
          const count=turns.length,last=list.at(-1)?.seq;
          effect(()=>{
            const node=scroll.current;if(!node||!count)return;
            let frame=0;
            const measure=()=>{
              frame=0;
              const top=node.getBoundingClientRect().top+Math.min(110,node.clientHeight*.25);
              let seq=last;
              if(node.scrollHeight-node.scrollTop-node.clientHeight>24){
                const rows=node.querySelectorAll('article[data-seq]');
                let a=0,b=rows.length;
                while(a<b){const i=(a+b)>>1;if(rows[i].getBoundingClientRect().top<=top)a=i+1;else b=i}
                seq=Number(rows[Math.max(0,a-1)]?.dataset.seq)||last;
              }
              setCurrent(Math.max(0,turnsRef.current.findLastIndex(x=>x.seq<=seq)));
            };
            const update=()=>{if(!frame)frame=requestAnimationFrame(measure)};
            update();node.addEventListener('scroll',update);window.addEventListener('resize',update);
            return ()=>{node.removeEventListener('scroll',update);window.removeEventListener('resize',update);cancelAnimationFrame(frame)};
          },[count,last,limit]);
          effect(()=>{if(expanded){const el=menu.current?.querySelector('[aria-current=true]');if(el)menu.current.scrollTop=el.offsetTop-menu.current.clientHeight/2}},[expanded]);
          if(!count)return null;
          const selected=Math.min(current,count-1),size=Math.min(42,count),index=Math.round(selected*(size-1)/Math.max(1,count-1));
          return h('nav',{className:'rrHistory','aria-label':'对话历史',onMouseEnter:()=>expand(true),onMouseLeave:()=>expand(false),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))expand(false)},onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();expand(false)}}},
            btn(Array.from({length:size},(_,i)=>h('i',{key:i,className:i===index?'current':''})),()=>expand(true),'ticks',false,{'aria-label':`对话历史，第 ${selected+1} / ${count} 条`,'aria-expanded':expanded}),
            expanded&&h('div',{className:'historyList',ref:menu},sub(`对话历史 · ${count} 条提问与补充`),...turns.map((x,i)=>btn(h(Fragment,null,h('small',null,`#${x.seq} · ${time(x.at)}`),h('span',null,x.text||'附件')),()=>{expand(false);find(x.seq)},'bare',false,{key:x.seq,'aria-current':i===selected,title:x.text.slice(0,300)}))));
        });
        function ChatColumn({children}){
          return h('div',{className:'column rrSized'},children);
        }
        // The native right dock only exists for the foreground Conversation.
        const managerKind='relay-room-manager', managerId=panel+'/manager';
        const managerTitle=()=>ctx.locale.resolveText({zh:'群聊管理',en:'Manage group chats'});
        ctx.effect(()=>ctx.sidebarRightTabs.register({
          id:managerId,kind:managerKind,title:managerTitle,
          guide:[{id:'manage',order:55,title:managerTitle,
            description:()=>ctx.locale.resolveText({zh:'新建群聊，管理成员、权限与资料',en:'Create groups and manage members, permissions and files'}),
            icon:()=>icon('group',18)}]
        }),'relay-room: manager and guide card');
        ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register(
          {name:'sidebar.right.pane.tab',key:managerId},
          ({sessionId})=>h(Manager,{key:sessionId,sessionId})
        )),'relay-room: session management tab');
        function openManager(sessionId){
          const mounted=ctx.sidebarRight.mounted.getSnapshot();
          if(!mounted || (sessionId && mounted!==sessionId))return false;
          try{ctx.sidebarRight.openTab(managerKind);return true}
          catch(error){console.warn('Relay Room: right dock not ready',error);return false}
        }
        const label=()=>ctx.locale.resolveText({zh:'AI 群聊',en:'AI group chat'});
        const links=new Set(), drafts=new Map(), seen=new Map();
        const destinations=new Map();let navigation=0;
        const mount=ctx.sidebarRight.mounted;
        async function go(next){
          const ticket=++navigation;
          if(next.sessionId && next.sessionId!==mount.getSnapshot())await ctx.uiWorkspace.openSession(next.sessionId);
          else if(!next.sessionId && next.workspaceId && !mount.getSnapshot())await ctx.uiWorkspace.openWorkspace(next.workspaceId);
          for(let i=0;i<90 && navigation===ticket;i++){
            await new Promise(requestAnimationFrame);
            const id=mount.getSnapshot();if(!id || (next.sessionId && next.sessionId!==id))continue;
            destinations.set(id,next);
            if(openManager(id)){links.forEach(fn=>fn(id,next));return}
          }
        }
        // Filter rows only. Never open, archive or mark a Session read to change visibility.
        const visibility=new Map(),releasedSessions=new Set();
        // The host combines independent providers and exposes no action filter.
        // Keep the original session handler; never reuse it for a room anchor.
        const sessionDelete=item=>/^(删除会话|Delete session|Delete conversation|Удалить сессию)$/iu.test(item.textContent.trim().replace(/(?:…|\.\.\.)$/,'').trim());
        const singleMove=item=>/^(移动到工作区|移至工作区|Move to workspace|Move session to workspace|Переместить в рабочую область)(?:…|\.\.\.)?$/iu.test(item.textContent.trim());
        const managedSession=id=>isRoom(id)||(id?.startsWith(DM_PREFIX)&&!releasedSessions.has(id));
        const sessionTarget=()=>{
          const t=ctx.contextMenus.active.getSnapshot();
          return ['session','sessionHeader'].includes(t?.kind)?t.value?.sessionId:null;
        };
        for(const target of ['session','sessionHeader'])ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.delete.'+target,target,order:700,
          resolve:({sessionId})=>isRoom(sessionId)?[{
            id:'relay-room-delete',label:ctx.locale.resolveText({zh:'删除群聊',en:'Delete group chat'}),
            danger:true,afterContent:true,separatorBefore:true,icon:{key:'relay-room.delete'},
            failureLabel:'无法打开群聊解散确认',run:()=>go({sessionId,dissolve:true})
          }]:[]
        }));
        ctx.effect(()=>ctx.slots.inject('contextMenu.icon',()=>ctx.slots.register({name:'contextMenu.icon',key:'relay-room.delete'},()=>
          h('svg',{width:15,height:15,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeLinecap:'round','aria-hidden':true},h('path',{d:'M2 4h12M6 4V2h4v2M4 4l.6 10h6.8L12 4M7 7v4m2-4v4'})))));
        ctx.effect(()=>{
          const hidden=new Map();
          const restore=node=>{node.style.display=hidden.get(node);hidden.delete(node)};
          function sync(){
            const sid=sessionTarget(),next=new Set();
            if(sid)for(const menu of document.querySelectorAll('[data-context-menu][role="menu"]:not([aria-hidden="true"]):not([data-menu-phase="dismiss"]):not([data-menu-phase="replace"])')){
              const buttons=[...menu.querySelectorAll('button[role="menuitem"]')];
              if(managedSession(sid))for(const button of buttons.filter(singleMove))next.add(button);
              const rows=buttons.filter(sessionDelete);
              const keep=isRoom(sid)?null:rows.find(x=>!x.matches(':disabled,[aria-disabled="true"]'))||rows[0];
              for(const item of rows)if(item!==keep){
                next.add(item);
                const prev=item.previousElementSibling;
                if(prev?.getAttribute('role')==='separator')next.add(prev);
              }
            }
            for(const node of hidden.keys())if(!next.has(node))restore(node);
            for(const node of next)if(!hidden.has(node)){hidden.set(node,node.style.display);node.style.display='none'}
          }
          const observer=new MutationObserver(sync);
          function watch(){
            observer.disconnect();
            if(sessionTarget())observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled','aria-disabled','aria-hidden','data-menu-phase']});
            sync();
          }
          const unsubscribe=ctx.contextMenus.active.subscribe(watch);watch();
          function redirect(e){
            const sid=sessionTarget();
            if(!managedSession(sid))return;
            if(e.type==='keydown'&&(!['Enter',' '].includes(e.key)||e.isComposing))return;
            const item=e.target?.closest?.('[role="menuitem"]');
            if(!item?.closest('[data-context-menu]')||item.matches(':disabled,[aria-disabled="true"]'))return;
            if(singleMove(item)){
              e.preventDefault();e.stopImmediatePropagation();ctx.contextMenus.close();
              ctx.contextMenus.notify?.(isRoom(sid)?'请使用「移动整个群聊」迁移群聊与关联会话':'群成员私聊随群聊整体迁移，请从群聊入口选择「移动整个群聊」');
              return;
            }
            if(!isRoom(sid)||!sessionDelete(item))return;
            e.preventDefault();e.stopImmediatePropagation();ctx.contextMenus.close();
            go({sessionId:sid,dissolve:true}).catch(err=>ctx.contextMenus.notify(err.message));
          }
          const types=['click','keydown'];
          for(const type of types)window.addEventListener(type,redirect,true);
          return ()=>{unsubscribe();observer.disconnect();for(const node of hidden.keys())restore(node);for(const type of types)window.removeEventListener(type,redirect,true)};
        },'relay-room: workspace delete redirects to disband preview');
        const events=new Map(),pendingActions=new Map();
        const dmPending=new Map();
        async function sessionsApi(path,body){
          const res=await fetch('session-manager/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          const data=await res.json().catch(()=>null);
          if(!res.ok||!data?.ok)throw Error(data?.error||'会话管理插件不可用，未能完成解散');
          return data.result;
        }
        async function privateChat(room,m,fail){
          if(!m||m.removed||room.archived)return;
          if(dmPending.has(m.id))return;
          const start=mount.getSnapshot(),ticket=++navigation;
          dmPending.set(m.id,true);
          try{
            const {sessionId}=await rpc({action:'privateSession',workspaceId:room.workspaceId,roomId:room.id,id:m.id});
            await ctx.sessions.refresh();
            if(ticket===navigation&&start===mount.getSnapshot())ctx.uiWorkspace.openSession(sessionId);
          }catch(err){fail(err.message)}finally{dmPending.delete(m.id)}
        }
        const face=(r,m,fail,view)=>btn(avatar(m.name),()=>privateChat(r,m,fail),'face',m.removed||r.archived,{title:`与 ${m.name} 私聊 · 右键查看成员设置与历史`,'aria-label':`与 ${m.name} 私聊`,onContextMenu:e=>{e.preventDefault();e.stopPropagation();view('member',m)}});
        async function enter(room,action){
          const id=room.anchorId;
          if(!id)throw Error(room.linkError||'群聊入口尚未创建');
          if(!ctx.sessions.list.getSnapshot().byId[id]||ctx.sessions.list.getSnapshot().byId[id].blank)await ctx.sessions.refresh();
          if(!ctx.sessions.list.getSnapshot().byId[id])throw Error('工作区会话尚未同步，请刷新后重新打开');
          if(action)pendingActions.set(id,action);
          if(mount.getSnapshot()!==id)ctx.uiWorkspace.openSession(id);
          if(events.has(id)&&pendingActions.has(id)){events.get(id)(pendingActions.get(id));pendingActions.delete(id)}
        }
        const cleanNick=(list,raw)=>{
          const cleaned=String(raw||'').replace(/[^\p{L}\p{N}_-]+/gu,'').slice(0,24);
          const base=cleaned&&!/^(all|user|system)$/i.test(cleaned)?cleaned:memberName(list);
          const taken=n=>list.some(m=>(m.handle||m.name||'').toLowerCase()===n.toLowerCase());
          if(!taken(base))return base;
          for(let i=2;i<100;i++){const s='_'+i,c=base.slice(0,32-s.length)+s;if(!taken(c))return c}
          return memberName(list);
        };
        let menuSnap={workspaces:[],version:0,at:0},catalogInflight=null;
        const menuSubs=new Set(),watchers=new Map(),catalogListeners=new Set();
        const menuStore={getSnapshot:()=>menuSnap,subscribe(fn){menuSubs.add(fn);return ()=>menuSubs.delete(fn)}};
        function publishMenu(workspaces){
          if(!Array.isArray(workspaces))return;
          menuSnap={workspaces,version:menuSnap.version+1,at:Date.now()};
          for(const fn of menuSubs)fn();
        }
        async function refreshCatalog(force=false){
          if(!force&&catalogInflight)return catalogInflight;
          const task=rpc({action:'catalog'}).then(data=>{
            const workspaces=data?.workspaces||[];
            syncVisibility(workspaces.flatMap(w=>w.rooms),data?.releasedSessions);
            publishMenu(workspaces);
            for(const notify of catalogListeners)notify(data);
            return menuSnap;
          }).catch(()=>menuSnap).finally(()=>{if(catalogInflight===task)catalogInflight=null});
          catalogInflight=task;return task;
        }
        const refreshMenu=refreshCatalog;
        for(const [key,glyph] of [['relay-room.group','group'],['relay-room.create','createGroup'],['relay-room.branch','branch'],['relay-room.manage','settings']]){
          ctx.effect(()=>ctx.slots.inject('contextMenu.icon',()=>ctx.slots.register({name:'contextMenu.icon',key},()=>icon(glyph,15))),'relay-room: menu icon '+key);
        }
        async function ensureWorkspaceEnabled(workspaceId){
          let list=menuStore.getSnapshot().workspaces;
          if(!list.length)list=(await refreshCatalog()).workspaces;
          const w=list.find(x=>x.id===workspaceId);
          if(w&&!w.enabled){
            await rpc({action:'enable',workspaceId,enabled:true});
            await refreshCatalog(true);
          }
        }
        async function openCreateWorkspace(workspaceId){
          await ensureWorkspaceEnabled(workspaceId);
          await go({workspaceId,create:true});
        }
        async function openCreateFromBranch(sessionId){
          const wsItems=ctx.workspaces.list.getSnapshot().items;
          const targetWsId=wsItems.find(x=>x.sessionIds?.includes(sessionId))?.workspaceId||menuStore.getSnapshot().workspaces[0]?.id||wsItems[0]?.workspaceId;
          if(!targetWsId)throw Error('请先在 DSH 中添加工作区');
          await ensureWorkspaceEnabled(targetWsId);
          await go({workspaceId:targetWsId,sessionId,create:true,importBranch:sessionId});
        }
        async function openImportToRoom(sessionId){
          const wsItems=ctx.workspaces.list.getSnapshot().items;
          const targetWsId=wsItems.find(x=>x.sessionIds?.includes(sessionId))?.workspaceId||menuStore.getSnapshot().workspaces[0]?.id||wsItems[0]?.workspaceId;
          await go({workspaceId:targetWsId,sessionId,importToRoom:sessionId});
        }
        async function quickImportBranch(workspaceId,room,sourceSessionId,customName='',agentPreset=''){
          try{
            const res=await rpc({action:'quickImport',workspaceId,roomId:room.id,sourceSessionId,agentPreset,...(customName.trim()?{name:customName.trim()}:{}),opId:newKey()});
            await Promise.allSettled([ctx.sessions.refresh(),refreshCatalog(true)]);
            const name=res?.member?.name||'分支成员';
            ctx.contextMenus.notify(`已将对话分支作为成员「${name}」导入「${room.name}」`,true,{
              label:'打开群聊',
              failureLabel:'打开群聊失败',
              run:()=>enter(res?.room||room),
            });
            return res;
          }catch(err){
            ctx.contextMenus.notify(err?.message||`导入分支到「${room.name}」失败`,false);
            throw err;
          }
        }
        function roomsForImport(sourceWsId){
          const list=menuStore.getSnapshot().workspaces.filter(w=>w.enabled);
          const rows=[];
          for(const w of list){
            for(const r of w.rooms||[]){
              if(r.archived)continue;
              rows.push({ws:w,room:r,crossWorkspace:Boolean(sourceWsId&&w.id!==sourceWsId)});
            }
          }
          return rows.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
        }
        async function ensureMenuFresh(signal){
          if(menuSnap.version===0){
            await Promise.race([refreshCatalog(),new Promise(ok=>signal?.addEventListener('abort',ok,{once:true}))]);
          }else if(Date.now()-menuSnap.at>4000){
            void refreshCatalog();
          }
        }
        ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.workspace',target:'workspace',order:340,
          observe:()=>[menuStore,ctx.workspaces.list],
          resolve:async({workspaceId},signal)=>{
            await ensureMenuFresh(signal);
            return [
              {id:'relay-room-create',label:ctx.locale.resolveText({zh:'新建群聊',en:'New group chat'}),icon:{key:'relay-room.create'},failureLabel:'无法打开新建群聊',run:()=>openCreateWorkspace(workspaceId)},
              {id:'relay-room-manage',label:ctx.locale.resolveText({zh:'管理群聊',en:'Manage group chats'}),icon:{key:'relay-room.manage'},failureLabel:'无法打开群聊管理',run:()=>go({workspaceId})},
            ];
          },
        }));
        for(const target of ['session','sessionHeader'])ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.'+target,target,order:340,
          observe:()=>[menuStore,ctx.workspaces.list,ctx.sessions.list],
          resolve:async({sessionId},signal)=>{
            if(!sessionId)return [];
            if(isRoom(sessionId)){
              await ensureMenuFresh(signal);
              const source=menuSnap.workspaces.find(w=>w.rooms.some(r=>r.anchorId===sessionId));
              const targets=menuSnap.workspaces.filter(w=>w.id!==source?.id&&!w.error&&w.path);
              const result=[{id:'relay-room-manage',label:ctx.locale.resolveText({zh:'管理群聊',en:'Manage group chat'}),icon:{key:'relay-room.manage'},failureLabel:'无法打开群聊管理',run:()=>go({sessionId})}];
              if(source&&targets.length)result.push({id:'relay-room-move',label:'移动整个群聊',icon:{key:'relay-room.branch'},children:targets.map(w=>({id:'move-'+w.id,label:w.title||w.path,failureLabel:'无法打开迁移确认',run:()=>go({sessionId,moveTarget:w.id})}))});
              return result;
            }
            if(sessionId.startsWith(DM_PREFIX)&&!releasedSessions.has(sessionId)){
              return [{id:'relay-room-manage',label:label()+' · 群聊管理',icon:{key:'relay-room.group'},failureLabel:'无法打开群聊管理',run:()=>go({sessionId})}];
            }
            const row=ctx.sessions.list.getSnapshot().byId[sessionId];
            if(row?.origin==='subagent'||row?.origin==='side')return [];
            await ensureMenuFresh(signal);
            const unavailable=Boolean(row?.blank||row?.archived);
            return [{
              id:'relay-room',
              label:label(),
              icon:{key:'relay-room.group'},
              children:[
                {id:'create-from-branch',label:unavailable?'新建群聊（当前对话暂无已完成内容）':'新建群聊（导入当前对话分支）',icon:{key:'relay-room.create'},disabled:unavailable,failureLabel:'无法新建群聊并导入分支',run:()=>openCreateFromBranch(sessionId)},
                {id:'import-to-room',label:unavailable?'导入分支到已有群聊（当前对话暂无已完成内容）':'导入分支到已有群聊…',icon:{key:'relay-room.branch'},disabled:unavailable,failureLabel:'无法打开目标群聊选择',run:()=>openImportToRoom(sessionId)},
                {id:'manage',label:'打开群聊管理',icon:{key:'relay-room.manage'},separatorBefore:true,failureLabel:'无法打开群聊管理',run:()=>go({sessionId})},
              ],
            }];
          },
        }));
        const register=(slot,opts,view)=>ctx.slots.inject(slot,()=>ctx.slots.register({name:slot,...opts},view));
        // Native tools can create the first room without mounting any room UI.
        ctx.effect(()=>{
          let timer,disposed=false,running=false,known=new Set(),lastStamp='',retryAt=0,delay=0;
          void refreshCatalog();
          async function poll(){
            if(disposed||running||document.hidden)return;
            clearTimeout(timer);running=true;
            let interval=2500;
            try{
              const index=await rpc({action:'roomIndex'});
              if(disposed)return;
              const activeSet=new Set(index.active),anchors=index.anchors.filter(isRoom);
              for(const [notify,id] of watchers)notify(activeSet.has(id));
              if(activeSet.size&&watchers.size)interval=900;
              const added=anchors.some(id=>!known.has(id));
              const changed=added||known.size!==anchors.length||(index.stamp!=null&&index.stamp!==lastStamp);
              if(changed){
                known=new Set(anchors);
                if(index.stamp!=null)lastStamp=index.stamp;
                void refreshCatalog(true);
              }
              const missing=()=>{
                const rows=ctx.sessions.list.getSnapshot().byId;
                return anchors.some(id=>!rows[id]||rows[id].blank);
              };
              if(!missing()){delay=retryAt=0;return}
              if(!added&&Date.now()<retryAt)return;
              delay=Math.min(60000,delay?delay*2:1000);retryAt=Date.now()+delay;
              await ctx.sessions.refresh();
              if(!disposed&&missing())interval=delay;
            }catch{interval=5000}
            finally{running=false;if(!disposed&&!document.hidden)timer=setTimeout(poll,Math.min(interval,5000))}
          }
          function visible(){clearTimeout(timer);if(!document.hidden)poll()}
          document.addEventListener('visibilitychange',visible);poll();
          return ()=>{disposed=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visible)};
        },'relay-room: synchronize native workspace rows');
        function RoomActivity({sessionId}){
          const [working,setWorking]=state(false);
          effect(()=>{
            watchers.set(setWorking,sessionId);
            return ()=>{watchers.delete(setWorking)};
          },[sessionId]);
          return working&&StateDot?h('span',{role:'status',title:'群成员正在工作','aria-label':'群成员正在工作',style:{display:'inline-flex'}},h(StateDot,{state:'ongoing'})):null;
        }
        register('sidebar.session.row.leading',{id:panel+'.activity',order:-100},({sessionId})=>isRoom(sessionId)?h(RoomActivity,{sessionId,key:sessionId}):null);
        // Project only the visible request through DSH's own message renderer.
        // The underlying source stays non-human, including on replay.
        ctx.inject(['uiConversation'],scope=>scope.effect(()=>scope.uiConversation.events.register({
          kind:'relay-room-input',target:'chat',
          match(event){
            if(event.type!=='user/message')return null;
            const source=event.data.source;
            return source?.kind==='relay-room'&&source.form==='relay'&&typeof source.display?.text==='string'
              ?{id:String(event.data.id),role:'start',exclusive:true}:null;
          },
          start(_, {event}){
            const {source,id,content}=event.data,{channel,from,text}=source.display;
            const label=channel==='public'?`群聊 · ${from}`:'私聊';
            return {kind:'user',messageId:id,seq:event.seq,time:event.time,source,
              content:[{type:'text',text:label+'\n'+text},...content.filter(x=>x.type==='image')]};
          },
          update:c=>c.state,
          buildViewNode(c){return c.state?{key:c.key,kind:'user',id:c.id,target:'chat',anchorSeq:c.state.seq,
            location:c.start.location,visibility:'visible',groupTree:'exchange',data:c.state}:null}
        })));
        // Add a sibling to the native reply, never replace its text, actions or tools.
        const imageKind='relay-room-member-image';
        register('conversation.chat.node',{key:imageKind},({node,sessionId})=>{
          if(!sessionId?.startsWith('relay-dm-'))return null;
          return h(Fragment,null,...node.data.images.map(({offset,alt})=>h(ChatImage,{
            key:sessionId+':'+node.data.seq+':'+offset,sessionId,seq:node.data.seq,offset,alt
          })));
        });
        ctx.inject(['uiConversation'],scope=>scope.effect(()=>scope.uiConversation.events.register({
          kind:imageKind,target:'chat',
          match(event){
            if(event.type!=='assistant/message')return null;
            const text=event.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('');
            return text.includes('![')&&/antigravity-cli[\\/]brain[\\/]/i.test(text)?{id:String(event.seq),role:'start'}:null;
          },
          start(_, {event}){
            const text=event.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('');
            const images=[...localImages(text)].filter(m=>/antigravity-cli[\\/]brain[\\/]/i.test(m[0])).map(m=>({offset:m.index,alt:m[1]||'生成图片'}));
            return {seq:event.seq,images};
          },
          update:c=>c.state,
          buildViewNode(c){return c.state?.images.length?{key:c.key,kind:imageKind,id:c.id,target:'chat',anchorSeq:c.state.seq+0.01,
            location:c.start.location,visibility:'visible',groupTree:'turn',data:c.state}:null}
        })));
        const dmStyle=document.createElement('style');
        function syncVisibility(rooms,released){
          let dirty=false;
          for(const r of rooms||[]){
            if(!/^[a-f0-9-]{36}$/.test(r.id))continue;
            const old=visibility.get(r.id),rev=r.rev??0;
            if(old&&old.rev>=rev)continue;
            const show=(r.settings??r).hidePrivateSessions===false;
            visibility.set(r.id,{rev,show});
            if(show!==!!old?.show)dirty=true;
          }
          for(const id of released||[]){
            if(isDmId(id)&&!releasedSessions.has(id)){
              releasedSessions.add(id);dirty=true;
            }
          }
          if(!dirty&&dmStyle.textContent)return;
          const exceptions=[
            ...[...visibility].filter(([,v])=>v.show).map(([id])=>`[data-row-key^="session:${DM_PREFIX}${id}-"]`),
            ...[...releasedSessions].map(id=>`[data-row-key="session:${id}"]`),
          ];
          dmStyle.textContent=`[role="treeitem"][data-row-key^="session:${DM_PREFIX}"]${exceptions.length?`:not(${exceptions.join(',')})`:''}{display:none!important}`;
        }
        ctx.effect(()=>{
          syncVisibility([]);document.head.appendChild(dmStyle);
          void refreshCatalog();
          return ()=>dmStyle.remove();
        },'relay-room: private session visibility');
        ctx.effect(()=>{
          const style=document.createElement('style');
          style.textContent=`
            .rrChannel{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;flex:none;font:inherit;font-size:12px;line-height:20px;padding:1px 6px;border-radius:6px;background:color-mix(in srgb,currentColor 6%,transparent);-webkit-app-region:no-drag}
            .rrChannel button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0 2px;border-radius:3px}
            .rrChannel button:hover,.rrChannel button:focus-visible{text-decoration:underline;background:color-mix(in srgb,currentColor 9%,transparent)}
            .rrChannel [aria-current]{font-weight:600}
          `;
          document.head.appendChild(style);
          return ()=>style.remove();
        },'relay-room: channel navigation');
        register('conversation.session.header.actions',{id:panel+'.channel',order:-100},({sessionId})=>{
          if(releasedSessions.has(sessionId))return null;
          const roomId=dmRoomId(sessionId);
          if(!roomId&&!isRoom(sessionId))return null;
          const group=ctx.locale.resolveText({zh:'群聊',en:'Group'});
          const direct=ctx.locale.resolveText({zh:'私聊',en:'Private'});
          const back=ctx.locale.resolveText({zh:'返回所属群聊',en:'Return to group'});
          const current=h('span',{'aria-current':'page'},roomId?direct:group);
          return h('span',{className:'rrChannel'},roomId&&btn('← '+group,e=>{
            e.stopPropagation();
            ++navigation;
            enter({anchorId:ANCHOR_PREFIX+roomId}).catch(err=>ctx.contextMenus.notify(err.message));
          },'',false,{title:back,'aria-label':back}),roomId&&h('span',{'aria-hidden':true,style:{opacity:.45}},'/'),current);
        });
        function MemberHistory({sessionId}){
          const [data,set]=state(null),[error,fail]=state(''),[expanded,toggleOpen]=state(false),[older,prepend]=state([]);
          const scroll=ref(null),follow=ref(true);
          effect(()=>{
            let disposed=false,timer,since;
            async function tick(){
              try{
                const result=await rpc({action:'memberHistory',sessionId,since,includeStatus:true});
                if(disposed)return;
                if(result){since=result.etag;set(result);fail('');prepend([])}
                if(result?.legacy||!result)timer=setTimeout(tick,15000);
              }catch(e){if(!disposed){set(null);fail(e.message)}}
            }
            tick();return ()=>{disposed=true;clearTimeout(timer)}
          },[sessionId]);
          React.useLayoutEffect(()=>{if(scroll.current&&follow.current)scroll.current.scrollTop=scroll.current.scrollHeight},[data,expanded]);
          if(data?.historical)return sub(`历史会话 · 第 ${data.generation} 代。当前成员使用第 ${data.current} 代，此处对话不会转发到群内。`);
          if(!data||!data.legacy)return null;
          const rows=[...older.flatMap(page=>page.rows),...data.rows];
          async function earlier(){
            try{const page=await rpc({action:'memberHistory',sessionId,before:rows[0].seq});
              if(page.etag===data.etag)prepend(prev=>prev.some(p=>p.rows[0]?.seq===page.rows[0]?.seq)?prev:[page,...prev]);
            }catch(e){fail(e.message)}
          }
          return h('section',{'aria-label':'成员群内问答',style:{flex:'0 0 auto',width:'100%',maxWidth:840,margin:'0 auto',padding:'6px 16px',boxSizing:'border-box',borderBottom:'1px solid var(--dsw-alias-border-l1)',color:'var(--dsw-alias-label-primary)',fontSize:14}},
            error&&h('small',{role:'alert',style:{display:'block',opacity:.75}},'群内记录不可用：'+error),
            h('button',{type:'button',onClick:()=>toggleOpen(!expanded),'aria-expanded':expanded,style:{color:'inherit',cursor:'pointer',background:'none',border:0,padding:'7px 0',font:'inherit'}},`${expanded?'▾':'▸'} ${data.room} · 旧版群聊记录`),
            expanded&&h('div',{ref:scroll,onScroll:e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<48},style:{maxHeight:'36vh',overflowY:'auto',overscrollBehavior:'contain',lineHeight:1.65,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},
              (older[0]||data).more&&btn('更早的问答',earlier),
              ...rows.map(x=>h('article',{key:x.seq,style:{margin:'8px 10px 14px 0',padding:'8px 12px',background:x.mine?'var(--dsw-alias-bg-layer-1)':'transparent',borderRadius:12}},
                h('strong',null,x.name),h('small',{style:{opacity:.65}},`  ·  #${x.seq}  ${time(x.at)}`),markdown(x.text),
                x.files.map((f,i)=>h('small',{key:i},'附件：'+f)),x.requests?.map((text,i)=>h('blockquote',{key:i,style:{margin:'6px 0',paddingLeft:12,borderLeft:'2px solid var(--dsw-alias-border-l1)'}},`发给 ${data.name} 的请求：${text}`)))),
              data.live!=null&&h('article',null,data.name+' · 回答中…\n'+data.live)),
            expanded&&h('small',{style:{opacity:.7}},'仅列出升级前的公开记录。新群聊与私聊使用下方同一个原生会话。'));
        }
        // This host exposes the occurrence identity on the conversation body, not
        // the root-scoped frame props. Never infer it from another focused panel.
        register('conversation.hero.frame',{id:panel,order:1,children:{'relay-room.member-composer':{kind:'single',scope:'session'}}},function RoomFrame({children,SessionProvider,renderSlot,useSessionStatus}){
          const marker=ref(null),[id,setId]=state(null);
          React.useLayoutEffect(()=>{
            const body=marker.current?.closest('[data-conversation-content]');if(!body)return;
            const sync=()=>{const sid=body.dataset.conversationSession;setId(body.dataset.conversationVariant==='main'&&(isRoom(sid)||sid?.startsWith('relay-dm-'))?sid:null)};
            sync();const observer=new MutationObserver(sync);observer.observe(body,{attributes:true,attributeFilter:['data-conversation-session','data-conversation-variant']});
            return ()=>observer.disconnect();
          },[]);
          return h(Fragment,null,h('span',{ref:marker,hidden:true}),id?.startsWith('relay-dm-')&&!releasedSessions.has(id)&&h(MemberHistory,{sessionId:id,key:id}),isRoom(id)?h(Manager,{sessionId:id,central:true,key:id,seat:{SessionProvider,renderSlot,useSessionStatus}}):children);
        });
        register('conversation.chat.selection-actions',{id:panel,order:120},({readText,clearSelection,dismiss,sessionId})=>btn(label(),()=>{const text=readText();if(text){clearSelection();dismiss();go({sessionId,quote:text})}},'',false,{title:'把选中文本带入群聊草稿',onMouseDown:e=>e.preventDefault(),style:{font:'inherit',color:'inherit',cursor:'pointer',padding:'2px 6px',background:'transparent',border:0}}));
        const active=r=>['running','waiting','paused','stopping'].includes(r?.run?.status);
        const newKey=()=>crypto.randomUUID();
        const roomStreams=new Map();
        function reuseMessages(prev,next){
          if(!prev||!next?.messages||!prev.messages?.length)return next;
          if(prev.historyEpoch==null||prev.historyEpoch!==next.historyEpoch)return next;
          if(next.messages.length<prev.messages.length)return next;
          for(let i=0;i<prev.messages.length;i++)if(prev.messages[i]?.seq!==next.messages[i]?.seq)return next;
          if(next.messages.length===prev.messages.length)return {...next,messages:prev.messages};
          const merged=prev.messages.slice();
          for(let i=prev.messages.length;i<next.messages.length;i++)merged.push(next.messages[i]);
          return {...next,messages:merged};
        }
        function mergeRoom(prev,next){
          if(!next)return null;
          if(next.delta==='live'){
            if(!prev||prev.rev!==next.rev||prev.historyEpoch!==next.historyEpoch)return null;
            return {...prev,etag:next.etag,historyEpoch:next.historyEpoch,live:next.live,memberJobs:next.memberJobs};
          }
          if(next.delta==='patch'){
            if(!prev||(prev.messages?.length||0)!==next.afterSeq||prev.historyEpoch!==next.historyEpoch)return null;
            const messages=next.messagesAppend.length?[...prev.messages,...next.messagesAppend]:prev.messages;
            const {delta,afterSeq,messagesAppend,...rest}=next;
            return {...rest,messages};
          }
          return reuseMessages(prev,next);
        }
        function publishRoom(workspaceId,roomId,r){
          if(!r||!workspaceId||!roomId)return;
          const entry=roomStreams.get(`${workspaceId}:${roomId}`);
          const resolved=mergeRoom(entry?.room,r);
          if(!resolved)return;
          syncVisibility([resolved]);
          if(resolved.anchorId&&resolved.live)for(const [notify,id] of watchers)if(id===resolved.anchorId)notify(resolved.live.length>0);
          if(!entry||(entry.room&&resolved.rev<entry.room.rev))return;
          entry.room=resolved;
          for(const sub of entry.subs)sub.onRoom(resolved);
          if(entry.timer&&resolved.run?.status==='running')entry.visible();
        }
        function subscribeRoom(workspaceId,roomId,subscriber){
          const key=`${workspaceId}:${roomId}`;
          let entry=roomStreams.get(key);
          if(!entry){
            entry={room:null,subs:new Set(),timer:null,fetching:false,ended:false,visible:null};
            const tick=async()=>{
              if(entry.ended||entry.fetching)return;
              entry.timer=null;
              const locked=[...entry.subs].some(s=>s.locked?.());
              if(!locked&&!document.hidden){
                entry.fetching=true;
                const prev=entry.room;
                try{
                  const query={workspaceId,roomId,action:'get',since:prev?.etag};
                  if(prev&&prev.rev!=null&&prev.historyEpoch!=null){
                    query.knownRev=prev.rev;
                    query.historyEpoch=prev.historyEpoch;
                    query.afterSeq=prev.messages?.length||0;
                  }
                  let next=await rpc(query);
                  if(next&&next.delta&&!mergeRoom(prev,next)){
                    next=await rpc({workspaceId,roomId,action:'get'});
                  }
                  if(!entry.ended&&entry.room===prev&&next)publishRoom(workspaceId,roomId,next);
                }catch(e){
                  if(!entry.ended)for(const s of entry.subs)s.onError?.(e);
                }finally{entry.fetching=false}
              }
              const hasLiveMemberJobs=entry.room?.memberJobs?.some(j=>j.status==='running'||j.status==='stopping');
              if(!entry.ended)entry.timer=setTimeout(tick,active(entry.room)?650:hasLiveMemberJobs?2000:4000);
            };
            entry.visible=()=>{if(!document.hidden&&entry.timer!=null){clearTimeout(entry.timer);tick()}};
            document.addEventListener('visibilitychange',entry.visible);
            roomStreams.set(key,entry);
            tick();
          }
          entry.subs.add(subscriber);
          if(entry.room)subscriber.onRoom(entry.room);
          return ()=>{
            entry.subs.delete(subscriber);
            if(entry.subs.size)return;
            entry.ended=true;
            clearTimeout(entry.timer);
            document.removeEventListener('visibilitychange',entry.visible);
            if(roomStreams.get(key)===entry)roomStreams.delete(key);
          };
        }
