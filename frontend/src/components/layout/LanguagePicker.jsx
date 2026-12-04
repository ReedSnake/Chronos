import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLocale } from '../../i18n/LocaleProvider';
import { TablerIcon } from './TablerIcon';
import './language-picker.css';

const languages = [{ code: 'uk', label: 'Українська', short: 'UA' }, { code: 'en', label: 'English', short: 'EN' }];

export function LanguagePicker({className='',compact=false}) {
  const {locale,t,locationForLocale}=useLocale();
  const navigate=useNavigate();
  const [open,setOpen]=useState(false);
  const root=useRef(null);
  const trigger=useRef(null);
  const selected=languages.find(item=>item.code===locale)||languages[0];
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  function choose(code){setOpen(false);if(code!==locale)navigate(locationForLocale(code),{replace:true});trigger.current?.focus();}
  return <div ref={root} className={'chronos-language '+className+(compact?' is-compact':'')}>
    <button ref={trigger} type="button" className="language-trigger" aria-label={t('languageSwitcher.label')+': '+selected.label} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <span>{compact?selected.short:selected.label}</span><TablerIcon name="chevron-down" size={15}/>
    </button>
    {open&&<div className="language-options" role="group" aria-label={t('languageSwitcher.label')}>{languages.map(item=><button key={item.code} type="button" lang={item.code} aria-pressed={item.code===locale} onClick={()=>choose(item.code)}><span>{item.label}</span>{item.code===locale&&<TablerIcon name="check" size={15}/>}</button>)}</div>}
  </div>;
}
