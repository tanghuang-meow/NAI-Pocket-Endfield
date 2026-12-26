import { compareImages } from './image-compare.js';
import { confirmAction } from './confirm-sheet.js';

const node=(tag,text='',className='')=>Object.assign(document.createElement(tag),{textContent:text,className});
const display=value=>value==null?'未知':typeof value==='boolean'?(value?'开启':'关闭'):typeof value==='object'?JSON.stringify(value):String(value);
const badge={same:'相同',added:'新增 +',removed:'删除 −',weight:'权重变化',changed:'有变化',unknown:'未知'};
function control(label,run,style='ghost'){const button=node('button',label,style);button.type='button';button.onclick=run;return button;}
function check(label,checked=false){const box=Object.assign(node('input'),{type:'checkbox',checked});box.setAttribute('aria-label',label);return box;}

// Both images share one viewport coordinate and scale. Clamp against each
// fitted image's own bounds, so a mismatched aspect ratio never pans offscreen.
export function installComparisonView(host,images){
  const stage=node('div','','comparison-stage'),panes=[],pointers=new Map();let scale=1,x=0,y=0,gesture=null,active=0,layout='both';
  const toolbar=node('div','','comparison-controls'),zoomLabel=node('span','100%','comparison-zoom-label');
  const sync=()=>{
    stage.dataset.layout=layout;stage.dataset.active=String(active);stage.dataset.zoom=scale.toFixed(2);zoomLabel.textContent=`${Math.round(scale*100)}%`;
    for(const {pane,img} of panes){
      const w=pane.clientWidth,h=pane.clientHeight;if(!w||!h||!img.naturalWidth)continue;
      const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight),bw=img.naturalWidth*fit,bh=img.naturalHeight*fit;
      const clamp=(v,max)=>Math.max(-max,Math.min(max,v));
      img.style.width=`${bw}px`;img.style.height=`${bh}px`;
      img.style.transform=`translate(${clamp(x*w,Math.max(0,(bw*scale-w)/2))}px,${clamp(y*h,Math.max(0,(bh*scale-h)/2))}px) scale(${scale})`;
    }
    toolbar.querySelectorAll('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===layout)));
    toolbar.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(layout==='single'&&Number(b.dataset.side)===active)));
  };
  const setScale=n=>{scale=Math.max(1,Math.min(5,n));if(scale===1)x=y=0;sync();};
  const reset=()=>{scale=1;x=y=0;sync();};
  const pair=()=>{const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};};
  images.forEach((entry,i)=>{
    const pane=node('div','','comparison-pane'),img=Object.assign(node('img'),{src:entry.previewUrl||entry.thumbUrl||entry.originalUrl,alt:`图片 ${i?'B':'A'}`,draggable:false,decoding:'async'});
    pane.dataset.side=String(i);img.onload=sync;img.onerror=()=>{if(entry.thumbUrl&&img.src!==new URL(entry.thumbUrl,location.href).href)img.src=entry.thumbUrl;};
    pane.append(img,node('b',i?'B':'A','comparison-image-letter'));stage.append(pane);panes.push({pane,img});
    pane.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;pane.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});gesture=pointers.size>1?pair():{x:e.clientX,y:e.clientY};});
    pane.addEventListener('pointermove',e=>{
      if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const next=pointers.size>1?pair():pointers.get(e.pointerId);
      if(gesture){if(pointers.size>1&&gesture.d){scale=Math.max(1,Math.min(5,scale*next.d/gesture.d));}
        if(scale>1){x+=(next.x-gesture.x)/Math.max(1,pane.clientWidth);y+=(next.y-gesture.y)/Math.max(1,pane.clientHeight);x=Math.max(-2,Math.min(2,x));y=Math.max(-2,Math.min(2,y));}
        else x=y=0;sync();}
      gesture=next;
    });
    const release=e=>{pointers.delete(e.pointerId);gesture=pointers.size>1?pair():pointers.size===1?[...pointers.values()][0]:null;};
    pane.addEventListener('pointerup',release);pane.addEventListener('pointercancel',release);pane.addEventListener('lostpointercapture',release);
    pane.addEventListener('dblclick',()=>setScale(scale>1?1:2));
    pane.addEventListener('wheel',e=>{e.preventDefault();setScale(scale*(e.deltaY<0?1.15:1/1.15));},{passive:false});
  });
  const both=control('并排',()=>{layout='both';sync();});both.dataset.layout='both';
  const sideA=control('看 A',()=>{layout='single';active=0;sync();});sideA.dataset.side='0';
  const sideB=control('看 B',()=>{layout='single';active=1;sync();});sideB.dataset.side='1';
  const out=control('−',()=>setScale(scale/1.25));out.setAttribute('aria-label','缩小两图');
  const plus=control('+',()=>setScale(scale*1.25));plus.setAttribute('aria-label','放大两图');
  toolbar.append(both,sideA,sideB,out,zoomLabel,plus,control('复位',reset),control('加载原图',()=>{for(let i=0;i<images.length;i++)if(images[i].originalUrl)panes[i].img.src=images[i].originalUrl;}));
  host.append(stage,toolbar);const observer=new ResizeObserver(sync);panes.forEach(x=>observer.observe(x.pane));sync();
  return ()=>observer.disconnect();
}

