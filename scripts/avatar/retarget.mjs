// Retargets CC0 locomotion, gesture, jump, climb and idle-variation clips onto an Avaturn (Mixamo-named) T-pose avatar and
// darkens its hair. World-space retargeting: each bone gets the source bone's rotation relative to
// the source T-pose, applied on top of the target's T-pose. See README.md for usage.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import * as THREE from 'three'
import { toneLips } from './lips.mjs'
import { addSmile } from './smile.mjs'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

/** three.js node hierarchy (transforms only) from a glTF document */
function hierarchy(doc) {
  const root = new THREE.Group()
  const byName = new Map()
  const build = (node, parent) => {
    const o = new THREE.Bone()
    o.name = node.getName()
    o.position.fromArray(node.getTranslation())
    o.quaternion.fromArray(node.getRotation())
    o.scale.fromArray(node.getScale())
    parent.add(o)
    byName.set(o.name, o)
    node.listChildren().forEach((c) => build(c, o))
  }
  doc.getRoot().listScenes()[0].listChildren().forEach((n) => build(n, root))
  root.updateMatrixWorld(true)
  return { root, byName }
}

function clip(doc, name) {
  const a = doc.getRoot().listAnimations().find((x) => x.getName() === name)
  if (!a) throw new Error('no clip ' + name)
  const tracks = a.listChannels().map((ch) => {
    const s = ch.getSampler()
    // getElement de-quantizes normalized accessors (meshopt/KHR_mesh_quantization)
    const read = (acc) => {
      const out = []
      const el = []
      for (let i = 0; i < acc.getCount(); i++) out.push(...acc.getElement(i, el))
      return out
    }
    const times = read(s.getInput())
    const values = read(s.getOutput())
    const n = ch.getTargetNode().getName()
    const p = ch.getTargetPath()
    if (p === 'rotation') return new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, values)
    if (p === 'translation') return new THREE.VectorKeyframeTrack(`${n}.position`, times, values)
    if (p === 'scale') return new THREE.VectorKeyframeTrack(`${n}.scale`, times, values)
    return null
  }).filter(Boolean)
  return new THREE.AnimationClip(name, -1, tracks)
}

function pose(h, doc, clipName, t = 0) {
  const mixer = new THREE.AnimationMixer(h.root)
  const action = mixer.clipAction(clip(doc, clipName))
  action.play()
  mixer.setTime(t)
  h.root.updateMatrixWorld(true)
  return mixer
}

const wpos = (o) => o.getWorldPosition(new THREE.Vector3())

const [input, output, actionsOut] = process.argv.slice(2)
if (!input || !output || !actionsOut) {
  console.error('Usage: node scripts/avatar/retarget.mjs <avaturn-t-pose.glb> <avatar.glb> <actions.glb>  (see scripts/avatar/README.md)')
  process.exit(1)
}
// CC0 animation sources (download links in README.md)
const UAL = process.env.UAL_GLB
const UAL2 = process.env.UAL2_GLB
const M2M_DIR = process.env.M2M_DIR
if (!UAL || !UAL2 || !M2M_DIR) {
  console.error('Set UAL_GLB / UAL2_GLB (Quaternius UAL1 and UAL2 Standard .glb) and M2M_DIR (folder with Mesh2Motion animations_*.glb)')
  process.exit(1)
}
const M2M = M2M_DIR + '/animations_greeting.glb'
const FPS = 30

// Unreal-style source bone → Mixamo-style target bone
const MAP = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head', head: 'Head' }
for (const [s, t] of [['l', 'Left'], ['r', 'Right']]) {
  Object.assign(MAP, {
    [`clavicle_${s}`]: `${t}Shoulder`, [`upperarm_${s}`]: `${t}Arm`, [`lowerarm_${s}`]: `${t}ForeArm`, [`hand_${s}`]: `${t}Hand`,
    [`thigh_${s}`]: `${t}UpLeg`, [`calf_${s}`]: `${t}Leg`, [`foot_${s}`]: `${t}Foot`, [`ball_${s}`]: `${t}ToeBase`
  })
  for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
    const F = f[0].toUpperCase() + f.slice(1)
    for (const i of [1, 2, 3]) MAP[`${f}_0${i}_${s}`] = `${t}Hand${F}${i}`
  }
}

