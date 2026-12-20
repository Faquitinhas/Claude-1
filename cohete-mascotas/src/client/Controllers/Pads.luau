--!strict
-- Plataformas de lanzamiento vistas desde cada cliente.
--
-- Las plataformas del mapa están vacías. El servidor publica en cada una
-- los atributos Owner (UserId o 0) y RocketState ("none", "summon",
-- "ready", "launched"), y acá se dibuja todo:
--   * la zona late en celeste mientras está libre y se pone naranja ocupada;
--   * al entrar alguien, el cohete aparece: columna de luz, el cohete baja
--     girando y creciendo, golpe contra la base con onda y polvo;
--   * la cuerda sale del cohete a una manija en la mano del jugador y se
--     tensa mientras tira;
--   * si el jugador se va, el cohete se desarma en chispas.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Debris = game:GetService("Debris")

local Sound = require(script.Parent:WaitForChild("Sound"))

local player = Players.LocalPlayer

local Pads = {}

-- Animación de aparición (debe durar lo mismo que SUMMON_TIME del servidor).
local DROP_START = 0.15 -- el cohete aparece adentro de la columna de luz
local LAND_TIME = 1.35 -- toca la base
local DROP_HEIGHT = 15
local SPINS = 2.5
local START_SCALE = 0.12

local FREE_COLOR = Color3.fromRGB(80, 210, 255)
local BUSY_COLOR = Color3.fromRGB(255, 170, 60)
local GOLD = Color3.fromRGB(255, 225, 120)
local ROPE_COLOR = Color3.fromRGB(235, 215, 170)

-- Se llama cuando el cohete propio toca la base (para sacudir la cámara).
Pads.onOwnImpact = nil :: (() -> ())?

type View = {
	index: number,
	model: Model,
	spot: BasePart,
	rim: BasePart?,
	field: BasePart?,
	core: BasePart?,
	sign: BillboardGui?,
	fieldAlpha: number,
	owner: number,
	state: string,
	rocket: Model?,
	rest: CFrame, -- dónde queda parado el cohete
	animStart: number?, -- reloj del comienzo de la aparición
	landed: boolean,
	rope: Beam?,
	ropeStart: Attachment?,
	handle: BasePart?,
	tension: number,
	launchedAt: number?,
}

local views: { [number]: View } = {}
local folder: Folder

---------------------------------------------------------------------------
-- utilidades
---------------------------------------------------------------------------
local function effectPart(size: Vector3, cf: CFrame, color: Color3, transparency: number, shape: Enum.PartType?): Part
	local p = Instance.new("Part")
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.CastShadow = false
	p.Material = Enum.Material.Neon
	p.Color = color
	p.Transparency = transparency
	if shape then
		p.Shape = shape
	end
	p.Size = size
	p.CFrame = cf
	p.Parent = folder
	return p
end

local function tween(instance: Instance, time: number, goal: { [string]: any }, style: Enum.EasingStyle?, direction: Enum.EasingDirection?)
	local t = TweenService:Create(instance, TweenInfo.new(time, style or Enum.EasingStyle.Quad, direction or Enum.EasingDirection.Out), goal)
	t:Play()
	return t
end

local function easeOutCubic(x: number): number
	return 1 - (1 - x) ^ 3
end

local function easeOutBack(x: number): number
	local c1 = 1.70158
	local c3 = c1 + 1
	return 1 + c3 * (x - 1) ^ 3 + c1 * (x - 1) ^ 2
end

local function sparkles(position: Vector3, color: Color3, amount: number, speed: number)
	local holder = effectPart(Vector3.one, CFrame.new(position), color, 1)
	local burst = Instance.new("ParticleEmitter")
	burst.Texture = "rbxasset://textures/particles/sparkles_main.dds"
	burst.Rate = 0
	burst.Speed = NumberRange.new(speed * 0.5, speed)
	burst.SpreadAngle = Vector2.new(180, 180)
	burst.Lifetime = NumberRange.new(0.5, 1.1)
	burst.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.9), NumberSequenceKeypoint.new(1, 0) })
	burst.Color = ColorSequence.new(color, Color3.new(1, 1, 1))
	burst.LightEmission = 1
	burst.Drag = 2
	burst.Parent = holder
	burst:Emit(amount)
	Debris:AddItem(holder, 1.5)
