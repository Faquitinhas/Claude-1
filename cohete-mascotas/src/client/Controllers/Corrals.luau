--!strict
-- Corrales: los animales colocados pasean sueltos por el corral de su dueño.
--
-- El servidor sólo deja cada modelo en un lugar al azar (PlotService). El paseo
-- lo calcula cada cliente por su cuenta, así no gasta red: cada animal elige un
-- punto, camina hasta ahí esquivando a los otros y a los jugadores, se queda un
-- rato mirando alrededor y a veces pega un saltito de contento.
--
-- Para no mover cientos de bloques por animal, cada cliente los suelda (sólo en
-- su copia) a la pieza Root del modelo, y los de cada pata a una articulación
-- invisible: por cuadro se mueven Root y las articulaciones con
-- workspace:BulkMoveTo, y los bloques soldados las siguen. Si al primer cuadro
-- los bloques no siguieron, se deshace todo y se mueve pieza por pieza como
-- antes. Las piezas con el atributo Limb se mueven además alrededor de su
-- articulación:
--   FL FR BL BR   patas de cuadrúpedo (trote cruzado)
--   L R           patas de ave
--   WL WR         alas o aletas
--   T             cola
-- Los modelos de piezas (tools/builders/Animals.luau) y los de Blender
-- (Services/BlenderModels) ponen ese atributo.

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Debris = game:GetService("Debris")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Config = Shared:WaitForChild("Config")
local Pets = require(Config:WaitForChild("Pets"))

local Sound = require(script.Parent:WaitForChild("Sound"))

local Corrals = {}

type Piece = { part: BasePart, rel: CFrame, limb: number }
type Limb = { kind: string, hip: Vector3, sign: number }
type Pen = { model: Model, walk: BasePart, walkers: { Walker } }
-- Soldaduras de la copia local: Root mueve el cuerpo, cada articulación su pata.
type Rig = { root: BasePart, rootRel: CFrame, joints: { BasePart }, welds: { Instance }, loose: { BasePart } }
export type Walker = {
	model: Model,
	pen: Pen,
	pieces: { Piece },
	limbs: { Limb },
	parts: { BasePart },
	cframes: { CFrame },
	pos: Vector3,
	vel: Vector3,
	yaw: number,
	target: Vector3?,
	waitUntil: number,
	bestDist: number,
	progressAt: number,
	nextHop: number,
	hopStart: number?,
	dropStart: number?,
	phase: number,
	idleSeed: number,
	scale: number,
	radius: number,
	height: number,
	gait: string,
	speed: number,
	accum: number,
	limbCf: { CFrame },
	rng: Random,
	rig: Rig?,
}

local pens: { Pen } = {}
local walkerOf: { [Model]: Walker } = {}
local ready = false
-- ¿los bloques soldados siguen a Root? "untested" hasta el primer cuadro
local rigState: "untested" | "ok" | "broken" = "untested"
local probe: Walker? = nil

local TURN_RATE = 5 -- qué tan rápido gira hacia donde camina
local NEAR = 50 -- hasta acá (tu corral) se anima en cada cuadro
local MID = 110 -- hasta acá (los corrales vecinos), 30 veces por segundo
local FAR = 200 -- hasta acá, 20 veces por segundo (IDLE_RATE); más lejos, 8
local HIDDEN = 360 -- más lejos que esto no se anima
local OFFSCREEN_RATE = 1 / 5 -- fuera de la pantalla sólo se actualiza el paseo
local IDLE_RATE = 1 / 20 -- lejos, o cerca pero quieto

local function now(): number
	return os.clock()
end

-- Alto de una pieza (mitad) medido sobre el eje Y del modelo.
local function halfHeight(rel: CFrame, size: Vector3): number
	return math.abs(rel.RightVector.Y) * size.X / 2 + math.abs(rel.UpVector.Y) * size.Y / 2 + math.abs(rel.LookVector.Y) * size.Z / 2
end

local function angleLerp(a: number, b: number, t: number): number
	local d = (b - a + math.pi) % (2 * math.pi) - math.pi
	return a + d * t
end

