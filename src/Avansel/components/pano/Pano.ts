import type { Group, Mesh } from 'three'

export default interface Pano {
  get(): Mesh | Group
  minFov(): number
  dispose(): void
}