end

local function dust(position: Vector3)
	local holder = effectPart(Vector3.one, CFrame.new(position), Color3.new(1, 1, 1), 1)
	local puff = Instance.new("ParticleEmitter")
	puff.Texture = "rbxasset://textures/particles/smoke_main.dds"
	puff.Rate = 0
	puff.Speed = NumberRange.new(8, 14)
	puff.SpreadAngle = Vector2.new(5, 180) -- hacia los costados, pegado al piso
	puff.EmissionDirection = Enum.NormalId.Top
	puff.Lifetime = NumberRange.new(0.5, 0.9)
	puff.Drag = 5
	puff.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.2), NumberSequenceKeypoint.new(1, 3.5) })
	puff.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.3), NumberSequenceKeypoint.new(1, 1) })
	puff.Color = ColorSequence.new(Color3.fromRGB(245, 240, 230))
	puff.Parent = holder
	puff:Emit(28)
	Debris:AddItem(holder, 1.5)
end

-- Onda brillante que se abre sobre el piso.
local function shockwave(position: Vector3, color: Color3, size: number)
	local ring = effectPart(Vector3.new(0.12, 2, 2), CFrame.new(position) * CFrame.Angles(0, 0, math.pi / 2), color, 0.15, Enum.PartType.Cylinder)
	tween(ring, 0.5, { Size = Vector3.new(0.12, size, size), Transparency = 1 }, Enum.EasingStyle.Quart)
	Debris:AddItem(ring, 0.6)
end

local function ownerCharacter(view: View): Model?
	if view.owner == 0 then
		return nil
	end
	local owner = Players:GetPlayerByUserId(view.owner)
	return owner and owner.Character
end

