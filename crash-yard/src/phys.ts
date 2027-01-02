// The physics of the yard: a thin layer over Jolt. Every body has a plain mirror (position, turn, speed) that the game reads and that is
// fresh after each step. Changes go through the methods, never into the mirror.
import type Api from "jolt-physics/wasm";
export type JoltApi = Awaited<ReturnType<typeof Api>>;
export const LAYER = { fixed: 0, prop: 1, part: 2, player: 3, debris: 4, all: 5, solid: 6, still: 7 } as const;
export type Layer = (typeof LAYER)[keyof typeof LAYER];
export type Kind = "ground" | "part" | "crate" | "barrel" | "tank" | "tyre" | "prop" | "machine" | "sled" | "player" | "charge" | "rocket" | "debris";
export interface Hit { body: Body | null; x: number; y: number; z: number; nx: number; ny: number; nz: number; t: number }
/** Two bodies that began to touch. The normal points from a to b and speed is how fast they closed in. */
export interface Touch { a: Body; b: Body; x: number; y: number; z: number; nx: number; ny: number; nz: number; speed: number; fresh: boolean }
export type Form = { box: [number, number, number]; round?: number } | { ball: number } | { pill: [number, number]; lie?: boolean } | { tube: [number, number]; round?: number } | { hull: number[] } | { mesh: { points: ArrayLike<number>; index: ArrayLike<number> } };
export interface Recipe { kind: Kind; form: Form; x: number; y: number; z: number; q?: readonly [number, number, number, number]; mass?: number; layer?: Layer; friction?: number; bounce?: number; moves?: "dynamic" | "kinematic" | "fixed"; drag?: number; spin?: number; fast?: boolean; upright?: boolean; group?: number; sub?: number; quiet?: boolean }

