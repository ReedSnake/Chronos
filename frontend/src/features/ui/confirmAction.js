let active = false;

export function confirmAction(message, {danger=false}={}) {
  if (active) return Promise.resolve(false);
  active=true;
  return new Promise(resolve=>{
    const uk=document.documentElement.lang==='uk';
    const dialog=document.createElement('dialog');
    dialog.className='chronos-confirm';
    dialog.setAttribute('aria-labelledby','chronos-confirm-title');
    const title=document.createElement('h2');
    title.id='chronos-confirm-title';
    title.textContent=uk?'Підтвердіть дію':'Confirm action';
    const text=document.createElement('p');
    text.textContent=message;
    const actions=document.createElement('div');
    actions.className='chronos-confirm-actions';
    const cancel=document.createElement('button');
    cancel.type='button'; cancel.textContent=uk?'Скасувати':'Cancel';
    const ok=document.createElement('button');
    ok.type='button'; ok.textContent=danger?(uk?'Видалити':'Delete'):(uk?'Підтвердити':'Confirm');
    ok.className=danger?'chronos-confirm-danger':'chronos-confirm-primary';
    actions.append(cancel,ok);dialog.append(title,text,actions);
    const previous=document.activeElement;
    let finished=false;
    function finish(value){
      if(finished)return;finished=true;active=false;
      if(dialog.open)dialog.close();dialog.remove();
      if(previous?.isConnected)previous.focus({preventScroll:true});
      resolve(value);
    }
    cancel.addEventListener('click',()=>finish(false));
    ok.addEventListener('click',()=>finish(true));
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
    dialog.addEventListener('close',()=>finish(false));
    document.body.append(dialog);
    try {dialog.showModal();cancel.focus();}catch{finish(false);}
  });
}
