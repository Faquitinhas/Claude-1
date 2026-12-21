-- Simula el paseo de los corrales (src/client/Controllers/Corrals.luau) fuera de
-- Roblox: carga el mapa y los animales armados (assets/*.rbxm), corre el
-- controlador de verdad con un reloj falso y revisa que los animales caminen,
-- no se salgan del corral, no se encimen y muevan las patas.
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/tests/corrals

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local CFrame, Vector3, Color3 = roblox.CFrame, roblox.Vector3, roblox.Color3

local Pets = require("../../src/shared/Config/Pets")

local map = roblox.deserializeModel(fs.readFile("assets/Map.rbxm"))[1]
local assets = roblox.deserializeModel(fs.readFile("assets/Assets.rbxm"))[1]

local PETS_PER_PEN = tonumber(process.args[1]) or 20
local SECONDS = tonumber(process.args[2]) or 40

---------------------------------------------------------------------------
-- Objetos falsos con lo justo que usa el controlador
---------------------------------------------------------------------------
local function signal()
	local s = { fns = {} }
	function s:Connect(fn)
		table.insert(self.fns, fn)
		return { Disconnect = function() end }
	end
	function s:Fire(...)
		for _, fn in self.fns do
			fn(...)
		end
	end
	return s
end

local function anything()
	-- acepta cualquier propiedad o método (partículas, sonidos)
	local t = {}
	return setmetatable(t, {
		__index = function()
			return function() end
		end,
		__newindex = function(self, k, v)
			rawset(self, k, v)
		end,
	})
end

local fakePart = {}
fakePart.__index = fakePart
function fakePart.new(src)
	return setmetatable({
		Name = src.Name,
		CFrame = src.CFrame,
		Size = src.Size,
		Transparency = src.Transparency,
		Position = src.CFrame.Position,
		attrs = src:GetAttributes(),
	}, fakePart)
end
function fakePart:IsA(class)
	return class == "BasePart" or class == "Part"
end
function fakePart:Destroy()
	self.destroyed = true
end

-- Soldaduras falsas: al mover Part0 con BulkMoveTo, Part1 lo sigue (como en
-- Roblox). Con el argumento "sinsoldar" no lo siguen, para probar que el
-- controlador se da cuenta y vuelve a mover pieza por pieza.
local FOLLOW = process.args[4] ~= "sinsoldar"
local weldsOf = {}
local weldCount = 0
local function newWeld()
	local w = { destroyed = false }
	function w:Destroy()
		self.destroyed = true
		weldCount -= 1
	end
	return setmetatable(w, {
		__newindex = function(self, k, v)
			rawset(self, k, v)
			if k == "Parent" and v and self.Part0 and self.Part1 then
				self.offset = self.Part0.CFrame:ToObjectSpace(self.Part1.CFrame)
				weldsOf[self.Part0] = weldsOf[self.Part0] or {}
				table.insert(weldsOf[self.Part0], self)
				weldCount += 1
			end
		end,
	})
end
local function newInstance(class)
	if class == "WeldConstraint" then
		return newWeld()
	elseif class == "Part" then
		local p = setmetatable({ attrs = {}, Transparency = 0, CFrame = CFrame.identity, Size = Vector3.one }, fakePart)
		return p
	end
	return anything()
end
function fakePart:GetAttribute(name)
	return self.attrs[name]
end

local fakeModel = {}
fakeModel.__index = fakeModel
-- Copia un modelo de Assets.Pets con la escala y el lugar que le da el servidor.
function fakeModel.new(template, name, scale, at)
	local root = template.PrimaryPart
	local pivot = root.CFrame
	local parts = {}
	local primary
	for _, d in template:GetDescendants() do
		if d:IsA("BasePart") then
			local p = fakePart.new(d)
			local rel = pivot:ToObjectSpace(d.CFrame)
			p.Size = d.Size * scale
			p.CFrame = at * (CFrame.new(rel.Position * scale) * (rel - rel.Position))
			p.Position = p.CFrame.Position
			table.insert(parts, p)
			if d == root then
				primary = p
			end
		end
	end
	local attrs = template:GetAttributes()
	attrs.CurrentScale = scale
	attrs.PetId = template.Name
	return setmetatable({ Name = name, parts = parts, PrimaryPart = primary, attrs = attrs, Parent = nil }, fakeModel)
end
function fakeModel:IsA(class)
	return class == "Model"
end
function fakeModel:GetDescendants()
	return self.parts
end
function fakeModel:GetPivot()
	return self.PrimaryPart.CFrame
end
function fakeModel:GetAttribute(name)
	return self.attrs[name]
end

local function container(name, children)
	local c = { Name = name, children = children or {}, ChildAdded = signal(), ChildRemoved = signal() }
	function c:WaitForChild(n)
		for _, child in self.children do
			if child.Name == n then
				return child
			end
		end
		error("falta " .. n .. " en " .. self.Name)
	end
	function c:GetChildren()
		return table.clone(self.children)
	end
	function c:IsA(class)
		return class == "Model" or class == "Folder"
	end
	return c
end

---------------------------------------------------------------------------
-- Corrales y animales
---------------------------------------------------------------------------
local seed = 12345
local function rand()
	seed = (seed * 1103515245 + 12345) % 2147483648
	return seed / 2147483648
end

local templates = {}
for _, pet in Pets.list do
	local t = assets:FindFirstChild("Pets"):FindFirstChild(pet.id)
	assert(t, "falta el modelo " .. pet.id)
	table.insert(templates, t)
end

local fakePens = {}
local penList = {}
for _, plot in map:FindFirstChild("Plots"):GetChildren() do
	local walkSrc = plot:FindFirstChild("Walkable")
	assert(walkSrc, plot.Name .. " no tiene Walkable")
	local walk = fakePart.new(walkSrc)
	local animals = container("Animals")
	for i = 1, PETS_PER_PEN do
		local template = templates[(#penList * 7 + i - 1) % #templates + 1]
		local half = walk.Size / 2
		local at = walk.CFrame
			* CFrame.new((rand() * 2 - 1) * (half.X - 2), 0, (rand() * 2 - 1) * (half.Z - 2))
			* CFrame.Angles(0, rand() * 6.28, 0)
		local scale = 0.85 + (i % 5) * 0.25
		local model = fakeModel.new(template, plot.Name .. "_" .. i, scale, at)
		model.Parent = animals
		table.insert(animals.children, model)
	end
	local pen = container(plot.Name, { walk, animals })
	walk.Name = "Walkable"
	animals.Name = "Animals"
	table.insert(penList, pen)
	fakePens[pen] = { walk = walk, animals = animals }
end

---------------------------------------------------------------------------
-- Entorno de Roblox mínimo
---------------------------------------------------------------------------
local clock = 0
local heartbeat = signal()
local moved = 0

local fakeWorkspace = container("Workspace", { container("Map", { container("Plots", penList) }) })
-- cámara parada en la entrada del corral 1 mirando hacia adentro (caso común)
local cam = tonumber(process.args[3]) == 1
local plot1 = map:FindFirstChild("Plots"):FindFirstChild("Plot1")
local home = plot1:FindFirstChild("Home").CFrame
fakeWorkspace.CurrentCamera = {
	CFrame = if cam then CFrame.new(0, 60, 100) else CFrame.lookAt(home.Position + Vector3.new(0, 8, 0), plot1:FindFirstChild("Walkable").CFrame.Position),
}
function fakeWorkspace:BulkMoveTo(parts, cframes, _mode)
	assert(#parts == #cframes, "BulkMoveTo: listas de distinto largo")
	for i, part in parts do
		local cf = cframes[i]
		assert(cf ~= nil, "BulkMoveTo: CFrame nil")
		part.CFrame = cf
		part.Position = cf.Position
		if FOLLOW then
			for _, w in weldsOf[part] or {} do
				if not w.destroyed then
					w.Part1.CFrame = cf * w.offset
					w.Part1.Position = w.Part1.CFrame.Position
				end
			end
		end
	end
	moved += #parts
end

local services = {
	Players = { GetPlayers = function()
		return {}
	end },
	RunService = { Heartbeat = heartbeat },
	ReplicatedStorage = container("ReplicatedStorage", {
		container("Shared", { container("Config", { { Name = "Pets", module = Pets } }) }),
	}),
	Debris = { AddItem = function() end },
}
local fakeGame = {}
function fakeGame:GetService(name)
	return assert(services[name], "servicio falso no definido: " .. name)
end

local soundStub = { Name = "Sound", module = { play = function() end, playAt = function() end } }
local fakeScript = { Parent = container("Controllers", { soundStub }) }

local FakeRandom = {}
FakeRandom.__index = FakeRandom
function FakeRandom.new()
	return setmetatable({}, FakeRandom)
end
function FakeRandom:NextNumber(a, b)
	return a + (b - a) * rand()
end

local delayed = {}
local env = {
	game = fakeGame,
	workspace = fakeWorkspace,
	script = fakeScript,
	require = function(target)
		return assert(target.module, "require de algo que no es un módulo falso")
	end,
	Random = FakeRandom,
	CFrame = CFrame,
	Vector3 = Vector3,
	Vector2 = roblox.Vector2,
	Color3 = Color3,
	ColorSequence = roblox.ColorSequence,
	NumberSequence = roblox.NumberSequence,
	NumberSequenceKeypoint = roblox.NumberSequenceKeypoint,
	NumberRange = roblox.NumberRange,
	Enum = { BulkMoveMode = { FireCFrameChanged = "FireCFrameChanged" } },
	Instance = { new = newInstance },
	warn = function(...)
		print("  aviso:", ...)
	end,
	os = { clock = function()
		return clock
	end },
	task = {
		spawn = function(fn, ...)
			fn(...)
		end,
		delay = function(_, fn)
			table.insert(delayed, fn)
		end,
		wait = function() end,
	},
	typeof = typeof,
}
-- lo demás (math, table, string, type...) sale de los globales de Lune
setmetatable(env, { __index = _G })

local source = fs.readFile("src/client/Controllers/Corrals.luau")
local Corrals = luau.load(source, { debugName = "Corrals", environment = env })()

---------------------------------------------------------------------------
-- Correr la simulación
---------------------------------------------------------------------------
local passed, failed = 0, 0
local function check(cond, message)
	if cond then
		passed += 1
	else
		failed += 1
		print("✗ " .. message)
	end
end

Corrals.init()
check(Corrals.count() == #penList * PETS_PER_PEN, "se registraron " .. Corrals.count() .. " animales")
for _, fn in delayed do
	fn()
end

local function rootOf(model)
	return model.PrimaryPart.CFrame.Position
end

local start = {}
local traveled = {}
for _, pen in penList do
	for _, model in fakePens[pen].animals.children do
		start[model] = rootOf(model)
		traveled[model] = 0
	end
end

local dt = 1 / 60
local frames = math.floor(SECONDS / dt)
local outside = 0
local t0 = os.clock()
for f = 1, frames do
	clock += dt
	local before = {}
	for model in start do
		before[model] = rootOf(model)
	end
	heartbeat:Fire(dt)
	for model in start do
		local p = rootOf(model)
		local d = p - before[model]
		traveled[model] += Vector3.new(d.X, 0, d.Z).Magnitude
	end
	if f % 30 == 0 then
		for pen, info in fakePens do
			local walk = info.walk
			for _, model in info.animals.children do
				local loc = walk.CFrame:PointToObjectSpace(rootOf(model))
				local half = walk.Size / 2
				if math.abs(loc.X) > half.X + 0.05 or math.abs(loc.Z) > half.Z + 0.05 then
					outside += 1
				end
			end
		end
	end
end
local elapsed = os.clock() - t0

-- llegada de un animal nuevo (cae del cielo)
local pen1 = fakePens[penList[1]]
local newcomer = fakeModel.new(templates[1], "nuevo", 1, pen1.walk.CFrame)
newcomer.Parent = pen1.animals
table.insert(pen1.animals.children, newcomer)
pen1.animals.ChildAdded:Fire(newcomer)
clock += dt
heartbeat:Fire(dt)
local dropY = rootOf(newcomer).Y - pen1.walk.CFrame.Position.Y
check(dropY > 4, string.format("el animal nuevo arranca cayendo desde arriba (y=%.2f)", dropY))
for _ = 1, 90 do
	clock += dt
	heartbeat:Fire(dt)
end
local landedY = rootOf(newcomer).Y - pen1.walk.CFrame.Position.Y
check(landedY < 1.5, string.format("y aterriza en el pasto (y=%.2f)", landedY))
pen1.animals.ChildRemoved:Fire(newcomer)
check(Corrals.count() == #penList * PETS_PER_PEN, "al sacarlo deja de animarse")

-- resultados
check(outside == 0, outside .. " veces un animal quedó fuera del corral")
local still, minTravel, sumTravel, n = 0, math.huge, 0, 0
for model, d in traveled do
	n += 1
	sumTravel += d
	minTravel = math.min(minTravel, d)
	if d < 2 then
		still += 1
	end
end
check(still == 0, still .. " animales casi no se movieron en " .. SECONDS .. " s")
if process.env.DEBUG_CORRALS then
	local list = {}
	for model, d in traveled do
		table.insert(list, { model = model, d = d })
	end
	table.sort(list, function(a, b)
		return a.d < b.d
	end)
	for i = 1, 6 do
		local m = list[i].model
		print(string.format("  %s %s escala %.2f camino %.1f", m.Name, m.attrs.PetId, m.attrs.CurrentScale, list[i].d))
	end
end
print(string.format("  camino promedio %.1f studs en %d s (mínimo %.1f)", sumTravel / n, SECONDS, minTravel))

-- encimados al final (centros más cerca que un tercio del radio sumado)
local overlaps = 0
for _, info in fakePens do
	local list = info.animals.children
	for i = 1, #list do
		for j = i + 1, #list do
			local a, b = rootOf(list[i]), rootOf(list[j])
			if Vector3.new(a.X - b.X, 0, a.Z - b.Z).Magnitude < 0.6 then
				overlaps += 1
			end
		end
	end
end
check(overlaps <= 2, overlaps .. " pares de animales quedaron uno adentro del otro")

-- las patas se mueven respecto del cuerpo
local legMoves = 0
for _, info in fakePens do
	for _, model in info.animals.children do
		local root = model.PrimaryPart.CFrame
		for _, part in model.parts do
			local limb = part.attrs.Limb
			if limb == "FL" then
				part.lastRel = part.lastRel or root:ToObjectSpace(part.CFrame)
			end
		end
	end
end
for _ = 1, 20 do
	clock += dt
	heartbeat:Fire(dt)
end
for _, info in fakePens do
	for _, model in info.animals.children do
		local root = model.PrimaryPart.CFrame
		for _, part in model.parts do
			if part.lastRel then
				local rel = root:ToObjectSpace(part.CFrame)
				if (rel.Position - part.lastRel.Position).Magnitude > 0.01 then
					legMoves += 1
				end
			end
		end
	end
end
check(legMoves > 0, "ninguna pata delantera se movió respecto del cuerpo")

-- soldaduras: andando quedan puestas; si no siguen, se deshacen todas
local loose = 0
for _, info in fakePens do
	for _, model in info.animals.children do
		for _, part in model.parts do
			if part.Anchored == false then
				loose += 1
			end
		end
	end
end
if FOLLOW then
	check(weldCount > 0 and loose > 0, "no se soldaron los bloques (" .. weldCount .. " soldaduras)")
else
	check(weldCount == 0, weldCount .. " soldaduras quedaron puestas aunque no andaban")
	check(loose == 0, loose .. " bloques quedaron sin anclar")
end

local perFrame = elapsed / frames * 1000
print(string.format("  %d animales, %d piezas movidas por cuadro, %.2f ms por cuadro en Lune", Corrals.count(), moved // (frames + 111), perFrame))
print(string.format("\n%d chequeos OK, %d fallaron", passed, failed))
if failed > 0 then
	process.exit(1)
end
