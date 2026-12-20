-- Mapa completo: lobby (parcelas, carteles de mejoras, plataformas de
-- lanzamiento) y el cañón con las zonas en línea recta hacia -Z.
--
-- Convenciones que lee el código del juego (src/server):
--   Map.LaunchOrigin                     marcador: z = 0, mira hacia el cañón
--   Map.LaunchPads.PadN                  Model, atributo PadIndex
--       Base, RocketSpot, PlayerSpot, ZoneRim, ZoneField, SummonCore,
--       SignAnchor.ZoneSign; sin cohete: aparece al entrar a la zona
--   Map.Plots.PlotN                      Model, atributo PlotIndex
--       Pedestals.SlotK (atributo Slot), Sign, IncomeBoard, Home
--   Map.Lobby.UpgradeBoards.<id>         atributo UpgradeId, ProximityPrompt
--   Map.Lobby.Spawn                      SpawnLocation

local Kit = require("./Kit")
local Props = require("./Props")
local Zones = require("../../src/shared/Config/Zones")
local Upgrades = require("../../src/shared/Config/Upgrades")

local Vector3, CFrame, Instance, Enum = Kit.Vector3, Kit.CFrame, Kit.Instance, Kit.Enum
local V = Vector3.new
local C = CFrame.new

local Map = {}

-- Medidas principales (studs)
local TILE = 10
local LOBBY_HALF_X = 115
local LOBBY_DEPTH = 200
local CANYON_HALF = 45
local CANYON_END = Zones.maxRange + 40
local PAD_COUNT = 8
local PAD_SPACING = 12
local PLOT_COUNT = 8
local PLOT_COLS, PLOT_ROWS = 5, 4
local SLOT_SPACING = 6.5

local function facing(pos, dir)
	return CFrame.lookAt(pos, pos + dir)
end

local function studTile(parent, cx, cz, sx, sz, color)
	local p = Kit.block(parent, V(sx, 2, sz), C(cx, -1, cz), color, {
		name = "Tile",
		material = "Plastic",
		shadow = false,
	})
	p.TopSurface = Enum.SurfaceType.Studs
	return p
end

---------------------------------------------------------------------------
-- Colinas de cubos (bordes del lobby y paredes del cañón)
---------------------------------------------------------------------------
-- Escalones de una pared que corre a lo largo de "along" (vector unitario)
-- y crece hacia "out". start = punto en el borde interno.
local function voxelWall(parent, start, along, out, length, steps, topColor, sideColors, rng, segment)
	segment = segment or 10
	local segments = math.max(1, math.floor(length / segment + 0.5))
	local seg = length / segments
	local rot = CFrame.lookAt(V(0, 0, 0), along) -- -Z local = along
	for s = 0, segments - 1 do
		local alongOffset = along * (seg * (s + 0.5))
		local inner = 0
		for k, step in steps do
			local h = step.height + (rng and rng.int(-1, 1) * 2 or 0)
			local w = step.width
			local center = start + alongOffset + out * (inner + w / 2) + V(0, h / 2, 0)
			local cf = CFrame.new(center) * rot
			local side = sideColors[((s + k) % 2) + 1]
			Kit.block(parent, V(w, h - 2, seg), cf * C(0, -1, 0), side, { name = "Wall", material = "Plastic" })
			local top = Kit.block(parent, V(w, 2, seg), cf * C(0, h / 2 - 1, 0), Kit.shade(topColor, ((s + k) % 2) * -0.06), {
				name = "WallTop",
				material = "Plastic",
			})
			top.TopSurface = Enum.SurfaceType.Studs
			inner += w
		end
	end
end

---------------------------------------------------------------------------
-- Lobby
---------------------------------------------------------------------------
local function buildLobbyGround(map)
	local ground = Kit.folder(map, "Ground")
	local greens = { { 104, 214, 66 }, { 92, 198, 56 } }
	local yellows = { { 255, 206, 64 }, { 255, 178, 48 } }
	local ix = 0
	for x = -LOBBY_HALF_X + TILE / 2, LOBBY_HALF_X - TILE / 2, TILE do
		local iz = 0
		for z = TILE / 2, LOBBY_DEPTH - TILE / 2, TILE do
			local checker = ((ix + iz) % 2) + 1
			local color = greens[checker]
			if z < 14 and math.abs(x) < 55 then
				color = yellows[checker]
			end
			studTile(ground, x, z, TILE, TILE, color)
			iz += 1
		end
		ix += 1
	end
	-- borde blanco de la línea de lanzamiento
	Kit.block(ground, V(110, 0.4, 1.2), C(0, 0.2, 14.6), { 255, 255, 255 }, { name = "Line", material = "Neon", collide = false })
