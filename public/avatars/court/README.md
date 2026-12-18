# Agent Court preview models

The 71 GLB files are exported from the Pentacles Agent Court's existing
articulated vessel rigs and portrait-derived face meshes. Each is a static,
self-contained figure with its original silhouette, colors and accessories.
They are intended for interactive portrait previews.

Source: the local `gregcastro23/Pentacles` checkout at `105b991`, including its
working-tree avatar updates. The export uses `createVesselAvatarMesh` and
`attachPortraitHead` from `src/lib/agents/` in that checkout.

Regenerate from the app repository with Bun and the installed Pentacles
dependencies:

```sh
bun scripts/export-agent-court-previews.mjs /path/to/Pentacles
```

The portrait-derived geometry incorporates MediaPipe's canonical face topology.
See [MEDIAPIPE-LICENSE.txt](MEDIAPIPE-LICENSE.txt) for its source and license.
