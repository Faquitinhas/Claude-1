--!strict
-- Efectos de partículas por capas (despegue, estela, caída del huevo, huevo que
-- crece y nacimiento), armados con la guía de la skill roblox-vfx:
--
--   * Cada efecto es una lista de capas. Cada capa es un ParticleEmitter que se
--     dispara una vez (Emit) con su propio retraso; los atributos EmitCount,
--     EmitDelay y EmitDuration quedan puestos como los usan los editores de VFX.
--   * La intensidad sólo baja: primero un destello de un par de cuadros (más
--     grande que todo lo que viene), a los 0,03 s el cuerpo (bolas de fuego,
--     estrellas, aro en el piso, chispas que salen y frenan) y al final el humo
--     y el polvo, que viven más y van más lentos.
--   * Valor: cada destello tiene algo oscuro detrás o al lado (fondo negro,
--     gemelo apagado, final oscuro en el degradé) para que lo brillante se lea
--     sobre el piso claro del cañón.
--   * Energía saturada, materia apagada: el fuego y la magia van en colores
--     vivos; el polvo toma el color del piso donde cae y el humo junto al fuego
--     arranca naranja.
--
-- Sólo texturas que vienen con Roblox (rbxasset://), así no hay que subir nada.

local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")

local Effects = {}

local TEX = {
	glow = "rbxasset://textures/particles/explosion01_implosion_main.dds", -- bola blanca suave
	ring = "rbxasset://textures/particles/explosion01_shockwave_main.dds", -- aro suave
	fireball = "rbxasset://textures/particles/explosion01_core_main.dds", -- bocanada de fuego
	smoke = "rbxasset://textures/particles/smoke_main.dds", -- nube gris
	star = "rbxasset://textures/particles/sparkles_main.dds", -- estrella de 4 puntas
	flame = "rbxasset://textures/particles/fire_main.dds", -- lenguas de fuego
	vortex = "rbxasset://textures/particles/forcefield_vortex_main.dds", -- aro fino con puntos
}
Effects.TEX = TEX

export type Layer = {
	name: string,
	texture: string,
	delay: number, -- segundos desde que arranca el efecto
	count: number, -- partículas de una vez (0 = usa rate durante duration)
	rate: number?,
	duration: number?,
	offset: Vector3?, -- desde el centro del efecto
	life: NumberRange,
	speed: NumberRange?,
	spread: number?, -- grados alrededor de dir
	dir: Enum.NormalId?,
	size: NumberSequence,
	transparency: NumberSequence?,
	color: ColorSequence,
	brightness: number?,
	emission: number?, -- LightEmission: 1 suma luz, 0 tapa, negativo satura
	influence: number?, -- LightInfluence: 1 lo ilumina la escena
	zoffset: number?,
	drag: number?,
	accel: Vector3?,
	rotation: NumberRange?,
	rotSpeed: NumberRange?,
	squash: NumberSequence?,
	orientation: Enum.ParticleOrientation?,
	timeScale: number?,
	locked: boolean?,
}

export type Light = { color: Color3, brightness: number, range: number, fade: number }

---------------------------------------------------------------------------
-- ayudas para escribir las capas
---------------------------------------------------------------------------
-- seq(9) constante; seq(0, 2, 0.3, 16, 1, 18) pares tiempo/valor
local function seq(...: number): NumberSequence
	local args = { ... }
	if #args == 1 then
		return NumberSequence.new(args[1])
	end
	local keys = {}
	for i = 1, #args, 2 do
		table.insert(keys, NumberSequenceKeypoint.new(args[i], args[i + 1]))
	end
	return NumberSequence.new(keys)
end

-- cseq(c) constante; cseq(0, c1, 0.4, c2, 1, c3) pares tiempo/color
local function cseq(...: any): ColorSequence
	local args = { ... }
	if #args == 1 then
		return ColorSequence.new(args[1] :: Color3)
	end
	local keys = {}
	for i = 1, #args, 2 do
		table.insert(keys, ColorSequenceKeypoint.new(args[i] :: number, args[i + 1] :: Color3))
	end
	return ColorSequence.new(keys)
end

local function range(a: number, b: number?): NumberRange
	return if b then NumberRange.new(a, b) else NumberRange.new(a)
end

local function rgb(r: number, g: number, b: number): Color3
	return Color3.fromRGB(r, g, b)
end

local BLACK = Color3.new(0, 0, 0)
local WHITE = Color3.new(1, 1, 1)
local STILL = range(0.001) -- las capas quietas igual necesitan un poquito de velocidad
local FLAT = Enum.ParticleOrientation.VelocityPerpendicular
local STREAK = Enum.ParticleOrientation.VelocityParallel

local function grey(c: Color3, amount: number): Color3
	local v = (c.R + c.G + c.B) / 3
	return c:Lerp(Color3.new(v, v, v), amount)
end

Effects.seq = seq
Effects.cseq = cseq

---------------------------------------------------------------------------
-- armar y disparar
---------------------------------------------------------------------------
local function effectsFolder(): Instance
	local found = workspace:FindFirstChild("LocalEffects")
	if found then
		return found
	end
	local created = Instance.new("Folder")
	created.Name = "LocalEffects"
	created.Parent = workspace
	return created
end

local function makeEmitter(layer: Layer): ParticleEmitter
	local emitter = Instance.new("ParticleEmitter")
	emitter.Name = layer.name
	emitter.Enabled = false
	emitter.Rate = layer.rate or 0
	emitter.Texture = layer.texture
	emitter.Lifetime = layer.life
	emitter.Speed = layer.speed or STILL
	emitter.SpreadAngle = Vector2.new(layer.spread or 0, layer.spread or 0)
	emitter.EmissionDirection = layer.dir or Enum.NormalId.Top
	emitter.Size = layer.size
	emitter.Transparency = layer.transparency or seq(0)
	emitter.Color = layer.color
	emitter.Brightness = layer.brightness or 1
	emitter.LightEmission = layer.emission or 0
	emitter.LightInfluence = layer.influence or 0
	emitter.ZOffset = layer.zoffset or 0
	emitter.Drag = layer.drag or 0
	emitter.Acceleration = layer.accel or Vector3.zero
	emitter.Rotation = layer.rotation or range(0, 360)
	emitter.RotSpeed = layer.rotSpeed or range(0)
	emitter.Squash = layer.squash or seq(0)
	emitter.Orientation = layer.orientation or Enum.ParticleOrientation.FacingCamera
	emitter.TimeScale = layer.timeScale or 1
	emitter.LockedToPart = layer.locked == true
	emitter:SetAttribute("EmitDelay", layer.delay)
	if layer.count > 0 then
		emitter:SetAttribute("EmitCount", layer.count)
	elseif layer.duration and layer.duration < math.huge then
		emitter:SetAttribute("EmitDuration", layer.duration)
	end
	return emitter
end

-- Arma el efecto sin dispararlo: una pieza invisible con un Attachment por capa.
-- Devuelve la pieza, los emisores en el orden de las capas y cuándo termina.
function Effects.build(name: string, layers: { Layer }, cf: CFrame, light: Light?): (Part, { ParticleEmitter }, number)
	local holder = Instance.new("Part")
	holder.Name = name
	holder.Anchored = true
	holder.CanCollide = false
	holder.CanQuery = false
	holder.CanTouch = false
	holder.CastShadow = false
	holder.Transparency = 1
	holder.Size = Vector3.new(0.2, 0.2, 0.2)
	holder.CFrame = cf
	local emitters: { ParticleEmitter } = {}
	local finish = 0
	for _, layer in layers do
		local att = Instance.new("Attachment")
		att.Name = layer.name
		att.Position = layer.offset or Vector3.zero
		att.Parent = holder
		local emitter = makeEmitter(layer)
		emitter.Parent = att
		table.insert(emitters, emitter)
		local lasts = layer.delay + math.min(layer.duration or 0, 10) + layer.life.Max / (layer.timeScale or 1)
		finish = math.max(finish, lasts)
	end
	if light then
		local glow = Instance.new("PointLight")
		glow.Color = light.color
		glow.Brightness = light.brightness
		glow.Range = light.range
		glow.Shadows = false
		glow.Parent = holder
		finish = math.max(finish, light.fade)
	end
	return holder, emitters, finish
end

local function fire(emitter: ParticleEmitter, layer: Layer)
	if not emitter.Parent then
		return
	end
	if layer.count > 0 then
		emitter:Emit(layer.count)
	else
		emitter.Enabled = true
		task.delay(layer.duration or 0, function()
			emitter.Enabled = false
		end)
	end
end

-- Dispara un efecto en `cf` y lo borra cuando terminó la última partícula.
function Effects.play(name: string, layers: { Layer }, cf: CFrame, light: Light?): Part
	local holder, emitters, finish = Effects.build(name, layers, cf, light)
	holder.Parent = effectsFolder()
	for i, layer in layers do
		if layer.delay <= 0 then
			fire(emitters[i], layer)
		else
			task.delay(layer.delay, fire, emitters[i], layer)
		end
	end
	local glow = holder:FindFirstChildOfClass("PointLight")
	if glow and light then
		TweenService:Create(glow, TweenInfo.new(light.fade, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { Brightness = 0 }):Play()
	end
	Debris:AddItem(holder, finish + 0.5)
	return holder
end

---------------------------------------------------------------------------
-- pedacitos de bloques (cáscara del huevo, piedritas): pocos y cortos
---------------------------------------------------------------------------
type Chunk = { part: BasePart, vel: Vector3, spin: CFrame, born: number, life: number, floor: number, size: Vector3 }
local chunks: { Chunk } = {}
local chunkLoop: RBXScriptConnection? = nil
local GRAVITY = 70

local function stepChunks(dt: number)
	local t = os.clock()
	for i = #chunks, 1, -1 do
		local c = chunks[i]
		local age = t - c.born
		if age >= c.life or not c.part.Parent then
			c.part:Destroy()
			table.remove(chunks, i)
			continue
		end
		c.vel -= Vector3.new(0, GRAVITY * dt, 0)
		local cf = c.part.CFrame
		local pos = cf.Position + c.vel * dt
		if pos.Y < c.floor + c.size.Y / 2 then
			-- rebote corto y se queda
			pos = Vector3.new(pos.X, c.floor + c.size.Y / 2, pos.Z)
			c.vel = Vector3.new(c.vel.X * 0.45, math.abs(c.vel.Y) * 0.3, c.vel.Z * 0.45)
			c.spin = c.spin:Lerp(CFrame.identity, 0.6)
		end
		local fade = math.clamp((age - (c.life - 0.35)) / 0.35, 0, 1)
		c.part.Size = c.size * (1 - fade * 0.8)
		c.part.CFrame = CFrame.new(pos) * (cf - cf.Position) * c.spin
	end
	if #chunks == 0 and chunkLoop then
		chunkLoop:Disconnect()
		chunkLoop = nil
	end
end

-- Tira `count` bloquecitos desde `origin` hacia arriba y afuera.
function Effects.chunks(origin: Vector3, colors: { Color3 }, count: number, scale: number, power: number, floorY: number?)
	local rng = Random.new()
	local parent = effectsFolder()
	for i = 1, count do
		local s = rng:NextNumber(0.35, 0.75) * scale
		local part = Instance.new("Part")
		part.Name = "Chunk"
		part.Anchored = true
		part.CanCollide = false
		part.CanQuery = false
		part.CanTouch = false
		part.CastShadow = false
		part.Material = Enum.Material.Plastic
		part.TopSurface = Enum.SurfaceType.Smooth
		part.BottomSurface = Enum.SurfaceType.Smooth
		part.Color = colors[(i - 1) % #colors + 1]
		local size = Vector3.new(s, s * rng:NextNumber(0.5, 1), s)
		part.Size = size
		local angle = rng:NextNumber(0, math.pi * 2)
		local out = rng:NextNumber(0.4, 1) * power
		local vel = Vector3.new(math.cos(angle) * out, rng:NextNumber(0.9, 1.5) * power, math.sin(angle) * out)
		part.CFrame = CFrame.new(origin + Vector3.new(math.cos(angle), 0.3, math.sin(angle)) * 0.6 * scale)
			* CFrame.Angles(rng:NextNumber(0, 6.28), rng:NextNumber(0, 6.28), 0)
		part.Parent = parent
		table.insert(chunks, {
			part = part,
			vel = vel,
			spin = CFrame.Angles(rng:NextNumber(-0.25, 0.25), rng:NextNumber(-0.25, 0.25), rng:NextNumber(-0.25, 0.25)),
			born = os.clock(),
			life = rng:NextNumber(1.1, 1.6),
			floor = floorY or origin.Y,
			size = size,
		})
	end
	if not chunkLoop then
		chunkLoop = RunService.Heartbeat:Connect(stepChunks)
	end
end

---------------------------------------------------------------------------
-- los efectos del juego (listas de capas, fáciles de probar sin Roblox)
---------------------------------------------------------------------------
local FIRE_HOT = rgb(255, 244, 200)
local FIRE_MID = rgb(255, 150, 40)
local FIRE_RED = rgb(225, 60, 22)
local FIRE_DARK = rgb(55, 18, 8)

-- Despegue desde la plataforma (R ≈ 4 studs).
function Effects.liftoffLayers(): ({ Layer }, Light)
	local layers: { Layer } = {
		-- destello: crece y se apaga en 0,09 s, delante de todo
		{ name = "Flash", texture = TEX.glow, delay = 0, count = 1, life = range(0.09), size = seq(0, 3, 0.4, 13, 1, 15),
			transparency = seq(0, 0, 1, 1), color = cseq(FIRE_HOT), brightness = 6, emission = 1, zoffset = 3, locked = true },
		-- fondo oscuro para que el fuego se lea
		{ name = "Backing", texture = TEX.glow, delay = 0.03, count = 1, life = range(0.35), size = seq(0, 7, 1, 11),
			transparency = seq(0, 0.45, 1, 1), color = cseq(BLACK), zoffset = -1, locked = true },
		-- bocanadas de fuego con final oscuro (dan su propio negro)
		{ name = "Fireball", texture = TEX.fireball, delay = 0.03, count = 3, life = range(0.25, 0.35), speed = range(2, 6),
			spread = 70, size = seq(0, 3, 0.3, 7, 1, 8), transparency = seq(0, 0, 0.7, 0.2, 1, 1),
			color = cseq(0, FIRE_HOT, 0.25, FIRE_MID, 0.6, FIRE_RED, 1, FIRE_DARK), brightness = 3, zoffset = 1 },
		-- aro en el piso
		{ name = "Ring", texture = TEX.ring, delay = 0.04, count = 1, life = range(0.4), size = seq(0, 2, 0.35, 16, 1, 21),
			transparency = seq(0, 0.05, 1, 1.2), color = cseq(rgb(255, 220, 160)), brightness = 2, emission = 0.4,
			orientation = FLAT, zoffset = 0.5 },
		-- chispas que salen como fuente y caen
		{ name = "Sparks", texture = TEX.star, delay = 0.05, count = 18, life = range(0.4, 0.7), speed = range(45, 95),
			spread = 70, drag = 5, accel = Vector3.new(0, -45, 0), size = seq(0, 0.9, 1, 0), squash = seq(0, 2.5, 1, 1),
			color = cseq(0, rgb(255, 240, 160), 1, FIRE_MID), brightness = 5, emission = 1, orientation = STREAK,
			rotation = range(-90), zoffset = 2 },
		-- humo que sale de golpe para los costados, queda colgado y se va lento
		{ name = "Smoke", texture = TEX.smoke, delay = 0.06, count = 12, life = range(1.2, 1.8), speed = range(30, 55),
			spread = 180, drag = 6, accel = Vector3.new(0, 3, 0), size = seq(0, 4, 1, 8),
			transparency = seq(0, 0.15, 0.6, 0.5, 1, 1.3),
			color = cseq(0, rgb(255, 190, 120), 0.2, rgb(238, 236, 240), 1, rgb(190, 190, 200)),
			influence = 0.8, rotSpeed = range(-30, 30), timeScale = 0.75 },
		-- tierrita oscura
		{ name = "Grit", texture = TEX.smoke, delay = 0.06, count = 6, life = range(0.5, 0.8), speed = range(20, 40),
			spread = 75, accel = Vector3.new(0, -35, 0), size = seq(0, 1.1, 1, 0.4), color = cseq(rgb(60, 50, 50)),
			influence = 0.5 },
	}
	return layers, { color = FIRE_MID, brightness = 8, range = 16, fade = 0.6 }
end

-- Cohete que cae y deja el huevo (R ≈ 7 studs: es el remate del tiro).
function Effects.landingLayers(dust: Color3): ({ Layer }, Light)
	local dirt = grey(dust, 0.3)
	local dirtDark = dirt:Lerp(BLACK, 0.45)
	local layers: { Layer } = {
		{ name = "Flash", texture = TEX.glow, delay = 0, count = 1, life = range(0.1), size = seq(0, 6, 0.35, 24, 1, 26),
			transparency = seq(0, 0, 1, 1), color = cseq(FIRE_HOT), brightness = 8, emission = 1, zoffset = 4, locked = true },
		-- línea de destello finita (Squash negativo = ancha y bajita)
		{ name = "FlashLine", texture = TEX.star, delay = 0, count = 1, life = range(0.08), size = seq(0, 30, 1, 20),
			squash = seq(-4), rotation = range(0), transparency = seq(0, 0, 1, 1), color = cseq(WHITE), brightness = 10,
			emission = 1, zoffset = 4.5, locked = true },
		{ name = "Backing", texture = TEX.glow, delay = 0.03, count = 1, life = range(0.4), size = seq(0, 14, 1, 20),
			transparency = seq(0, 0.35, 1, 1), color = cseq(BLACK), zoffset = -1.5, locked = true },
		-- estrellas del golpe: color, gemelo negro delante y núcleo blanco
		{ name = "Stars", texture = TEX.star, delay = 0.03, count = 3, life = range(0.1, 0.15), size = seq(0, 8, 1, 12),
			rotation = range(0, 90), color = cseq(FIRE_MID), brightness = 6, emission = -1, zoffset = 1, locked = true },
		{ name = "StarsBlack", texture = TEX.star, delay = 0.03, count = 3, life = range(0.1, 0.15), size = seq(0, 8, 1, 12),
			rotation = range(0, 90), color = cseq(BLACK), brightness = 0.01, zoffset = 1.25, locked = true },
		{ name = "StarsCore", texture = TEX.star, delay = 0.03, count = 1, life = range(0.06, 0.1), size = seq(0, 4, 1, 6),
			color = cseq(WHITE), brightness = 25, zoffset = 2, locked = true },
		-- bolas de fuego que se hinchan y suben un poco (la masa crece después del golpe)
		{ name = "Fireball", texture = TEX.fireball, delay = 0.04, count = 5, life = range(0.4, 0.6), speed = range(8, 16),
			spread = 60, drag = 4, accel = Vector3.new(0, 6, 0), size = seq(0, 4, 0.3, 10, 1, 13),
			transparency = seq(0, 0, 0.6, 0.15, 1, 1), color = cseq(0, FIRE_HOT, 0.2, FIRE_MID, 0.55, FIRE_RED, 1, FIRE_DARK),
			brightness = 3, rotSpeed = range(-60, 60), zoffset = 1.5 },
		{ name = "Ring", texture = TEX.ring, delay = 0.05, count = 1, life = range(0.45), size = seq(0, 3, 0.35, 22, 1, 28),
			transparency = seq(0, 0, 1, 1.2), color = cseq(rgb(255, 220, 160)), brightness = 2.5, emission = 0.4,
			orientation = FLAT, zoffset = 0.5 },
		{ name = "Streaks", texture = TEX.star, delay = 0.05, count = 16, life = range(0.25, 0.4), speed = range(70, 150),
			spread = 80, drag = 9, size = seq(0, 1.4, 1, 0), squash = seq(0, 3, 1, 1), rotation = range(-90),
			color = cseq(0, rgb(255, 240, 170), 1, FIRE_MID), brightness = 6, emission = 1, orientation = STREAK, zoffset = 2 },
		-- columna de polvo del color del piso (se levanta y queda)
		{ name = "DustColumn", texture = TEX.smoke, delay = 0.06, count = 8, life = range(1.4, 2.2), speed = range(25, 55),
			spread = 35, drag = 5, accel = Vector3.new(0, 4, 0), size = seq(0, 5, 1, 10),
			transparency = seq(0, 0.1, 0.6, 0.45, 1, 1.3), color = cseq(0, rgb(255, 170, 90), 0.25, dirt, 1, grey(dirt, 0.5)),
			influence = 1, rotSpeed = range(-25, 25), timeScale = 0.75 },
		-- falda de polvo que corre por el piso
		{ name = "DustSkirt", texture = TEX.smoke, delay = 0.06, count = 12, life = range(1, 1.6), speed = range(45, 75),
			spread = 88, drag = 7, accel = Vector3.new(0, -8, 0), size = seq(0, 4, 1, 7),
			transparency = seq(0, 0.2, 1, 1.25), color = cseq(0, dirt, 1, grey(dirt, 0.4)), influence = 1,
			rotSpeed = range(-30, 30), timeScale = 0.8 },
		{ name = "Grit", texture = TEX.smoke, delay = 0.07, count = 8, life = range(0.6, 0.9), speed = range(30, 60),
			spread = 70, accel = Vector3.new(0, -40, 0), size = seq(0, 1.3, 1, 0.4), color = cseq(dirtDark), influence = 0.6 },
		-- brasas que se enfrían: brillan y caen
		{ name = "Embers", texture = TEX.star, delay = 0.1, count = 16, life = range(0.8, 1.5), speed = range(15, 55),
			spread = 80, drag = 4, accel = Vector3.new(0, -22, 0), size = seq(0, 0.7, 1, 0),
			color = cseq(0, rgb(255, 220, 120), 1, FIRE_RED), brightness = 4, emission = 1, zoffset = 2 },
	}
	return layers, { color = FIRE_MID, brightness = 12, range = 22, fade = 0.6 }
end

-- El huevo crece un tamaño (R ≈ 3 · escala).
function Effects.growLayers(color: Color3, scale: number): { Layer }
	local k = scale
	return {
		{ name = "Flash", texture = TEX.glow, delay = 0, count = 1, life = range(0.1), size = seq(0, 3 * k, 0.4, 9 * k, 1, 10 * k),
			transparency = seq(0, 0, 1, 1), color = cseq(WHITE:Lerp(color, 0.3)), brightness = 4, emission = 1, zoffset = 2,
			locked = true },
		{ name = "Backing", texture = TEX.glow, delay = 0.03, count = 1, life = range(0.3), size = seq(0, 6 * k, 1, 8 * k),
			transparency = seq(0, 0.5, 1, 1), color = cseq(color:Lerp(BLACK, 0.7)), zoffset = -1, locked = true },
		{ name = "Ring", texture = TEX.ring, delay = 0.03, count = 1, life = range(0.4), size = seq(0, 2 * k, 0.4, 10 * k, 1, 12 * k),
			transparency = seq(0, 0, 1, 1.2), color = cseq(color), brightness = 2.5, emission = 0.6, orientation = FLAT,
			zoffset = 0.5 },
		{ name = "Sparkles", texture = TEX.star, delay = 0.04, count = 14, life = range(0.5, 0.9), speed = range(12, 24),
			spread = 70, drag = 3, accel = Vector3.new(0, -15, 0), size = seq(0, 1 * k, 1, 0), color = cseq(0, WHITE, 1, color),
			brightness = 3, emission = 1, rotSpeed = range(-120, 120), zoffset = 1 },
	}
end

-- Nace el animal (R ≈ 4 · escala; los raros y más grandes, más fuerte).
-- tier: 0 común, 1 raro, 2 épico, 3 legendario.
function Effects.hatchLayers(color: Color3, tier: number, scale: number): ({ Layer }, Light)
	local k = scale * (1 + tier * 0.2)
	local pastel = color:Lerp(WHITE, 0.45)
	local deep = color:Lerp(BLACK, 0.55)
	local layers: { Layer } = {
		{ name = "Flash", texture = TEX.glow, delay = 0, count = 1, life = range(0.12), size = seq(0, 4 * k, 0.35, 16 * k, 1, 18 * k),
			transparency = seq(0, 0, 1, 1), color = cseq(WHITE:Lerp(color, 0.25)), brightness = 6, emission = 1, zoffset = 3,
			locked = true },
		{ name = "FlashLine", texture = TEX.star, delay = 0, count = 1, life = range(0.1), size = seq(0, 22 * k, 1, 14 * k),
			squash = seq(-4), rotation = range(0), transparency = seq(0, 0, 1, 1), color = cseq(WHITE), brightness = 8,
			emission = 1, zoffset = 3.5, locked = true },
		-- fondo del color oscuro de la rareza (no negro puro: el juego es alegre)
		{ name = "Backing", texture = TEX.glow, delay = 0.03, count = 1, life = range(0.45), size = seq(0, 9 * k, 1, 13 * k),
			transparency = seq(0, 0.4, 1, 1), color = cseq(deep), zoffset = -1, locked = true },
		-- estrellas del color de la rareza y su gemelo apagado detrás
		{ name = "Stars", texture = TEX.star, delay = 0.03, count = 4, life = range(0.15, 0.22), size = seq(0, 6 * k, 1, 0),
			color = cseq(color), brightness = 5, emission = -1, rotSpeed = range(-90, 90), zoffset = 1.5, locked = true },
		{ name = "StarsDim", texture = TEX.star, delay = 0.03, count = 4, life = range(0.18, 0.26), size = seq(0, 6.5 * k, 1, 0),
			color = cseq(color), brightness = 0.3, rotSpeed = range(-90, 90), zoffset = 1.4, locked = true },
		{ name = "Ring", texture = TEX.ring, delay = 0.04, count = 1, life = range(0.5), size = seq(0, 2 * k, 0.35, 16 * k, 1, 20 * k),
			transparency = seq(0, 0, 1, 1.2), color = cseq(color), brightness = 3, emission = 0.6, orientation = FLAT, zoffset = 0.5 },
		-- aro parado de frente a la cámara, fino, que se abre
		{ name = "Halo", texture = TEX.vortex, delay = 0.05, count = 1, life = range(0.35), size = seq(0, 3 * k, 0.5, 12 * k, 1, 14 * k),
			transparency = seq(0, 0.1, 1, 1.1), color = cseq(pastel), brightness = 3, emission = 1, rotSpeed = range(-200, 200),
			zoffset = 2, locked = true },
		-- confites de estrellitas que suben como fuente y caen
		{ name = "Confetti", texture = TEX.star, delay = 0.06, count = math.floor(26 + tier * 10), life = range(1, 1.6),
			speed = range(25 * k ^ 0.5, 45 * k ^ 0.5), spread = 55, drag = 2, accel = Vector3.new(0, -26, 0),
			size = seq(0, 1.1 * k ^ 0.5, 0.7, 0.8 * k ^ 0.5, 1, 0), color = cseq(0, WHITE, 0.3, pastel, 1, color),
			brightness = 3, emission = 0.8, rotSpeed = range(-200, 200), zoffset = 1 },
		-- nubecita del color de la rareza
		{ name = "Puff", texture = TEX.smoke, delay = 0.08, count = 6, life = range(0.8, 1.2), speed = range(12, 22),
			spread = 180, drag = 6, size = seq(0, 4 * k, 1, 7 * k), transparency = seq(0, 0.35, 1, 1.25),
			color = cseq(0, pastel, 1, WHITE), influence = 0.6, rotSpeed = range(-30, 30), timeScale = 0.8 },
	}
	if tier >= 2 then
		-- épico y legendario: columna de luz y lucecitas que suben un rato
		table.insert(layers, {
			name = "Column", texture = TEX.glow, delay = 0.05, count = 1, life = range(1.1),
			size = seq(0, 3 * k, 0.2, 7 * k, 1, 6 * k), squash = seq(2.5), rotation = range(0),
			transparency = seq(0, 0.3, 0.5, 0.55, 1, 1), color = cseq(pastel), brightness = 2, emission = 1,
			orientation = Enum.ParticleOrientation.FacingCameraWorldUp, offset = Vector3.new(0, 4 * k, 0), zoffset = -0.5,
			locked = true,
		})
		table.insert(layers, {
			name = "Motes", texture = TEX.glow, delay = 0.1, count = 0, rate = 26 + tier * 8, duration = 1.4,
			life = range(1, 1.6), speed = range(5, 11), spread = 25, size = seq(0, 0, 0.2, 0.7, 1, 0),
			color = cseq(0, WHITE, 1, color), brightness = 3, emission = 1, offset = Vector3.new(0, 0.5, 0), zoffset = 1,
		})
	end
	return layers, { color = color, brightness = 6 + tier * 2, range = 22 + tier * 4, fade = 1.2 }
end

-- Estela del cohete en vuelo (siempre prendida mientras vuela).
function Effects.exhaustLayers(): { Layer }
	return {
		{ name = "FlameCore", texture = TEX.flame, delay = 0, count = 0, rate = 90, duration = math.huge, life = range(0.16, 0.26),
			speed = range(14, 22), spread = 8, dir = Enum.NormalId.Left, size = seq(0, 1.4, 1, 0.3),
			transparency = seq(0, 0, 0.8, 0.3, 1, 1), color = cseq(0, FIRE_HOT, 0.3, FIRE_MID, 0.7, FIRE_RED, 1, FIRE_DARK),
			brightness = 4, emission = 0.3, zoffset = 0.5 },
		{ name = "NozzleGlow", texture = TEX.glow, delay = 0, count = 0, rate = 40, duration = math.huge, life = range(0.06, 0.1),
			size = seq(0, 3.2, 1, 2.2), transparency = seq(0.2), color = cseq(rgb(255, 170, 60)), brightness = 3, emission = 1,
			zoffset = 1, locked = true },
		{ name = "Smoke", texture = TEX.smoke, delay = 0, count = 0, rate = 60, duration = math.huge, life = range(1.2, 1.8),
			speed = range(3, 6), spread = 18, dir = Enum.NormalId.Left, drag = 1.5, size = seq(0, 1.4, 1, 6.5),
			transparency = seq(0, 0.25, 0.7, 0.6, 1, 1.1),
			color = cseq(0, rgb(255, 200, 140), 0.25, rgb(236, 236, 242), 1, rgb(170, 172, 185)),
			influence = 0.7, rotSpeed = range(-40, 40), timeScale = 0.85 },
		{ name = "Embers", texture = TEX.star, delay = 0, count = 0, rate = 18, duration = math.huge, life = range(0.35, 0.7),
			speed = range(8, 16), spread = 30, dir = Enum.NormalId.Left, drag = 2, accel = Vector3.new(0, -12, 0),
			size = seq(0, 0.6, 1, 0), color = cseq(0, rgb(255, 230, 140), 1, FIRE_MID), brightness = 5, emission = 1 },
	}
end

---------------------------------------------------------------------------
-- lo que llaman los controladores
---------------------------------------------------------------------------
function Effects.liftoff(position: Vector3)
	local layers, light = Effects.liftoffLayers()
	Effects.play("Liftoff", layers, CFrame.new(position), light)
end

-- Color del piso justo debajo (para que el polvo sea de esa tierra).
function Effects.groundColor(position: Vector3): Color3
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = { effectsFolder() }
	local hit = workspace:Raycast(position + Vector3.new(0, 6, 0), Vector3.new(0, -16, 0), params)
	if hit and hit.Instance:IsA("BasePart") then
		return hit.Instance.Color
	end
	return rgb(214, 180, 130)
end

function Effects.landing(position: Vector3)
	local dust = Effects.groundColor(position)
	local layers, light = Effects.landingLayers(dust)
	Effects.play("Landing", layers, CFrame.new(position + Vector3.new(0, 0.5, 0)), light)
	local dirt = grey(dust, 0.3)
	Effects.chunks(position + Vector3.new(0, 0.4, 0), { dirt, dirt:Lerp(BLACK, 0.3), dirt:Lerp(WHITE, 0.2) }, 7, 1.2, 28, position.Y)
end

function Effects.grow(position: Vector3, color: Color3, scale: number)
	Effects.play("EggGrow", Effects.growLayers(color, scale), CFrame.new(position))
end

-- La cáscara se agrieta: unos pedacitos y polvito.
function Effects.crack(position: Vector3, shell: { Color3 }, scale: number)
	Effects.chunks(position + Vector3.new(0, 1.2 * scale, 0), shell, 4, 0.6 * scale, 14, position.Y)
end

function Effects.hatch(position: Vector3, color: Color3, tier: number, scale: number, shell: { Color3 })
	local layers, light = Effects.hatchLayers(color, tier, scale)
	Effects.play("Hatch", layers, CFrame.new(position + Vector3.new(0, 1.5 * scale, 0)), light)
	Effects.chunks(position + Vector3.new(0, 1.4 * scale, 0), shell, 10 + tier * 2, 0.9 * scale, 24, position.Y)
end

-- Prende la estela en la tobera del cohete y una línea de velocidad.
function Effects.attachExhaust(exhaust: Attachment)
	for _, layer in Effects.exhaustLayers() do
		local emitter = makeEmitter(layer)
		emitter.Enabled = true
		emitter.Parent = exhaust
	end
	local light = Instance.new("PointLight")
	light.Color = FIRE_MID
	light.Brightness = 2.5
	light.Range = 14
	light.Shadows = false
	light.Parent = exhaust
	local body = exhaust.Parent
	if body and body:IsA("BasePart") then
		local a0 = Instance.new("Attachment")
		a0.Name = "TrailA"
		a0.Position = exhaust.Position + Vector3.new(0.2, 0, 0.4)
		a0.Parent = body
		local a1 = Instance.new("Attachment")
		a1.Name = "TrailB"
		a1.Position = exhaust.Position + Vector3.new(0.2, 0, -0.4)
		a1.Parent = body
		local trail = Instance.new("Trail")
		trail.Attachment0 = a0
		trail.Attachment1 = a1
		trail.FaceCamera = true
		trail.Lifetime = 0.35
		trail.MinLength = 0.05
		trail.LightEmission = 1
		trail.LightInfluence = 0
		trail.Brightness = 2
		trail.Color = cseq(0, FIRE_HOT, 1, FIRE_MID)
		trail.Transparency = seq(0, 0.15, 1, 1)
		trail.WidthScale = seq(0, 1, 1, 0.2)
		trail.Parent = body
	end
end

-- Colores de la cáscara del huevo de una zona (para los pedacitos).
function Effects.eggColors(zoneId: string?): { Color3 }
	local assets = ReplicatedStorage:FindFirstChild("Assets")
	local eggs = assets and assets:FindFirstChild("Eggs")
	local egg = eggs and zoneId and eggs:FindFirstChild(zoneId)
	local colors: { Color3 } = {}
	if egg then
		local shell = egg:FindFirstChild("Shell")
		if shell and shell:IsA("BasePart") then
			table.insert(colors, shell.Color)
			table.insert(colors, shell.Color)
		end
		for _, d in egg:GetChildren() do
			if d.Name == "Spot" and d:IsA("BasePart") and #colors < 5 then
				table.insert(colors, d.Color)
			end
		end
	end
	if #colors == 0 then
		colors = { rgb(250, 246, 235), rgb(250, 246, 235), rgb(255, 214, 120) }
	end
	return colors
end

return Effects
