import { sanitizeWorkspaceState } from './workspace-state.js';

const endpoint = '/api/workspaces';
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stamp = date => new Date(date).toLocaleString('zh-CN');
const node = (tag,text,cls) => {
  const element=document.createElement(tag);
  if(text!=null)element.textContent=text;
  if(cls)element.className=cls;
  return element;
};
const address = id => `${endpoint}/${encodeURIComponent(id)}`;

export function creationDialog(title,eyebrow,{small=false}={}) {
  const dialog=node('dialog',null,`material-dialog creation-dialog${small?' material-small':''}`);
  const header=node('header',null,'material-header'),heading=node('div');
  heading.append(node('span',`// ${eyebrow}`,'workspace-eyebrow'),node('h2',title));
  const close=node('button','关闭','ghost');close.type='button';close.onclick=()=>dialog.close();
  const body=node('div',null,'material-body');
  header.append(heading,close);dialog.append(header,body);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  return {dialog,body};
}

export function createWorkspaceLibrary({api,toast,editor,journal,onChange,ask,confirm,report}) {
  let current=null, pending=null, saving=Promise.resolve(), locked=false, panel=null;
  let dirtyNotice=false;
  const post=(url,body,method='POST')=>api(url,{method,body});
  function setCurrent(item) {current=item;onChange?.(item);}
  function remember(data) {
    if(!current||locked)return;
    pending=sanitizeWorkspaceState(data);
    journal.write({id:current.id,revision:current.revision,data:pending,dirty:!same(current.data,pending)});
  }
  function ack(item,data) {
    setCurrent(item);
    pending=pending??data;
    journal.write({id:item.id,revision:item.revision,data:pending,dirty:!same(item.data,pending)});
  }
  async function init(data,old) {
    const state=sanitizeWorkspaceState(data);
    const result=await post(`${endpoint}/bootstrap`,{data:state});
    let item=result.item;
    if(old?.legacy&&!same(state,item.data)){
      // A downgrade may leave a new v1 draft after workspaces already exist.
      // Keep both versions and open the recovered draft as its own project.
      item=(await post(endpoint,{name:'恢复的旧版草稿',data:state,activate:true,fromId:item.id,fromData:item.data,expectedRevision:item.revision})).item;
    }else if(old?.dirty&&old.id===item.id&&!same(sanitizeWorkspaceState(old.data),item.data)) {
      if(old.revision===item.revision)item=await post(address(item.id),{data:old.data,expectedRevision:item.revision},'PATCH');
      else {
        await post(`${address(item.id)}/snapshots`,{data:old.data,kind:'recovery'});
        toast('已把未同步的草稿保存在工作区历史中。');
      }
    } else if(old?.dirty&&old.id!==item.id) {
      try{await post(`${address(old.id)}/snapshots`,{data:old.data,kind:'recovery'});}
      catch(error){
        if(error.status!==404)throw error;
        item=(await post(endpoint,{name:'恢复的本机草稿',data:old.data,activate:true,fromId:item.id,fromData:item.data,expectedRevision:item.revision})).item;
      }
    }
    pending=null;setCurrent(item);remember(item.data);return item.data;
  }
  function flush() {
    const run=saving.catch(()=>{}).then(async()=>{
      if(locked||!current||!pending||same(pending,current.data))return;
      const data=pending,item=await post(address(current.id),{data,expectedRevision:current.revision},'PATCH');
      ack(item,data);dirtyNotice=false;
    });
    saving=run;
    run.catch(error=>{if(!dirtyNotice){dirtyNotice=true;toast(`工作区暂未同步：${error.message}`,'error');}});
    return run;
  }
  async function transition(operation) {
    if(locked)throw new Error('工作区正在保存，请稍候。');
    if(!current)throw new Error('工作区尚未加载，请重新打开应用。');
    editor.guard();
    // A dialog blocks input while its transition awaits SQLite. Let an already
    // in-flight save finish so its latest revision is used for the switch.
    locked=true;
    try {
      await saving.catch(()=>{});
      editor.guard();
      const fromData=sanitizeWorkspaceState(editor.state());
      journal.write({id:current.id,revision:current.revision,data:fromData,dirty:!same(current.data,fromData)});
      const item=await operation({fromId:current.id,fromData,expectedRevision:current.revision});
      editor.hydrate(item.data);
      pending=null;setCurrent(item);dirtyNotice=false;
      journal.write({id:item.id,revision:item.revision,data:item.data,dirty:false});
      return item;
    } finally {locked=false;}
  }
  function createFromState(name,data) {
    return transition(async source=>(await post(endpoint,{...source,name,data,activate:true})).item);
  }
  function makeButton(label,action,cls='ghost') {
    const button=node('button',label,cls);button.type='button';
    button.onclick=async()=>{
      if(!panel||panel.dialog.inert)return;
      panel.dialog.inert=true;
      try{await action();}
      catch(error){toast(error.message,'error');}
      finally{if(panel)panel.dialog.inert=false;}
    };
    return button;
  }
  async function render(snapshotId=null) {
    const view=panel,list=await api(endpoint);
    if(view!==panel||!view?.dialog.open)return;
    const actions=node('div',null,'material-tools');
    const make=async(copy)=>{
      editor.guard();
      const name=await ask(copy?'复制当前工作区':'新建工作区',copy?`${current.name} 副本`:'');
      if(!name)return;
      await createFromState(name,copy?editor.state():editor.empty());
      await render();
    };
    actions.append(makeButton('新建',()=>make(false),'primary'),makeButton('复制当前',()=>make(true)),
      makeButton('手动存档',async()=>{
        editor.guard();
        const label=await ask('手动存档','');
        if(label==null)return;
        await post(`${address(current.id)}/snapshots`,{kind:'manual',label,data:editor.state()});
        await render(current.id);
      }));
    const status=node('p',`当前：${current.name} · ${list.items.length} 个工作区`,'hint');
    view.body.replaceChildren(actions,status);
    for(const item of list.items) {
      const row=node('article',null,'creation-row'), info=node('div');
      if(item.coverUrl){const image=node('img');image.src=item.coverUrl;image.alt='';image.loading='lazy';row.append(image);}
      info.append(node('strong',item.name),node('small',`${item.id===list.activeId?'当前 · ':''}${stamp(item.updatedAt)} · ${item.snapshotCount} 份存档`));
      const buttons=node('div',null,'inline-actions');
      if(item.id!==list.activeId)buttons.append(makeButton('切换',async()=>{
        await transition(async source=>(await post(`${endpoint}/switch`,{...source,targetId:item.id})).item);
        view.dialog.close();editor.open();
      },'primary'));
      buttons.append(makeButton('历史',()=>render(item.id)),makeButton('改名',async()=>{
        const name=await ask('工作区名称',item.name);
        if(!name||name===item.name)return;
        const updated=await post(address(item.id),{name},'PATCH');
        if(updated.id===current.id)ack(updated,updated.data);
        await render(snapshotId);
      }));
      const cover=node('input');cover.hidden=true;cover.type='file';cover.accept='image/png,image/webp,image/jpeg';
      cover.onchange=async()=>{
        if(!cover.files?.[0]||view.dialog.inert)return;
        view.dialog.inert=true;
        try {
          const file=cover.files[0];
          const uploaded=await api('/api/assets',{method:'POST',body:file,headers:{'Content-Type':file.type,'x-file-name':encodeURIComponent(file.name)}});
          const updated=await post(address(item.id),{coverAssetId:uploaded.id},'PATCH');
          if(updated.id===current.id)ack(updated,updated.data);
          await render(snapshotId);
        } catch(error){toast(error.message,'error');}
        finally{view.dialog.inert=false;}
      };
      buttons.append(makeButton('换封面',()=>cover.click()),cover);
      if(item.id!==list.activeId)buttons.append(makeButton('删除',async()=>{
        if(!await confirm(`删除「${item.name}」与它的历史存档？`))return;
        await api(address(item.id),{method:'DELETE'});await render();
      }));
      info.append(buttons);row.append(info);view.body.append(row);
    }
    if(!snapshotId)return;
    const selected=list.items.find(item=>item.id===snapshotId);if(!selected)return;
    const result=await api(`${address(snapshotId)}/snapshots`);
    if(panel!==view)return;
    view.body.append(node('h3',`${selected.name} · 历史`));
    if(!result.items.length)view.body.append(node('p','手动存档或提交生成后，历史会显示在这里。','hint'));
    for(const item of result.items) {
      const row=node('div',null,'creation-row'),info=node('div'),buttons=node('div',null,'inline-actions');
      const url=`${address(snapshotId)}/snapshots/${encodeURIComponent(item.id)}`;
      info.append(node('strong',item.label),node('small',stamp(item.createdAt)));
      if(snapshotId===current.id)buttons.append(makeButton('恢复',async()=>{
        if(!await confirm('恢复所选存档？当前编辑会自动留一份在历史中。'))return;
        await transition(source=>post(`${url}/restore`,{currentData:source.fromData,expectedRevision:source.expectedRevision}));
        view.dialog.close();editor.open();toast('已恢复历史存档。','success');
      },'primary'));
      buttons.append(makeButton('删除',async()=>{
        if(!await confirm('删除这份历史存档？'))return;
        await api(url,{method:'DELETE'});await render(snapshotId);
      }));
      info.append(buttons);row.append(info);view.body.append(row);
    }
  }
  async function open() {
    if(!current)throw new Error('工作区尚未加载，请重新打开应用。');
    await flush().catch(()=>{});
    if(panel?.dialog.open)return;
    const view=panel=creationDialog('创作工作区','WORKSPACES');
    view.dialog.dataset.workspaceLibrary='';
    view.dialog.addEventListener('cancel',event=>{if(locked||view.dialog.inert)event.preventDefault();});
    view.dialog.addEventListener('close',()=>{if(panel===view)panel=null;});
    view.body.textContent='正在读取工作区…';view.dialog.showModal();
    try{await render();}catch(error){view.body.textContent=error.message;}
  }
  return {init,remember,flush,open,createFromState,
    async recordGeneration(id,data) {
      if(!id)return;
      try{await post(`${address(id)}/snapshots`,{kind:'generation',data});}
      catch(error){report?.(error);}
    },
    activeId:()=>current?.id||null,
    activeName:()=>current?.name||'',
    reset(){current=null;pending=null;onChange?.(null);}
  };
}