-- Punto al azar dentro de la zona del paseo, dejando lugar para el cuerpo.
local function randomPoint(pen: Pen, rng: Random, margin: number): Vector3
	local half = pen.walk.Size / 2
	local mx = math.max(half.X - margin, 0.5)
	local mz = math.max(half.Z - margin, 0.5)
	return (pen.walk.CFrame:PointToWorldSpace(Vector3.new(rng:NextNumber(-mx, mx), 0, rng:NextNumber(-mz, mz))))
end

local function clampToPen(pen: Pen, pos: Vector3, margin: number): Vector3
	local cf = pen.walk.CFrame
	local half = pen.walk.Size / 2
	local loc = cf:PointToObjectSpace(pos)
	local mx = math.max(half.X - margin, 0.5)
	local mz = math.max(half.Z - margin, 0.5)
	return (cf:PointToWorldSpace(Vector3.new(math.clamp(loc.X, -mx, mx), 0, math.clamp(loc.Z, -mz, mz))))
end

local function poof(at: Vector3, color: Color3)
	local holder = Instance.new("Part")
	holder.Anchored = true
	holder.CanCollide = false
	holder.CanQuery = false
	holder.CanTouch = false
	holder.Transparency = 1
	holder.Size = Vector3.new(1, 1, 1)
	holder.CFrame = CFrame.new(at)
	local emitter = Instance.new("ParticleEmitter")
	emitter.Texture = "rbxasset://textures/particles/sparkles_main.dds"
	emitter.Color = ColorSequence.new(color, Color3.new(1, 1, 1))
	emitter.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.4), NumberSequenceKeypoint.new(1, 0) })
	emitter.Lifetime = NumberRange.new(0.5, 0.9)
	emitter.Speed = NumberRange.new(6, 12)
	emitter.SpreadAngle = Vector2.new(180, 180)
	emitter.Rate = 0
	emitter.LightEmission = 0.6
	emitter.Parent = holder
	holder.Parent = workspace
	emitter:Emit(24)
	Debris:AddItem(holder, 1.5)
end

