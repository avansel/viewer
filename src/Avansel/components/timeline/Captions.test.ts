import {it,expect} from 'vitest'
import { copyText, opacity } from './Captions'
import { copyTimeline } from './schedule'
const en={type:'caption',language:'en',id:'voice',text:'A\nB',start:1,end:4,fadeIn:1,fadeOut:.5} as const

it('calculates fades from the clock even on paused, reversed and skipped intervals',()=>{
  const cue=copyText(en,false)
  expect([4,1,1.5,2,3.75,.5,3.5].map(s=>opacity(cue,s))).toEqual([0,0,.5,1,.5,0,1])
})
it('rejects invalid labels, languages, text and fades at catalog time',()=>{
  const label={...en,type:'label',lat:0,lng:0} as const
  expect(()=>copyText(label,true)).toThrow()
  expect(()=>copyText({...label,lat:100},false)).toThrow()
  expect(()=>copyText({...en,text:' '},false)).toThrow()
  expect(()=>copyText({...en,language:''},false)).toThrow()
  expect(()=>copyText({...en,fadeIn:3},false)).toThrow()
  expect(()=>copyTimeline({duration:4,cues:[en],captionLanguage:'it'},'sphere')).toThrow()
})