end

local function buildHills(map, rng)
	local hills = Kit.folder(map, "Hills")
	local steps = { { width = 10, height = 12 }, { width = 12, height = 22 }, { width = 16, height = 34 } }
	local top = { 104, 214, 66 }
	local sides = { { 150, 102, 62 }, { 134, 90, 54 } }
	-- fondo (detrás del spawn)
	voxelWall(hills, V(LOBBY_HALF_X, 0, LOBBY_DEPTH), V(-1, 0, 0), V(0, 0, 1), LOBBY_HALF_X * 2, steps, top, sides, rng)
	-- costados del lobby
	voxelWall(hills, V(-LOBBY_HALF_X, 0, LOBBY_DEPTH), V(0, 0, -1), V(-1, 0, 0), LOBBY_DEPTH + 20, steps, top, sides, rng)
	voxelWall(hills, V(LOBBY_HALF_X, 0, -20), V(0, 0, 1), V(1, 0, 0), LOBBY_DEPTH + 20, steps, top, sides, rng)
	-- frente: entre el cañón y los costados
	for _, sign in { -1, 1 } do
		local width = LOBBY_HALF_X - CANYON_HALF
		local floor = Kit.block(hills, V(width + 40, 2, 20), C(sign * (CANYON_HALF + (width + 40) / 2), -1, -10), top, {
			name = "Tile",
			material = "Plastic",
		})
		floor.TopSurface = Enum.SurfaceType.Studs
		voxelWall(
			hills,
			V(sign * CANYON_HALF, 0, -20),
			V(sign, 0, 0),
			V(0, 0, -1),
			width + 40,
			{ { width = 14, height = 14 }, { width = 14, height = 26 }, { width = 20, height = 40 } },
			top,
			sides,
			rng
		)
	end
	-- arbolitos arriba de las colinas
	for i = 1, 26 do
		local side = rng.int(1, 3)
		local pos
		if side == 1 then
			pos = V(rng.range(-LOBBY_HALF_X + 10, LOBBY_HALF_X - 10), 34, LOBBY_DEPTH + rng.range(24, 36))
		elseif side == 2 then
			pos = V(-LOBBY_HALF_X - rng.range(24, 36), 34, rng.range(0, LOBBY_DEPTH))
		else
			pos = V(LOBBY_HALF_X + rng.range(24, 36), 34, rng.range(0, LOBBY_DEPTH))
		end
		if i % 3 == 0 then
			Props.pine(hills, C(pos), rng, { 60, 150, 70 }, false)
		else
			Props.tree(hills, C(pos), rng, { 90, 200, 70 })
		end
	end
end