---------------------------------------------------------------------------
-- cuerda
---------------------------------------------------------------------------
local function removeRope(view: View, snap: boolean)
	if view.rope then
		view.rope:Destroy()
		view.rope = nil
	end
	if view.ropeStart then
		view.ropeStart:Destroy()
		view.ropeStart = nil
	end
	if view.handle then
		if snap then
			-- la manija se suelta y cae
			local handle = view.handle
			tween(handle, 0.45, { CFrame = handle.CFrame * CFrame.new(0, -2.5, 0) * CFrame.Angles(1.2, 0, 0.6), Transparency = 1 }, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
			Debris:AddItem(handle, 0.5)
		else
			view.handle:Destroy()
		end
		view.handle = nil
	end
end

local function attachRope(view: View)
	local rocket = view.rocket
	local root = rocket and rocket.PrimaryPart
	if not root or view.rope then
		return
	end
	-- sale del costado del cohete que mira al jugador; el eje X de cada
	-- punta apunta hacia abajo para que la cuerda cuelgue
	local start = Instance.new("Attachment")
	start.Name = "CordStart"
	start.CFrame = CFrame.fromMatrix(Vector3.new(0, 1.2, 1.15), Vector3.new(0, -1, 0), Vector3.new(1, 0, 0))
	start.Parent = root

	local handle = Instance.new("Part")
	handle.Name = "CordHandle"
	handle.Anchored = true
	handle.CanCollide = false
	handle.CanQuery = false
	handle.CanTouch = false
	handle.Size = Vector3.new(1.3, 0.32, 0.32)
	handle.Color = Color3.fromRGB(255, 205, 60)
	handle.Material = Enum.Material.SmoothPlastic
	handle.CFrame = view.rest * CFrame.new(0, 2, 4)
	handle.Parent = folder
	local grip = Instance.new("Attachment")
	grip.Name = "CordEnd"
	grip.CFrame = CFrame.fromMatrix(Vector3.zero, Vector3.new(0, -1, 0), Vector3.new(1, 0, 0))
	grip.Parent = handle

	local rope = Instance.new("Beam")
	rope.Name = "Cord"
	rope.Attachment0 = start
	rope.Attachment1 = grip
	rope.Width0 = 0.16
	rope.Width1 = 0.16
	rope.Segments = 16
	rope.FaceCamera = true
	rope.Color = ColorSequence.new(ROPE_COLOR)
	rope.LightInfluence = 1
	rope.Parent = handle

	view.rope = rope
	view.ropeStart = start
	view.handle = handle
	sparkles(handle.Position, GOLD, 10, 6)
end

local function updateRope(view: View)
	local handle = view.handle
	local rope = view.rope
	if not handle or not rope then
		return
	end
	local character = ownerCharacter(view)
	local hand = character and character:FindFirstChild("RightGripAttachment", true)
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if hand and hand:IsA("Attachment") and root and root:IsA("BasePart") then
		handle.CFrame = CFrame.new(hand.WorldPosition) * root.CFrame.Rotation
	end
	local sag = (1 - view.tension) * 1.8
	rope.CurveSize0 = sag
	rope.CurveSize1 = sag * 0.6
end

---------------------------------------------------------------------------
-- cohete
---------------------------------------------------------------------------
local function newRocket(): Model?
	local assets = ReplicatedStorage:FindFirstChild("Assets")
	local template = assets and assets:FindFirstChild("Rocket")
	if not template or not template:IsA("Model") then
		return nil
	end
	local rocket = template:Clone()
	for _, d in rocket:GetDescendants() do
		if d:IsA("BasePart") then
			d.Anchored = true
			d.CanCollide = false
			d.CanQuery = false
			d.CanTouch = false
		end
	end
	rocket.Parent = folder
	return rocket
end

local function clearRocket(view: View)
	removeRope(view, false)
	if view.rocket then
		view.rocket:Destroy()
		view.rocket = nil
	end
	view.animStart = nil
	view.launchedAt = nil
end

-- Cohete ya parado en la base (al entrar al juego con la plataforma lista).
local function placeRocket(view: View)
	clearRocket(view)
	local rocket = newRocket()
	if not rocket then
		return
	end
	rocket:PivotTo(view.rest)
	view.rocket = rocket
	view.landed = true
	attachRope(view)
end

local function startSummon(view: View)
	clearRocket(view)
	view.animStart = os.clock()
	view.landed = false
	local base = view.rest.Position
	local own = view.owner == player.UserId

	-- columna de luz que sube desde la base
	local column = effectPart(Vector3.new(0.2, 3.4, 3.4), CFrame.new(base) * CFrame.Angles(0, 0, math.pi / 2), GOLD, 0.2, Enum.PartType.Cylinder)
	local height = DROP_HEIGHT + 10
	tween(column, 0.3, { Size = Vector3.new(height, 3.4, 3.4), CFrame = CFrame.new(base + Vector3.new(0, height / 2, 0)) * CFrame.Angles(0, 0, math.pi / 2) })
	local light = Instance.new("PointLight")
	light.Color = GOLD
	light.Range = 18
	light.Brightness = 0
	light.Parent = column
	tween(light, 0.3, { Brightness = 5 })
	task.delay(LAND_TIME, function()
		tween(column, 0.5, { Size = Vector3.new(height, 0.2, 0.2), Transparency = 1 }, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
		tween(light, 0.5, { Brightness = 0 })
	end)
	Debris:AddItem(column, LAND_TIME + 0.6)

	-- chispas que suben en espiral por la columna
	local swirl = effectPart(Vector3.new(2.6, 0.2, 2.6), CFrame.new(base + Vector3.new(0, 0.3, 0)), GOLD, 1)
	local emitter = Instance.new("ParticleEmitter")
	emitter.Texture = "rbxasset://textures/particles/sparkles_main.dds"
	emitter.Rate = 70
	emitter.Speed = NumberRange.new(9, 15)
	emitter.SpreadAngle = Vector2.new(8, 8)
	emitter.EmissionDirection = Enum.NormalId.Top
	emitter.Lifetime = NumberRange.new(0.9, 1.4)
	emitter.RotSpeed = NumberRange.new(-200, 200)
	emitter.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.7), NumberSequenceKeypoint.new(1, 0) })
	emitter.Color = ColorSequence.new(GOLD, FREE_COLOR)
	emitter.LightEmission = 1
	emitter.Parent = swirl
	task.delay(LAND_TIME, function()
		emitter.Enabled = false
	end)
	Debris:AddItem(swirl, LAND_TIME + 1.6)

	shockwave(base + Vector3.new(0, 0.15, 0), GOLD, 7)
	if own then
		Sound.play("rocket_summon")
	else
		Sound.playAt("rocket_summon", base)
	end
