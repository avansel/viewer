import type { Group, Mesh } from 'three'

export default interface Pano {
  readonly coverage?: import('../../Types').Coverage
  get(): Mesh | Group
  minFov(): number
  dispose(): void
}