local function buildPads(map)
	local pads = Kit.folder(map, "LaunchPads")
	local startX = -PAD_SPACING * (PAD_COUNT - 1) / 2
	local UDim2 = Kit.roblox.UDim2
	for i = 1, PAD_COUNT do
		local x = startX + (i - 1) * PAD_SPACING
		local origin = C(x, 0, 7) -- mira hacia -Z (el cañón)
		local m = Kit.model(pads, "Pad" .. i)
		m:SetAttribute("PadIndex", i)
		-- La plataforma empieza vacía: el cohete aparece (lo crea cada
		-- cliente con una animación) cuando un jugador entra a la zona.
		local base = Kit.cyl(m, 0.8, 10, origin * C(0, 0.4, 0), { 70, 76, 92 }, { name = "Base", material = "DiamondPlate" })
		-- borde luminoso de la zona (el cliente lo hace latir y cambia de color)
		Kit.cyl(m, 0.5, 10.5, origin * C(0, 0.3, 0), { 80, 210, 255 }, {
			name = "ZoneRim",
			material = "Neon",
			collide = false,
			shadow = false,
		})
		-- círculo donde aparece el cohete
		Kit.cyl(m, 0.9, 6, origin * C(0, 0.45, -1.5), { 255, 196, 40 }, { name = "Ring", material = "Plastic" })
		Kit.cyl(m, 1.0, 5, origin * C(0, 0.5, -1.5), { 50, 56, 72 }, { name = "RingInner", material = "DiamondPlate" })
		Kit.cyl(m, 1.02, 1.2, origin * C(0, 0.5, -1.5), { 255, 230, 120 }, {
			name = "SummonCore",
			material = "Neon",
			collide = false,
			shadow = false,
		})
		-- campo de energía: marca la "mini zona" mientras está libre
		Kit.cyl(m, 7, 10.3, origin * C(0, 4.3, 0), { 120, 220, 255 }, {
			name = "ZoneField",
			material = "ForceField",
			transparency = 0.2,
			collide = false,
			shadow = false,
		}).CanTouch = false
		-- huellas donde se para el jugador
		for _, sx in { -0.55, 0.55 } do
			Kit.block(m, V(0.7, 0.06, 1.2), origin * C(sx, 0.83, 4.4), { 255, 255, 255 }, {
				name = "Footprint",
				transparency = 0.35,
				collide = false,
				shadow = false,
			})
		end

		Kit.marker(m, "RocketSpot", origin * C(0, 0.9, -1.5))
		Kit.marker(m, "PlayerSpot", origin * C(0, 3, 4.6)) -- sobre el borde trasero de la base

		-- cartel flotante: el cliente lo esconde cuando la zona está ocupada
		local anchor = Kit.marker(m, "SignAnchor", origin * C(0, 9.2, 0))
		local billboard = Instance.new("BillboardGui")
		billboard.Name = "ZoneSign"
		billboard.Size = UDim2.fromScale(7, 2.2)
		billboard.LightInfluence = 0
		billboard.MaxDistance = 90
		billboard.Parent = anchor
		local title = Instance.new("TextLabel")
		title.Name = "Title"
		title.BackgroundTransparency = 1
		title.Size = UDim2.fromScale(1, 0.62)
		title.Text = "🚀 ENTRÁ ACÁ"
		title.TextScaled = true
		title.FontFace = Kit.font()
		title.TextColor3 = Kit.color({ 255, 255, 255 })
		title.TextStrokeTransparency = 0
		title.TextStrokeColor3 = Kit.color({ 20, 70, 140 })
		title.Parent = billboard
		local sub = Instance.new("TextLabel")
		sub.Name = "Sub"
		sub.BackgroundTransparency = 1
		sub.Position = UDim2.fromScale(0, 0.62)
		sub.Size = UDim2.fromScale(1, 0.38)
		sub.Text = "para lanzar un cohete"
		sub.TextScaled = true
		sub.FontFace = Kit.font()
		sub.TextColor3 = Kit.color({ 255, 230, 120 })
		sub.TextStrokeTransparency = 0.2
		sub.Parent = billboard

		m.PrimaryPart = base
	end
end

local function plotOrigin(index)
	local side = if index <= PLOT_COUNT / 2 then -1 else 1
	local row = (index - 1) % (PLOT_COUNT / 2)
	local z = 42 + row * 42
	local x = side * 72
	-- el frente de la parcela mira hacia la avenida central
	return facing(V(x, 0, z), V(-side, 0, 0)), side
end