-- Suelda los bloques: los del cuerpo a Root, los de cada pata a su articulación.
local function rig(walker: Walker, pivot: CFrame)
	local root = walker.model.PrimaryPart
	if not root then
		return
	end
	local joints: { BasePart } = {}
	for i, limb in walker.limbs do
		local joint = Instance.new("Part")
		joint.Name = "Joint" .. limb.kind
		joint.Size = Vector3.new(0.2, 0.2, 0.2)
		joint.Transparency = 1
		joint.Anchored = true
		joint.CanCollide = false
		joint.CanQuery = false
		joint.CanTouch = false
		joint.CFrame = pivot
		joint.Parent = walker.model
		joints[i] = joint
	end
	local welds: { Instance } = {}
	local loose: { BasePart } = {}
	local rootRel = CFrame.identity
	for _, piece in walker.pieces do
		local part = piece.part
		if part == root then
			rootRel = piece.rel
			continue
		end
		local weld = Instance.new("WeldConstraint")
		weld.Part0 = if piece.limb == 0 then root else joints[piece.limb]
		weld.Part1 = part
		weld.Parent = part
		table.insert(welds, weld)
		table.insert(loose, part)
	end
	-- recién cuando están soldados se sueltan (anclado a Root, no se caen)
	for _, part in loose do
		part.Anchored = false
	end
	root.Anchored = true
	walker.rig = { root = root, rootRel = rootRel, joints = joints, welds = welds, loose = loose }
	walker.parts = { root }
	for _, joint in joints do
		table.insert(walker.parts, joint)
	end
	walker.cframes = table.create(#walker.parts) :: { CFrame }
end

-- Deshace las soldaduras: vuelve a mover pieza por pieza.
local function unrig(walker: Walker)
	local r = walker.rig
	if not r then
		return
	end
	walker.rig = nil
	for _, weld in r.welds do
		weld:Destroy()
	end
	for _, joint in r.joints do
		joint:Destroy()
	end
	for _, part in r.loose do
		part.Anchored = true
	end
	walker.parts = {}
	for _, piece in walker.pieces do
		table.insert(walker.parts, piece.part)
	end
	walker.cframes = table.create(#walker.parts) :: { CFrame }
end

-- Revisa en el cuadro siguiente si los bloques siguieron a Root y a las
-- articulaciones. Si no, no se suelda más y se deshace lo hecho.
local function checkProbe()
	local walker = probe
	if not walker then
		return
	end
	probe = nil
	local r = walker.rig
	if not r or not walkerOf[walker.model] then
		return -- se fue antes de poder mirarlo; se prueba con otro
	end
	local base = r.root.CFrame * r.rootRel:Inverse()
	local worst = 0
	for _, piece in walker.pieces do
		local mover = if piece.limb == 0 then base else r.joints[piece.limb].CFrame
		local expected = mover * piece.rel
		worst = math.max(worst, (piece.part.CFrame.Position - expected.Position).Magnitude)
	end
	if worst < 0.05 then
		rigState = "ok"
		return
	end
	rigState = "broken"
	warn(string.format("Corrales: los bloques soldados no siguieron (%.2f studs); se mueven uno por uno", worst))
	for _, w in walkerOf do
		unrig(w)
	end
end

local function setup(pen: Pen, model: Model, arriving: boolean)
	if walkerOf[model] then
		return
	end
	local pivot = model:GetPivot()
	local pieces: { Piece } = {}
	local parts: { BasePart } = {}
	local limbs: { Limb } = {}
	local limbIndex: { [string]: number } = {}
	local limbTop: { [string]: number } = {}
	local limbSum: { [string]: Vector3 } = {}
	local limbCount: { [string]: number } = {}
	local top = 0
	local extentX, extentZ = 0, 0
	for _, d in model:GetDescendants() do
		if not d:IsA("BasePart") then
			continue
		end
		local rel = pivot:ToObjectSpace(d.CFrame)
		local kind = d:GetAttribute("Limb")
		local index = 0
		if type(kind) == "string" and kind ~= "" then
			index = limbIndex[kind] or 0
			if index == 0 then
				table.insert(limbs, { kind = kind, hip = Vector3.zero, sign = 1 })
				index = #limbs
				limbIndex[kind] = index
				limbTop[kind] = -math.huge
				limbSum[kind] = Vector3.zero
				limbCount[kind] = 0
			end
			limbTop[kind] = math.max(limbTop[kind], rel.Position.Y + halfHeight(rel, d.Size))
			limbSum[kind] += rel.Position
			limbCount[kind] += 1
		end
		if d.Transparency < 1 then
			top = math.max(top, rel.Position.Y + halfHeight(rel, d.Size))
			extentX = math.max(extentX, math.abs(rel.Position.X) + d.Size.X * 0.35)
			extentZ = math.max(extentZ, math.abs(rel.Position.Z) + d.Size.Z * 0.35)
		end
		table.insert(pieces, { part = d, rel = rel, limb = index })
		table.insert(parts, d)
	end
	for kind, index in limbIndex do
		local mean = limbSum[kind] / limbCount[kind]
		local limb = limbs[index]
		-- alas y aletas giran desde el lado del cuerpo; patas y cola desde arriba
		if kind == "WL" or kind == "WR" then
			limb.hip = Vector3.new(mean.X * 0.55, mean.Y, mean.Z)
		elseif kind == "T" then
			limb.hip = Vector3.new(0, mean.Y, mean.Z * 0.8)
		else
			limb.hip = Vector3.new(mean.X, limbTop[kind], mean.Z)
		end
		limb.sign = if string.find(kind, "L$") then -1 else 1
	end

	local petId = model:GetAttribute("PetId")
	local def = if type(petId) == "string" then Pets.byId[petId] else nil
	local scale = (model:GetAttribute("CurrentScale") :: number?) or 1
	local rng = Random.new()
	local look = pivot.LookVector
	local walker: Walker = {
		model = model,
		pen = pen,
		pieces = pieces,
		limbs = limbs,
		parts = parts,
		cframes = table.create(#parts) :: { CFrame },
		pos = Vector3.new(pivot.Position.X, pen.walk.Position.Y, pivot.Position.Z),
		vel = Vector3.zero,
		yaw = math.atan2(-look.X, -look.Z),
		target = nil,
		waitUntil = now() + rng:NextNumber(0.2, 2.5),
		bestDist = math.huge,
		progressAt = now(),
		nextHop = now() + rng:NextNumber(6, 16),
		hopStart = nil,
		dropStart = if arriving then now() else nil,
		phase = rng:NextNumber(0, math.pi * 2),
		idleSeed = rng:NextNumber(0, 100),
		scale = scale,
		radius = math.max(math.max(extentX, extentZ) * 0.75, 1),
		height = math.max(top, 1),
		gait = if def and def.gait then def.gait else "walk",
		speed = 5.5 * (if def and def.pace then def.pace else 1) * math.clamp(scale, 0.9, 1.4),
		accum = 0,
		limbCf = table.create(#limbs, CFrame.identity),
		rng = rng,
	}
	if rigState ~= "broken" then
		rig(walker, pivot)
	end
	walkerOf[model] = walker
	table.insert(pen.walkers, walker)
	if arriving then
		poof(walker.pos + Vector3.new(0, 1, 0), Color3.fromRGB(255, 240, 160))
		Sound.playAt("pet_arrive", walker.pos)
	end
end

local function remove(model: Model)
	local walker = walkerOf[model]
	if not walker then
		return
	end
	walkerOf[model] = nil
	unrig(walker)
	local list = walker.pen.walkers
	local index = table.find(list, walker)
	if index then
		table.remove(list, index)
	end
end

-- Decide adónde ir y esquiva a los demás. dt en segundos.
local function think(walker: Walker, t: number, dt: number, avoid: { Vector3 })
	local pen = walker.pen
	local desired = Vector3.zero
	if walker.dropStart or walker.hopStart then
		desired = Vector3.zero
	elseif walker.target then
		local offset = walker.target - walker.pos
		local dist = offset.Magnitude
		if dist < walker.bestDist - 0.5 then
			walker.bestDist = dist
			walker.progressAt = t
		end
		if dist < 0.6 then
			walker.target = nil
			walker.waitUntil = t + walker.rng:NextNumber(2, 6)
		elseif t - walker.progressAt > 2.5 then
			-- trabado entre otros animales: probar otro lugar
			walker.target = randomPoint(pen, walker.rng, walker.radius + 0.5)
			walker.bestDist = math.huge
			walker.progressAt = t
		else
			-- frena al llegar
			desired = offset.Unit * walker.speed * math.min(1, dist / 2.5)
		end
	elseif t >= walker.waitUntil then
		walker.target = randomPoint(pen, walker.rng, walker.radius + 0.5)
		walker.bestDist = math.huge
		walker.progressAt = t
	end

	-- separación entre animales del mismo corral
	local push = Vector3.zero
	for _, other in pen.walkers do
		if other ~= walker then
			local d = walker.pos - other.pos
			local minDist = walker.radius + other.radius
			local dist = d.Magnitude
			if dist < minDist and dist > 1e-3 then
				push += d.Unit * (minDist - dist) * 4
			end
		end
	end
	for _, p in avoid do
		local d = walker.pos - p
		d = Vector3.new(d.X, 0, d.Z)
		local minDist = walker.radius + 2
		local dist = d.Magnitude
		if dist < minDist and dist > 1e-3 then
			push += d.Unit * (minDist - dist) * 5
		end
	end
	if push.Magnitude > 0.05 and not walker.target and t >= walker.waitUntil - 0.5 then
		-- si lo empujan mucho, que busque otro lugar
		walker.target = randomPoint(pen, walker.rng, walker.radius + 0.5)
		walker.bestDist = math.huge
		walker.progressAt = t
	end
	local goal = desired + push
	local k = math.min(1, dt * 6)
	walker.vel = walker.vel:Lerp(goal, k)
	local speed = walker.vel.Magnitude
	if speed > walker.speed * 1.4 then
		walker.vel = walker.vel.Unit * walker.speed * 1.4
	end
	walker.pos = clampToPen(pen, walker.pos + walker.vel * dt, walker.radius * 0.6)
	if speed > 0.3 then
		local yaw = math.atan2(-walker.vel.X, -walker.vel.Z)
		walker.yaw = angleLerp(walker.yaw, yaw, math.min(1, dt * TURN_RATE))
	end

	-- saltito de contento de vez en cuando, quieto
	if not walker.target and not walker.hopStart and not walker.dropStart and t >= walker.nextHop then
		walker.hopStart = t
		walker.nextHop = t + walker.rng:NextNumber(8, 20)
	end
end

-- Pose del frame: dónde va el cuerpo y cuánto gira cada miembro.
local function pose(walker: Walker, t: number, dt: number)
	local speed = walker.vel.Magnitude
	local moving = math.clamp(speed / math.max(walker.speed, 0.1), 0, 1)
	local s = walker.scale
	local gait = walker.gait
	-- la fase avanza con la distancia recorrida (pasos más largos si es grande)
	local stride = if gait == "hop" then 2.4 * s elseif gait == "slide" then 2.2 * s else 1.6 * s
	walker.phase += dt * (speed / stride) * math.pi * 2 + dt * 0.5
	local ph = walker.phase

	local lift, pitch, roll, yawOffset = 0, 0, 0, 0
	local legSwing, wingFlap, tailWag = 0, 0, math.sin(t * 5 + walker.idleSeed) * 0.15

	if gait == "hop" then
		lift = math.abs(math.sin(ph * 0.5)) * 0.7 * s * moving
		pitch = -math.cos(ph) * 0.12 * moving
		legSwing = -0.5 * math.abs(math.sin(ph * 0.5)) * moving
	elseif gait == "waddle" then
		roll = math.sin(ph) * 0.2 * moving
		lift = math.abs(math.sin(ph)) * 0.12 * s * moving
		legSwing = math.sin(ph) * 0.45 * moving
		wingFlap = 0.25 + math.sin(ph) * 0.2 * moving
	elseif gait == "slide" then
		lift = math.abs(math.sin(ph)) * 0.3 * s * moving
		pitch = math.sin(ph * 2) * 0.1 * moving
		wingFlap = math.sin(ph) * 0.5 * moving
		tailWag = math.sin(ph) * 0.35 * moving
	elseif gait == "fly" then
		lift = (2.2 + math.sin(t * 2 + walker.idleSeed) * 0.35) * s
		pitch = 0.15 * moving
		wingFlap = math.sin(t * 9 + walker.idleSeed) * 0.6
		legSwing = -0.4
	else
		lift = (1 - math.cos(ph * 2)) * 0.06 * s * moving
		roll = math.sin(ph) * 0.04 * moving
		legSwing = math.sin(ph) * 0.55 * moving
		tailWag = math.sin(t * 7 + walker.idleSeed) * (0.2 + 0.25 * moving)
	end

	-- quieto: mira un poco para los costados y respira
	if moving < 0.2 then
		yawOffset = math.sin(t * 0.7 + walker.idleSeed) * 0.35 * (1 - moving * 5)
		lift += math.sin(t * 2.2 + walker.idleSeed) * 0.03 * s
	end

	-- saltito de contento
	if walker.hopStart then
		local a = (t - walker.hopStart) / 0.55
		if a >= 1 then
			walker.hopStart = nil
		else
			lift += math.sin(a * math.pi) * 1.4 * s
			wingFlap = math.sin(a * math.pi * 6) * 0.7
			legSwing = -0.35 * math.sin(a * math.pi)
		end
	end

	-- llegada: cae desde arriba con un rebote
	if walker.dropStart then
		local a = (t - walker.dropStart) / 0.9
		if a >= 1 then
			walker.dropStart = nil
		else
			local fall = math.max(0, 1 - a / 0.6)
			local bounce = if a > 0.6 then math.sin((a - 0.6) / 0.4 * math.pi) * 0.8 * s else 0
			lift += fall * fall * 10 * s + bounce
			yawOffset += (1 - a) * 3
		end
	end

	local base = CFrame.new(walker.pos + Vector3.new(0, lift, 0))
		* CFrame.Angles(0, walker.yaw + yawOffset, 0)
		* CFrame.Angles(pitch, 0, roll)

	-- giro de cada miembro alrededor de su articulación
	-- saltando o volando las patas van juntas; caminando, cruzadas
	local together = gait == "hop" or gait == "fly"
	local limbCf = walker.limbCf
	for i, limb in walker.limbs do
		local kind = limb.kind
		local rot: CFrame
		if kind == "FL" or kind == "BR" or kind == "L" then
			rot = CFrame.Angles(legSwing, 0, 0)
		elseif kind == "FR" or kind == "BL" or kind == "R" then
			rot = CFrame.Angles(if together then legSwing else -legSwing, 0, 0)
		elseif kind == "WL" or kind == "WR" then
			rot = CFrame.Angles(0, 0, -limb.sign * wingFlap)
		elseif kind == "T" then
			rot = CFrame.Angles(0, tailWag, 0)
		else
			rot = CFrame.identity
		end
		limbCf[i] = CFrame.new(limb.hip) * rot * CFrame.new(-limb.hip)
	end

	local cframes = walker.cframes
	local r = walker.rig
	if r then
		cframes[1] = base * r.rootRel
		for i in walker.limbs do
			cframes[i + 1] = base * limbCf[i]
		end
		return
	end
	for i, piece in walker.pieces do
		if piece.limb == 0 then
			cframes[i] = base * piece.rel
		else
			cframes[i] = base * limbCf[piece.limb] * piece.rel
		end
	end
end

local function step(dt: number)
	if not ready then
		return
	end
	if rigState == "untested" then
		checkProbe()
	end
	local t = now()
	local camera = workspace.CurrentCamera
	local camPos = if camera then camera.CFrame.Position else Vector3.zero
	local camLook = if camera then camera.CFrame.LookVector else Vector3.new(0, 0, -1)

	local avoid = {}
	for _, player in Players:GetPlayers() do
		local character = player.Character
		local root = character and character:FindFirstChild("HumanoidRootPart")
		if root and root:IsA("BasePart") then
			table.insert(avoid, root.Position)
		end
	end

	local allParts: { BasePart } = {}
	local allCframes: { CFrame } = {}
	for _, pen in pens do
		for _, walker in pen.walkers do
			local offset = walker.pos - camPos
			local dist = offset.Magnitude
			if dist > HIDDEN then
				continue
			end
			walker.accum += dt
			local onScreen = dist < 12 or offset:Dot(camLook) > dist * 0.3
			-- quieto (sólo respira y mira) alcanza con 20 veces por segundo
			local idle = walker.gait ~= "fly" and not walker.hopStart and walker.vel.Magnitude < 0.3
			local interval = if not onScreen
				then OFFSCREEN_RATE
				elseif dist > FAR then 1 / 8
				elseif dist > MID or idle then IDLE_RATE
				elseif dist > NEAR then 1 / 30
				else 0
			if walker.dropStart and onScreen then
				interval = 0 -- la llegada se ve siempre fluida
			end
			if walker.accum < interval then
				continue
			end
			local wdt = math.min(walker.accum, 0.2)
			walker.accum = 0
			think(walker, t, wdt, avoid)
			pose(walker, t, wdt)
			if rigState == "untested" and not probe and walker.rig then
				probe = walker
			end
			table.move(walker.parts, 1, #walker.parts, #allParts + 1, allParts)
			table.move(walker.cframes, 1, #walker.cframes, #allCframes + 1, allCframes)
		end
	end
	if #allParts > 0 then
		workspace:BulkMoveTo(allParts, allCframes, Enum.BulkMoveMode.FireCFrameChanged)
	end
end

local function watchPen(model: Model)
	local walk = model:WaitForChild("Walkable", 30)
	local animals = model:WaitForChild("Animals", 60)
	if not (walk and walk:IsA("BasePart") and animals) then
		return
	end
	local pen: Pen = { model = model, walk = walk, walkers = {} }
	table.insert(pens, pen)
	local function add(child: Instance, arriving: boolean)
		if not child:IsA("Model") then
			return
		end
		-- esperar a que lleguen las piezas del modelo
		local deadline = os.clock() + 5
		while not child.PrimaryPart and os.clock() < deadline and child.Parent do
			task.wait()
		end
		if child.Parent == animals then
			setup(pen, child, arriving)
		end
	end
	for _, child in animals:GetChildren() do
		task.spawn(add, child, false)
	end
	animals.ChildAdded:Connect(function(child)
		task.spawn(add, child, ready)
	end)
	animals.ChildRemoved:Connect(function(child)
		if child:IsA("Model") then
			remove(child)
		end
	end)
end

-- Cuántos animales hay paseando en total (para pruebas).
function Corrals.count(): number
	local n = 0
	for _ in walkerOf do
		n += 1
	end
	return n
end

function Corrals.init()
	local map = workspace:WaitForChild("Map")
	local plots = map:WaitForChild("Plots")
	for _, model in plots:GetChildren() do
		if model:IsA("Model") then
			task.spawn(watchPen, model)
		end
	end
	-- los que ya estaban al entrar no caen del cielo
	task.delay(3, function()
		ready = true
	end)
	RunService.Heartbeat:Connect(step)
end

return Corrals
