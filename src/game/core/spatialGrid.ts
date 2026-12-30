// Uniform grid for neighbour lookups on the XZ plane. Rebuilt once per
// simulation step, it lets each soldier check only nearby soldiers instead of
// every soldier on the field.

export interface GridPoint {
  x: number;
  z: number;
}

export class SpatialGrid<T extends GridPoint> {
  private readonly cells = new Map<number, T[]>();

  constructor(private readonly cellSize = 4) {}

  private key(cx: number, cz: number): number {
    // Packs two signed cell coordinates (|c| < 32768) into one number.
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  public rebuild(items: readonly T[], include: (item: T) => boolean = () => true): void {
    for (const bucket of this.cells.values()) bucket.length = 0;
    for (const item of items) {
      if (!include(item)) continue;
      const k = this.key(Math.floor(item.x / this.cellSize), Math.floor(item.z / this.cellSize));
      let bucket = this.cells.get(k);
      if (!bucket) {
        bucket = [];
        this.cells.set(k, bucket);
      }
      bucket.push(item);
    }
  }

  /** Calls `visit` for every item in the cells that overlap the radius. */
  public forEachNear(x: number, z: number, radius: number, visit: (item: T) => void): void {
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minZ = Math.floor((z - radius) / this.cellSize);
    const maxZ = Math.floor((z + radius) / this.cellSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) visit(bucket[i]);
      }
    }
  }
}
