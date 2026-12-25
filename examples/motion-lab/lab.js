import {Avansel} from './avansel.js'

const $ = s=>document.querySelector(s)
const all = s=>[...document.querySelectorAll(s)]
const viewer = new Avansel($('#pano')).start()
const controls=viewer.controls
const variants=[
  {label:'Сейчас', decay:0, caption:'Текущий режим Avansel 0.3.2 с плавным догонянием.'},
  {label:'Короткий',decay:160,caption:'Движение за мышью с коротким выбегом.'},
  {label:'Баланс',decay:360,caption:'Отпустите на ходу. Для остановки задержите мышь.'},
  {label:'Длинный',decay:680,caption:'Свободное вращение с продолжительным выбегом.'}
]
const small=innerWidth<720
const scenes=[
  {id:'park',type:'sphere',source:'/park.jpg',view:{lat:innerHeight<800?-21:-17,lng:12,fov:small?85:62},hotspots:[
    {id:'pond',label:'Пруд',lat:-12,lng:small?353:347},
    {id:'flowers',label:'Цветы',lat:-5,lng:15},
    {id:'seat',label:'Скамейка',lat:-24,lng:small?28:34}
  ]},
  {id:'canyon',type:'sphere',source:'/canyon.jpg',view:{lat:-4,lng:96,fov:65}},
  {id:'bay',type:'multires',view:{lat:-10,lng:145,fov:55},levels:[
    {tileSize:374,size:374,fallback:true},...[749,1498,2996,5992].map(size=>({tileSize:512,size}))
  ],source:()=>(s,l,x,y)=>'/bay/'+(l+1)+'/'+s+y+'_'+x+'.jpg'}
]
let saved={}
try {saved=JSON.parse(localStorage.getItem('avansel-drag-v1'))||{}} catch {}
let mode=Number(saved.mode)||3
if(![1,2,3,4].includes(mode))mode=3
const gain=$('#gain'), decay=$('#decay')
const testButton=$('#throw'),travel=$('#travel')
const home=()=>scenes.find(s=>s.id===viewer.getSceneId())?.view||scenes[0].view
let testFrame=0, measurement
let hint=''
function clearTest(){
  cancelAnimationFrame(testFrame)
  testFrame=0
  measurement=null
  travel.value='Выбег —'
  $('#caption').textContent=hint
}
function startMeasurement(){
  measurement={last:viewer.getView(),angle:0}
  travel.value='Выбег 0,0°'
}
viewer.canvas.addEventListener('cameraMove',({detail})=>{
  if(!measurement)return
  const prev=measurement.last
  const yaw=(detail.lng-prev.lng+540)%360-180
  measurement.angle+=Math.hypot(yaw,detail.lat-prev.lat)
  measurement.last=detail
  travel.value='Выбег '+measurement.angle.toFixed(1).replace('.',',')+'°'
})
viewer.canvas.addEventListener('dragRelease',({detail:{pointerType,pause,speed}})=>{
  startMeasurement()
  const input={mouse:'Мышь',touch:'Касание',pen:'Перо',test:'Тест'}[pointerType]||'Жест'
  const gap=Math.round(pause)
  const result=speed ? speed.toFixed(1).replace('.',',')+'°/с' :
    +decay.value===0 ? 'инерция отключена' : gap>=300 ? 'удержание' : 'малая скорость'
  $('#caption').textContent=input+' · '+result+(pointerType==='test'?'':' · пауза '+gap+' мс')
  syncState()
})
testButton.onclick=()=>{
  if(controls.isInteracting||!viewer.getSceneId())return
  clearTest()
  const start=home()
  controls.setView(start)
  const direct=controls.motion.config.direct
  // Repeat the same 200 ms sweep. Only motion after release counts as travel.
  const velocity=-75*(direct?controls.motion.config.gain:1)
  const started=performance.now()
  if(direct)controls.motion.sample(started,viewer.getView())
  function sweep(){
    const elapsed=Math.min(200,performance.now()-started)
    const target={lng:start.lng+velocity*elapsed/1000,lat:start.lat}
    if(direct)controls.dragTo(target,started+elapsed)
    else controls.setView(target,true)
    if(elapsed<200){
      testFrame=requestAnimationFrame(sweep)
      return
    }
    testFrame=0
    if(direct)controls.releaseDrag('test',started+elapsed)
    else startMeasurement()
    syncState()
  }
  testFrame=requestAnimationFrame(sweep)
  syncState()
}
gain.value=saved.gain??100
decay.value=saved.decay??variants[mode-1].decay
const save=()=>{
  try {localStorage.setItem('avansel-drag-v1',JSON.stringify({mode,gain:gain.value,decay:decay.value}))}catch{}
}
function apply(){
  const direct=mode!==1
  const variant=variants[mode-1]
  const custom=direct&&(Number(gain.value)!==100||Number(decay.value)!==variant.decay)
  controls.setDrag({direct,gain:gain.value/100,decayMs:Number(decay.value)})
  for(const el of all('[data-mode]'))el.setAttribute('aria-pressed',String(+el.dataset.mode===mode))
  gain.disabled=decay.disabled=!direct
  $('#gainOut').value=direct?(gain.value/100).toFixed(2).replace('.',',')+'×':'—'
  $('#decayOut').value=direct?decay.value+' мс':'—'
  hint=!direct ? variant.caption : +decay.value===0 ? 'Инерция отключена. Остановка сразу после отпускания.' :
    custom ? 'Чем больше время затухания, тем дольше выбег.' : variant.caption
  $('#caption').textContent=hint
  $('#selection').hidden=true
  syncState()
  save()
}
function pick(i){
  clearTest()
  controls.setView(viewer.getView())
  mode=i
  gain.value=100
  decay.value=variants[mode-1].decay
  apply()
}
all('[data-mode]').forEach(el=>el.addEventListener('click',()=>pick(+el.dataset.mode)))
for(const slider of [gain,decay])slider.oninput=()=>{
  if(!controls.motion.moving && !testFrame)clearTest()
  apply()
}
$('#decay').title='Время до снижения скорости на 90%. Ноль отключает инерцию.'
$('#gain').title='При 1,00× точка под курсором следует за мышью'
function setView(view){
  clearTest()
  viewer.setView(view)
}
$('#reset').onclick=()=>setView(home())
$('#plus').onclick=()=>setView({fov:viewer.getView().fov/1.25})
$('#minus').onclick=()=>setView({fov:viewer.getView().fov*1.25})
$('#hide').onclick=()=>{
  const hide=document.body.classList.toggle('clean')
  $('#hide').setAttribute('aria-pressed',String(hide))
  $('#hide').title=hide?'Показать панель (H)':'Скрыть панель (H)'
  $('#hide').setAttribute('aria-label',$('#hide').title)
}
let timer
$('#copy').onclick=async()=>{
  const text='Avansel · '+mode+' «'+variants[mode-1].label+'»'+(mode>1?' · '+(gain.value/100).toFixed(2)+'× · '+decay.value+' мс':'')
  const field=$('#selection')
  field.value=text
  field.hidden=false
  field.select()
  try{
    await navigator.clipboard.writeText(text)
    $('#copy span').textContent='Скопировано'
  }catch{$('#copy span').textContent='Выделено'}
  clearTimeout(timer)
  timer=setTimeout(()=>{$('#copy span').textContent='Скопировать выбор'},2500)
}
document.addEventListener('keydown',event=>{
  if (event.ctrlKey||event.altKey||event.metaKey||event.repeat)return
  if(/^[1-4]$/.test(event.key))pick(+event.key)
  if(event.code==='KeyR')$('#reset').click()
  if(event.code==='KeyT')testButton.click()
  if(event.code==='KeyH'||(event.key==='Escape'&&document.body.classList.contains('clean')))$('#hide').click()
})
all('[data-scene]').forEach(el=>el.onclick=()=>{
  if(!viewer.getSceneId())return
  clearTest()
  testButton.disabled=true
  $('#loading').hidden=false
  controls.setView(viewer.getView())
  viewer.goToScene(el.dataset.scene)
})
viewer.canvas.addEventListener('sceneChanged',({detail})=>{
  clearTest()
  testButton.disabled=false
  for(const el of all('[data-scene]'))el.setAttribute('aria-pressed',String(el.dataset.scene===detail.id))
  for(const el of all('.avansel-hotspot'))el.setAttribute('aria-label',el.textContent)
  $('#loading').hidden=true
})
viewer.canvas.addEventListener('panoError',({detail})=>{
  if(detail.fatal){$('#loading').textContent='Панорама недоступна';$('#loading').hidden=false;testButton.disabled=!viewer.getSceneId()}
})
viewer.canvas.addEventListener('hotspotClick',({detail})=>{
  clearTest()
  controls.setView(viewer.getView())
  for(const el of all('.avansel-hotspot')){
    if(el.dataset.id===detail.id&&!el.hasAttribute('data-active'))el.setAttribute('data-active','')
    else el.removeAttribute('data-active')
  }
})
viewer.canvas.addEventListener('pointerdown',()=>{
  clearTest()
  syncState()
  for(const el of all('.avansel-hotspot'))el.removeAttribute('data-active')
  $('#selection').hidden=true
})
viewer.canvas.addEventListener('pointerup',event=>{
  if(!controls.motion.config.direct&&!controls.isInteracting&&event.button===0)startMeasurement()
  syncState()
})
viewer.canvas.addEventListener('pointercancel',()=>{
  clearTest()
  $('#caption').textContent='Браузер прервал жест'
})
viewer.canvas.addEventListener('lostpointercapture',()=>{
  if(!measurement&&!controls.isInteracting)$('#caption').textContent=hint
})
viewer.canvas.addEventListener('wheel',event=>{
  if(!event.deltaY)return
  clearTest()
  $('#caption').textContent='Масштаб изменён колёсиком или трекпадом'
},{passive:true})
window.addEventListener('blur',()=>{if(testFrame)clearTest()})
const status=$('#state')
let last
function syncState(){
  const now=controls.isInteracting?'drag':testFrame?'test':controls.motion.moving?'momentum':controls.catchingUp?'tween':'idle'
  if (now!==last) {
    last=status.dataset.kind=now
    status.textContent={drag:'Захват',test:'Бросок',tween:'Сглаживание',momentum:'Инерция',idle:'Покой'}[now]
  }
}
function update(){
  syncState()
  requestAnimationFrame(update)
}
apply()
update()
viewer.setScenes(scenes)