const target = await io.read(input)
const ht = hierarchy(target)
const tRestWorld = new Map()
ht.byName.forEach((o, n) => tRestWorld.set(n, o.getWorldQuaternion(new THREE.Quaternion())))
const tRestLocal = new Map()
ht.byName.forEach((o, n) => tRestLocal.set(n, o.quaternion.clone()))
const tHips = ht.byName.get('Hips')
const tHipsRest = wpos(tHips)

const jobs = [
  { out: 'Idle', file: M2M_DIR + '/animations_idle-a.glb', name: 'Idle_A', loop: true, armsIn: 11 },
  { out: 'Walk', file: UAL, name: 'Walk_Formal_Loop', loop: true, armsIn: 9 },
  { out: 'Run', file: UAL, name: 'Jog_Fwd_Loop', loop: true, armsIn: 4 },
  { out: 'Wave', file: M2M, name: 'Greeting', loop: false, speed: 1.3 },
  // Explore mode: jumping and climbing
  { explore: true, out: 'JumpStart', file: UAL, name: 'Jump_Start', armsIn: 4 },
  { explore: true, out: 'JumpLoop', file: UAL, name: 'Jump_Loop', loop: true, armsIn: 4 },
  { explore: true, out: 'JumpLand', file: UAL, name: 'Jump_Land', armsIn: 4 },
  // In-place climbing cycle; the game raises the body up the wall while it loops
  { explore: true, out: 'Climb', file: UAL2, name: 'ClimbUp_1m', loop: true },
  // Gestures at the districts
  { explore: true, out: 'Interact', file: UAL, name: 'Interact', armsIn: 6 },
  { explore: true, out: 'Cast', file: UAL, name: 'Spell_Simple_Shoot', speed: 0.6 },
  { explore: true, out: 'Open', file: UAL2, name: 'Chest_Open' },
  // Idle personality
  { explore: true, out: 'IdleArms', file: UAL2, name: 'Idle_FoldArms_Loop', loop: true },
  { explore: true, out: 'IdlePhone', file: UAL2, name: 'Idle_TalkingPhone_Loop', loop: true, armsIn: 6 },
  { explore: true, out: 'IdleListen', file: M2M_DIR + '/animations_idle-listening.glb', name: 'Idle Listening', loop: true, armsIn: 9 },
  { explore: true, out: 'Nod', file: UAL2, name: 'Yes', armsIn: 9 },
  // Home page: sitting on the About bench
  { explore: true, out: 'SitIdle', file: UAL, name: 'Sitting_Idle_Loop', loop: true, armsIn: 6 },
  { explore: true, out: 'SitTalk', file: UAL, name: 'Sitting_Talking_Loop', loop: true, armsIn: 6 }
]

const docs = new Map()
const root = target.getRoot()
const buffer = root.listBuffers()[0]
const nodeByName = new Map(root.listNodes().map((n) => [n.getName(), n]))
// Target bones in parent-first order
const order = []
ht.root.traverse((o) => o.isBone && order.push(o))

