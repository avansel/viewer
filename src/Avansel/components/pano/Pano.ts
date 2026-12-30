import type { Group, Mesh } from 'three'
import type { FlatView } from '../media/FlatView'

export default interface Pano {
  readonly flat?: FlatView
  readonly coverage?: import('../../Types').Coverage
  get(): Mesh | Group
  minFov(): number
  dispose(): void
}