export function createImageComparison({fetchImage,toast,editor}){
  let current=null;
  async function open(ids){
    if(ids.length!==2||ids[0]===ids[1])throw new Error('请选择两张不同的图片。');
    current?.close();
    const dialog=node('dialog','','material-dialog comparison-dialog');dialog.dataset.imageCompare='';current=dialog;
    const heading=node('header','','material-header'),body=node('div','','material-body');
    heading.append(node('h2','图片对比'),control('关闭',()=>dialog.close()));dialog.append(heading,body);document.body.append(dialog);dialog.showModal();
    let dispose=()=>{};dialog.addEventListener('close',()=>{dispose();dialog.remove();if(current===dialog)current=null;},{once:true});
    body.append(node('p','正在读取两张图片与参数记录…','hint'));
    let images;
    try{images=await Promise.all(ids.map(fetchImage));}catch(error){if(dialog.open)body.textContent=error.message;return;}
    if(!dialog.open)return;
    const comparison=compareImages(...images);body.replaceChildren();
    dispose=installComparisonView(body,images);
    body.append(node('p',`A：${comparison.sources[0]} / B：${comparison.sources[1]}。角色按生成时顺序对照；两侧都未知的参数在仅差异模式隐藏。`,'hint'));
    const filters=node('div','','comparison-controls'),difference=check('只显示差异',true),diffLabel=node('label','只显示差异');diffLabel.prepend(difference);
    const source=node('select');source.setAttribute('aria-label','应用来源');source.append(Object.assign(node('option','从 A 应用'),{value:'a'}),Object.assign(node('option','从 B 应用'),{value:'b'}));source.value='b';
    const groupSelect=node('select');groupSelect.setAttribute('aria-label','全局标签追加到');for(const [value,label] of [['misc','全局 · 其他'],['scene','全局 · 场景'],['camera','全局 · 镜头'],['style','全局 · 画风']])groupSelect.append(Object.assign(node('option',label),{value}));
    filters.append(diffLabel,source,groupSelect);body.append(filters);
    const content=node('div'),footer=node('div','','comparison-footer'),count=node('strong','已选 0 项');body.append(content,footer);
    const chosen=new Map();let busy=false;
    const apply=control('应用所选',async()=>{
      if(busy||!chosen.size)return;busy=true;updateCount();
      try{if(!await confirmAction(`将 ${chosen.size} 项从 ${source.value.toUpperCase()} 应用到当前编辑器？已匹配的标签会更新权重，其他标签追加；所选参数替换对应值。`,{title:'应用对比结果',confirmLabel:'应用'}))return;
        await editor.apply([...chosen.values()],groupSelect.value);undo.disabled=false;toast('已应用到编辑器，可撤销本次应用。','success');
      }catch(error){toast(error.message,'error');}finally{busy=false;updateCount();}
    },'primary');
    const undo=control('撤销本次应用',async()=>{try{if(await editor.undo()){undo.disabled=true;toast('已恢复应用前的编辑器。','success');}}catch(e){toast(e.message,'error');}});undo.disabled=!editor.canUndo?.();
    footer.append(count,apply,undo,control('返回编辑器',()=>{dialog.close();editor.open();}));
    function updateCount(){count.textContent=`已选 ${chosen.size} 项`;apply.disabled=busy||!chosen.size;}
    function toggle(key,item,box){if(box.checked)chosen.set(key,item);else chosen.delete(key);updateCount();}
    function cell(value){return node('span',display(value),'comparison-value');}
    function columns(){const row=node('div','','comparison-row comparison-columns');row.append(node('b','项目'),node('b','A'),node('b','B'));return row;}
    function render(){
      content.replaceChildren();
      const params=node('section','','comparison-part');params.append(node('h3','生成参数'),columns());
      for(const field of comparison.fields){if(difference.checked&&(field.status==='same'||field.a.value==null&&field.b.value==null))continue;
        const row=node('div','','comparison-row');row.dataset.compareField=field.id;row.dataset.change=field.status;
        const data=field[source.value].apply,b=check(`选择 ${field.label}`,chosen.has(field.id));b.disabled=!data;b.onchange=()=>toggle(field.id,{kind:'parameter',...data},b);
        const label=node('label',field.label,'comparison-label');label.prepend(b);row.append(label,cell(field.a.value),cell(field.b.value),node('small',`${badge[field.status]} / ${field.a.source} · ${field.b.source}`,'comparison-mark'));params.append(row);
      }
      if(params.children.length===2)params.append(node('p','已记录参数一致。','hint'));
      content.append(params);
      const roleInfo=node('p',`角色数 A ${display(comparison.roleCounts[0])} / B ${display(comparison.roleCounts[1])}`,'hint');content.append(roleInfo);
      for(const role of comparison.roles){
        if(difference.checked&&role.status==='same')continue;
        const row=node('div','','comparison-row'),id=`position:${role.id}`,position=role[source.value],label=node('label',`角色 ${role.id} · 位置`,'comparison-label');
        const b=check(`选择角色 ${role.id} 位置`,chosen.has(id));b.disabled=!Array.isArray(position);b.onchange=()=>toggle(id,{kind:'position',index:role.id-1,positions:position},b);
        label.prepend(b);row.append(label,cell(role.a),cell(role.b),node('small',badge[role.status],'comparison-mark'));content.append(row);
      }
      for(const section of comparison.sections){
        const part=node('section','','comparison-part');part.append(node('h3',section.label),columns());
        if(section.unknown)part.append(node('p','至少一侧缺少原始提示词，无法判断新增或删除。','hint'));
        section.rows.forEach((entry,i)=>{
          if(difference.checked&&entry.status==='same')return;
          const row=node('div','','comparison-row comparison-tag');row.dataset.change=entry.status;row.dataset.compareTag=section.id;
          const tag=entry[source.value],id=`${section.id}:${i}`,b=check(`选择 ${tag?.text||'缺失标签'}`,chosen.has(id));b.disabled=!tag;b.onchange=()=>toggle(id,{kind:'tag',section:section.id,tag},b);
          const label=node('label',entry.a?.text||entry.b?.text||'未知','comparison-label');label.prepend(b);
          const format=t=>t?String(t.weight):section.unknown?'未知':'—';row.append(label,cell(format(entry.a)),cell(format(entry.b)),node('small',badge[entry.status],'comparison-mark'));part.append(row);
        });
        if(part.children.length===2)part.append(node('p','无标签差异。','hint'));content.append(part);
      }
      updateCount();
    }
    difference.onchange=()=>{chosen.clear();render();};source.onchange=()=>{chosen.clear();render();};render();
  }
  return {open};
}