local function buildPlots(map)
	local plots = Kit.folder(map, "Plots")
	local width = (PLOT_COLS - 1) * SLOT_SPACING + 8
	local depth = (PLOT_ROWS - 1) * SLOT_SPACING + 8
	for i = 1, PLOT_COUNT do
		local origin = plotOrigin(i)
		local m = Kit.model(plots, "Plot" .. i)
		m:SetAttribute("PlotIndex", i)
		-- plataforma (X local = columnas, Z local = filas; -Z local = hacia la avenida)
		local floor = Kit.block(m, V(width, 0.6, depth), origin * C(0, 0.3, 0), { 245, 240, 228 }, {
			name = "Floor",
			material = "Plastic",
		})
		floor.TopSurface = Enum.SurfaceType.Studs
		local border = Kit.block(m, V(width + 1.6, 0.4, depth + 1.6), origin * C(0, 0.2, 0), { 180, 180, 190 }, {
			name = "Border",
			material = "Plastic",
		})
		border.CanCollide = false
		local pedestals = Kit.folder(m, "Pedestals")
		local slot = 0
		for row = 1, PLOT_ROWS do
			for col = 1, PLOT_COLS do
				slot += 1
				local lx = (col - (PLOT_COLS + 1) / 2) * SLOT_SPACING
				local lz = (row - (PLOT_ROWS + 1) / 2) * SLOT_SPACING
				local p = Kit.cyl(pedestals, 0.8, 4.4, origin * C(lx, 1, lz), { 225, 225, 235 }, {
					name = "Slot" .. slot,
					material = "Plastic",
				})
				p:SetAttribute("Slot", slot)
			end
		end
		-- cartel del dueño, del lado de la avenida
		local signCf = origin * C(0, 7, -depth / 2 - 2)
		for _, sx in { -1, 1 } do
			Kit.block(m, V(0.6, 7, 0.6), origin * C(sx * 6.5, 3.5, -depth / 2 - 2), { 120, 85, 55 }, {
				name = "Post",
				material = "Wood",
			})
		end
		local sign = Kit.sign(m, "Libre", 14, 4, signCf, {
			name = "Sign",
			bg = { 120, 85, 55 },
			both = true,
			material = "Wood",
			pixels = 30,
		})
		sign:SetAttribute("PlotIndex", i)
		local board = Kit.sign(m, "$0/s", 10, 2.2, signCf * C(0, -3.6, 0), {
			name = "IncomeBoard",
			bg = { 40, 44, 60 },
			fg = { 140, 255, 140 },
			both = true,
			pixels = 30,
		})
		board.CanCollide = false
		Kit.marker(m, "Home", origin * C(0, 3, -depth / 2 - 6) * CFrame.Angles(0, math.pi, 0))
		-- cerquita alrededor
		local corners = {
			origin * C(-width / 2 - 1, 0, depth / 2 + 1),
			origin * C(width / 2 + 1, 0, depth / 2 + 1),
		}
		Props.fence(m, corners[1].Position, corners[2].Position, { 235, 235, 240 })
		Props.fence(m, (origin * C(-width / 2 - 1, 0, -depth / 2 + 3)).Position, corners[1].Position, { 235, 235, 240 })
		Props.fence(m, (origin * C(width / 2 + 1, 0, -depth / 2 + 3)).Position, corners[2].Position, { 235, 235, 240 })
		m.PrimaryPart = floor
	end
end

local function buildUpgradeBoards(lobby)
	local boards = Kit.folder(lobby, "UpgradeBoards")
	local spots = {
		{ id = "rope", pos = V(-24, 0, 34), dir = V(1, 0, 0) },
		{ id = "luck", pos = V(-24, 0, 58), dir = V(1, 0, 0) },
		{ id = "growth", pos = V(24, 0, 34), dir = V(-1, 0, 0) },
		{ id = "slots", pos = V(24, 0, 58), dir = V(-1, 0, 0) },
	}
	for _, spot in spots do
		local upgrade = Upgrades.byId[spot.id]
		local cf = facing(spot.pos, spot.dir)
		local m = Kit.model(boards, spot.id)
		m:SetAttribute("UpgradeId", spot.id)
		for _, sx in { -1, 1 } do
			Kit.block(m, V(0.8, 6, 0.8), cf * C(sx * 5, 3, 0.4), { 120, 85, 55 }, { name = "Post", material = "Wood" })
		end
		local board = Kit.sign(m, upgrade.icon .. " " .. string.upper(upgrade.name), 12, 6.5, cf * C(0, 7.5, 0), {
			name = "Board",
			bg = { 150, 105, 60 },
			material = "Wood",
			pixels = 30,
		})
		board:SetAttribute("UpgradeId", spot.id)
		local prompt = Instance.new("ProximityPrompt")
		prompt.Name = "UpgradePrompt"
		prompt.ActionText = "Mejorar"
		prompt.ObjectText = upgrade.name
		prompt.HoldDuration = 0
		prompt.MaxActivationDistance = 12
		prompt.RequiresLineOfSight = false
		prompt.Parent = board
		m.PrimaryPart = board
	end
