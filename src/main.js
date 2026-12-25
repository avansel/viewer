import { Avansel } from '../build/avansel.js'
import { chart, levels, tiles } from '../examples/fixture.js'

const viewer = id => new Avansel(document.getElementById(id))
viewer('pano1').sphere(chart('Sphere',2048,1024)).start()
viewer('pano2').sphere(chart('Direct',2048,1024,230)).withTween(false).start()
viewer('pano3').multires(levels(3),tiles).start()
viewer('pano4').multires(levels(16),tiles).start()