export class Body {
  px = 0; py = 0; pz = 0; qx = 0; qy = 0; qz = 0; qw = 1; vx = 0; vy = 0; vz = 0; wx = 0; wy = 0; wz = 0;
  alive = true; awake = true; owner: unknown = null; part = 0; group = 0;
  /** Seconds in which this body still counts as thrown by the player, and by which throw. */
  thrown = 0; throwId = 0;
  readonly kind: Kind; readonly mass: number; readonly rad: number; readonly j: any; readonly id: any; readonly key: number; readonly moves: boolean;
  private w: World;
  constructor(w: World, j: any, r: Recipe, mass: number, rad: number) { this.w = w; this.j = j; this.id = j.GetID(); this.key = this.id.GetIndexAndSequenceNumber(); this.kind = r.kind; this.mass = mass; this.rad = rad; this.moves = (r.moves ?? "dynamic") !== "fixed"; this.group = r.group ?? 0; this.read(); }
  read(): void {
    const p = this.j.GetPosition(); this.px = p.GetX(); this.py = p.GetY(); this.pz = p.GetZ();
    const q = this.j.GetRotation(); this.qx = q.GetX(); this.qy = q.GetY(); this.qz = q.GetZ(); this.qw = q.GetW();
    if (!this.moves) return;
    const v = this.j.GetLinearVelocity(); this.vx = v.GetX(); this.vy = v.GetY(); this.vz = v.GetZ();
    const a = this.j.GetAngularVelocity(); this.wx = a.GetX(); this.wy = a.GetY(); this.wz = a.GetZ();
  }
  speed(): number { return Math.hypot(this.vx, this.vy, this.vz); }
  wake(): void { if (this.alive && this.moves) { this.w.bi.ActivateBody(this.id); this.awake = true; } }
  /** An impulse, at the middle of the body or at a point of the world. */
  push(x: number, y: number, z: number, at?: readonly [number, number, number]): void {
    if (!this.alive || !this.moves) return; const w = this.w; w.a.Set(x, y, z);
    if (at) { w.r.Set(at[0], at[1], at[2]); w.bi.AddImpulse(this.id, w.a, w.r); this.read(); } else { w.bi.AddImpulse(this.id, w.a); this.vx += x / this.mass; this.vy += y / this.mass; this.vz += z / this.mass; }
    this.awake = true;
  }
  setVel(x: number, y: number, z: number): void { if (!this.alive) return; this.w.a.Set(x, y, z); this.w.bi.SetLinearVelocity(this.id, this.w.a); this.vx = x; this.vy = y; this.vz = z; this.awake = true; }
  setSpin(x: number, y: number, z: number): void { if (!this.alive) return; this.w.a.Set(x, y, z); this.w.bi.SetAngularVelocity(this.id, this.w.a); this.wx = x; this.wy = y; this.wz = z; this.awake = true; }
  addVel(x: number, y: number, z: number): void { this.setVel(this.vx + x, this.vy + y, this.vz + z); }
  addSpin(x: number, y: number, z: number): void { this.setSpin(this.wx + x, this.wy + y, this.wz + z); }
  place(x: number, y: number, z: number, q?: readonly [number, number, number, number]): void {
    const w = this.w; w.r.Set(x, y, z); if (q) { w.q.Set(q[0], q[1], q[2], q[3]); w.bi.SetPositionAndRotation(this.id, w.r, w.q, w.J.EActivation_Activate); } else w.bi.SetPosition(this.id, w.r, w.J.EActivation_Activate); this.read();
  }
  /** Carry a kinematic body to a place within one step. */
  move(x: number, y: number, z: number, q: readonly [number, number, number, number], dt: number): void { const w = this.w; w.r.Set(x, y, z); w.q.Set(q[0], q[1], q[2], q[3]); w.bi.MoveKinematic(this.id, w.r, w.q, dt); }
  friction(f: number): void { this.w.bi.SetFriction(this.id, f); }
  gravity(f: number): void { this.w.bi.SetGravityFactor(this.id, f); }
  regroup(group: number, sub: number): void { this.group = group; this.w.setGroup(this.j, group, sub); }
  toWorld(x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
    const { qx, qy, qz, qw } = this, tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = this.px + x + qw * tx + qy * tz - qz * ty; out[1] = this.py + y + qw * ty + qz * tx - qx * tz; out[2] = this.pz + z + qw * tz + qx * ty - qy * tx; return out;
  }
  toLocal(x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
    x -= this.px; y -= this.py; z -= this.pz; const qx = -this.qx, qy = -this.qy, qz = -this.qz, qw = this.qw, tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + qy * tz - qz * ty; out[1] = y + qw * ty + qz * tx - qx * tz; out[2] = z + qw * tz + qx * ty - qy * tx; return out;
  }
}

/** A joint between two bodies. Muscles pull it towards a pose with a limited force. */
export class Joint {
  broken = false; readonly a: Body; readonly b: Body; readonly c: any; readonly hinge: boolean; readonly ra: number[]; readonly rb: number[];
  private w: World; private force = -1; private motor: any[];
  constructor(w: World, a: Body, b: Body, c: any, hinge: boolean, at: number[]) { this.w = w; this.a = a; this.b = b; this.c = c; this.hinge = hinge; this.ra = a.toLocal(at[0]!, at[1]!, at[2]!); this.rb = b.toLocal(at[0]!, at[1]!, at[2]!); this.motor = hinge ? [c.GetMotorSettings()] : [c.GetSwingMotorSettings(), c.GetTwistMotorSettings()]; }
  /** How strong the muscle is, in newton metres. Zero lets the joint hang. */
  power(nm: number): void {
    if (this.broken || Math.abs(nm - this.force) < 0.25) return; const J = this.w.J, on = nm > 0.3 ? J.EMotorState_Position : J.EMotorState_Off;
    for (const m of this.motor) { m.set_mMinTorqueLimit(-nm); m.set_mMaxTorqueLimit(nm); }
    if (this.force <= 0.3 !== nm <= 0.3 || this.force < 0) { if (this.hinge) this.c.SetMotorState(on); else { this.c.SetSwingMotorState(on); this.c.SetTwistMotorState(on); } }
    this.force = nm;
  }
  bend(angle: number): void { if (!this.broken) this.c.SetTargetAngle(angle); }
  /** Where the second body should point, as a turn seen from the first one. */
  aim(x: number, y: number, z: number, w: number): void { if (this.broken) return; this.w.q.Set(x, y, z, w); this.c.SetTargetOrientationBS(this.w.q); }
  cut(): void { if (this.broken) return; this.broken = true; this.w.ps.RemoveConstraint(this.c); this.w.joints.delete(this); this.a.wake(); this.b.wake(); }
}
export interface Swing { a: Body; b: Body; at: number[]; /** The middle of the range and the way the limb points now. */ mid: number[]; now: number[]; side: number[]; wide: number; deep: number; twist: [number, number]; friction?: number }