end

local function buildLobbyDecor(lobby, rng)
	-- estatua central: un cohete gigante sobre una fuente
	local statue = Kit.model(lobby, "RocketStatue")
	local center = C(0, 0, 110)
	Kit.cyl(statue, 1.6, 30, center * C(0, 0.8, 0), { 225, 225, 235 }, { name = "Fountain", material = "Plastic" })
	Kit.cyl(statue, 1.2, 26, center * C(0, 1.3, 0), { 80, 180, 255 }, { name = "Water", material = "Glass", transparency = 0.3, collide = false })
	Kit.cyl(statue, 4, 8, center * C(0, 2, 0), { 255, 196, 40 }, { name = "Plinth", material = "Plastic" })
	local rocket = Props.rocket(statue, "BigRocket", { body = { 250, 250, 255 }, accent = { 255, 80, 80 } }, 3.2)
	Kit.transform(rocket, center * C(0, 4, 0))
	statue.PrimaryPart = statue:FindFirstChild("Plinth")
	local sign = Kit.sign(lobby, "🚀 COHETES & MASCOTAS 🐾", 34, 7, facing(V(0, 30, 196), V(0, 0, -1)), {
		name = "TitleSign",
		bg = { 255, 196, 40 },
		fg = { 255, 255, 255 },
		pixels = 24,
	})
	sign.CanCollide = false
	-- faroles a lo largo de la avenida
	for z = 24, 186, 27 do
		Props.lamp(lobby, C(-17, 0, z), { 255, 236, 170 })
		Props.lamp(lobby, C(17, 0, z), { 255, 236, 170 })
	end
	-- flores
	for _ = 1, 50 do
		local x = rng.range(-110, 110)
		local z = rng.range(16, 196)
		local inPlotArea = math.abs(x) > 50 and math.abs(x) < 95
		if math.abs(x) > 20 and not inPlotArea then
			Props.flower(lobby, C(x, 0, z), rng, { { 255, 110, 140 }, { 255, 255, 255 }, { 160, 120, 255 }, { 255, 170, 60 } })
		end
	end
	-- spawn
	local spawn = Instance.new("SpawnLocation")
	spawn.Name = "Spawn"
	spawn.Anchored = true
	spawn.Size = V(14, 1, 14)
	spawn.CFrame = C(0, 0.5, 170)
	spawn.Color = Kit.color({ 255, 255, 255 })
	spawn.Material = Enum.Material.Plastic
	spawn.TopSurface = Enum.SurfaceType.Studs
	spawn.Duration = 0
	spawn.Neutral = true
	spawn.Parent = lobby
	local decal = Instance.new("Decal")
	decal.Face = Enum.NormalId.Top
	decal.Transparency = 1
	decal.Parent = spawn
end

---------------------------------------------------------------------------
-- Cañón
---------------------------------------------------------------------------
local function buildCanyonFloor(canyon)
	local floor = Kit.folder(canyon, "Floor")
	local iz = 0
	for z = -TILE / 2, -CANYON_END + TILE / 2, -TILE do
		local zone = Zones.zoneAt(-z)
		local ix = 0
		for x = -CANYON_HALF + TILE / 2, CANYON_HALF - TILE / 2, TILE do
			local color = zone.floor[((ix + iz) % 2) + 1]
			studTile(floor, x, z, TILE, TILE, color)
			ix += 1
		end
		iz += 1
	end
	-- franjas de colores al empezar cada zona
	for _, zone in Zones.list do
		if zone.from > 0 then
			Kit.block(floor, V(CANYON_HALF * 2, 0.3, 2), C(0, 0.15, -zone.from), zone.accent, {
				name = "ZoneLine",
				material = "Neon",
				collide = false,
			})
		end
	end
end

