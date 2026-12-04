import { useRef,useState } from 'react';
import { TablerIcon } from '../../components/layout/TablerIcon';
import { useLocale } from '../../i18n/LocaleProvider';
import { applicationContainer } from '../../app/applicationContainer';
import './event-attachments.css';

const MAX_BYTES=5*1024*1024;
const MAX_FILES=3;
const ACCEPT='.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.csv,.zip,.docx,.xlsx,.pptx';
const imageType=name=>({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'})[name.split('.').pop().toLowerCase()];
const read=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.onerror=reject;
  reader.readAsDataURL(file);
});
const displaySize=size=>size>=1024*1024?(size/(1024*1024)).toFixed(1)+' MB':Math.max(1,Math.ceil(size/1024))+' KB';

export function EventAttachments({items=[],onChange,onReading,event,disabled=false,readOnly=false}) {
  const {t}=useLocale();
  const input=useRef(null);
  const lock=useRef(false);
  const [reading,setReading]=useState(false);
  const [downloading,setDownloading]=useState(null);
  const [error,setError]=useState('');
  async function add(e){
    const selected=Array.from(e.target.files||[]);
    e.target.value='';
    if(!selected.length||lock.current||disabled)return;
    setError('');
    const valid=selected.every(file=>file.size>0&&file.name.length<=200&&ACCEPT.split(',').some(ext=>file.name.toLowerCase().endsWith(ext)));
    if(!valid||items.length+selected.length>MAX_FILES||[...items,...selected].reduce((sum,file)=>sum+file.size,0)>MAX_BYTES){setError(t('eventAttachments.limitError'));return;}
    lock.current=true;setReading(true);onReading?.(true);
    try {
      const additions=await Promise.all(selected.map(async file=>({key:crypto.randomUUID(),name:file.name,size:file.size,data:await read(file)})));
      onChange([...items,...additions]);
    }catch{setError(t('eventAttachments.readError'));}
    finally{lock.current=false;setReading(false);onReading?.(false);}
  }
  async function download(file){
    if(!file.id||!event||downloading)return;
    setDownloading(file.id);setError('');
    try {
      const blob=await applicationContainer.calendarService.downloadAttachment(event.calendarId,event.id,file.id);
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch{setError(t('eventAttachments.downloadError'));}
    finally{setDownloading(null);}
  }
  if(readOnly&&!items.length&&!event?.isOccurrence)return null;
  return <section className="event-attachments">
    <div className="event-attachments-heading">
      <span><TablerIcon name="paperclip" size={17}/>{t('eventAttachments.title')}{items.length>0&&<small>{items.length}</small>}</span>
      {!readOnly&&<button className="event-attachment-add" type="button" disabled={disabled||reading||items.length>=MAX_FILES} onClick={()=>input.current?.click()}><TablerIcon name="plus" size={15}/>{t(reading?'common.loading':'eventAttachments.add')}</button>}
    </div>
    {!readOnly&&<input ref={input} hidden type="file" accept={ACCEPT} multiple onChange={add} disabled={disabled||reading}/>}
    {items.length>0&&<div className="event-attachment-list">{items.map(file=><div className="event-attachment-row" key={file.id||file.key}>
      {file.data&&imageType(file.name)?<img alt="" src={'data:'+imageType(file.name)+';base64,'+file.data}/>:<span className="event-attachment-icon"><TablerIcon name="file" size={19}/></span>}
      <div className="event-attachment-name"><strong title={file.name}>{file.name}</strong><small>{displaySize(file.size)}</small></div>
      {file.id&&<button type="button" title={t('eventAttachments.download')} aria-label={t('eventAttachments.download')+' '+file.name} onClick={()=>void download(file)} disabled={Boolean(downloading)}><TablerIcon name="download" size={17}/></button>}
      {!readOnly&&<button type="button" title={t('eventAttachments.remove')} aria-label={t('eventAttachments.remove')+' '+file.name} disabled={disabled||reading} onClick={()=>{onChange(items.filter(a=>a!==file));setError('');}}><TablerIcon name="x" size={16}/></button>}
    </div>)}</div>}
    {readOnly&&event?.isOccurrence&&onChange&&<p className="event-attachment-hint">{t('eventAttachments.seriesHint')}</p>}
    {error&&<p className="event-attachment-error" role="alert">{error}</p>}
  </section>;
}
