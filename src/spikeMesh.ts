// EXP-039 SPIKE — throwaway mechanism proof, NOT the piece.
//
// Question (EXP-039.md): can this viewer host a custom mesh whose
// geometry is computed from data at runtime — the mechanism class
// humo's 30DayMapChallenge pieces are built on (custom MeshDesc +
// view.registerMesh + view.addMesh), which CCL has never shipped
// (EXP-028 deliberately avoided it for the thunder ring).
//
// This file is the smallest possible answer: one MeshDesc subclass
// whose createMesh() builds a hexagonal prism BufferGeometry from a
// data value carried in the recipe (a real measured volume: the
// field's #1 building volume from the EXP-038 census, 2,542,545 m3).
// The prism's height is DERIVED at runtime — height = volume /
// footprint area — so the geometry is genuinely data-shaped, in
// miniature: the S3 rule "height is decided by volume alone".
//
// Placement is the SDK's own geodetic frame (MeshConfig.geodetic,
// terrain-referenced), so local geometry is plain metres, Y-up.
// The material is a plain MeshStandardMaterial with the EXP-037
// porcelain emissive; selective-bloom MRT wiring (humo's
// MeshDescWithSelectiveEffect + setupMaterialForMRT path) is the
// piece session's step, not this spike's — see EXP-039.md.
//
// Wired in viewer.ts behind the opt-in performance.spikeMesh flag
// (recipe exp039-spike-prism only). No other recipe is affected.
import { MeshDesc, type MeshConfig, type MeshUpdate, type ViewContext } from "@navaramap/three";
import type ThreeView from "@navaramap/three";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";

export type SpikePrismOptions = {
  /** The data value the geometry is computed from: a real volume, m3. */
  volume?: number;
  /** Footprint radius of the hexagonal prism, metres. */
  radius?: number;
};
type Description = { spikePrism?: SpikePrismOptions };
export type SpikePrismConfig = MeshConfig & Description;
type SpikePrismUpdate = MeshUpdate & Description;

const DEFAULT_VOLUME = 2542545; // EXP-038 census: the field's #1 volume (bldg_e10b086f, Kioicho)
const DEFAULT_RADIUS = 60;

export class SpikePrismDesc extends MeshDesc<SpikePrismConfig, SpikePrismUpdate, Mesh> {
  private config: SpikePrismConfig;

  constructor(view: ThreeView, ctx: ViewContext, config: SpikePrismConfig) {
    super(view, ctx, config);
    this.config = config;
  }

  createMesh() {
    const { volume = DEFAULT_VOLUME, radius = DEFAULT_RADIUS } = this.config.spikePrism ?? {};
    // The one rule, in miniature: the column's height is decided by
    // its volume alone (cylinder volume = footprint area x height).
    const height = volume / (Math.PI * radius * radius);

    // Hexagonal prism in the local geodetic frame (metres, Y-up):
    // ring in the XZ plane, walls + top fan, non-indexed so
    // computeVertexNormals yields flat facets.
    const ring: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ring.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    const positions: number[] = [];
    const tri = (a: number[], b: number[], c: number[]) => { positions.push(...a, ...b, ...c); };
    for (let i = 0; i < 6; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % 6];
      const a0 = [ax, 0, az], b0 = [bx, 0, bz], b1 = [bx, height, bz], a1 = [ax, height, az];
      tri(a0, b0, b1); tri(a0, b1, a1); // wall
      tri([0, height, 0], a1, b1); // top fan
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const material = new MeshStandardMaterial({
      color: 0x8b98ab,
      emissive: 0xbfc9d9,
      emissiveIntensity: 0.75,
      metalness: 0,
      roughness: 1,
    });
    return new Mesh(geometry, material);
  }
}
