import { MathUtils } from 'three';
import { pano } from '../config.json'


interface AxisBounds {
    min: number,
    max: number
}

export interface SideBounds {
    x: AxisBounds,
    y: AxisBounds
}

interface Position {
    x: number,
    y: number,
    z: number
}

interface Level {
    size: number,
    tileSize: number
}

export interface TileInfo {
    x: number,
    y: number,
    offsetX: number,
    offsetY: number,
    width: number,
    height: number
}

export const sides = [ 'f', 'b', 'l', 'r', 'u', 'd' ]

export const latLngToPos = (lat:number, lng: number): Position => {
    const phi = MathUtils.degToRad( 90 - lat );
    const theta = MathUtils.degToRad( lng );
    const radius = 50;
    let pos: Position = { x: 0, y: 0, z: 0 }
    pos.x = radius * Math.sin( phi ) * Math.cos( theta );
    pos.y = radius * Math.cos( phi );
    pos.z = radius * Math.sin( phi ) * Math.sin( theta );
    return pos
}

// Work in image pixels until the last step. At level 15 a rounded world-space
// tile width would select a different column thousands of pixels away.
export function tilesFor(level: number, {tileSize, size}: Level, bounds: SideBounds): TileInfo[] {
    if (!bounds?.x || !bounds?.y) return []
    const units = (pano.tileBase + pano.maxLevels - level) / size
    const count = Math.ceil(size / tileSize)
    const index = (value: number) => MathUtils.clamp(Math.floor(value * size / tileSize), 0, count - 1)
    const tiles: TileInfo[] = []
    for (let x = index(bounds.x.min); x <= index(bounds.x.max); x++) {
        for (let y = index(bounds.y.min); y <= index(bounds.y.max); y++) {
            tiles.push({
                x, y, offsetX: x * tileSize * units, offsetY: y * tileSize * units,
                width: Math.min(tileSize, size - x * tileSize) * units,
                height: Math.min(tileSize, size - y * tileSize) * units
            })
        }
    }
    return tiles
}

export const normLng = (lng: number) => ((lng % 360) + 360) % 360
export const normLat = (lat: number) => MathUtils.clamp(lat, -90, 90)
