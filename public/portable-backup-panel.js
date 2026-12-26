import { BACKUP_SECTIONS } from '../service/portable-backup.js';
import { creationDialog } from './workspace-library.js';

const endpoint='/api/portable-backup';
const elem=(tag,text)=>Object.assign(document.createElement(tag),text==null?{}:{textContent:text});
export function openPortableBackupPanel({api,toast,flush,refresh}) {
  const {dialog,body}=creationDialog('本地备份','LOCAL BACKUP',{small:true});
  dialog.dataset.portableBackup='';
  const intro=elem('p','备份保存在你选的位置。不会导出账号、Token 或 API Key；选择的图片和提示词会包含在文件中。');
  const controls=elem('div');controls.className='material-tools';
  const list=elem('div'),actions=elem('div');actions.className='material-tools';
  const status=elem('p');status.setAttribute('role','status');status.className='hint';
  let busy=false,restore=null,picks=new Map();
  const request=(action,data={})=>api(`${endpoint}/${action}`,{method:'POST',body:data});
  function button(label,fn,cls='ghost') {
    return Object.assign(elem('button',label),{type:'button',className:cls,onclick:fn});
  }
  async function run(action,label) {
    if(busy)return;
    busy=true;dialog.inert=true;status.textContent=label;
    try{await action();}
    catch(error){status.textContent=error.message;}
    finally{dialog.inert=false;busy=false;}
  }
  function render() {
    picks=new Map();list.replaceChildren();actions.replaceChildren();
    for(const key of restore?.sections||Object.keys(BACKUP_SECTIONS)){
      const line=elem('label');line.className='creation-row';
      const pick=elem('input');pick.type='checkbox';pick.checked=key!=='gallery'&&key!=='preferences'||Boolean(restore&&key!=='preferences');
      const count=restore?.counts[key], label=elem('span',`${BACKUP_SECTIONS[key]}${count==null||key==='preferences'?'':` / ${count} 条`}`);
      line.append(pick,label);list.append(line);picks.set(key,pick);
    }
    const selected=()=>{
      const keys=[...picks].filter(([,box])=>box.checked).map(([key])=>key);
      if(!keys.length)throw new Error('请先选择至少一个类别。');
      return keys;
    };
    if(restore){
      const dup=elem('select');dup.setAttribute('aria-label','重复项处理');
      dup.add(new Option('保留现有条目，跳过重复','keep'));
      dup.add(new Option('可复制的重复项另存一份','copy'));
      actions.append(dup,button('恢复所选',()=>run(async()=>{
        const keys=selected(),result=await request('restore',{sections:keys,duplicates:dup.value});
        restore=null;render();
        const messages=[];
        if(keys.some(key=>key!=='preferences')){
          messages.push(`已恢复 ${result.added} 条记录，跳过 ${result.skipped} 条重复或不适用记录。`);
        }
        if(keys.includes('preferences')){
          if(result.preferencesSkipped)messages.push('部分界面偏好未能写入。');
          else if(result.preferencesRestored)messages.push(`已恢复 ${result.preferencesRestored} 项界面偏好。`);
          else messages.push('备份中没有可用的界面偏好。');
        }
        if(result.preferencesRestored||result.preferencesSkipped||result.refresh)messages.push('重启应用后生效。');
        status.textContent=messages.join('');
        refresh?.(keys);
      },'正在恢复所选资料…'),'primary'));
    }else actions.append(button('导出所选',()=>run(async()=>{
      const sections=selected();await flush();
      const result=await request('export',{sections});
      status.textContent=result.saved?'已导出备份文件。':'已取消保存。';
      if(result.saved)toast('已导出本地备份。','success');
    },'正在整理备份，完成后请选择保存位置…'),'primary'));
  }
  controls.append(button('导出备份',()=>run(async()=>{
    if(restore)await request('cancel');
    restore=null;status.textContent='';render();
  },'')),button('打开 ZIP 备份',()=>run(async()=>{
    restore=null;render();
    const next=await request('open');
    if(next.cancelled){status.textContent='已取消选取。';return;}
    restore=next;
    status.textContent=`备份日期：${next.createdAt?new Date(next.createdAt).toLocaleString('zh-CN'):'未知'}。请选择要恢复的资料。`;render();
  },'正在读取备份并校验文件…')));
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{if(restore)void request('cancel').catch(()=>{});});
  body.append(intro,controls,status,list,actions,elem('p','旧版 JSON 备份仍可用方案库原来的导入和导出入口。'));
  render();dialog.showModal();
}
