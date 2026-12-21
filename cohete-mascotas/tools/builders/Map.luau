-- Mapa completo: lobby (Lobby.luau), corrales, plataformas de lanzamiento
-- y el cañón con las zonas en línea recta hacia -Z.
--
-- Convenciones que lee el código del juego (src/server):
--   Map.LaunchOrigin                     marcador: z = 0, mira hacia el cañón
--   Map.LaunchPads.PadN                  Model, atributo PadIndex
--       Base, RocketSpot, PlayerSpot, ZoneRim, ZoneField, SummonCore,
--       SignAnchor.ZoneSign; sin cohete: aparece al entrar a la zona
--   Map.Plots.PlotN                      Model (corral), atributo PlotIndex
--       Walkable (zona del paseo), Sign, IncomeBoard, CapacityBoard, Home
--   Map.Lobby.*                          ver tools/builders/Lobby.luau

local Kit = require("./Kit")
local Props = require("./Props")
local Lobby = require("./Lobby")
local Zones = require("../../src/shared/Config/Zones")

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

-- Cerca de bloques de juguete: postes blancos con botón y dos travesaños de
-- colores que van cambiando por tramo (como las cercas del video de referencia).
local FENCE_COLORS = {
	{ 150, 95, 235 },
	{ 255, 205, 45 },
	{ 70, 150, 255 },
	{ 245, 85, 100 },
	{ 80, 205, 120 },
}