end

-- Cuadro a cuadro de la aparición: baja girando y creciendo, y rebota.
local function stepSummon(view: View, now: number)
	local start = view.animStart
	if not start then
		return
	end
	local t = now - start
	if t < DROP_START then
		return
	end
	if not view.rocket then
		view.rocket = newRocket()
		if not view.rocket then
			view.animStart = nil
			return
		end
	end
	local rocket = view.rocket :: Model
	if t < LAND_TIME then
		local a = (t - DROP_START) / (LAND_TIME - DROP_START)
		local e = easeOutCubic(a)
		local spin = (1 - e) * SPINS * math.pi * 2
		local y = (1 - a * a) * DROP_HEIGHT -- cae acelerando
		rocket:ScaleTo(START_SCALE + (1 - START_SCALE) * math.clamp(easeOutBack(math.min(a * 1.15, 1)), 0.05, 1.2))
		rocket:PivotTo(view.rest * CFrame.new(0, y, 0) * CFrame.Angles(0, spin, 0))
		return
	end
	if not view.landed then
		view.landed = true
		rocket:ScaleTo(1)
		rocket:PivotTo(view.rest)
		local base = view.rest.Position
		shockwave(base + Vector3.new(0, 0.2, 0), Color3.new(1, 1, 1), 13)
		dust(base + Vector3.new(0, 0.4, 0))
		sparkles(base + Vector3.new(0, 3, 0), GOLD, 40, 18)
		Sound.playAt("rocket_place", base)
		attachRope(view)
		if view.owner == player.UserId and Pads.onOwnImpact then
			Pads.onOwnImpact()
		end
	end
	-- rebote: se aplasta un poco y vuelve
	local b = (t - LAND_TIME) / 0.35
	if b < 1 then
		local squash = math.sin(b * math.pi) * (1 - b) * 0.14
		rocket:ScaleTo(1 + squash)
	else
		rocket:ScaleTo(1)
		view.animStart = nil
	end
end

local function despawn(view: View)
	removeRope(view, true)
	local rocket = view.rocket
	view.rocket = nil
	view.animStart = nil
	if not rocket then
		return
	end
	local base = view.rest
	local start = os.clock()
	local connection
	connection = RunService.RenderStepped:Connect(function()
		local a = math.clamp((os.clock() - start) / 0.45, 0, 1)
		if not rocket.Parent then
			connection:Disconnect()
			return
		end
		rocket:ScaleTo(math.max(0.02, 1 - easeOutCubic(a)))
		rocket:PivotTo(base * CFrame.new(0, a * 3, 0) * CFrame.Angles(0, a * math.pi * 3, 0))
		if a >= 1 then
			connection:Disconnect()
			rocket:Destroy()
		end
	end)
	sparkles(base.Position + Vector3.new(0, 3, 0), FREE_COLOR, 30, 12)
end

---------------------------------------------------------------------------
-- estado de cada plataforma
---------------------------------------------------------------------------
local function refresh(view: View)
	local owner = view.model:GetAttribute("Owner")
	view.owner = if type(owner) == "number" then owner else 0
	local state = view.model:GetAttribute("RocketState")
	local newState = if type(state) == "string" then state else "none"
	local previous = view.state
	view.state = newState
	if view.sign then
		view.sign.Enabled = view.owner == 0
	end
	if newState == previous then
		return
	end
	if newState == "summon" then
		startSummon(view)
	elseif newState == "ready" then
		if not view.rocket then
			placeRocket(view)
		end
	elseif newState == "launched" then
		-- el cohete lo toma el vuelo (Rockets); si no llega, se borra
		removeRope(view, true)
		view.launchedAt = os.clock()
	elseif newState == "none" then
		if previous == "launched" then
			clearRocket(view)
		else
			despawn(view)
		end
	end
end

