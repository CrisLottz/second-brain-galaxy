/** What every layout gives the renderer: where each node and each area label goes. */
export interface SceneLayout {
  kind: "galaxy" | "brain";
  /** x, y, z per node (y is up). Folder nodes get positions too. */
  positions: Float32Array;
  /** Overall size in world units: sets camera distances and zoom limits. */
  radius: number;
  /** x, y, z per arm: where its area label sits. */
  armLabels: Float32Array;
}