const TICK_TOUCHES = 320;
export class World {
  J: any; ps: any; bi: any; a: any; r: any; q: any; bodies = new Map<number, Body>(); joints = new Set<Joint>();
  onTouch: (t: Touch) => void = () => {};
  private jolt: any; private ray: any; private rayEnd: any; private raySet: any; private collect: any; private layers: [any, any][] = []; private any: any; private shapeAny: any; private queue: Touch[] = []; private filter: any; private forms = new Map<string, any>();
  /** Pairs of sub groups (parts of one dummy) that pass through each other. */
  constructor(J: JoltApi, apart: [number, number][], subs: number) {
    this.J = J; const g: any = J, set = new g.JoltSettings(), N = 8, pair = new g.ObjectLayerPairFilterTable(N), L = LAYER;
    const meet: [number, number][] = [[L.fixed, L.prop], [L.fixed, L.part], [L.fixed, L.player], [L.fixed, L.debris], [L.prop, L.prop], [L.prop, L.part], [L.prop, L.player], [L.prop, L.debris], [L.part, L.part], [L.part, L.player], [L.all, L.fixed], [L.all, L.prop], [L.all, L.part], [L.solid, L.fixed], [L.solid, L.prop], [L.still, L.fixed]];
    for (const [a, b] of meet) pair.EnableCollision(a, b);
    const bp = new g.BroadPhaseLayerInterfaceTable(N, 2), still = new g.BroadPhaseLayer(0), moving = new g.BroadPhaseLayer(1);
    for (let i = 0; i < N; i++) bp.MapObjectToBroadPhaseLayer(i, i === L.fixed ? still : moving);
    set.mObjectLayerPairFilter = pair; set.mBroadPhaseLayerInterface = bp; set.mObjectVsBroadPhaseLayerFilter = new g.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pair, N); set.mMaxBodies = 2048; set.mMaxBodyPairs = 8192; set.mMaxContactConstraints = 6144;
    this.jolt = new g.JoltInterface(set); g.destroy(set); this.ps = this.jolt.GetPhysicsSystem(); this.bi = this.ps.GetBodyInterface();
    this.a = new g.Vec3(0, 0, 0); this.r = new g.RVec3(0, 0, 0); this.q = new g.Quat(0, 0, 0, 1);
    this.ray = new g.RRayCast(); this.raySet = new g.RayCastSettings(); this.collect = new g.CastRayClosestHitCollisionCollector(); this.any = new g.BodyFilter(); this.shapeAny = new g.ShapeFilter(); this.rayEnd = new g.RVec3(0, 0, 0);
    for (let i = 0; i < N; i++) this.layers.push([new g.DefaultBroadPhaseLayerFilter(this.jolt.GetObjectVsBroadPhaseLayerFilter(), i), new g.DefaultObjectLayerFilter(this.jolt.GetObjectLayerPairFilter(), i)]);
    this.filter = new g.GroupFilterTable(subs); this.filter.AddRef(); for (const [a, b] of apart) this.filter.DisableCollision(a, b);
    const say = new g.ContactListenerJS(), note = (one: number, two: number, man: number, fresh: boolean): void => {
      if (this.queue.length >= TICK_TOUCHES) return;
      const A = this.bodies.get(g.wrapPointer(one, g.Body).GetID().GetIndexAndSequenceNumber()), B = this.bodies.get(g.wrapPointer(two, g.Body).GetID().GetIndexAndSequenceNumber()); if (!A || !B) return;
      if (!fresh && A.kind !== "machine" && B.kind !== "machine" && A.kind !== "charge" && B.kind !== "charge") return;
      const m = g.wrapPointer(man, g.ContactManifold), n = m.mWorldSpaceNormal, nx = n.GetX(), ny = n.GetY(), nz = n.GetZ(), p = m.GetWorldSpaceContactPointOn1(0), x = p.GetX(), y = p.GetY(), z = p.GetZ();
      const va = this.at(A, x, y, z), vb = this.at(B, x, y, z), speed = (va[0]! - vb[0]!) * nx + (va[1]! - vb[1]!) * ny + (va[2]! - vb[2]!) * nz;
      if (speed > 0.4 || A.kind === "charge" || B.kind === "charge" || A.kind === "rocket" || B.kind === "rocket") this.queue.push({ a: A, b: B, x, y, z, nx, ny, nz, speed, fresh });
    };
    say.OnContactAdded = (a: number, b: number, m: number) => note(a, b, m, true); say.OnContactPersisted = (a: number, b: number, m: number) => note(a, b, m, false); say.OnContactRemoved = () => {}; say.OnContactValidate = () => g.ValidateResult_AcceptAllContactsForThisBodyPair;
    this.ps.SetContactListener(say);
  }
  /** The speed of a body at a point of the world, from the mirror, so from before the blow. */
  at(b: Body, x: number, y: number, z: number): number[] { const rx = x - b.px, ry = y - b.py, rz = z - b.pz; return [b.vx + b.wy * rz - b.wz * ry, b.vy + b.wz * rx - b.wx * rz, b.vz + b.wx * ry - b.wy * rx]; }
  /** How often the solver goes over the joints in one part of a step. */
  effort(speed: number, place: number): void { const s = this.ps.GetPhysicsSettings(); s.mNumVelocitySteps = speed; s.mNumPositionSteps = place; this.ps.SetPhysicsSettings(s); }
  gravity(y: number): void { this.a.Set(0, y, 0); this.ps.SetGravity(this.a); }

  private shape(f: Form): [any, number, boolean] {
    const g = this.J, key = "mesh" in f || "hull" in f ? "" : JSON.stringify(f), had = key && this.forms.get(key); if (had) return [had[0], had[1], true];
    let s: any, rad = 1;
    if ("box" in f) { const [x, y, z] = f.box; this.a.Set(x, y, z); s = new g.BoxShape(this.a, Math.min(f.round ?? 0.03, Math.min(x, y, z) * 0.9), undefined); rad = Math.hypot(x, y, z); }
    else if ("ball" in f) { s = new g.SphereShape(f.ball, undefined); rad = f.ball; }
    else if ("pill" in f) { s = new g.CapsuleShape(f.pill[0], f.pill[1], undefined); rad = f.pill[0] + f.pill[1]; if (f.lie) { const q = new g.Quat(0, 0, Math.SQRT1_2, Math.SQRT1_2); this.a.Set(0, 0, 0); s = new g.RotatedTranslatedShape(this.a, q, s); g.destroy(q); } }
    else if ("tube" in f) { s = new g.CylinderShape(f.tube[0], f.tube[1], Math.min(f.round ?? 0.03, f.tube[0] * 0.9, f.tube[1] * 0.9), undefined); rad = Math.hypot(f.tube[0], f.tube[1]); }
    else if ("hull" in f) { const h = new g.ConvexHullShapeSettings(); rad = 0; for (let i = 0; i < f.hull.length; i += 3) { this.a.Set(f.hull[i], f.hull[i + 1], f.hull[i + 2]); h.mPoints.push_back(this.a); rad = Math.max(rad, Math.hypot(f.hull[i]!, f.hull[i + 1]!, f.hull[i + 2]!)); } h.mMaxConvexRadius = 0.02; const r = h.Create(); if (r.HasError()) throw new Error("hull: " + r.GetError().c_str()); s = r.Get(); }
    else { const { points, index } = f.mesh, v = new g.VertexList(), t = new g.IndexedTriangleList(), m = new g.PhysicsMaterialList(), one = new g.Float3(0, 0, 0); for (let i = 0; i < points.length; i += 3) { one.x = points[i]; one.y = points[i + 1]; one.z = points[i + 2]; v.push_back(one); } for (let i = 0; i < index.length; i += 3) { const k = new g.IndexedTriangle(index[i], index[i + 1], index[i + 2], 0); t.push_back(k); g.destroy(k); } const h = new g.MeshShapeSettings(v, t, m), r = h.Create(); if (r.HasError()) throw new Error("mesh: " + r.GetError().c_str()); s = r.Get(); for (const k of [one, v, t, m]) g.destroy(k); }
    if (key) { s.AddRef(); this.forms.set(key, [s, rad]); } return [s, rad, !!key];
  }
  add(r: Recipe): Body {
    const g = this.J, [s, rad] = this.shape(r.form), moves = r.moves ?? "dynamic", fixed = moves === "fixed"; this.r.Set(r.x, r.y, r.z); const q = r.q ?? [0, 0, 0, 1]; this.q.Set(q[0], q[1], q[2], q[3]);
    const c = new g.BodyCreationSettings(s, this.r, this.q, fixed ? g.EMotionType_Static : moves === "kinematic" ? g.EMotionType_Kinematic : g.EMotionType_Dynamic, r.layer ?? (fixed ? LAYER.fixed : LAYER.prop));
    c.mFriction = r.friction ?? 0.6; c.mRestitution = r.bounce ?? 0; c.mLinearDamping = r.drag ?? 0.03; c.mAngularDamping = r.spin ?? 0.15; if (r.fast) c.mMotionQuality = g.EMotionQuality_LinearCast;
    if (r.upright) c.mAllowedDOFs = g.EAllowedDOFs_TranslationX | g.EAllowedDOFs_TranslationY | g.EAllowedDOFs_TranslationZ;
    const mass = r.mass ?? 1; if (moves === "dynamic") { c.mOverrideMassProperties = g.EOverrideMassProperties_CalculateInertia; c.mMassPropertiesOverride.mMass = mass; }
    c.mMaxLinearVelocity = 60; c.mMaxAngularVelocity = 40;
    const j = this.bi.CreateBody(c); g.destroy(c); if (!j || !g.getPointer(j)) throw new Error("no room for another body");
    if (r.group) this.setGroup(j, r.group, r.sub ?? 0);
    this.bi.AddBody(j.GetID(), fixed ? g.EActivation_DontActivate : g.EActivation_Activate); const b = new Body(this, j, r, mass, rad); this.bodies.set(b.key, b); return b;
  }
  setGroup(j: any, group: number, sub: number): void { const c = j.GetCollisionGroup(); c.SetGroupFilter(this.filter); c.SetGroupID(group); c.SetSubGroupID(sub); }
  remove(b: Body): void { if (!b.alive) return; for (const j of [...this.joints]) if (j.a === b || j.b === b) j.cut(); b.alive = false; this.bodies.delete(b.key); this.bi.RemoveBody(b.id); this.bi.DestroyBody(b.id); }
  clear(): void { for (const b of [...this.bodies.values()]) this.remove(b); this.queue.length = 0; }

  private vec(v: number[]): any { return new this.J.Vec3(v[0], v[1], v[2]); }
  private muscle(m: any): void { const s = m.mSpringSettings; s.mFrequency = 9; s.mDamping = 1; }
  swing(o: Swing): Joint {
    const g = this.J, s = new g.SwingTwistConstraintSettings(), set = (k: string, v: number[]): void => { const x = this.vec(v); s[k] = x; g.destroy(x); };
    for (const k of ["mPosition1", "mPosition2"]) { const x = new g.RVec3(o.at[0], o.at[1], o.at[2]); s[k] = x; g.destroy(x); }
    // The plane axis must stand square on the twist axis of each body.
    const square = (t: number[], p: number[]): number[] => { const d = t[0]! * p[0]! + t[1]! * p[1]! + t[2]! * p[2]!, x = p.map((v, i) => v - t[i]! * d), l = Math.hypot(...x); return x.map((v) => v / l); };
    set("mTwistAxis1", o.mid); set("mTwistAxis2", o.now); set("mPlaneAxis1", square(o.mid, o.side)); set("mPlaneAxis2", square(o.now, o.side));
    s.mNormalHalfConeAngle = o.wide; s.mPlaneHalfConeAngle = o.deep; s.mTwistMinAngle = o.twist[0]; s.mTwistMaxAngle = o.twist[1]; s.mMaxFrictionTorque = o.friction ?? 1.5; this.muscle(s.mSwingMotorSettings); this.muscle(s.mTwistMotorSettings);
    const c = s.Create(o.a.j, o.b.j); g.destroy(s); this.ps.AddConstraint(c); const k = new Joint(this, o.a, o.b, g.castObject(c, g.SwingTwistConstraint), false, o.at); this.joints.add(k); return k;
  }
  hinge(a: Body, b: Body, at: number[], axis: number[], normal: number[], lo: number, hi: number, friction = 1): Joint {
    const g = this.J, s = new g.HingeConstraintSettings(); for (const k of ["mPoint1", "mPoint2"]) { const x = new g.RVec3(at[0], at[1], at[2]); s[k] = x; g.destroy(x); }
    for (const [k, v] of [["mHingeAxis1", axis], ["mHingeAxis2", axis], ["mNormalAxis1", normal], ["mNormalAxis2", normal]] as const) { const x = this.vec(v); s[k] = x; g.destroy(x); }
    s.mLimitsMin = lo; s.mLimitsMax = hi; s.mMaxFrictionTorque = friction; this.muscle(s.mMotorSettings); const c = s.Create(a.j, b.j); g.destroy(s); this.ps.AddConstraint(c); const k = new Joint(this, a, b, g.castObject(c, g.HingeConstraint), true, at); this.joints.add(k); return k;
  }

  /** The first thing on a line. The direction must have length 1. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, layer: Layer = LAYER.all): Hit | null {
    const k = this.ray; this.r.Set(ox, oy, oz); k.mOrigin = this.r; this.a.Set(dx * max, dy * max, dz * max); k.mDirection = this.a; this.collect.Reset(); const [bp, ob] = this.layers[layer]!;
    this.ps.GetNarrowPhaseQuery().CastRay(k, this.raySet, this.collect, bp, ob, this.any, this.shapeAny); if (!this.collect.HadHit()) return null;
    const h = this.collect.mHit, t = h.mFraction * max, x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, b = this.bodies.get(h.mBodyID.GetIndexAndSequenceNumber()) ?? null; if (!b) return null;
    this.rayEnd.Set(x, y, z); const n = b.j.GetWorldSpaceSurfaceNormal(h.mSubShapeID2, this.rayEnd); return { body: b, x, y, z, nx: n.GetX(), ny: n.GetY(), nz: n.GetZ(), t };
  }
  floor(x: number, z: number, top: number, layer: Layer = LAYER.still): number { const h = this.cast(x, top, z, 0, -1, 0, 60, layer); return h ? h.y : -Infinity; }
  wakeNear(x: number, y: number, z: number, r: number): void { for (const b of this.bodies.values()) if (b.moves && !b.awake && Math.hypot(b.px - x, b.py - y, b.pz - z) < r + b.rad) b.wake(); }
  step(dt: number, parts = 1): void {
    this.jolt.Step(dt, parts);
    for (const b of this.bodies.values()) { if (!b.moves) continue; const on = b.j.IsActive(); if (on || b.awake) b.read(); b.awake = on; if (b.thrown > 0) b.thrown -= dt; }
    const q = this.queue; this.queue = []; for (const t of q) if (t.a.alive && t.b.alive) this.onTouch(t);
  }
}
