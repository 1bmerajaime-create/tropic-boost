/* Orders TB adapter. Read public catalog; authenticated writes require the protected rules. */
(() => {
 const configuration = window.TROPIC_ORDERS_CONFIG;
 const collections = ['events','recipes','sizes','products'];
 let sdk, db, auth, ready;
 function dayKey(now=new Date()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const value=type=>parts.find(part=>part.type===type).value;
  return `${value('year')}-${value('month')}-${value('day')}`;
 }
 function active(event, now=new Date()) {
  const day=dayKey(now);
  return typeof event.date==='string'&&event.date<=day&&day<=(event.endDate||event.date)&&event.onlineOrdersEnabled===true;
 }
 function previewEnabled() {
  return configuration.testingEnabled===true&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&
   new URLSearchParams(location.search).get('live')!=='1';
 }
 function setOrderLinksVisible(visible) {
  document.querySelectorAll('[data-order-link]').forEach(link=>{link.hidden=!visible;});
 }
 function initialize() {
  if(!ready) ready=Promise.all([
   import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js'),
   import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js'),
   import('https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js')
  ]).then(([appModule,authModule,firestore])=>{
   const app=appModule.initializeApp(configuration.firebase,'tropic-web-orders');
   db=firestore.getFirestore(app);auth=authModule.getAuth(app);sdk={...authModule,...firestore};
  });
  return ready;
 }
 async function refreshOrderLinks() {
  if(previewEnabled()){setOrderLinksVisible(true);return;}
  await initialize();
  const query=sdk.query(sdk.collection(db,'events'),sdk.where('onlineOrdersEnabled','==',true));
  const events=await sdk.getDocsFromServer(query);
  setOrderLinksVisible(events.docs.some(event=>active(event.data())));
 }
 async function load() {
  await initialize();
  const data=await Promise.all(collections.map(async name=>{
   const collection=sdk.collection(db,name);
   const result=await (name==='events'?sdk.getDocsFromServer(collection):sdk.getDocs(collection));
   return result.docs.map(document=>({...document.data(),id:document.id}));
  }));
  const catalog=Object.fromEntries(collections.map((name,index)=>[name,data[index]]));
  const events=catalog.events.filter(event=>active(event)).sort((a,b)=>a.date.localeCompare(b.date));
  const future=catalog.events.filter(event=>event.date>dayKey()).sort((a,b)=>a.date.localeCompare(b.date));
  return {...catalog,activeEvents:events,nextEvent:future[0]||null};
 }
 async function authenticate(){
  await initialize();
  if(!auth.currentUser)await sdk.signInAnonymously(auth);
  return auth.currentUser;
 }
 async function submit({event,productId,customerName,customerEmail,customerPhone,requestId}) {
  if(!configuration.submissionEnabled)throw new Error('ORDERING_NOT_ENABLED');
  const user=await authenticate();
  const id=requestId||crypto.randomUUID();
  const orderRef=sdk.doc(db,'orders',`web-${user.uid}-${id}`);
  const eventRef=sdk.doc(db,'events',event.id), counterRef=sdk.doc(db,'counters',event.id);
  const productRef=sdk.doc(db,'products',productId);
  return sdk.runTransaction(db,async tx=>{
   const [existing,eventDoc,productDoc,counterDoc]=await Promise.all([tx.get(orderRef),tx.get(eventRef),tx.get(productRef),tx.get(counterRef)]);
   if(existing.exists())return {...existing.data(),id:existing.id};
   if(!eventDoc.exists()||!active(eventDoc.data()))throw new Error('EVENT_CLOSED');
   if(!productDoc.exists())throw new Error('PRODUCT_UNAVAILABLE');
   const line=productDoc.data();
   const [recipeDoc,sizeDoc]=await Promise.all([tx.get(sdk.doc(db,'recipes',line.recipeId)),tx.get(sdk.doc(db,'sizes',line.sizeId))]);
   if(!recipeDoc.exists()||!sizeDoc.exists())throw new Error('PRODUCT_UNAVAILABLE');
   const recipe=recipeDoc.data(),size=sizeDoc.data();
   if(recipe.kind==='simple'||![350,500].includes(size.ml)||!Number.isFinite(size.price)||size.price<=0)throw new Error('PRODUCT_UNAVAILABLE');
   const number=(Number(counterDoc.data()?.value)||0)+1;
   const now=new Date().toISOString();
   const order={number,eventId:event.id,customerName:customerName.trim(),customerEmail:customerEmail.trim(),customerPhone:(customerPhone||'').trim(),
    customerUid:user.uid,source:'web',paymentMethod:'pendiente',paid:false,status:'pendiente',
    lines:[{productId,productName:recipe.name,quantity:1,unitPrice:size.price,baseUnitPrice:size.price,size:size.ml,ingredients:recipe.ingredients||[]}],
    subtotal:size.price,discount:0,total:size.price,createdAt:now,updatedAt:now};
   tx.set(counterRef,{value:number,webOrderId:orderRef.id},{merge:true});
   tx.set(orderRef,order);
   tx.set(sdk.doc(db,'publicOrders',`${event.id}-${number}`),{number,eventId:event.id,productName:recipe.name,size:size.ml,status:'pendiente',updatedAt:now,webOrderId:orderRef.id});
   tx.set(sdk.doc(db,'mailQueue',`${orderRef.id}-confirmation`),{orderId:orderRef.id,eventId:event.id,kind:'confirmation',status:'pending',createdAt:now});
   return {...order,id:orderRef.id};
  });
 }
 async function lookup(event, number) {
  await initialize();
  // This collection deliberately contains no customer names, email or phone.
  const result=await sdk.getDoc(sdk.doc(db,'publicOrders',`${event.id}-${number}`));
  return result.exists()?result.data():null;
 }
 async function subscribe(eventId, number, onStatus, onError) {
  await initialize();
  return sdk.onSnapshot(sdk.doc(db,'publicOrders',`${eventId}-${number}`),document=>{
   if(document.exists())onStatus(document.data());else onError?.(new Error('ORDER_NOT_FOUND'));
  },onError);
 }
 window.TropicOrdersBridge={load,submit,lookup,subscribe,active,dayKey,previewEnabled,setOrderLinksVisible,refreshOrderLinks};
})();
