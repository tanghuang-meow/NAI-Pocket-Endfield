import { creationDialog } from './workspace-library.js';

const create=(tag,text)=>Object.assign(document.createElement(tag),text==null?{}:{textContent:text});
function simpleButton(label,action,cls='ghost') {
  const button=create('button',label);button.type='button';button.className=cls;button.onclick=action;return button;
}
const display=value=>value==null?'未知':value===''?'（空）':typeof value==='string'?value:JSON.stringify(value);

export function openSelectiveImport({fields,source,toast,apply,exportBlob}) {
  const {dialog,body}=creationDialog('选择性导入','SELECTIVE IMPORT');
  dialog.dataset.selectiveImport='';
  const note=create('p',`${source} / 未记录的字段标为未知，不会覆盖编辑器。`);note.className='hint';
  const modes=create('select');modes.setAttribute('aria-label','导入方式');
  for(const [value,label] of [['append','追加提示词 · 应用所选参数'],['replace','替换选中的分区和参数'],['workspace','导入到新工作区']])modes.add(new Option(label,value));
  const list=create('div'),status=create('p');status.className='hint';status.setAttribute('role','status');
  const boxes=[];
  for(const row of fields){
    const label=create('label');label.className='creation-row selective-field';
    const box=create('input');box.type='checkbox';box.value=row.key;box.disabled=row.value==null;
    const text=create('div');text.append(create('strong',row.label),create('small',display(row.value)));
    label.append(box,text);list.append(label);boxes.push(box);
  }
  const getSelected=()=>boxes.filter(box=>box.checked).map(box=>box.value);
  const actions=create('div');actions.className='material-tools';
  let busy=false;
  const run=async action=>{
    if(busy)return;
    const keys=getSelected();
    if(!keys.length){status.textContent='请先勾选要处理的字段。';return;}
    busy=true;dialog.inert=true;status.textContent='';
    try{await action(keys);}
    catch(error){status.textContent=error.message;}
    finally{busy=false;dialog.inert=false;}
  };
  actions.append(simpleButton('应用所选',()=>run(async keys=>{
    if(await apply(keys,modes.value)===false)return;
    dialog.close();
  }),'primary'),simpleButton('导出所选 JSON',()=>run(async keys=>{
    const payload={format:'nai-pocket-selected-metadata',version:1,source,fields:Object.fromEntries(fields.filter(x=>keys.includes(x.key)).map(x=>[x.key,x.value]))};
    const saved=await exportBlob(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'nai-pocket-metadata.json');
    if(saved)toast('已另存所选元数据。','success');
  })));
  const pick=create('div');pick.className='material-tools';
  pick.append(simpleButton('全选有记录的字段',()=>{for(const box of boxes)box.checked=!box.disabled;}),
    simpleButton('取消全选',()=>{for(const box of boxes)box.checked=false;}));
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  body.append(note,modes,pick,list,status,actions);dialog.showModal();
}

export async function cleanedImageCopy(file) {
  if(file.size>24*1024*1024)throw new Error('图片最大 24 MB。');
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width*bitmap.height>16*1024*1024)throw new Error('图片像素过多，无法在本机安全处理。');
    const canvas=create('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0);
    // Re-encoding drops EXIF/text chunks. Also clear RGB and alpha low bits
    // used by image steganography, preserving visibly opaque alpha.
    const image=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<image.data.length;i+=4){
      image.data[i]&=254;image.data[i+1]&=254;image.data[i+2]&=254;
      image.data[i+3]=image.data[i+3]>=254?255:image.data[i+3]&254;
    }
    ctx.putImageData(image,0,0);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('副本编码失败。')),'image/png'));
  }finally{bitmap.close();}
}
