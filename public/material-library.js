import { confirmAction, promptText } from './confirm-sheet.js';
import { VIBE_MODELS, hasVibeModel } from './vibe-format.js';
import { modelDisplayName, preciseStrengthMax, supportsPreciseReference } from './model-utils.js';

const el = (tag,text='',className='') => Object.assign(document.createElement(tag),{textContent:text,className});
const names = {vibe:'Vibe 素材',precise:'角色与服装参考'};
export function createMaterialLibrary({api,toast,editor}) {
  let manager=null, refresh=null;
  const report = error => toast(error.message,'error');
  function button(text,run,style='ghost') {
    const b=el('button',text,style); b.type='button';
    b.onclick=async event=>{ if(b.disabled||b.dataset.busy)return; b.dataset.busy='1'; b.setAttribute('aria-busy','true'); try{await run(event);}catch(error){report(error);}finally{delete b.dataset.busy;b.removeAttribute('aria-busy');} }; return b;
  }
  function modal(title,small=false) {
    const dialog=el('dialog','','material-dialog'+(small?' material-small':''));
    const header=el('header','','material-header'), titleNode=el('h2',title);
    header.append(titleNode,button('关闭',()=>dialog.close()));
    const body=el('div','','material-body'); dialog.append(header,body); document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true}); dialog.showModal(); return {dialog,body,titleNode};
  }
  function field(form,label,value,type='text',key='') {
    const row=el('label',label,'material-field'), input=el(type==='textarea'?'textarea':'input');
    if(type!=='textarea')input.type=type; input.value=value??''; if(key)input.dataset.materialField=key;
    row.append(input); form.append(row); return input;
  }
  function select(form,label,values,value,key='') {
    const row=el('label',label,'material-field'), input=el('select'); if(key)input.dataset.materialField=key;
    for(const [id,name] of values)input.append(Object.assign(el('option',name),{value:id})); input.value=value;
    row.append(input); form.append(row); return input;
  }
  async function edit(item) {
    const {dialog,body}=modal(item.id?'编辑素材':`收藏${names[item.kind]}`,true), form=el('form','','material-form');
    const name=field(form,'名称',item.name,'text','name'); name.required=true; name.maxLength=100;
    const category=field(form,'分类',item.category,'text','category'); category.maxLength=60;
    const character=item.kind==='precise'?field(form,'角色名称',item.characterName,'text','character'):null;
    const outfit=item.kind==='precise'?field(form,'服装名称',item.outfitName,'text','outfit'):null;
    const note=field(form,'备注',item.note,'textarea','note'); note.maxLength=2000;
    const params=item.params||{}, vibe=item.kind==='vibe';
    const models=vibe?Object.keys(VIBE_MODELS):['nai-diffusion-5-full','nai-diffusion-5-curated','nai-diffusion-4-5-full','nai-diffusion-4-5-curated'];
    const model=select(form,'默认模型',models.map(x=>[x,modelDisplayName(x)]),models.includes(params.model)?params.model:models.find(x=>x==='nai-diffusion-4-5-full'),'model');
    const type=vibe?null:select(form,'参考类型',[
      ['character','角色'],['character_mainoutfit','角色 · 偏好同款服装'],['style','画风'],['costume','服装'],
      ['character&style','角色+画风 · 偏好同款服装'],['character&style_anyoutfit','角色+画风 · 允许换装']
    ],params.type||'character','type');
    const strength=field(form,'参考强度',params.strength??.6,'number','strength'); strength.min='0'; strength.step='any';
    const info=field(form,vibe?'信息提取量（改变可能需要重新编码）':'Fidelity（仅 V4.5）',vibe?(params.informationExtracted??1):(params.fidelity??.5),'number','info');
    info.min='0';info.max='1';info.step='any';
    const sync=()=>{strength.max=String(vibe?1:preciseStrengthMax(model.value));if(type){for(const option of type.options)option.disabled=option.value==='costume'&&!model.value.includes('diffusion-5');info.disabled=model.value.includes('diffusion-5');}}; model.onchange=sync;sync();
    const favorite=field(form,'收藏',null,'checkbox','favorite'); favorite.checked=Boolean(item.favorite);
    if(item.kind==='vibe'&&item.id){
      const details=await api(`/api/materials/${item.id}`);
      if(!dialog.open)return;
      body.append(el('p',details.encodings.length?`已有编码：${details.encodings.map(x=>`${modelDisplayName(x.model)} / IE ${x.informationExtracted}`).join('；')}`:'尚未编码。收藏和浏览不消耗 NovelAI 额度。','hint'));
      if(!item.image)body.append(el('p','此素材只有编码；只可使用已有模型与提取量。缩略图不能作为原图重新编码。','hint'));
      if(details.encodings.length){
        const ready=select(form,'使用已有编码',[['','手动设置'],...details.encodings.map((x,i)=>[String(i),`${modelDisplayName(x.model)} / IE ${x.informationExtracted}`])],'','encoding');
        ready.onchange=()=>{if(ready.value==='')return;const e=details.encodings[Number(ready.value)];model.value=e.model;info.value=String(e.informationExtracted);sync();};
      }
    }
    const save=el('button','保存','primary');save.type='submit';
    form.append(save);body.append(form);
    form.onsubmit=async event=>{event.preventDefault();if(save.disabled)return;save.disabled=true;
      try{
        const result=await api(item.id?`/api/materials/${item.id}`:'/api/materials',{method:item.id?'PUT':'POST',body:{...item,
          name:name.value,category:category.value,characterName:character?.value||'',outfitName:outfit?.value||'',note:note.value,favorite:favorite.checked,
          params:{model:model.value,strength:Number(strength.value),...(vibe?{informationExtracted:Number(info.value)}:{type:type.value,fidelity:Number(info.value)})}}});
        dialog.close();toast(result.duplicate?'素材已在库中，原有名称和参数已保留。':'已保存到本地素材库。','success');await refresh?.();
      }catch(error){report(error);}finally{save.disabled=false;}
    };
  }
  async function saveImage(kind,image,params={},name='') { return edit({kind,image,params:{model:editor.model(),...params},name:name||names[kind]}); }
  async function apply(kind,items) {
    if(!items.length)throw new Error('请先选择素材。');
    // Resolve all choices before modifying the editor. Encoded-only Vibes never fall back to a different model.
    const actual=[];
    for(const item of items){
      const detailed=item.id?await api(`/api/materials/${item.id}`):item;
      if(kind==='vibe'&&!detailed.image){
        const match=detailed.encodings?.some(e=>e.model===editor.model()&&e.informationExtracted===detailed.params.informationExtracted);
        if(item.id&&!match)throw new Error(`「${item.name}」没有当前模型的对应编码，请先切换到 ${modelDisplayName(item.params.model)}，或修改提取量。`);
      }
      actual.push(detailed);
    }
    await api('/api/materials/validate',{method:'POST',body:{kind,model:editor.model(),items:actual}});
    if(await editor.apply(kind,actual)===false)return false;
    const ids=items.map(x=>x.id).filter(Boolean);if(ids.length)await api('/api/materials/batch',{method:'POST',body:{ids,action:'used'}});
    manager?.close();editor.open();toast(`已添加 ${items.length} 份${names[kind]}。`,'success');return true;
  }
  async function open(kind='vibe') {
    manager?.close(); const {dialog,body,titleNode}=modal('本地素材库');manager=dialog;
    dialog.dataset.materialLibrary=''; const tabs=el('div','','material-tools'),filters=el('form','','material-tools'), tools=el('div','','material-tools'),list=el('div','','material-grid'),status=el('p','','hint');status.role='status';
    const selection=new Map(),urls=new Set();let offset=0,revision=0,total=0,items=[],observer=null,thumbQueue=[],activeThumbs=0;
    const query=field(filters,'搜索','','search','search');query.placeholder='名称、角色、服装、备注';
    filters.classList.add('material-filters');
    const category=select(filters,'分类',[['','全部分类']],'','filter-category');
    const sort=select(filters,'排序',[['recent','最近编辑'],['used','最近使用'],['oldest','最早收藏'],['name','名称']],'recent','sort');
    const favorites=field(filters,'仅收藏',null,'checkbox','filter-favorite');
    const search=el('button','搜索','ghost');search.type='submit';query.parentElement.append(search);query.parentElement.classList.add('material-search');
    const batch=el('div','','material-batch');let selectionLabel=el('strong');
    const applyButton=button('添加所选到编辑器',()=>apply(kind,[...selection.values()]),'primary');
    const selectedUpdate=()=>{selectionLabel.textContent=`已选 ${selection.size}`;batch.hidden=!selection.size;for(const b of batch.querySelectorAll('button'))b.disabled=!selection.size;};
    async function batchAction(action,value){await api('/api/materials/batch',{method:'POST',body:{ids:[...selection.keys()],action,value}});selection.clear();await load();}
    batch.append(selectionLabel,applyButton,button('收藏',()=>batchAction('favorite',true)),button('取消收藏',()=>batchAction('favorite',false)),
      button('分类',async()=>{const value=await promptText('移动到分类（留空为未分类）','',{maxLength:60});if(value!==null)await batchAction('category',value);}),
      button('删除',async()=>{if(await confirmAction('从素材库移除所选条目？已加入编辑器、组合及历史任务的参考图和编码会保留。',{confirmLabel:'移除素材',danger:true}))await batchAction('delete');},'ghost danger'),
      button('清空选择',()=>{selection.clear();list.querySelectorAll('input[type=checkbox]').forEach(x=>x.checked=false);selectedUpdate();}));
    const pager=el('div','','material-tools'),prev=button('上一页',async()=>{offset=Math.max(0,offset-40);await load();}),next=button('下一页',async()=>{offset+=40;await load();});
    pager.append(prev,next);
    const upload=Object.assign(el('input'),{type:'file',accept:'image/png,image/jpeg,image/webp,.naiv4vibe,.naiv4vibebundle',multiple:true,hidden:true});
    upload.dataset.materialImport='';
    upload.onchange=async()=>{
      const files=[...upload.files];upload.value='';
      for(const file of files){try{
        if(/\.naiv4vibe(?:bundle)?$/i.test(file.name)){
          if(kind!=='vibe')throw new Error('请切到 Vibe 素材库导入编码文件。');
          if(file.size>48*1024*1024)throw new Error('Vibe 文件最大 48 MB，请分批导入。');
          const r=await api('/api/materials/import',{method:'POST',body:await file.text(),headers:{'Content-Type':'application/json'}});toast(`已导入 ${r.items.length} 份 Vibe。`,'success');
        }else{
          if(file.size>24*1024*1024)throw new Error('图片最大 24 MB。');
          const asset=await api('/api/assets',{method:'POST',body:file,headers:{'Content-Type':file.type,'x-file-name':encodeURIComponent(file.name)}});
          await api('/api/materials',{method:'POST',body:{kind,name:file.name,image:asset.ref,params:{model:kind==='vibe'?(hasVibeModel(editor.model())?editor.model():'nai-diffusion-4-5-full'):(supportsPreciseReference(editor.model())?editor.model():'nai-diffusion-5-full')}}});
        }
      }catch(error){report(new Error(`${file.name}：${error.message}`));}}
      await load();
    };
    const recoverFile=Object.assign(el('input'),{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:true});
    recoverFile.dataset.materialRecover='';
    recoverFile.onchange=async()=>{
      const file=recoverFile.files?.[0];recoverFile.value='';if(!file)return;
      try{
        if(file.size>24*1024*1024)throw new Error('图片最大 24 MB。');
        const result=await api('/api/materials/recover-vibe',{method:'POST',body:file,headers:{'Content-Type':file.type}});
        toast(result.items.length?`已收藏 ${result.items.length} 份内嵌 Vibe，跳过 ${result.skipped} 份不完整记录。`:result.reason,result.items.length?'success':'error');await load();
      }catch(error){report(error);}
    };
    const recoverButton=button('恢复内嵌 Vibe',()=>recoverFile.click());recoverButton.hidden=kind!=='vibe';
    tools.append(button('从本地导入',()=>upload.click()),button('从图库选择',()=>{dialog.close();editor.pick(kind);}),button('保存当前组合',async()=>{
      const references=editor.references(kind);if(!references.length)throw new Error('当前编辑器还没有此类参考。');
      const name=await promptText('组合名称','',{maxLength:100});if(!name)return;
      await api('/api/materials/sets',{method:'POST',body:{name,kind,items:references}});toast('组合和参数已保存。','success');
    }),button('常用组合',()=>showSets(kind)),recoverButton,upload,recoverFile);
    for(const k of ['vibe','precise'])tabs.append(button(names[k],async()=>{kind=k;offset=0;category.value='';selection.clear();upload.accept=k==='vibe'?'image/png,image/jpeg,image/webp,.naiv4vibe,.naiv4vibebundle':'image/png,image/jpeg,image/webp';await load();}));
    body.append(tabs,filters,tools,status,list,pager,batch);
    function pumpThumbs(){
      while(activeThumbs<1&&thumbQueue.length){const {picture,rev}=thumbQueue.shift();if(rev!==revision||!dialog.open)continue;activeThumbs++;
        api(`/api/materials/${picture.dataset.thumbnail}/thumbnail`).then(blob=>{
          if(rev!==revision||!dialog.open)return;const url=URL.createObjectURL(blob);urls.add(url);const image=Object.assign(el('img'),{src:url,alt:picture.dataset.name,decoding:'async'});picture.replaceChildren(image);
        }).catch(error=>{if(rev===revision&&dialog.open){picture.textContent='预览暂不可用';picture.title=error.message;}}).finally(()=>{activeThumbs--;pumpThumbs();});
      }
    }
    async function load(){
      const rev=++revision;observer?.disconnect();thumbQueue=[];status.textContent='正在读取本地素材…';
      const result=await api(`/api/materials?${new URLSearchParams({kind,q:query.value,category:category.value,favorite:String(favorites.checked),sort:sort.value,offset:String(offset),limit:'40'})}`);
      if(rev!==revision||!dialog.open)return;
      for(const url of urls)URL.revokeObjectURL(url);urls.clear();
      total=result.total;items=result.items;
      if(offset>=total&&offset){offset=Math.max(0,Math.floor((total-1)/40)*40);return load();}
      titleNode.textContent=names[kind];recoverButton.hidden=kind!=='vibe';tabs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===(kind==='vibe'?0:1))));
      observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);thumbQueue.push({picture:entry.target,rev});}}pumpThumbs();},{root:dialog,rootMargin:'120px'});
      const previous=category.value;category.replaceChildren(...[['','全部分类'],...result.categories.map(c=>[c,c])].map(([id,name])=>Object.assign(el('option',name),{value:id})));category.value=result.categories.includes(previous)?previous:'';
      if(previous&&!category.value){offset=0;return load();}
      list.replaceChildren();status.textContent=total?`共 ${total} 份 / ${offset+1}–${offset+items.length}`:'还没有素材。从本地、图库、画廊或编辑器收藏后会显示在这里。';
      prev.disabled=offset===0;next.disabled=offset+items.length>=total;
      for(const item of items){
        const card=el('article','','material-card');card.dataset.materialId=item.id;
        const check=Object.assign(el('input'),{type:'checkbox',checked:selection.has(item.id)}),label=el('label',item.name,'material-select');check.setAttribute('aria-label',`选择 ${item.name}`);label.prepend(check);
        check.onchange=()=>{if(check.checked)selection.set(item.id,item);else selection.delete(item.id);selectedUpdate();};
        const picture=el('div',item.hasThumbnail?'':'仅编码','material-picture');
        card.append(picture,label,el('small',[item.favorite?'★ 收藏':'',item.category,item.characterName,item.outfitName,modelDisplayName(item.params.model)].filter(Boolean).join(' / ')));
        if(item.note)card.append(el('p',item.note,'material-note'));
        const actions=el('div','','material-tools');actions.append(button('编辑',()=>edit(item)),button('添加',()=>apply(kind,[item]),'primary'));
        if(kind==='vibe')actions.append(button('导出',()=>globalThis.NAI_RUNTIME.download(`/api/materials/${item.id}/export`)));
        card.append(actions);list.append(card);
        if(item.hasThumbnail){picture.dataset.thumbnail=item.id;picture.dataset.name=item.name;observer.observe(picture);}
      }
      selectedUpdate();
    }
    const runLoad=()=>load().catch(error=>{status.textContent=error.message;});refresh=runLoad;
    filters.onsubmit=event=>{event.preventDefault();offset=0;runLoad();};for(const input of [category,sort,favorites])input.onchange=()=>{offset=0;runLoad();};
    dialog.addEventListener('close',()=>{revision++;for(const u of urls)URL.revokeObjectURL(u);observer?.disconnect();thumbQueue=[];if(manager===dialog){manager=null;refresh=null;}});
    await runLoad();
  }
  async function showSets(kind){
    const {dialog,body}=modal('常用组合',true); const sets=await api(`/api/materials/sets?kind=${kind}`);
    if(!dialog.open)return;
    if(!sets.length)body.append(el('p','在编辑器配好参考后，使用“保存当前组合”留存。'));
    for(const set of sets){const row=el('div','','material-set');row.append(el('strong',`${set.name} / ${set.items.length} 份`),button('添加',async()=>{if(await apply(kind,set.items))dialog.close();},'primary'),button('删除',async()=>{
      if(!await confirmAction(`删除组合「${set.name}」？素材仍保留。`,{confirmLabel:'删除',danger:true}))return;
      await api(`/api/materials/sets/${set.id}`,{method:'DELETE'});row.remove();
    },'ghost danger'));body.append(row);}
  }
  async function saveHistory(image){
    const control=image.params?.referenceControl;
    const kind=control?.mode;
    const list=kind==='vibe'?control.vibes:kind==='precise'?control.precise:null;
    if(!list?.length){
      const {dialog,body}=modal('恢复参考素材',true);
      body.append(el('p','这张图没有本地参考记录。可以检查原图元数据中是否真正包含 Vibe 数据。不会尝试从成图反推参考。','hint'),
        button('检查原图并收藏可用 Vibe',async()=>{
          const result=await api(`/api/materials/recover-vibe?imageId=${encodeURIComponent(image.id)}`,{method:'POST'});
          if(!result.items.length){body.append(el('p',result.reason,'hint'));return;}
          dialog.close();toast(`已收藏 ${result.items.length} 份内嵌 Vibe，跳过 ${result.skipped} 份。`,'success');
        },'primary'));
      return;
    }
    const model=image.params.model;
    const items=list.filter(x=>x.image||x.vibeKey).map(x=>({image:x.image,vibeKey:x.vibeKey,params:{...x,model}}));
    if(!items.length)throw new Error('历史记录缺少原始素材引用。');
    const {dialog,body}=modal('收藏原参考素材',true), boxes=[];
    body.append(el('p','这里保存的是生成时的原参考及参数。已删除或失效的原参考不会用成图代替。','hint'));
    items.forEach((item,i)=>{const label=el('label','','material-history-item');const check=Object.assign(el('input'),{type:'checkbox',checked:true});boxes.push(check);label.append(check,el('span',`${names[kind]} ${i+1} / ${modelDisplayName(model)} / 强度 ${item.params.strength}`));body.append(label);});
    body.append(button('收藏所选',async()=>{let count=0,failures=[];for(let i=0;i<items.length;i++){if(!boxes[i].checked)continue;try{await api('/api/materials',{method:'POST',body:{kind,name:`Seed ${image.seed} · 参考 ${i+1}`,...items[i]}});count++;}catch(error){failures.push(`参考 ${i+1}：${error.message}`);}}
      if(!count&&!failures.length)throw new Error('请选择参考素材。');if(failures.length){body.append(el('p',`已保存 ${count} 份。${failures.join('；')}`,'hint'));return;}dialog.close();toast(`已收藏 ${count} 份历史参考。`,'success');},'primary'));
  }
  return {open,saveImage,saveHistory,saveReference:(kind,item,name)=>edit({kind,name,image:item.image,vibeKey:item.vibeKey,params:{...item,model:editor.model()}}),
    async saveBooru(post,kind){const {asset}=await api('/api/materials/from-booru',{method:'POST',body:{postId:post.id}});await saveImage(kind,asset.ref,{},`Danbooru ${post.id}`);},
    bind(){
      if(!document.body.classList.contains('native-mode'))return;
      const host=document.querySelector('.scheme-library-create');
      if(host&&!document.getElementById('openMaterialLibrary')){const b=button('素材库',()=>open());b.id='openMaterialLibrary';host.prepend(b);}
      for(const [id,kind] of [['addVibeReferenceButton','vibe'],['addPreciseReferenceButton','precise']]){
        const existing=document.getElementById(id);if(existing){const b=button('素材库',()=>open(kind));b.dataset.materialOpen=kind;existing.before(b);}
        const row=document.querySelector(`[data-wf-row="${kind}"]`); if(row){const quick=button('库',()=>open(kind));quick.className='workflow-row-add material-row-open';quick.setAttribute('aria-label',`打开${names[kind]}库`);row.lastElementChild.before(quick);}
      }
    }
  };
}
