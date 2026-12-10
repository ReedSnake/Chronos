import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const menu=useRef(null);
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      const r=trigger.current?.getBoundingClientRect();if(!r)return;
      const w=Math.min(180,window.innerWidth-16),h=menu.current?.offsetHeight||96;
      const above=r.bottom+h+8>window.innerHeight || Boolean(trigger.current.closest('.workspace-sidebar'));
      setPosition({left:Math.max(8,Math.min(r.left,window.innerWidth-w-8)),top:Math.max(8,Math.min(above?r.top-h-6:r.bottom+6,window.innerHeight-h-8)),width:w});
    };
    update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
  },[open]);
  const selected=languages.find(item=>item.code===locale)||languages[0];
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target)&&!menu.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  function choose(code){setOpen(false);if(code!==locale)navigate(locationForLocale(code),{replace:true});trigger.current?.focus();}
  return <div ref={root} className={'chronos-language '+className+(compact?' is-compact':'')}>
    <button ref={trigger} type="button" className="language-trigger" aria-label={t('languageSwitcher.label')+': '+selected.label} aria-expanded={open} onClick={()=>{setPosition(null);setOpen(v=>!v);}}>
      <span>{compact?selected.short:selected.label}</span><TablerIcon name="chevron-down" size={15}/>
    </button>
    {open&&createPortal(<div ref={menu} className="language-options language-options-portal" style={position||{visibility:'hidden'}} role="group" aria-label={t('languageSwitcher.label')}>{languages.map(item=><button key={item.code} type="button" lang={item.code} aria-pressed={item.code===locale} onClick={()=>choose(item.code)}><span>{item.label}</span>{item.code===locale&&<TablerIcon name="check" size={15}/>}</button>)}</div>,document.body)}
  </div>;
}