for (const job of jobs) {
  if (!docs.has(job.file)) docs.set(job.file, await io.read(job.file))
  const src = docs.get(job.file)
  const hs = hierarchy(src) // rest pose == T-pose for both libraries (verified)
  const sRest = new Map()
  hs.byName.forEach((o, n) => sRest.set(n, o.getWorldQuaternion(new THREE.Quaternion())))
  const sPelvisRest = wpos(hs.byName.get('pelvis'))
  const scale = tHipsRest.y / sPelvisRest.y

  const c = clip(src, job.name)
  const mixer = new THREE.AnimationMixer(hs.root)
  mixer.clipAction(c).play()
  const speed = job.speed ?? 1
  const frames = Math.max(2, Math.round((c.duration / speed) * FPS) + 1)
  const times = []
  const rot = new Map()
  const hipsPos = []
  const q = new THREE.Quaternion()
  const inv = new THREE.Quaternion()
  const pw = new THREE.Quaternion()
  const adduct = new THREE.Quaternion()
  const Z = new THREE.Vector3(0, 0, 1)

  for (let f = 0; f < frames; f++) {
    const t = Math.min(c.duration, (f / FPS) * speed)
    times.push(f / FPS)
    mixer.setTime(t)
    hs.root.updateMatrixWorld(true)
    // reset target to rest each frame
    ht.byName.forEach((o, n) => o.quaternion.copy(tRestLocal.get(n)))
    ht.root.updateMatrixWorld(true)
    for (const bone of order) {
      const srcName = Object.keys(MAP).find((k) => MAP[k] === bone.name && hs.byName.has(k))
      if (!srcName) continue
      const sb = hs.byName.get(srcName)
      // world delta from T-pose, applied on top of the target's T-pose
      sb.getWorldQuaternion(q).multiply(inv.copy(sRest.get(srcName)).invert()).multiply(tRestWorld.get(bone.name))
      // The source characters are stockier: bring the arms closer to a slim body
      const side = /^Left(Arm|ForeArm)$/.test(bone.name) ? -1 : /^Right(Arm|ForeArm)$/.test(bone.name) ? 1 : 0
      if (side && job.armsIn) q.premultiply(adduct.setFromAxisAngle(Z, (side * job.armsIn * Math.PI) / 180))
      bone.parent.getWorldQuaternion(pw)
      bone.quaternion.copy(pw.invert().multiply(q))
      // Relax the clips' clenched fists halfway back toward the open rest pose
      if (/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(bone.name)) bone.quaternion.slerp(tRestLocal.get(bone.name), 0.55)
      bone.updateMatrixWorld(true)
      if (!rot.has(bone.name)) rot.set(bone.name, [])
      rot.get(bone.name).push(...bone.quaternion.toArray())
    }
    const d = wpos(hs.byName.get('pelvis')).sub(sPelvisRest).multiplyScalar(scale)
    hipsPos.push(d)
  }

  // In place: remove horizontal drift (root motion) and centre the sway
  const n = hipsPos.length
  const drift = hipsPos[n - 1].clone().sub(hipsPos[0])
  const mean = new THREE.Vector3()
  hipsPos.forEach((p, i) => {
    p.x -= drift.x * (i / (n - 1))
    p.z -= drift.z * (i / (n - 1))
    mean.add(p)
  })
  mean.divideScalar(n)
  const hipsLocal = []
  hipsPos.forEach((p) => {
    p.x -= mean.x
    p.z -= mean.z
    const w = tHipsRest.clone().add(p)
    hipsLocal.push(...tHips.parent.worldToLocal(w).toArray())
  })

  // Write the clip into the avatar document
  const anim = target.createAnimation(job.out)
  const input = target.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer)
  for (const [name, values] of rot) {
    const out = target.createAccessor().setType('VEC4').setArray(new Float32Array(values)).setBuffer(buffer)
    const s = target.createAnimationSampler().setInput(input).setOutput(out).setInterpolation('LINEAR')
    anim.addSampler(s).addChannel(target.createAnimationChannel().setTargetNode(nodeByName.get(name)).setTargetPath('rotation').setSampler(s))
  }
  const out = target.createAccessor().setType('VEC3').setArray(new Float32Array(hipsLocal)).setBuffer(buffer)
  const s = target.createAnimationSampler().setInput(input).setOutput(out).setInterpolation('LINEAR')
  anim.addSampler(s).addChannel(target.createAnimationChannel().setTargetNode(nodeByName.get('Hips')).setTargetPath('translation').setSampler(s))
  console.log(job.out, `${times[times.length - 1].toFixed(2)}s`, rot.size, 'bones', 'drift', drift.toArray().map((x) => x.toFixed(2)).join(','))
}

// Darken the hair to near-black (Avaturn's hair texture is reddish-brown)
for (const m of root.listMaterials()) {
  if (!/hair/i.test(m.getName())) continue
  const [, , , a] = m.getBaseColorFactor()
  m.setBaseColorFactor([0.11, 0.095, 0.09, a])
  console.log('darkened', m.getName())
}

// Avaturn's T-pose export has no facial blendshapes: tone down the lip colour and add a sculpted smile
await toneLips(target)
addSmile(target)

// Explore-only clips go in a separate animation file (skeleton nodes only, no mesh or textures) so the
// home page keeps loading the small avatar; three.js binds clips to bones by name
const exploreClips = new Set(jobs.filter((j) => j.explore).map((j) => j.out))
const actions = await io.readBinary(await io.writeBinary(target))
for (const a of actions.getRoot().listAnimations()) if (!exploreClips.has(a.getName())) a.dispose()
for (const n of actions.getRoot().listNodes()) n.setMesh(null).setSkin(null)
for (const list of [actions.getRoot().listMeshes(), actions.getRoot().listSkins(), actions.getRoot().listMaterials(), actions.getRoot().listTextures()]) list.forEach((x) => x.dispose())
await io.write(actionsOut, actions)
console.log('wrote', actionsOut)

for (const a of root.listAnimations()) if (exploreClips.has(a.getName())) a.dispose()
await io.write(output, target)
console.log('wrote', output)
