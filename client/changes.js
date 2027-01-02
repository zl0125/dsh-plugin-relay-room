        // DSH ReviewTab reads its dock's Session, not the one encoded in the URI.
        // Keep the dock on the room, but resolve every read against the verified public turn.
        const changeKind='relay-room-changes',changePrefix=`dsh-resource://${changeKind}/`;
        function changeAddress({workspaceId,roomId,seq,sessionId,changeSeq,turn}){
          return changePrefix+[workspaceId,roomId,seq,sessionId,changeSeq,turn].map(encodeURIComponent).join('/');
        }
        function changeSource(address){
          if(!address?.startsWith(changePrefix))return;
          try{
            const parts=address.slice(changePrefix.length).split('/').map(decodeURIComponent);
            const [workspaceId,roomId,seq,sessionId,changeSeq,turn]=parts;
            if(parts.length!==6||!workspaceId||!roomId||!sessionId||![seq,changeSeq,turn].every(x=>/^\d+$/.test(x)&&Number.isSafeInteger(+x))||+turn<1)return;
            return {workspaceId,roomId,seq:+seq,sessionId,changeSeq:+changeSeq,turn:+turn};
          }catch{return undefined}
        }
        async function verifiedChange(address,signal,review=false,diffIndex){
          const source=changeSource(address);
          if(!source)throw Error('无效的改动地址');
          const {workspaceId,roomId,seq,sessionId,changeSeq,turn}=source;
          const v=await rpc({action:'verifyOutput',workspaceId,roomId,seq,review,diffIndex},signal);
          if(v.sessionId!==sessionId||v.changeSeq!==changeSeq||v.turn!==turn)throw Error('成员改动记录不匹配，请刷新群聊并确认插件已重载');
          return {record:v,query:new URLSearchParams({sessionId,seq:String(changeSeq)})};
        }
        async function readChanges(address,signal,index,file){
          const summary=index==null,nativeIndex=file?.index??index;
          const {record,query}=await verifiedChange(address,signal,true,nativeIndex);
          if(record.mode==='missing')return {missing:true};
          if(record.mode==='saved'){
            if(summary)return record.summary;
            if(record.summary.files[index]?.path!==file.path||record.summary.files[index]?.index!==nativeIndex)throw Error('历史差异与所选文件不匹配');
            if(file.binary||file.oversized)return {kind:file.binary?'binary':'oversized'};
            if(record.diff){
              if(record.diff.path!==file.path)throw Error('已保存差异与所选文件不匹配');
              return record.diff;
            }
            try{await verifiedChange(address,signal)}catch{return {missing:true}}
          }
          if(!summary)query.set('index',String(nativeIndex));
          const res=await fetch('api/changes.'+(summary?'summary':'diff')+'?'+query,{signal});
          if(res.status===404)return {missing:true};
          if(!res.ok)throw Error(`无法读取成员${summary?'改动记录':'历史差异'}（${res.status}），请核对原会话与快照`);
          const data=await res.json();
          if(summary){
            if(data.turn!==changeSource(address).turn||!Array.isArray(data.files)||!data.files.every(f=>typeof f.path==='string'))throw Error('改动轮次或文件列表不匹配');
          }else if(data.path?.replaceAll('\\','/')!==file.path.replaceAll('\\','/')||!['text','binary','oversized'].includes(data.kind)||data.kind==='text'&&!Array.isArray(data.hunks))throw Error('历史差异与所选文件不匹配');
          return data;
        }
        function useChangeData(address,index,file,saved){
          const [result,set]=state(null),[attempt,retry]=state(0);
          const key=JSON.stringify([address,index,file?.path,attempt]);
          effect(()=>{
            if(saved)return;
            const c=new AbortController();
            readChanges(address,c.signal,index,file).then(data=>{if(!c.signal.aborted)set({key,data})},err=>{if(!c.signal.aborted)set({key,error:err.message||'读取失败'})});
            return ()=>c.abort();
          },[key,saved]);
          if(saved)return [saved];
          if(result?.key!==key)return [null,sub('正在读取改动…')];
          return result.error?[null,row(sub(result.error),btn('重试',()=>retry(n=>n+1),'bare'))]:[result.data];
        }
        const changeCounts=f=>h('span',{className:'rrCounts'},f.binary?'二进制文件':f.oversized?'文件过大':h(Fragment,null,h('span',{className:'rrPlus'},'+'+f.added),' ',h('span',{className:'rrMinus'},'−'+f.deleted)));
        function changeList(files,expanded){
          return {rows:expanded?files:files.slice(0,4),foldable:files.length>4};
        }
        function ChangeCard({address,anchorId,saved,versions}){
          const [data,status]=useChangeData(address,undefined,undefined,saved),[expanded,expand]=state(false),[error,fail]=state('');
          if(!data)return status;
          if(data.missing)return versions?.length?h('details',null,h('summary',null,`已记录 ${versions.length} 个文件版本 · 历史差异不可用`),...versions.map(v=>sub(v.path))):sub('历史改动快照不可用，可查看本条执行记录');
          const {files,total}=data,single=total===1&&files[0];
          if(!files.length)return null;
          const {rows,foldable}=changeList(files,expanded);
          const open=index=>async()=>{
            fail('');
            try{
              if(anchorId&&ctx.sidebarRight.mounted.getSnapshot()!==anchorId)throw Error('请回到原群聊后打开改动');
              await ctx.sidebarRight.openResource(address,{kind:changeKind,params:{index},destination:'sidebar'});
            }catch(e){fail(e.message||'无法打开改动侧栏')}
          };
          return div('rrChanges',btn(h(Fragment,null,h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,single?{path:single.path,size:20}:{kind:'code',size:20}):icon('files')),
            h('span',{className:'rrDocBody'},h('span',{className:'cut'},data.partial?`已记录 ${files.length} 个文件的改动（部分）`:single?'已编辑 '+single.path.split(/[\\/]/).pop():`已编辑 ${total} 个文件`),changeCounts(single||data))),open(0),'rrPreview',false,{title:single?single.display:'查看本轮改动'}),
            !single&&div('rrChangeList',...rows.map((f,index)=>btn(h(Fragment,null,h('span',{className:'cut'},f.display),changeCounts(f)),open(index),'bare',false,{key:index,title:f.display})),
              foldable&&btn(h(Fragment,null,expanded?'收起':`全部 ${files.length} 个文件`,h(IconChevronDownOutlineRegular,{style:{transform:expanded?'rotate(180deg)':'none'}})),()=>expand(x=>!x),'bare rrToggle',false,{'aria-expanded':expanded})),
            error&&h('small',{role:'alert'},error));
        }
        function changeRows(hunk,split){
          let a=hunk.oldStart,b=hunk.newStart;
          const rows=[],removed=[],added=[];
          const flush=()=>{for(let i=0;i<Math.max(removed.length,added.length);i++)rows.push([removed[i],added[i]]);removed.length=added.length=0};
          for(const line of hunk.lines){
            const sign=line[0],text=line.slice(1),left=sign==='+'?null:{n:a++,sign,text},right=sign==='-'?null:{n:b++,sign,text};
            if(!split)rows.push([{sign,text,n:`${left?.n??''}  ${right?.n??''}`}]);
            else if(sign==='-')removed.push(left);
            else if(sign==='+')added.push(right);
            else{flush();rows.push([left,right])}
          }
          flush();return rows;
        }
        function ChangeDiff({address,index,file,split,wrap}){
          const [diff,status]=useChangeData(address,index,file);
          if(!diff)return status;
          if(diff.missing)return sub('已保留改动摘要，详细历史差异不可用。');
          if(diff.kind!=='text')return sub(diff.kind==='binary'?'二进制文件，无法显示文本差异':'文件过大，宿主未生成文本差异');
          if(!diff.hunks.length)return sub(!diff.before?'新增空文件':!diff.after?'已删除文件':'没有文本差异');
          return div('rrDiff'+(split?' split':'')+(wrap?' wrap':''),diff.coarse&&sub('宿主提供的是粗略对比'),...diff.hunks.map((chunk,k)=>h(Fragment,{key:k},
            div('rrHunk',`@@ -${chunk.oldStart},${chunk.oldLines} +${chunk.newStart},${chunk.newLines} @@`),
            ...changeRows(chunk,split).map((cells,i)=>h('div',{className:'rrDiffRow',key:i},...cells.map((cell,j)=>h('code',{key:j,'data-sign':cell?.sign},cell&&h(Fragment,null,h('span',null,cell.n),cell.sign+cell.text))))))));
        }
        function ChangeReview({address,initial}){
          const [data,status]=useChangeData(address),[index,choose]=state(initial),[split,toggle]=state(true),[wrap,reflow]=state(false),[error,fail]=state('');
          if(!data)return status;
          if(data.missing)return sub('历史改动快照不可用，请查看原消息的执行记录。');
          const file=data.files[index];
          if(!file)return sub('本轮没有对应文件，请重新选择改动');
          const launch=async reveal=>{
            try{
              fail('');const {query:q}=await verifiedChange(address);q.set('index',String(file.index??index));if(reveal)q.set('action','reveal');
              const res=await fetch('api/changes.open?'+q,{method:'POST'});
              if(res.status===404)throw Error('原生快照已不可用，请在工作区核对原文件位置');
              if(!res.ok)throw Error(`当前文件无法打开（${res.status}），可能已移动或删除`);
            }catch(e){fail(e.message||'打开失败')}
          };
          return h(Fragment,null,row(select(String(index),data.files.map((f,i)=>[String(i),f.display]),v=>{choose(+v);fail('')},'选择改动文件'),changeCounts(file),
            btn(split?'并排':'统一',()=>toggle(x=>!x),'bare',false,{'aria-pressed':split}),btn('换行',()=>reflow(x=>!x),wrap?'sel':'bare',false,{'aria-pressed':wrap}),
            ib('files','打开所在目录',()=>launch(true)),btn('打开原件',()=>launch(false),'bare')),
            error&&sub(error),h(ChangeDiff,{address,index,file,split,wrap,key:index}));
        }
        const changeTab=panel+'/changes';
        ctx.effect(()=>ctx.sidebarRightTabs.register({id:changeTab,kind:changeKind,patterns:[changePrefix+'**'],canOpen:a=>!!changeSource(a),title:a=>`第 ${changeSource(a)?.turn??'—'} 轮改动`}), 'relay-room: member changes');
        register('sidebar.right.pane.tab',{key:changeTab},function ReviewPane({useTabInfo,sessionId}){
          const {tab}=useTabInfo(),address=tab.contentId,source=changeSource(address);
          if(!source||sessionId!==ANCHOR_PREFIX+source.roomId)return sub('请从对应群聊打开改动');
          return div('rr7 rrReview',h('style',null,css),h(ChangeReview,{address,initial:tab.navigation.params?.index??0,key:address+':'+tab.navigation.revision}));
        });
