// A small procedural test chart keeps the local demo independent of external services.
export function chart(label, width = 512, height = 512, tint = 185) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = `hsl(${tint}, 46%, 19%)`
  ctx.fillRect(0,0,width,height)
  ctx.strokeStyle = `hsl(${tint}, 44%, 38%)`
  for (let x=0;x<width;x+=64) for(let y=0;y<height;y+=64) ctx.strokeRect(x,y,64,64)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = 'bold 34px sans-serif'
  if (width === 2*height) {
    for(let i=0;i<4;i++) ctx.fillText(label+' · '+(i*90)+'°', i*width/4, height/2)
  } else ctx.fillText(label, width/2, height/2, width-15)
  return canvas.toDataURL('image/jpeg',.83)
}

export const levels = count => Array.from({length:count},(_,i)=>({
  size:512 * 2**i, tileSize:512, fallback:i===0
}))
export const tiles = () => (s,l,x,y) => chart(`${s.toUpperCase()}  L${l+1}   ${x}, ${y}`,512,512,180+l*12)
