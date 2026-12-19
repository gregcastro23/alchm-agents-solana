import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { AGENT_COURT_PREVIEW_IDS } from '../lib/agents/agent-preview'

const checkout = process.argv[2]
if (!checkout)
  throw new Error('Usage: bun scripts/export-agent-court-previews.mjs /path/to/Pentacles')

const root = resolve(checkout)
const source = path => resolve(root, path)
const output = resolve(import.meta.dir, '../public/avatars/court')
const { createVesselAvatarMesh, disposeVesselAvatar } = await import(
  source('src/lib/agents/vessel-avatar-3d.ts')
)
const { attachPortraitHead } = await import(source('src/lib/agents/vessel-portrait-head.ts'))
const { computeRelativeAdvantage } = await import(source('src/lib/agents/rating-contract.ts'))
const { HISTORICAL_AGENTS } = await import(source('src/alchm-chart/historical-agents.js'))
const { GLTFExporter } = await import(
  source('node_modules/three/examples/jsm/exporters/GLTFExporter.js')
)
const catalog = JSON.parse(
  await readFile(source('src/lib/agents/historical-vessel-catalog.json'), 'utf8')
)

// Three's binary exporter uses a browser FileReader for its final buffer assembly.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => {
      this.result = result
      this.onloadend?.()
    })
  }
}

await mkdir(output, { recursive: true })

for (const id of AGENT_COURT_PREVIEW_IDS) {
  const agent = HISTORICAL_AGENTS.find(entry => entry.key === id)
  const baseline = catalog.agents[id]
  if (!agent || !baseline) throw new Error(`Court catalog is missing ${id}`)

  const avatar = createVesselAvatarMesh(
    {
      ...baseline,
      key: id,
      handle: agent.handle,
      faction: agent.faction,
      factionName: agent.factionName,
      provenance: 'historical',
      ratingSource: 'live',
      relativeAdvantage: computeRelativeAdvantage(baseline.ratings),
      seals: [],
      surge: {
        meter: 0,
        active: false,
        surgeType: 'equilibrium',
        monica: null,
        monicaState: 'absent',
        heat: 0,
        reactivity: 0,
        statBoosts: {},
      },
    },
    { loadPortraitFace: false }
  )

  try {
    avatar.userData.portraitHead = attachPortraitHead(avatar, id, async key =>
      JSON.parse(await readFile(source(`public/avatars/faces/${key}.json`), 'utf8'))
    )
    await avatar.userData.portraitHead.ready
    if (!avatar.getObjectByName('SculptedFaceMesh'))
      throw new Error(`Court face failed to load: ${id}`)

    const { rig, astralHalo, sealOrbiters } = avatar.userData
    astralHalo.visible = false
    sealOrbiters.visible = false
    rig.name = id

    // Strip scene references and gameplay metadata from the portable, static preview.
    rig.traverse(node => {
      node.userData = {}
      const materials = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of materials) if (material) material.userData = {}
    })
    rig.userData = { agentId: id, source: 'Pentacles Agent Court' }

    const buffer = await new GLTFExporter().parseAsync(rig, { binary: true, onlyVisible: true })
    await writeFile(resolve(output, `${id}.glb`), new Uint8Array(buffer))
    console.log(`${id}: ${(buffer.byteLength / 1024).toFixed(0)} KiB`)
  } finally {
    disposeVesselAvatar(avatar)
  }
}
