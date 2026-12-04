/* Orders TB catalog/event connection. Live submissions are gated by protected rules; local demos never write. */
(() => {
 let products = [
  { id:'prod-dulcecita', name:'La Dulcecita', image:'assets/la-dulcecita.webp?v=2', ingredients:['Mango · Arándanos · Almendra crocanti · Miel','Mango · Blueberries · Crunchy almonds · Honey'] },
  { id:'prod-tropicoqueta', name:'La Tropicoqueta', image:'assets/la-tropicoqueta.webp?v=2', ingredients:['Granola · Crema de cacahuete · Plátano · Fresa','Granola · Peanut butter · Banana · Strawberry'] },
  { id:'prod-lotus', name:'La Lotus', image:'assets/la-lotus.webp', ingredients:['Lotus · Caramelo · Plátano · Arándanos','Lotus · Caramel · Banana · Blueberries'] }
 ];
 const customProduct={id:'prod-custom',name:'Crea tu bowl',custom:true,ingredients:['Elige tus frutas, crujientes y cremas.','Choose your fruit, crunch and sauces.']};
 products.push(customProduct);
 const toppings={solids:['Granola','Almendra crocanti','Lotus','Galleta'],softs:['Crema de cacahuete','Miel','Caramelo','Crema de pistacho'],fruits:['Plátano','Mango','Fresa','Arándanos'],extras:['Coco rallado','Choco chips','Proteína whey']};
 const toppingSurcharges={'Crema de pistacho':100,'Coco rallado':100,'Choco chips':100,'Proteína whey':150};
 const ingredientEnglish={'Almendra crocanti':'Crunchy almonds','Coco rallado':'Shredded coconut','Galleta':'Cookie','Crema de cacahuete':'Peanut butter','Miel':'Honey','Caramelo':'Caramel','Crema de pistacho':'Pistachio cream','Plátano':'Banana','Fresa':'Strawberry','Arándanos':'Blueberries','Proteína whey':'Whey protein'};
 const ingredientLabel=name=>document.documentElement.lang==='en'?(ingredientEnglish[name]||name):name;
 const freshCustom=()=>({solids:[],softs:[],fruits:[],extras:[]});
 let custom=freshCustom();
 const customExtras=()=>Math.max(0,custom.solids.length-1)+Math.max(0,custom.softs.length-1)+Math.max(0,custom.fruits.length-2);
 const extraCents=()=>product?.custom
  ? [...custom.softs,...custom.extras].reduce((total,name)=>total+(toppingSurcharges[name]||0),customExtras()*100)
  : 0;
 const customIngredients=()=>['Açaí',...custom.solids,...custom.softs,...custom.fruits,...custom.extras];
 const customSnapshot=()=>structuredClone(custom);
 let sizes = [{ ml:350, cents:1000 },{ ml:500, cents:1200 }];
 const screens=['order-intro','order-bowls','order-size','order-details','order-payment','order-confirmation','order-tracking','order-lookup','order-custom'];
 let step=0, product=null, size=null, transition=0;
 let paying=false, paidPreview=false, wallet=null, orderNumber=null, demoCounter=0, trackingState=0;
 let paymentTimer=0, statusTimer=0, latestOrder=null;
 const demoOrders=new Map();
 const params=new URLSearchParams(location.search);
 const previewMode=window.TropicOrdersBridge.previewEnabled();
 let activeEvent=null,trackingEvent=null,serviceData=null,serviceLoading=true,stopTracking=null,liveRequestId=null;
 const statusIndex={pendiente:0,en_preparacion:1,listo:2,entregado:3};

 const normalizeOrderNumber=value=>{
  const digits=value.trim().replace(/\s/g,'').replace(/^#/,'');
  return /^\d+$/.test(digits)&&/[1-9]/.test(digits)?digits.replace(/^0+/,''):null;
 };
 const $=id=>document.getElementById(id);
 const en=()=>document.documentElement.lang==='en';
 const t=(es,english)=>en()?english:es;
 const price=(cents,minimumFractionDigits=2)=>new Intl.NumberFormat(en()?'en-IE':'es-ES',{style:'currency',currency:'EUR',minimumFractionDigits}).format(cents/100);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const bowlTrack=$('order-products');
 let visibleBowl=0, bowlScrollTimer=0;
 const bowlIndex=()=>Math.round(bowlTrack.scrollLeft/(bowlTrack.children[1].offsetLeft-bowlTrack.firstElementChild.offsetLeft));
 const showBowl=index=>{
  const card=bowlTrack.children[index];
  if(card)bowlTrack.scrollTo({left:card.offsetLeft-bowlTrack.firstElementChild.offsetLeft,behavior:'instant'});
 };
 const toggle=document.querySelector('.nav-toggle');
 toggle.addEventListener('click',()=>{
  const open=$('mobile-nav').hidden;
  $('mobile-nav').hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  document.body.style.overflow=open?'hidden':'';
 });
 function renderBowls(){
  bowlTrack.innerHTML=products.map(item=>`
   <button type="button" class="order-bowl ${item.custom?'order-bowl-custom':''}" data-product="${item.id}">
    <span class="order-bowl-photo">${item.custom?'<span class="order-custom-art" aria-hidden="true"><span>+</span><svg viewBox="0 0 160 140"><path d="M25 55Q80 70 135 55C135 95 109 116 92 118V128H68V118C49 116 25 95 25 55Z"/><ellipse cx="80" cy="55" rx="55" ry="10"/></svg></span>':`<img src="${item.image}" alt="" width="1092" height="1440" />`}</span>
    <span class="order-bowl-copy">
     <span class="order-bowl-name">${item.custom?t('Crea tu bowl','Create your bowl'):item.name}</span>
     <span class="order-bowl-ingredients">${item.ingredients[en()?1:0]}</span>
    </span>
   </button>`).join('');
  bowlTrack.classList.toggle('has-next',products.length>1);
  visibleBowl=Math.min(visibleBowl,products.length-1);
  if(step===1)showBowl(visibleBowl);
 }
 bowlTrack.addEventListener('scroll',()=>{
  if(step!==1||products.length<2)return;
  clearTimeout(bowlScrollTimer);
  bowlScrollTimer=setTimeout(()=>{
   if(step!==1||transition||products.length<2)return;
   visibleBowl=bowlIndex();
  },150);
 },{passive:true});
 function render(){
  renderCustom();
  $('order-size-options').innerHTML=sizes.map(item=>`<button type="button" class="order-size-choice" data-size="${item.ml}" aria-pressed="${size?.ml===item.ml}"><span><svg viewBox="0 0 60 76" aria-hidden="true" class="${item.ml===500?'cup-big':''}"><ellipse cx="30" cy="15" rx="23" ry="6"/><path d="M7 15L13 63Q30 73 47 63L53 15"/><path d="M12 25Q30 34 48 25"/><path d="M16 41H44"/></svg><strong>${item.ml} ml</strong><b>${price(item.cents)}</b></span></button>`).join('');
  if(product){
   $('order-payment-image').hidden=Boolean(product.custom);
   if(product.image)$('order-payment-image').src=product.image;
   $('order-payment-name').textContent=product.custom?t('Crea tu bowl','Create your bowl'):product.name;
   $('order-payment-ingredients').hidden=!product.custom;
   $('order-payment-ingredients').textContent=product.custom?customIngredients().map(ingredientLabel).join(' · '):'';
  }
  if(size){$('order-payment-size').textContent=`${size.ml} ml`;$('order-payment-total').textContent=price(size.cents+extraCents());}
 }
 function renderCustom(){
  const groups=[['solids',t('El crujiente','The crunch'),1],['softs',t('La crema','The sauce'),1],['fruits',t('La fruta','The fruit'),2],['extras','Extras',0]];
  $('order-custom-options').innerHTML=groups.map(([key,label,free])=>{
   const included=free?`<small>${t(`${free} incluido${free>1?'s':''}`,`${free} included`)}</small>`:'';
   const options=toppings[key].map(name=>{
    const surcharge=toppingSurcharges[name];
    return `<label><input type="checkbox" data-group="${key}" value="${name}" ${custom[key].includes(name)?'checked':''} />
     <span>${ingredientLabel(name)}${surcharge?`<small>+${price(surcharge,0)}</small>`:''}</span></label>`;
   }).join('');
   return `<fieldset class="order-topping-group"><legend>${label}${included}</legend><div class="order-topping-options">${options}</div></fieldset>`;
  }).join('');
  updateCustomTotal();
 }
 function updateCustomTotal(){
  $('order-custom-total').textContent=extraCents()?t(`Extras: +${price(extraCents())}`,`Extras: +${price(extraCents())}`):t('Ingredientes incluidos en tu bowl','Ingredients included in your bowl');
 }
 $('order-custom-options').addEventListener('change',event=>{
  const input=event.target;if(!input.matches('input[data-group]'))return;
  const key=input.dataset.group;
  custom[key]=input.checked?[...custom[key],input.value]:custom[key].filter(name=>name!==input.value);
  updateCustomTotal();
 });
 $('order-custom-next').addEventListener('click',()=>{
  if(step!==8||transition||!product?.custom||!size)return;
  render();go(3);
 });
 function go(next){
  if(transition)return;
  if(next<4&&!paidPreview&&paying)cancelPayment();
  if(next<=3&&paidPreview){clearTimeout(statusTimer);paidPreview=false;orderNumber=null;trackingState=0;}
  const old=$(screens[step]);
  const show=()=>{
   old.hidden=true;old.classList.remove('is-leaving');step=next;
   $(screens[step]).hidden=false;
   $('order-journey').hidden=step===0;
   if(step===1)showBowl(visibleBowl);
   $('order-payment-feedback').hidden=true;
   window.scrollTo({top:0,behavior:'instant'});
   const heading=$(screens[step]).querySelector('h1');heading.tabIndex=-1;heading.focus({preventScroll:true});
   transition=0;
  };
  if(reduced.matches){show();return;}
  old.classList.add('is-leaving');transition=setTimeout(show,180);
 }
 function startOrder(){
  if(previewMode){go(1);return;}
  if(serviceLoading||!activeEvent||!window.TROPIC_ORDERS_CONFIG.submissionEnabled){renderService();return;}
  go(1);
 }
 $('order-start').addEventListener('click',startOrder);
 $('order-back').addEventListener('click',()=>{
  if(transition)return;
  if(step===7){go(0);return;}
  if(step===8||(step===3&&product?.custom)){
   size=null;
   custom=freshCustom();
   render();
   go(2);
   return;
  }
  go(step-1);
 });
 bowlTrack.addEventListener('click',event=>{
  const button=event.target.closest('[data-product]');if(!button)return;
  const next=products.find(item=>item.id===button.dataset.product);
  if(!next||transition)return;
  if(product?.id!==next.id)size=null;
  visibleBowl=products.indexOf(next);
  product=next;render();go(2);
 });
 $('order-size-options').addEventListener('click',event=>{
  const choice=event.target.closest('[data-size]');
  if(!choice||transition||!product)return;
  size=sizes.find(item=>item.ml===Number(choice.dataset.size));
  render();go(product.custom?8:3);
 });
 $('order-form').addEventListener('submit',event=>{
  event.preventDefault();
  const name=$('order-form').elements.customerName;
  if(name.value.trim().length<2){name.setCustomValidity(t('Introduce tu nombre.','Enter your name.'));$('order-form').reportValidity();return;}
  if(!$('order-form').reportValidity())return;
  render();go(4);
 });
 $('order-form').elements.customerName.addEventListener('input',event=>event.target.setCustomValidity(''));
 function cancelPayment(){
  clearTimeout(paymentTimer);paymentTimer=0;paying=false;
  $('order-payment').removeAttribute('aria-busy');
  document.querySelectorAll('[data-wallet]').forEach(button=>{button.disabled=false;button.classList.remove('is-processing');});
 }
 function renderPreviewOrder(){
  if(!paidPreview)return;
  $('order-confirm-number').textContent=orderNumber;
  $('order-tracking-number').textContent=t(`Pedido ${orderNumber}`,`Order ${orderNumber}`);
  const name=latestOrder?.name||$('order-form').elements.customerName.value.trim();
  $('order-confirm-name').textContent=name;
  $('order-confirm-image').hidden=Boolean(product.custom);
  if(product.image)$('order-confirm-image').src=product.image;
  $('order-confirm-product').textContent=product.custom?t('Crea tu bowl','Create your bowl'):product.name;
  $('order-confirm-ingredients').hidden=!product.custom;
  $('order-confirm-ingredients').textContent=product.custom?customIngredients().map(ingredientLabel).join(' · '):'';
  $('order-confirm-size').textContent=`${size.ml} ml`;
  $('order-confirm-total').textContent=price(size.cents+extraCents());
  $('order-tracking-product').textContent=product.custom?t('Crea tu bowl','Create your bowl'):product.name;
  $('order-tracking-size').textContent=`${size.ml} ml`;
  updateTracking();
 }
 const trackingTitles=[['Pedido recibido.','Order received.'],['Preparando tu boost.','Making your boost.'],['Tu bowl está listo.','Your bowl is ready.'],['Disfruta tu momento.','Enjoy your moment.']];
 function updateTracking(){
  if(latestOrder&&latestOrder.number===orderNumber)latestOrder.state=trackingState;
  const language=en()?1:0;
  $('order-tracking-title').textContent=trackingTitles[trackingState][language];
  $('order-tracking').dataset.status=String(trackingState);
  $('order-confirm-status').textContent=[['Recibido','Received'],['En preparación','Being prepared'],['Listo para recoger','Ready for pickup'],['Recogido','Collected']][trackingState][language];
  document.querySelectorAll('.order-tracking-timeline li').forEach((item,index)=>{
   item.classList.toggle('is-complete',index<trackingState);item.classList.toggle('is-current',index===trackingState);
   if(index===trackingState)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
  });
  $('order-advance').hidden=!previewMode||trackingState===3;
  $('order-new-tracking').hidden=trackingState!==3;
  $('order-advance').textContent=trackingState===2?t('Marcar como recogido','Mark as collected'):t('Siguiente estado','Next status');
  if(step===6)$('order-tracking-live').textContent=trackingTitles[trackingState][language];
 }
 function scheduleTracking(){
  clearTimeout(statusTimer);
  if(!previewMode){subscribeLive();return;}
  if(trackingState<2){statusTimer=setTimeout(()=>{trackingState++;updateTracking();scheduleTracking();},7000);}
 }
 document.querySelectorAll('[data-wallet]').forEach(button=>button.addEventListener('click',()=>{
  if(!previewMode||transition||paying||step!==4||!product||!size||!$('order-form').reportValidity())return;
  if(paidPreview){go(5);return;}
  wallet=button.dataset.wallet;paying=true;
  document.querySelectorAll('[data-wallet]').forEach(item=>{item.disabled=true;item.classList.toggle('is-processing',item===button);});
  $('order-payment').setAttribute('aria-busy','true');
  $('order-payment-feedback').textContent=t('Simulando el pago…','Simulating payment…');
  $('order-payment-feedback').hidden=false;
  paymentTimer=setTimeout(()=>{
   cancelPayment();paidPreview=true;orderNumber=`#${String(++demoCounter).padStart(3,'0')}`;trackingState=0;
   latestOrder={number:orderNumber,product:{...product},size:{...size},wallet,name:$('order-form').elements.customerName.value.trim(),custom:customSnapshot(),state:0};
   demoOrders.set(normalizeOrderNumber(orderNumber),latestOrder);
   renderPreviewOrder();go(5);
  },1000);
 }));
 function reopenTracking(){
  if(!latestOrder||transition)return;
  cancelPayment();custom=latestOrder.custom?structuredClone(latestOrder.custom):freshCustom();product=latestOrder.product;size=latestOrder.size;wallet=latestOrder.wallet;orderNumber=latestOrder.number;trackingState=latestOrder.state;paidPreview=true;
  render();renderPreviewOrder();go(6);scheduleTracking();
 }
 $('order-find-tracking').addEventListener('click',()=>{
  if(transition)return;
  if(previewMode&&latestOrder){reopenTracking();return;}
  $('order-lookup-feedback').hidden=true;go(7);
 });
 $('order-lookup-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const input=normalizeOrderNumber($('order-lookup-form').elements.orderNumber.value);
  if(!previewMode){
   if(serviceLoading||!trackingEvent){$('order-lookup-feedback').textContent=t('Selecciona un evento abierto para buscar tu pedido.','Choose an open event to find your order.');$('order-lookup-feedback').hidden=false;return;}
   try{
    if(!input)throw new Error('ORDER_NOT_FOUND');
    const found=await window.TropicOrdersBridge.lookup(trackingEvent,input);
    if(!found)throw new Error('ORDER_NOT_FOUND');
    $('order-tracking-number').textContent=t(`Pedido #${String(found.number).padStart(3,'0')}`,`Order #${String(found.number).padStart(3,'0')}`);
    $('order-tracking-product').textContent=found.productName;$('order-tracking-size').textContent=`${found.size} ml`;
    orderNumber=`#${String(found.number).padStart(3,'0')}`;trackingState=statusIndex[found.status]??0;
    updateTracking();go(6);scheduleTracking();return;
   }catch{
    $('order-lookup-feedback').textContent=t('No encontramos ese pedido en este evento. Revisa el número.','We could not find that order in this event. Check the number.');$('order-lookup-feedback').hidden=false;return;
   }
  }
  // A fixed example lets visitors explore tracking before creating a demo order.
  if(input==='1'&&!demoOrders.has('1')){
   demoOrders.set('1',{number:'#001',product:{...products[1]},size:{...sizes[1]},wallet:'Apple Pay',name:t('Cliente','Customer'),state:0});
  }
  const found=input&&demoOrders.get(input);
  if(found){latestOrder=found;reopenTracking();return;}
  $('order-lookup-feedback').textContent=t('No encontramos ese pedido en esta prueba. Crea uno para ver su seguimiento.','That order is not available in this preview. Create one to see its tracking.');
  $('order-lookup-feedback').hidden=false;
 });
 $('order-lookup-form').elements.orderNumber.addEventListener('input',()=>{$('order-lookup-feedback').hidden=true;});
 $('order-lookup-create').addEventListener('click',startOrder);
 $('order-view-tracking').addEventListener('click',()=>{
  if(transition||!paidPreview)return;
  go(6);scheduleTracking();
 });
 $('order-advance').addEventListener('click',()=>{
  if(!previewMode||trackingState>=3)return;
  trackingState++;updateTracking();scheduleTracking();
 });
 function newOrder(){
  if(transition)return;
  clearTimeout(statusTimer);statusTimer=0;stopTracking?.();stopTracking=null;liveRequestId=null;cancelPayment();paidPreview=false;wallet=null;orderNumber=null;trackingState=0;product=null;size=null;custom=freshCustom();
  $('order-form').reset();$('order-form').elements.customerName.setCustomValidity('');
  render();if(previewMode||activeEvent)go(1);else go(0);
 }
 $('order-new-confirm').addEventListener('click',newOrder);
 $('order-new-tracking').addEventListener('click',newOrder);
 window.addEventListener('pagehide',()=>{clearTimeout(paymentTimer);clearTimeout(statusTimer);stopTracking?.();});

 function renderService(){
  const area=$('order-service');
  const eventId=params.get('event');
  const available=previewMode||Boolean(serviceData?.activeEvents.some(event=>!eventId||event.id===eventId));
  window.TropicOrdersBridge.setOrderLinksVisible(available);
  if(step===0)$('order-intro').hidden=!available;
  if(previewMode){area.textContent='';return;}
  if(serviceLoading){area.textContent=t('Conectando con Orders TB…','Connecting to Orders TB…');return;}
  if(activeEvent){
   area.textContent=window.TROPIC_ORDERS_CONFIG.submissionEnabled?`${activeEvent.name} · ${t('Recogida en el stand','Pickup at the stand')}`:t(`${activeEvent.name} · Los pedidos online todavía no están abiertos.`,`${activeEvent.name} · Online ordering is not open yet.`);
  }else if(serviceData?.activeEvents.length>1){area.textContent=t('Elige el evento en el que estás.','Choose the event you are attending.');}
  else if(serviceData?.nextEvent){area.textContent=t(`No hay pedidos abiertos hoy. Próximo evento: ${serviceData.nextEvent.name}.`,`Ordering is closed today. Next event: ${serviceData.nextEvent.name}.`);}
  else{area.textContent=t('Los pedidos online no están disponibles ahora.','Online ordering is currently unavailable.');}
  $('order-start').disabled=!activeEvent||!window.TROPIC_ORDERS_CONFIG.submissionEnabled;
 }
 function applyCatalog(data){
  const publicProducts=[];
  for(const known of products.filter(item=>!item.custom)){
   const recipe=data.recipes.find(item=>item.id===known.id);
   if(!recipe||!data.products.some(item=>item.recipeId===recipe.id))continue;
   publicProducts.push({...known,name:recipe.name,ingredients:[(recipe.ingredients||[]).filter(item=>item!=='Açaí').join(' · '),(recipe.ingredients||[]).filter(item=>item!=='Açaí').join(' · ')]});
  }
  if(!publicProducts.length)throw new Error('CATALOG_UNAVAILABLE');
  const liveSizes=data.sizes.filter(item=>[350,500].includes(item.ml)&&Number.isFinite(item.price)&&item.price>0).map(item=>({ml:item.ml,cents:Math.round(item.price*100),id:item.id}));
  if(!liveSizes.length)throw new Error('CATALOG_UNAVAILABLE');
  products=publicProducts;sizes=liveSizes;renderBowls();render();
 }
 async function connectService(){
  if(previewMode){serviceLoading=false;renderService();return;}
  $('order-start').disabled=true;renderService();
  try{
   serviceData=await window.TropicOrdersBridge.load();applyCatalog(serviceData);
   const explicit=params.get('event');
   activeEvent=explicit?serviceData.activeEvents.find(event=>event.id===explicit):serviceData.activeEvents.length===1?serviceData.activeEvents[0]:null;
   trackingEvent=activeEvent;
   const select=$('order-event-select');select.replaceChildren(new Option(t('Elige tu evento','Choose your event'),''));
   for(const event of serviceData.activeEvents)select.add(new Option(event.name,event.id));
   $('order-event-choice').hidden=Boolean(explicit)||serviceData.activeEvents.length<2;
   select.value=activeEvent?.id||'';
   serviceLoading=false;renderService();
   if(params.get('order')&&trackingEvent){
    go(7);
    setTimeout(()=>{
     $('order-lookup-form').elements.orderNumber.value=params.get('order');
     $('order-lookup-form').requestSubmit();
    },250);
   }
  }catch{serviceLoading=false;serviceData=null;renderService();}
 }
 $('order-event-select').addEventListener('change',()=>{
  stopTracking?.();stopTracking=null;latestOrder=null;paidPreview=false;orderNumber=null;liveRequestId=null;
  activeEvent=serviceData.activeEvents.find(event=>event.id===$('order-event-select').value)||null;trackingEvent=activeEvent;renderService();
 });
 async function subscribeLive(){
  stopTracking?.();stopTracking=null;
  if(!trackingEvent||!orderNumber)return;
  try{stopTracking=await window.TropicOrdersBridge.subscribe(trackingEvent.id,normalizeOrderNumber(orderNumber),record=>{
   trackingState=statusIndex[record.status]??0;updateTracking();
  },()=>{$('order-tracking-live').textContent=t('No se puede actualizar el estado. Revisa tu conexión.','Unable to update the status. Check your connection.');});}catch{}
 }
 $('order-send-live').addEventListener('click',async()=>{
  if(previewMode||paying||transition||!product||!size||!activeEvent||!$('order-form').reportValidity())return;
  const variant=serviceData.products.find(item=>item.recipeId===product.id&&item.sizeId===(size.id||`size-${size.ml}`));
  if(!variant)return;
  liveRequestId=liveRequestId||crypto.randomUUID();paying=true;$('order-send-live').disabled=true;
  try{
   const form=$('order-form').elements;
   const result=await window.TropicOrdersBridge.submit({event:activeEvent,productId:variant.id,customerName:form.customerName.value,customerEmail:form.customerEmail.value,customerPhone:form.customerPhone.value,requestId:liveRequestId});
   paidPreview=true;orderNumber=`#${String(result.number).padStart(3,'0')}`;trackingState=statusIndex[result.status]??0;
   latestOrder={number:orderNumber,product:{...product},size:{...size},name:result.customerName,state:trackingState};
   renderPreviewOrder();go(5);
  }catch{
   $('order-payment-feedback').textContent=t('No se ha podido confirmar el pedido. Comprueba que el evento siga abierto e inténtalo de nuevo.','Unable to confirm the order. Check that the event is still open and try again.');$('order-payment-feedback').hidden=false;
  }finally{paying=false;$('order-send-live').disabled=false;}
 });
 document.querySelectorAll('[data-wallet]').forEach(button=>{button.hidden=!previewMode;});
 $('order-send-live').hidden=previewMode;
 function renderPaymentNote(){
  $('order-payment-note').textContent=previewMode?t('Pago de prueba. No se realizan cobros.','Preview payment. No charges are made.'):t('Pago online todavía no conectado. El pedido se envía pendiente de pago en el stand.','Online payments are not connected yet. Orders are sent as unpaid for payment at the stand.');
  $('order-send-live').textContent=t('Enviar pedido · Pagar en el stand','Send order · Pay at the stand');
 }
 renderPaymentNote();connectService();
 window.addEventListener('languagechange',()=>{renderBowls();render();renderPreviewOrder();renderService();renderPaymentNote();});
 renderBowls();
 render();
})();
