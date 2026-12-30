import { expect, it, vi } from 'vitest'
import { Transport } from './Transport'

function fixture(time: number, ended = false) {
  const media = Object.assign(new EventTarget(), {
    readyState: 4, duration: 2, currentTime:time, ended, paused:true,
    play:vi.fn(async () => {}), load:vi.fn(), pause:vi.fn(), removeAttribute:vi.fn()
  })
  const clip = new Transport(media as unknown as HTMLMediaElement,'clip.webm',{},()=>{})
  clip.load()
  return {media,clip}
}

it('restarts a finished resource and plays inside the gesture', async () => {
  const {media,clip} = fixture(2,true)
  const replay = clip.replay()
  expect(media.load).toHaveBeenCalledTimes(1)
  expect(media.play).toHaveBeenCalledTimes(1)
  await replay
})

it('handles a loop enabled at the end before replay', async () => {
  const {media,clip} = fixture(2)
  clip.setLoop(true)
  await clip.replay()
  expect(media.load).toHaveBeenCalledTimes(1)
  expect(clip.loop).toBe(true)
})

it('reuses the buffered source during normal playback', async () => {
  const {media,clip} = fixture(1)
  await clip.replay()
  expect(media.load).not.toHaveBeenCalled()
  expect(clip.currentTime).toBe(0)
})

it('does not restart disposed clips', () => {
  const {media,clip} = fixture(2,true)
  clip.dispose()
  expect(()=>clip.replay()).toThrow('disposed')
  expect(media.play).not.toHaveBeenCalled()
})