local function buildCanyonWalls(canyon, rng)
	local walls = Kit.folder(canyon, "Walls")
	local steps = { { width = 10, height = 14 }, { width = 13, height = 26 }, { width = 17, height = 40 } }
	for _, zone in Zones.list do
		local from = zone.from
		local to = if zone.order == #Zones.list then CANYON_END else zone.to
		for _, sign in { -1, 1 } do
			voxelWall(walls, V(sign * CANYON_HALF, 0, -from), V(0, 0, -1), V(sign, 0, 0), to - from, steps, zone.wallTop, zone.wallSide, rng)
		end
	end
	-- pared del fondo
	voxelWall(
		walls,
		V(-CANYON_HALF - 40, 0, -CANYON_END),
		V(1, 0, 0),
		V(0, 0, -1),
		CANYON_HALF * 2 + 80,
		steps,
		Zones.list[#Zones.list].wallTop,
		Zones.list[#Zones.list].wallSide,
		rng
	)
end

local function burrow(parent, cf, frameColor)
	local m = Kit.model(parent, "Burrow")
	Kit.block(m, V(5, 6, 0.6), cf * C(0, 3, 0), { 20, 18, 26 }, { name = "Hole", collide = false })
	Kit.block(m, V(1, 7, 1), cf * C(-3, 3.5, -0.2), frameColor, { collide = false })
	Kit.block(m, V(1, 7, 1), cf * C(3, 3.5, -0.2), frameColor, { collide = false })
	Kit.block(m, V(7, 1, 1), cf * C(0, 7, -0.2), frameColor, { collide = false })
	Kit.block(m, V(5, 1, 1), cf * C(0, 7.8, -0.2), frameColor, { collide = false })
	return m
end

local function buildCanyonDecor(canyon, rng)
	local decor = Kit.folder(canyon, "Decor")
	local signs = Kit.folder(canyon, "ZoneSigns")
	for _, zone in Zones.list do
		local from, to = zone.from, zone.to
		-- madrigueras en las paredes
		for d = from + 20, to - 10, 38 do
			for _, sign in { -1, 1 } do
				burrow(decor, facing(V(sign * (CANYON_HALF - 0.2), 0, -d - rng.range(-6, 6)), V(-sign, 0, 0)), Kit.shade(zone.wallSide[1], 0.35))
			end
		end
		-- cartel grande de la zona arriba de las paredes, mirando hacia el lobby
		for _, sign in { -1, 1 } do
			local s = Kit.sign(signs, string.upper(zone.name), 26, 7, facing(V(sign * (CANYON_HALF + 14), 34, -from - 4), V(0, 0, 1)), {
				name = "ZoneSign",
				bg = zone.accent,
				fg = { 255, 255, 255 },
				pixels = 20,
			})
			s.CanCollide = false
		end
		-- distancia en metros cada 60 studs
		for d = from + 60, to, 60 do
			for _, sign in { -1, 1 } do
				local s = Kit.sign(signs, tostring(d) .. "m", 7, 3, facing(V(sign * (CANYON_HALF - 0.6), 11, -d), V(-sign, 0, 0)), {
					name = "Distance",
					bg = { 255, 255, 255 },
					fg = { 60, 60, 80 },
					stroke = false,
					pixels = 30,
				})
				s.CanCollide = false
			end
		end
		-- decoración propia de cada zona: en los bordes del piso y arriba de las paredes
		local count = 26
		for i = 1, count do
			local d = rng.range(from + 6, to - 6)
			local sign = if i % 2 == 0 then 1 else -1
			local onTop = rng.next() < 0.5
			local x = if onTop then sign * rng.range(CANYON_HALF + 25, CANYON_HALF + 38) else sign * rng.range(CANYON_HALF - 9, CANYON_HALF - 3)
			local y = if onTop then 40 else 0
			local cf = C(x, y, -d)
			if zone.id == "pradera" then
				local r = rng.next()
				if r < 0.45 then
					Props.tree(decor, cf, rng, { 96, 210, 70 })
				elseif r < 0.7 then
					Props.hay(decor, cf)
				else
					for _ = 1, 3 do
						Props.flower(decor, cf * C(rng.range(-2, 2), 0, rng.range(-2, 2)), rng, { { 255, 110, 140 }, { 255, 255, 255 }, { 255, 210, 70 } })
					end
				end
			elseif zone.id == "bosque" then
				local r = rng.next()
				if r < 0.6 then
					Props.tree(decor, cf, rng, { 46, 130, 56 }, { 100, 70, 48 })
				elseif r < 0.85 then
					Props.mushroom(decor, cf, rng)
				else
					Props.rock(decor, cf, rng, { 120, 120, 125 })
				end
			elseif zone.id == "nieve" then
				local r = rng.next()
				if r < 0.55 then
					Props.pine(decor, cf, rng, { 50, 120, 90 }, true)
				elseif r < 0.75 then
					Props.snowman(decor, cf)
				else
					Props.crystal(decor, cf, rng, { 150, 220, 255 })
				end
			else
				local r = rng.next()
				if r < 0.6 then
					Props.crystal(decor, cf, rng, rng.pick({ { 255, 120, 230 }, { 120, 230, 255 }, { 190, 120, 255 } }))
				else
					Props.rock(decor, cf, rng, { 90, 80, 120 }, "Slate")
				end
			end
		end
		if zone.id == "luna" then
			for _ = 1, 5 do
				Props.crater(decor, C(rng.range(-30, 30), 0, -rng.range(from + 15, to - 15)), rng, { 96, 70, 160 })
			end
			-- planetas flotando en el cielo
			local planets = {
				{ V(-120, 150, -620), 50, { 255, 140, 90 }, true },
				{ V(110, 120, -700), 32, { 120, 200, 255 }, false },
				{ V(20, 190, -820), 70, { 200, 120, 255 }, true },
			}
			for _, p in planets do
				local planet = Kit.ball(decor, p[2], C(p[1]), p[3], { name = "Planet", collide = false, shadow = false })
				planet.Material = Enum.Material.SmoothPlastic
				if p[4] then
					Kit.cyl(decor, 0.6, p[2] * 1.8, C(p[1]) * CFrame.Angles(math.rad(20), 0, math.rad(12)), Kit.shade(p[3], 0.4), {
						name = "Ring",
						collide = false,
						shadow = false,
						transparency = 0.2,
					})
				end
			end
		end
	end
	-- cartel del final
	local endSign = Kit.sign(signs, "🎯 ALCANCE MÁXIMO", 40, 9, facing(V(0, 30, -CANYON_END + 2), V(0, 0, 1)), {
		name = "MaxSign",
		bg = { 235, 60, 70 },
		pixels = 16,
	})
	endSign.CanCollide = false
end

function Map.build(parent)
	local rng = Kit.rng(2026)
	local map = Kit.model(parent, "Map")
	local origin = Kit.marker(map, "LaunchOrigin", C(0, 0.5, 0))
	origin:SetAttribute("MaxRange", Zones.maxRange)

	local lobby = Kit.folder(map, "Lobby")
	buildLobbyGround(lobby)
	buildHills(lobby, rng)
	buildUpgradeBoards(lobby)
	buildLobbyDecor(lobby, rng)
	buildPads(map)
	buildPlots(map)

	local canyon = Kit.folder(map, "Canyon")
	buildCanyonFloor(canyon)
	buildCanyonWalls(canyon, rng)
	buildCanyonDecor(canyon, rng)

	-- paredes invisibles para no caerse del mapa
	local bounds = Kit.folder(map, "Bounds")
	local function wall(size, cf)
		Kit.block(bounds, size, cf, { 255, 255, 255 }, { name = "Invisible", transparency = 1, shadow = false })
	end
	wall(V(4, 120, LOBBY_DEPTH + CANYON_END + 80), C(-LOBBY_HALF_X - 60, 60, (LOBBY_DEPTH - CANYON_END) / 2))
	wall(V(4, 120, LOBBY_DEPTH + CANYON_END + 80), C(LOBBY_HALF_X + 60, 60, (LOBBY_DEPTH - CANYON_END) / 2))
	wall(V(LOBBY_HALF_X * 2 + 120, 120, 4), C(0, 60, LOBBY_DEPTH + 60))
	wall(V(LOBBY_HALF_X * 2 + 120, 120, 4), C(0, 60, -CANYON_END - 60))

	map.PrimaryPart = origin
	return map
end

Map.constants = {
	padCount = PAD_COUNT,
	plotCount = PLOT_COUNT,
	slotsPerPlot = PLOT_COLS * PLOT_ROWS,
	canyonHalf = CANYON_HALF,
	canyonEnd = CANYON_END,
}

return Map
