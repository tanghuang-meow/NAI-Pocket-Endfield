import { creationDialog } from './workspace-library.js';
import { inspirationText, parseInspirationText } from './inspiration-state.js';

const root='/api/inspirations';
const targets=[['scene','场景'],['camera','镜头'],['style','画风'],['misc','其他'],['negative','全局负面'],['character:prompt','角色正面'],['character:uc','角色负面']];
const targetLabels=new Map(targets);
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function input(value='',type='text') {
  return Object.assign(el('input'),{type,value});
}
function select(options,value) {
  const node=el('select');
  for(const [key,text] of options)node.add(new Option(text,key));
  if(value!=null)node.value=value;
  return node;
}
function field(name,control) {
  const node=el('label',name,'material-field');
  node.append(control);return node;
}

export function createInspirationLibrary({api,toast,editor,confirm,ask}) {
  let panel=null;
  const post=(url,body,method='POST')=>api(url,{method,body});
  function button(label,fn,{cls='ghost',disabled=false}={}) {
    return Object.assign(el('button',label,cls),{type:'button',disabled,onclick:async event=>{
      const b=event.currentTarget;b.disabled=true;
      try{await fn();}catch(error){toast(error.message,'error');}
      finally{b.disabled=disabled;}
    }});
  }
  function edit(item={},getPreview=null) {
    const {dialog,body}=creationDialog(item.id?'编辑灵感':'收藏灵感','INSPIRATION',{small:true});
    dialog.dataset.inspirationEdit='';
    const name=input(item.name);name.maxLength=100;
    const category=input(item.category||'其他');category.maxLength=50;
    const kind=select([['tags','标签'],['text','自然语言 Prompt']],item.kind||'tags');
    const target=select(targets,item.target||'misc');
    const content=el('textarea');content.rows=5;content.value=item.kind==='text'?item.text||'':inspirationText(item.tags||[]);
    const note=el('textarea');note.maxLength=2000;note.rows=2;note.value=item.note||'';
    const star=input('','checkbox');star.checked=Boolean(item.favorite);
    const file=input('','file');file.accept='image/png,image/webp,image/jpeg';
    let previewId=item.previewAssetId||null,previewProvider=getPreview;
    const previewStatus=el('small',previewId?'已有预览图':getPreview?'将使用来源图片作为预览':'没有预览图');
    const remove=button('移除预览',()=>{previewId=null;previewProvider=null;file.value='';previewStatus.textContent='没有预览图';});
    body.append(field('名称',name),field('分类',category),field('内容类型',kind),field('默认添加到',target),
      field('Prompt',content),field('备注',note),field('收藏',star),field('选择预览图',file),previewStatus);
    const actions=el('div',null,'inline-actions');actions.append(remove,button('保存',async()=>{
      if(!name.value.trim())throw new Error('请填写名称。');
      const record={name:name.value,category:category.value,target:target.value,kind:kind.value,note:note.value,favorite:star.checked};
      if(kind.value==='text')record.text=content.value;
      else record.tags=parseInspirationText(content.value,item.kind==='tags'||!item.kind?item.tags:[]);
      const selected=file.files?.[0];
      if(selected)previewId=(await api('/api/assets',{method:'POST',body:selected,headers:{'Content-Type':selected.type,'x-file-name':encodeURIComponent(selected.name)}})).id;
      else if(previewProvider)previewId=await previewProvider();
      const result=await post(item.id?`${root}/${encodeURIComponent(item.id)}`:root,{...record,previewAssetId:previewId},item.id?'PUT':'POST');
      dialog.close();toast(result.duplicate?`相同内容已收藏在「${result.name}」。`:'已保存到灵感库。','success');
      if(panel)await panel.reload();
    },{cls:'primary'}));
    body.append(actions);dialog.showModal();
  }
  function apply(items,view) {
    const {dialog,body}=creationDialog('应用灵感','APPLY',{small:true});
    const destinations=editor.targets();
    const wanted=items.every(item=>item.target===items[0].target)?items[0].target:'misc';
    const def=destinations.find(([key])=>key===wanted)||(wanted.startsWith('character:')&&destinations.find(([key])=>key.startsWith('character:')&&key.endsWith(wanted.slice(9))));
    const target=select(destinations,def?.[0]||'misc');
    const mode=select([['append','追加并去重'],['replace','替换目标分区']],'append');
    body.append(el('p',`已选 ${items.length} 条，只会修改选中的分区。`,'hint'),field('添加到',target),field('应用方式',mode),
      button('应用',async()=>{
        if(mode.value==='replace'&&!await confirm('替换这个分区中的现有提示词？可以在编辑器里撤销。'))return;
        const count=editor.apply(items,{target:target.value,mode:mode.value});
        dialog.close();view.dialog.close();editor.open();
        toast(`已加入 ${count} 个标签，可在编辑器中撤销。`,'success');
      },{cls:'primary'}));
    dialog.showModal();
  }
  function open() {
    if(panel?.dialog.open)return;
    const view=panel=creationDialog('灵感库','INSPIRATION');
    view.dialog.dataset.inspirationLibrary='';
    view.dialog.addEventListener('close',()=>{if(panel===view)panel=null;});
    const tools=el('div',null,'material-tools'),q=input('','search');q.maxLength=200;q.placeholder='名称、标签或备注';
    const category=select([['','全部分类']]),sort=select([['recent','最近编辑'],['oldest','最早创建'],['name','名称']]);
    const only=input('','checkbox'),list=el('div'),batch=el('div',null,'material-tools'),status=el('p',null,'hint');
    const selected=new Map();let page=0,revision=0,timer=0,lastUndo=null;
    const undo=button('撤销上次整理',async()=>{
      if(!lastUndo)return;
      await post(`${root}/undo`,{undoId:lastUndo});
      lastUndo=null;undo.hidden=true;await reload();toast('已撤销批量整理。','success');
    });
    undo.hidden=true;
    const manage=async(action,value)=>{
      const items=[...selected.values()];if(!items.length)return;
      if(action==='delete'&&!await confirm(`删除所选的 ${items.length} 条灵感？`))return;
      if(action==='category'){value=await ask('移入分类','');if(!value?.trim())return;}
      const result=await post(`${root}/batch`,{ids:items.map(item=>item.id),action,value});
      lastUndo=result.undoId;undo.hidden=!lastUndo;
      selected.clear();await reload();
    };
    function renderBatch(){
      const items=[...selected.values()];
      batch.hidden=!items.length;
      batch.replaceChildren(el('strong',`已选 ${items.length} 条`),button('应用所选',()=>apply(items,view),{cls:'primary'}),
        button('分类',()=>manage('category')),button('收藏',()=>manage('favorite',true)),button('取消收藏',()=>manage('favorite',false)),button('删除',()=>manage('delete')));
    }
    async function reload(){
      const version=++revision,offset=page*40;
      try{
        const params=new URLSearchParams({q:q.value,category:category.value,sort:sort.value,favorite:only.checked?'1':'0',offset});
        const result=await api(`${root}?${params}`);
        if(version!==revision||panel!==view)return;
        if(page&&offset>=result.total){page=Math.max(0,Math.ceil(result.total/40)-1);return reload();}
        const previous=category.value;
        category.replaceChildren(new Option('全部分类',''),...result.categories.map(name=>new Option(name,name)));
        category.value=result.categories.includes(previous)?previous:'';
        status.textContent=`共 ${result.total} 条灵感`;
        list.replaceChildren();
        if(!result.items.length)list.append(el('p','这里会显示已收藏的标签和自然语言提示词。','hint'));
        for(const item of result.items) {
          const row=el('article',null,'creation-row'),meta=el('div'),pick=input('','checkbox');
          pick.checked=selected.has(item.id);pick.setAttribute('aria-label',`选择 ${item.name}`);
          pick.onchange=()=>{
            if(pick.checked&&selected.size>=100){pick.checked=false;toast('一次最多选择 100 条灵感。','error');return;}
            if(pick.checked)selected.set(item.id,item);else selected.delete(item.id);
            renderBatch();
          };
          if(pick.checked)selected.set(item.id,item);
          row.append(pick);
          if(item.previewUrl)row.append(Object.assign(el('img'),{src:item.previewUrl,alt:'',loading:'lazy'}));
          meta.append(el('strong',`${item.favorite?'★ ':''}${item.name}`),el('small',`${item.category} / ${targetLabels.get(item.target)}`),
            el('p',(item.text||inspirationText(item.tags)).slice(0,320)));
          if(item.note)meta.append(el('small',item.note));
          const actions=el('div',null,'inline-actions');
          actions.append(button('应用',()=>apply([item],view),{disabled:!item.tags.length}),button('编辑',()=>edit(item)));
          meta.append(actions);row.append(meta);list.append(row);
        }
        const paging=el('div',null,'inline-actions');
        if(page)paging.append(button('上一页',()=>{page--;return reload();}));
        if(offset+40<result.total)paging.append(button('下一页',()=>{page++;return reload();}));
        list.append(paging);renderBatch();
      }catch(error){status.textContent=error.message;}
    }
    const reset=()=>{page=0;selected.clear();renderBatch();void reload();};
    q.oninput=()=>{revision++;clearTimeout(timer);timer=setTimeout(reset,220);};
    for(const control of [category,sort,only])control.onchange=reset;
    tools.append(field('搜索',q),field('分类',category),field('排序',sort),field('只看收藏',only),button('新增',()=>edit(),{cls:'primary'}),undo);
    view.body.append(tools,status,batch,list);renderBatch();view.reload=reload;
    view.dialog.showModal();void reload();
  }
  return {open,edit};
}