local function brickFence(parent, from, to, colorIndex)
	local m = Kit.model(parent, "Fence")
	local delta = to - from
	local length = delta.Magnitude
	local look = CFrame.lookAt(from, to)
	local rot = look - look.Position
	local posts = math.max(2, math.floor(length / 4.5 + 0.5) + 1)
	local step = length / (posts - 1)
	local white = { 250, 250, 252 }
	for i = 0, posts - 1 do
		local cf = CFrame.new(from + delta.Unit * (step * i)) * rot
		Kit.block(m, V(1.3, 3.8, 1.3), cf * C(0, 1.9, 0), white, { material = "Plastic", name = "Post" })
		Kit.cyl(m, 0.35, 0.85, cf * C(0, 3.97, 0), white, { material = "Plastic", name = "Stud" })
		if i < posts - 1 then
			local color = FENCE_COLORS[(colorIndex + i) % #FENCE_COLORS + 1]
			local mid = cf * C(0, 0, -step / 2)
			for _, y in { 1.25, 2.75 } do
				local rail = Kit.block(m, V(0.75, 0.85, step - 1.3), mid * C(0, y, 0), color, {
					material = "Plastic",
					name = "Rail",
				})
				rail.TopSurface = Enum.SurfaceType.Studs
			end
		end
	end
	return m
end

-- Corral del jugador: los animales que coloca caminan sueltos adentro.
-- X local = a lo ancho, -Z local = hacia la avenida (ahí está el portón).
local PEN_SIZE = 36
local PEN_GATE = 9
local PEN_FLOOR_Y = 0.8 -- altura del pasto (donde apoyan las patas)

local function buildPens(map)
	local plots = Kit.folder(map, "Plots")
	local half = PEN_SIZE / 2
	local rng = Kit.rng(4242)
	for i = 1, PLOT_COUNT do
		local origin = plotOrigin(i)
		local m = Kit.model(plots, "Plot" .. i)
		m:SetAttribute("PlotIndex", i)

		-- base de tierra y pasto a cuadros con botones
		local floor = Kit.block(m, V(PEN_SIZE + 3, 0.5, PEN_SIZE + 3), origin * C(0, 0.25, 0), { 186, 140, 92 }, {
			name = "Floor",
			material = "Plastic",
		})
		floor.TopSurface = Enum.SurfaceType.Studs
		local tiles = 6
		local t = PEN_SIZE / tiles
		for a = 1, tiles do
			for b = 1, tiles do
				local light = (a + b) % 2 == 0
				local tile = Kit.block(
					m,
					V(t, 0.3, t),
					origin * C((a - (tiles + 1) / 2) * t, PEN_FLOOR_Y - 0.15, (b - (tiles + 1) / 2) * t),
					if light then { 140, 226, 96 } else { 116, 206, 80 },
					{ name = "Grass", material = "Plastic" }
				)
				tile.TopSurface = Enum.SurfaceType.Studs
			end
		end

		-- cerca: atrás y a los costados entera, adelante con el portón
		local y = PEN_FLOOR_Y
		local fh = half + 0.6
		local function at(x, z)
			return (origin * C(x, y, z)).Position
		end
		local fences = Kit.folder(m, "Fences")
		brickFence(fences, at(-fh, fh), at(fh, fh), i)
		brickFence(fences, at(-fh, -fh), at(-fh, fh), i + 1)
		brickFence(fences, at(fh, -fh), at(fh, fh), i + 2)
		brickFence(fences, at(-fh, -fh), at(-PEN_GATE / 2 - 0.9, -fh), i + 3)
		brickFence(fences, at(fh, -fh), at(PEN_GATE / 2 + 0.9, -fh), i + 4)

		-- portón con el nombre del dueño arriba
		local gate = Kit.model(m, "Gate")
		local wood = { 150, 100, 62 }
		for _, side in { -1, 1 } do
			local px = side * (PEN_GATE / 2 + 0.9)
			Kit.block(gate, V(1.9, 10, 1.9), origin * C(px, y + 5, -fh), wood, { material = "WoodPlanks", name = "Pillar" })
			Kit.cyl(gate, 0.45, 1.3, origin * C(px, y + 10.2, -fh), { 255, 205, 45 }, { material = "Plastic" })
		end
		Kit.block(gate, V(PEN_GATE + 4.4, 1.6, 2.2), origin * C(0, y + 9.4, -fh), { 235, 70, 85 }, {
			material = "Plastic",
			name = "Beam",
		})
		local signCf = origin * C(0, y + 12, -fh)
		local sign = Kit.sign(m, "Libre", 14, 3.4, signCf, {
			name = "Sign",
			bg = { 255, 246, 225 },
			fg = { 120, 70, 40 },
			both = true,
			material = "Plastic",
			pixels = 30,
			thickness = 0.8,
		})
		sign:SetAttribute("PlotIndex", i)
		-- alfombra amarilla en la entrada
		local mat = Kit.block(m, V(PEN_GATE, 0.2, 4), origin * C(0, y + 0.1, -half + 1.5), { 255, 214, 80 }, {
			name = "Doormat",
			material = "Plastic",
			collide = false,
		})
		mat.TopSurface = Enum.SurfaceType.Studs

		-- carteles a los costados del portón: plata por segundo y lugares
		local function standSign(name, text, x, bg, fg)
			local cf = origin * C(x, 0, -fh - 2.2)
			Kit.block(m, V(0.6, 3.4, 0.6), cf * C(0, 1.7, 0), wood, { material = "WoodPlanks", name = "Post" })
			local board = Kit.sign(m, text, 7, 2.6, cf * C(0, 4.1, 0), {
				name = name,
				bg = bg,
				fg = fg,
				both = true,
				pixels = 30,
				thickness = 0.5,
			})
			board.CanCollide = false
			return board
		end
		standSign("IncomeBoard", "$0/s", -(PEN_GATE / 2 + 5.5), { 40, 44, 60 }, { 140, 255, 140 })
		standSign("CapacityBoard", "🐾 0/6", PEN_GATE / 2 + 5.5, { 150, 100, 62 }, { 255, 255, 255 })
		Kit.marker(m, "Home", origin * C(0, 3, -half - 7) * CFrame.Angles(0, math.pi, 0))

		-- adornos al fondo: bebedero, fardos, árbol y flores
		local decor = Kit.folder(m, "Decor")
		local trough = Kit.model(decor, "Trough")
		Kit.block(trough, V(7, 1.6, 2.6), origin * C(-7, y + 0.8, half - 2.6), { 140, 95, 60 }, { material = "WoodPlanks" })
		Kit.block(trough, V(6.2, 0.3, 1.8), origin * C(-7, y + 1.5, half - 2.6), { 90, 185, 255 }, {
			material = "Glass",
			transparency = 0.15,
			collide = false,
		})
		Props.hay(decor, origin * C(6, y, half - 2.8))
		Props.hay(decor, origin * C(9.6, y, half - 2.8) * CFrame.Angles(0, 0.25, 0))
		Props.hay(decor, origin * C(7.8, y + 3.2, half - 2.8) * CFrame.Angles(0, -0.1, 0))
		Props.tree(decor, origin * C(-half + 2.8, y, half - 2.8), rng, { 90, 200, 90 })
		Props.tree(decor, origin * C(half - 2.8, y, half - 2.8), rng, { 110, 210, 80 })
		for _ = 1, 6 do
			local fx = rng.range(-half + 1.5, half - 1.5)
			local side = if rng.next() < 0.5 then -1 else 1
			Props.flower(decor, origin * C(side * (half - 1.2), y, rng.range(-half + 3, half - 6)) * C(0, 0, 0), rng, {
				{ 255, 110, 140 },
				{ 255, 255, 255 },
				{ 160, 120, 255 },
			})
			Props.flower(decor, origin * C(fx, y, half - 0.9), rng, { { 255, 170, 60 }, { 255, 110, 140 } })
		end

		-- zona donde caminan los animales (el cliente la usa para el paseo)
		local walk = Kit.marker(m, "Walkable", origin * C(0, y, -2.5), V(PEN_SIZE - 6, 0.2, PEN_SIZE - 12))
		walk:SetAttribute("FloorY", y)
		m.PrimaryPart = floor
	end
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

-- Paredes del cañón: colinas de cubos a cuadros con los colores de cada zona.
-- Devuelve los topes de las columnas para poner carteles y adornos arriba.
local CANYON_ROWS = 5
local function buildCanyonWalls(canyon)
	local walls = Kit.folder(canyon, "Walls")
	local tops = {}
	local function add(list)
		for _, t in list do
			table.insert(tops, t)
		end
	end
	local function palette(zone)
		return { tops = { zone.wallTop, Kit.shade(zone.wallTop, -0.08) }, sides = zone.wallSide, lift = 1 }
	end
	for _, zone in Zones.list do
		local from = zone.from
		local to = if zone.order == #Zones.list then CANYON_END else zone.to
		local opts = palette(zone)
		add(Lobby.hills(walls, V(-CANYON_HALF, 0, -from), V(0, 0, -1), V(-1, 0, 0), to - from, CANYON_ROWS, zone.order * 1.9, opts))
		add(Lobby.hills(walls, V(CANYON_HALF, 0, -to), V(0, 0, 1), V(1, 0, 0), to - from, CANYON_ROWS, zone.order * 2.7 + 1, opts))
	end
	-- pared del fondo
	local last = Zones.list[#Zones.list]
	local width = CANYON_HALF + CANYON_ROWS * 8
	add(Lobby.hills(walls, V(-width, 0, -CANYON_END), V(1, 0, 0), V(0, 0, -1), width * 2, CANYON_ROWS, 9.1, palette(last)))
	return tops
end

-- Túnel en la pared del cañón: agujero oscuro con marco celeste en arco.
local function burrow(parent, cf, frameColor)
	local m = Kit.model(parent, "Burrow")
	local dark = { 22, 20, 30 }
	Kit.block(m, V(8, 5, 0.8), cf * C(0, 2.5, -0.1), frameColor, { name = "Frame", collide = false })
	Kit.cylZ(m, 0.8, 8, cf * C(0, 5, -0.1), frameColor, { name = "Frame", collide = false })
	Kit.block(m, V(5.6, 5, 0.9), cf * C(0, 2.5, -0.25), dark, { name = "Hole", collide = false })
	Kit.cylZ(m, 0.9, 5.6, cf * C(0, 5, -0.25), dark, { name = "Hole", collide = false })
	Kit.block(m, V(9, 0.8, 1.4), cf * C(0, 0.4, -0.3), Kit.shade(frameColor, -0.15), { name = "Sill", collide = false })
	return m
end

local function buildCanyonDecor(canyon, rng, tops)
	local decor = Kit.folder(canyon, "Decor")
	local signs = Kit.folder(canyon, "ZoneSigns")
	for _, zone in Zones.list do
		local from, to = zone.from, zone.to
		-- madrigueras en las paredes
		for d = from + 20, to - 10, 38 do
			for _, sign in { -1, 1 } do
				burrow(decor, facing(V(sign * (CANYON_HALF - 0.2), 0, -d - rng.range(-6, 6)), V(-sign, 0, 0)), { 140, 205, 255 })
			end
		end
		-- cartel grande de la zona arriba de las colinas, mirando hacia el lobby
		for _, sign in { -1, 1 } do
			local cx = sign * (CANYON_HALF + 14)
			local top = Lobby.topAt(tops, cx - 13, cx + 13, -from - 8, -from)
			local s = Kit.sign(signs, string.upper(zone.name), 26, 7, facing(V(cx, top + 4.6, -from - 4), V(0, 0, 1)), {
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
			local y = if onTop then Lobby.topAt(tops, x, x, -d, -d) else 0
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

	Lobby.build(map, rng)
	buildPads(map)
	buildPens(map)

	local canyon = Kit.folder(map, "Canyon")
	buildCanyonFloor(canyon)
	local tops = buildCanyonWalls(canyon)
	buildCanyonDecor(canyon, rng, tops)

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
	penSize = PEN_SIZE,
	canyonHalf = CANYON_HALF,
	canyonEnd = CANYON_END,
}

return Map