local function addPad(model: Instance)
	if not model:IsA("Model") then
		return
	end
	local spot = model:WaitForChild("RocketSpot", 10)
	if not spot or not spot:IsA("BasePart") then
		return
	end
	local index = model:GetAttribute("PadIndex")
	local anchor = model:FindFirstChild("SignAnchor")
	local sign = anchor and anchor:FindFirstChild("ZoneSign")
	local function part(name: string): BasePart?
		local p = model:FindFirstChild(name)
		return if p and p:IsA("BasePart") then p else nil
	end
	local view: View = {
		index = if type(index) == "number" then index else #views + 1,
		model = model,
		spot = spot,
		rim = part("ZoneRim"),
		field = part("ZoneField"),
		core = part("SummonCore"),
		sign = if sign and sign:IsA("BillboardGui") then sign else nil,
		fieldAlpha = 1,
		owner = 0,
		state = "none",
		rocket = nil,
		rest = CFrame.new(spot.Position),
		animStart = nil,
		landed = true,
		rope = nil,
		ropeStart = nil,
		handle = nil,
		tension = 0,
		launchedAt = nil,
	}
	views[view.index] = view
	model:GetAttributeChangedSignal("Owner"):Connect(function()
		refresh(view)
	end)
	model:GetAttributeChangedSignal("RocketState"):Connect(function()
		refresh(view)
	end)
	-- al entrar al juego, una plataforma que ya estaba lista muestra su cohete sin animación
	if model:GetAttribute("RocketState") == "ready" then
		view.state = "ready"
		placeRocket(view)
	end
	refresh(view)
end

local function onRender()
	local now = os.clock()
	for _, view in views do
		stepSummon(view, now)
		updateRope(view)
		if view.launchedAt and now - view.launchedAt > 1 then
			clearRocket(view)
		end
		-- la zona late mientras está libre
		local free = view.owner == 0
		local pulse = 0.5 + 0.5 * math.sin(now * 3 + view.index)
		if view.rim then
			view.rim.Color = if free then FREE_COLOR else BUSY_COLOR
			view.rim.Transparency = if free then 0.05 + 0.3 * pulse else 0
		end
		if view.field then
			view.fieldAlpha += ((if free then 1 else 0) - view.fieldAlpha) * 0.12
			view.field.Transparency = 1 - view.fieldAlpha * (0.75 - 0.2 * pulse)
		end
		if view.core then
			local ready = view.state == "ready" or view.state == "summon"
			view.core.Color = if ready then GOLD else FREE_COLOR
			view.core.Transparency = if ready then 0 else 0.2 + 0.5 * pulse
		end
	end
end

---------------------------------------------------------------------------
-- API para Launch y Rockets
---------------------------------------------------------------------------
function Pads.rocket(index: number): Model?
	local view = views[index]
	return view and view.rocket
end

function Pads.restCFrame(index: number): CFrame?
	local view = views[index]
	return view and view.rest
end

-- El cohete está quieto en la base y se puede tirar de la cuerda.
function Pads.isReady(index: number): boolean
	local view = views[index]
	return view ~= nil and view.state == "ready" and view.rocket ~= nil and view.animStart == nil
end

function Pads.state(index: number): string
	local view = views[index]
	return if view then view.state else "none"
end

-- 0 = cuerda floja, 1 = tirante.
function Pads.setTension(index: number, tension: number)
	local view = views[index]
	if view then
		view.tension = math.clamp(tension, 0, 1)
	end
end

-- El vuelo se queda con el cohete de la plataforma (así despega el mismo).
function Pads.takeRocket(index: number): Model?
	local view = views[index]
	if not view or not view.rocket then
		return nil
	end
	local rocket = view.rocket :: Model
	removeRope(view, true)
	view.rocket = nil
	view.animStart = nil
	view.launchedAt = nil
	rocket:ScaleTo(1)
	return rocket
end

function Pads.init()
	folder = Instance.new("Folder")
	folder.Name = "PadEffects"
	folder.Parent = workspace
	task.spawn(function()
		local list = workspace:WaitForChild("Map"):WaitForChild("LaunchPads")
		for _, model in list:GetChildren() do
			task.spawn(addPad, model)
		end
		list.ChildAdded:Connect(addPad)
	end)
	RunService.RenderStepped:Connect(onRender)
end

return Pads
