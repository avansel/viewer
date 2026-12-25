// Generate two cube levels from a 2:1 panorama using FFmpeg and ImageMagick 7.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const [, , source, destination] = process.argv
if (!source || !destination) throw new Error('Usage: node examples/convert.mjs input.jpg new-directory')
const dir = resolve(destination)
const image = resolve(source)
const run = (tool, ...args) => execFileSync(tool, args, {stdio:'inherit'})
// Existing files must never be overwritten.
mkdirSync(dir)
const scratch = mkdtempSync(join(tmpdir(), 'avansel-'))
try {
  const atlas = join(scratch, 'cube.png')
  run('ffmpeg','-loglevel','error','-i',image,'-vf',
    'v360=input=equirect:output=c3x2:out_forder=frblud:w=3072:h=2048','-frames:v','1',atlas)
  run('magick',atlas,'-crop','1024x1024','+repage',join(scratch,'side-%d.png'))
  for (let face = 0; face < 6; face++) {
    const side = join(scratch,'side-' + face + '.png')
    run('magick',side,'-resize','512x512','-quality','92',join(dir,'base-' + face + '.jpg'))
    run('magick',side,'-crop','512x512','+repage','-quality','94',join(dir,'level-' + face + '-%d.jpg'))
  }
  console.log('Created 30 tiles in',dir)
} finally {
  rmSync(scratch, {recursive:true, force:true})
}
