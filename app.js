'use strict';
(() => {
  const q = window.Queue;
  const by = id => document.getElementById(id);
  const set = (id,value) => { const el=by(id); if(el) el.textContent=value; };
  const make=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
  const key='wevlix.visitor.receipt.v1';
  const mode=document.body.dataset.view;
  const statuses={waiting:'Waiting', serving:'Now serving', completed:'Completed', skipped:'Skipped'};
  let receiptId=null;
  let receiptStamp=null;
  let historyStamp=null;
  let busy=false;
  let viewState={serving:null,next:null};
  async function action(change){
    if(busy)return;
    busy=true;
    render();
    try{
      const after=await q.runAtomic(change);
      if(after)after();
    }
    catch{show(q?.getError()||'Could not update the queue. Please try again.',true);}
    finally{busy=false;render();}
  }
  if(mode==='visitor'){try{receiptId=sessionStorage.getItem(key);}catch{}}
  function remember(id){
    receiptId=id;
    try{if(id)sessionStorage.setItem(key,id);else sessionStorage.removeItem(key);}catch{}
  }
  function show(message,error=false){
    const el=by('message'); if(!el)return;
    el.textContent=message;el.classList.toggle('error',error);
  }
  function stage(id,serving){
    const el=by(id);if(!el)return;
    const elements=serving?[make('strong',serving.id,'number'),make('span',serving.service,'status-label')]:
      [make('strong','Counter is idle'),make('span','Waiting for the next call.','status-label')];
    el.replaceChildren(...elements);
  }
  function queue(waiting){
    const el=by('queue');if(!el)return;
    if(!waiting.length){el.replaceChildren(make('li','No tickets waiting.','empty-row'));return;}
    el.replaceChildren(...waiting.map((t,i)=>{
      const li=make('li','');
      li.append(make('span',String(i+1).padStart(2,'0')),make('strong',t.id),make('span',t.service));
      return li;
    }));
  }
  function finalHistory(tickets, readError){
    const el=by('ticket-history'); if(!el)return;
    const finished=tickets.filter(t=>t.status==='completed'||t.status==='skipped').reverse();
    const stamp=JSON.stringify([!!readError,finished.map(t=>[t.id,t.service,t.status])]);
    if(stamp===historyStamp)return;
    historyStamp=stamp;
    if(readError || !finished.length){
      el.replaceChildren(make('li',readError?'Ticket history unavailable.':'No tickets completed or skipped yet.','empty-row'));
      return;
    }
    el.replaceChildren(...finished.map((t,i)=>{
      const li=make('li','');
      const detail=make('span',t.service+' · ');
      detail.append(make('b',statuses[t.status]));
      li.append(make('span',String(i+1).padStart(2,'0')),make('strong',t.id),detail);
      return li;
    }));
  }
  function receipt(t, readError, tickets){
    const el=by('receipt');if(!el)return;
    const stillAhead=t&&t.status==='waiting'
      ? tickets.slice(0,tickets.indexOf(t)).filter(other=>other.status==='waiting'||other.status==='serving').length
      : 0;
    const stamp=JSON.stringify([!!readError,t?.id,t?.status,t?.service,stillAhead]);
    if(stamp===receiptStamp)return;
    receiptStamp=stamp;
    el.classList.toggle('empty',!t);
    if(readError){
      el.replaceChildren(make('strong','Ticket status unavailable'),make('span','Your ticket could not be checked. Try refreshing this tab.'));
      return;
    }
    if(!t){
      el.replaceChildren(make('strong','No ticket issued yet'),make('span','Choose a service and select Get Ticket.'));
      return;
    }
    const content=[make('span',statuses[t.status] || t.status,'badge'),make('strong',t.id,'number'),make('span',t.service)];
    if(t.status==='waiting'){
      const line=stillAhead===0 ? '0 people ahead · Next in line' : stillAhead+' '+(stillAhead===1?'person':'people')+' ahead';
      content.push(make('span',line+' · '+(stillAhead*5)+' min estimated','muted fine'));
    } else if(t.status==='serving'){
      content.push(make('strong','It’s your turn. Please proceed to Counter 01.'));
    } else {
      const message=t.status==='completed'?'Your service is complete.':'This ticket was skipped.';
      content.push(make('span',message,'muted fine'));
    }
    el.replaceChildren(...content);
  }
  function render(){
    if(!q){set('sync','Queue unavailable');show('Queue unavailable. Please reload.',true);return;}
    const tickets=q.list();
    const error=q.getError();
    const readError=q.getReadError();
    const waiting=tickets.filter(t=>t.status==='waiting');
    const serving=tickets.find(t=>t.status==='serving');
    viewState={serving:serving?.id||null,next:waiting[0]?.id||null};
    set('waiting',readError?'—':waiting.length);
    set('estimate',readError?'—':((waiting.length+(serving?1:0))*5)+' min');
    const estimateNote=by('estimate-note');
    if(estimateNote){
      const explain=!!serving&&!readError;
      estimateNote.hidden=!explain;
      if(explain)set('estimate-note','Counter busy. Estimate includes the ticket in service.');
    }
    set('completed',readError?'—':tickets.filter(t=>t.status==='completed').length);
    set('skipped',readError?'—':tickets.filter(t=>t.status==='skipped').length);
    set('now',serving?.id||'—');
    const submit=by('new-ticket')?.querySelector('button[type=submit]');
    if(submit)submit.disabled=busy||!!readError;
    const sync=by('sync');
    sync.classList.toggle('error',!!error);
    sync.replaceChildren(make('i',''),document.createTextNode(readError?'Storage unavailable':error?'Retry save':'Local demo'));
    const btn=[by('next'),by('done'),by('skip-ticket')];
    if(btn[0]){btn[0].disabled=busy||!!readError||!!serving||!waiting.length;btn[1].disabled=btn[2].disabled=busy||!!readError||!serving;}
    const callHint=by('call-hint');
    if(callHint){
      const hint=readError?'Queue unavailable. Try refreshing the page.':serving?'Complete or skip the current ticket first.':!waiting.length?'No one is waiting.':'';
      callHint.hidden=!hint;
      if(callHint.textContent!==hint)callHint.textContent=hint;
    }
    stage('staff-current',serving);
    stage('display-current',serving);
    queue(waiting);
    finalHistory(tickets, readError);
    if(mode==='visitor'){
      const current=tickets.find(t=>t.id===receiptId);

      receipt(current, readError, tickets);
    }
  }
  if(mode==='visitor'){
    const departments=by('departments');
    const form=by('new-ticket');
    function selectDepartment(){
      const active=departments.querySelector(':checked').getAttribute('aria-controls');
      for(const group of form.querySelectorAll('fieldset')){
        group.hidden=group.disabled=group.id!==active;
        if(group.disabled){
          const previous=group.querySelector(':checked');
          if(previous)previous.checked=false;
        }
      }
    }
    departments.addEventListener('change',()=>{ selectDepartment(); show(''); });
    window.addEventListener('pageshow',selectDepartment);
    selectDepartment();
  }
  by('new-ticket')?.addEventListener('submit',e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const service=new FormData(form).get('service');
    if(!service){show('Choose a service first.',true);form.querySelector('input:enabled')?.focus();return;}
    void action(()=>{
      const ticket=q?.issue(service);
      if(!ticket)return ()=>show(q?.getError()||'Could not issue a ticket.',true);
      return ()=>{
        remember(ticket.id);
        form.reset();
        show('Ticket '+ticket.id+' issued.');
        requestAnimationFrame(()=>{
          const title=by('receipt-title'), panel=title?.closest('.receipt-panel');
          if(!title||!panel)return;
          title.focus({preventScroll:true});
          const r=panel.getBoundingClientRect();
          if(r.top<0||r.bottom>window.innerHeight) panel.scrollIntoView({block:'start'});
        });
      };
    });
  });
  for(const [id,method,label] of [['next','callNext','Now serving'],['done','complete','Completed'],['skip-ticket','skip','Skipped']]){
    by(id)?.addEventListener('click',()=>{
      const expected=method==='callNext'?viewState.next:viewState.serving;
      if(!expected)return;
      void action(()=>{
        const t=q?.[method](expected);
        return ()=>show(t?label+' '+t.id+'.':q?.getError()||'The queue changed in another tab. Check the current ticket and try again.',!t);
      });
    });
  }
  q?.subscribe(render);
  window.addEventListener('pageshow',render);
  render();
})();
