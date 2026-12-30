import { expect, it, vi } from 'vitest'
import { Transport } from './Transport'

function endedClip() {
  const media = Object.assign(new EventTarget(), {
    readyState: 4, duration: 2, currentTime: 2, seeking: true,
    play: vi.fn(async () => {}), pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn()
  })
  const clip = new Transport(media as unknown as HTMLMediaElement,'clip.webm',{},()=>{})
  return {media,clip}
}

it('starts a replay after the end-of-stream rewind settles', async () => {
  const {media,clip} = endedClip()
  clip.setLoop(true)
  const replay = clip.replay()
  expect(media.currentTime).toBe(0)
  expect(media.play).not.toHaveBeenCalled()
  media.dispatchEvent(new Event('seeked'))
  await replay
  expect(media.play).toHaveBeenCalledTimes(1)
})

it.each(['pause','dispose','seek'] as const)('cancels a pending replay on %s', async action => {
  const {media,clip} = endedClip()
  const replay = clip.replay()
  if (action==='seek') clip.seek(.5)
  else clip[action]()
  media.dispatchEvent(new Event('seeked'))
  await expect(replay).rejects.toMatchObject({name:'AbortError'})
  expect(media.play).not.toHaveBeenCalled()
})
