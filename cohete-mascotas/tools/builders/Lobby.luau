-- Lobby: plaza de baldosas verdes rodeada de colinas de cubos a cuadros, una
-- calle de ladrillos amarillos que va del spawn a las plataformas de
-- lanzamiento, rotonda con la fuente del cohete, portal de la tienda, puestos
-- de mejoras y de venta, estatuas gigantes de mascotas y adornos de fiesta.
-- Diseño propio inspirado en el estilo de las plazas de los juegos de mascotas.
--
-- Convenciones que lee el código del juego:
--   Lobby.UpgradeBoards.<id>   Model con atributo UpgradeId: Board (cara Front) y
--                              un ProximityPrompt en el mostrador
--   Lobby.Shop                 portal: PortalSurface (al tocarlo abre las mejoras),
--                              Swirl (gira en el cliente), ShopPrompt
--   Lobby.SellStand            puesto de venta: SellPrompt abre el panel de animales
--   Lobby.Statues.*.Statue     marcador con atributos PetId, Scale y Variant: el
--                              servidor pone ahí el modelo de la mascota
--   Lobby.RocketStatue         fuente con el cohete gigante (BlenderModels lo cambia)
--   Lobby.Spawn                SpawnLocation

local Kit = require("./Kit")
local Props = require("./Props")
local Upgrades = require("../../src/shared/Config/Upgrades")
local Pets = require("../../src/shared/Config/Pets")

local Vector3, CFrame, Instance, Enum = Kit.Vector3, Kit.CFrame, Kit.Instance, Kit.Enum
local V = Vector3.new
local C = CFrame.new
local rad = math.rad

local Lobby = {}

-- Medidas (studs). El lobby va de z = 0 (borde del cañón) a z = DEPTH.
local HALF_X = 115
local DEPTH = 200
local GRID = 8 -- baldosas del piso y cubos de las colinas
local HILL_ROWS = 6
local ROAD_HALF = 8
local APRON_Z = 16 -- explanada de lanzamiento: z de 0 a 16
local APRON_HALF = 50
local ROUND_Z = 104 -- rotonda con la fuente
local ROUND_IN = 17
local ROUND_OUT = 26
local SPAWN_Z = 172
local SPAWN_R = 12

-- Alturas de las capas del piso
local GRASS_TOP = 0
local JOINT_TOP = 0.1
local GROUT_TOP = 0.14
local BRICK_TOP = 0.35
local RING_TOP = 0.38 -- un poco más alto que la calle para que no parpadeen al cruzarse

local GRASS = { 102, 224, 60 }
local JOINT = { 76, 190, 44 }
local BRICKS = { { 255, 208, 60 }, { 255, 190, 46 }, { 252, 216, 90 } }
local GROUT = { 214, 140, 36 }
local EDGE = { 255, 255, 255 }
local GREENS = { { 98, 214, 60 }, { 80, 194, 48 } }
local DIRT = { { 162, 108, 64 }, { 138, 90, 52 } }
local WOOD = { 214, 160, 104 }

local NOCOL = { collide = false, shadow = false }

local function facing(pos, dir)
	return CFrame.lookAt(pos, pos + dir)
end

local function flat(dir)
	return V(dir.X, 0, dir.Z).Unit
end

---------------------------------------------------------------------------
-- Piso: pasto con juntas y calle de ladrillos
---------------------------------------------------------------------------
local function brick(parent, cf, sx, sz, top, rng)
	local h = 0.3
	return Kit.block(parent, V(sx, h, sz), cf * C(0, top - h / 2, 0), rng.pick(BRICKS), {
		name = "Brick",
		material = "Plastic",
		shadow = false,
	})
end

local function inRing(x, z)
	local dx, dz = x, z - ROUND_Z
	return dx * dx + dz * dz < (ROUND_OUT - 0.5) ^ 2
end

local function inSpawn(x, z)
	local dx, dz = x, z - SPAWN_Z
	return dx * dx + dz * dz < (SPAWN_R - 0.5) ^ 2
end

-- Ladrillos de 4 x 2 en hileras corridas dentro de un rectángulo.
local function brickField(parent, x0, x1, z0, z1, rng, skip)
	local row = 0
	local z = z0
	while z < z1 - 0.05 do
		local depth = math.min(2, z1 - z)
		local x = x0 - (row % 2) * 2
		while x < x1 - 0.05 do
			local a, b = math.max(x, x0), math.min(x + 4, x1)
			local cx, cz = (a + b) / 2, z + depth / 2
			if b - a > 0.6 and not (skip and skip(cx, cz)) then
				brick(parent, C(cx, 0, cz), b - a - 0.3, depth - 0.3, BRICK_TOP, rng)
			end
			x += 4
		end
		z += 2
		row += 1
	end
end

-- Hileras de ladrillos en círculo (rotonda y plaza del spawn).
local function brickRing(parent, cx, cz, r0, r1, top, rng)
	local row = 0
	local r = r0
	while r < r1 - 0.05 do
		local width = math.min(3, r1 - r)
		local mid = r + width / 2
		local count = math.max(6, math.floor(2 * math.pi * mid / 4))
		local len = 2 * math.pi * mid / count
		for k = 0, count - 1 do
			local a = (k + (row % 2) * 0.5) * 2 * math.pi / count
			local cf = C(cx + math.sin(a) * mid, 0, cz + math.cos(a) * mid) * CFrame.Angles(0, a, 0)
			brick(parent, cf, len - 0.3, width - 0.3, top, rng)
		end
		r += width
		row += 1
	end
end

-- Borde blanco luminoso en círculo, con huecos donde entra la calle.
local function edgeRing(parent, cx, cz, r, openings)
	local count = math.floor(2 * math.pi * r / 2.2)
	local len = 2 * math.pi * r / count
	for k = 0, count - 1 do
		local a = (k + 0.5) * 2 * math.pi / count
		local x, z = cx + math.sin(a) * r, cz + math.cos(a) * r
		local open = false
		for _, o in openings do
			if math.abs(x) < ROAD_HALF + 0.6 and (z - cz) * o > 0 then
				open = true
			end
		end
		if not open then
			Kit.block(parent, V(len + 0.05, 0.3, 0.7), C(x, 0.25, z) * CFrame.Angles(0, a, 0), EDGE, {
				name = "Edge",
				material = "Neon",
				collide = false,
				shadow = false,
			})
		end
	end
end

local function edgeLine(parent, from, to)
	local mid = (from + to) / 2
	local length = (to - from).Magnitude
	return Kit.block(parent, V(0.7, 0.3, length), CFrame.lookAt(mid, to) * C(0, 0.25 - mid.Y, 0), EDGE, {
		name = "Edge",
		material = "Neon",
		collide = false,
		shadow = false,
	})
end

local function buildGround(lobby, rng)
	local ground = Kit.folder(lobby, "Ground")
	-- pasto: una losa grande y la grilla de juntas encima (muchas menos piezas
	-- que una baldosa por cuadro)
	Kit.block(ground, V(HALF_X * 2, 2, DEPTH), C(0, GRASS_TOP - 1, DEPTH / 2), GRASS, {
		name = "Grass",
		material = "Plastic",
		shadow = false,
	})
	local h = JOINT_TOP - GRASS_TOP
	for x = -HALF_X + (HALF_X % GRID), HALF_X, GRID do
		if math.abs(x) < HALF_X - 0.5 then
			Kit.block(ground, V(0.5, h, DEPTH), C(x, GRASS_TOP + h / 2, DEPTH / 2), JOINT, { name = "Joint", collide = false, shadow = false })
		end
	end
	for z = GRID, DEPTH - GRID, GRID do
		Kit.block(ground, V(HALF_X * 2, h, 0.5), C(0, GRASS_TOP + h / 2, z), JOINT, { name = "Joint", collide = false, shadow = false })
	end

	-- calle: explanada de lanzamiento, avenida, rotonda y plaza del spawn
	local road = Kit.folder(lobby, "Road")
	local g = GROUT_TOP - GRASS_TOP
	local roadEnd = SPAWN_Z - SPAWN_R + 1
	Kit.block(road, V(APRON_HALF * 2, g, APRON_Z), C(0, g / 2, APRON_Z / 2), GROUT, { name = "Grout", shadow = false })
	Kit.block(road, V(ROAD_HALF * 2, g, roadEnd - APRON_Z), C(0, g / 2, (APRON_Z + roadEnd) / 2), GROUT, { name = "Grout", shadow = false })
	Kit.cyl(road, g + 0.02, ROUND_OUT * 2, C(0, (g + 0.02) / 2, ROUND_Z), GROUT, { name = "Grout", shadow = false })
	Kit.cyl(road, g + 0.02, SPAWN_R * 2, C(0, (g + 0.02) / 2, SPAWN_Z), GROUT, { name = "Grout", shadow = false })

	brickField(road, -APRON_HALF, APRON_HALF, 0, APRON_Z, rng)
	brickField(road, -ROAD_HALF, ROAD_HALF, APRON_Z, roadEnd, rng, function(x, z)
		return inRing(x, z) or inSpawn(x, z)
	end)
	brickRing(road, 0, ROUND_Z, ROUND_IN, ROUND_OUT, RING_TOP, rng)
	brickRing(road, 0, SPAWN_Z, 3, SPAWN_R, RING_TOP, rng)
	Kit.cyl(road, 0.5, 6, C(0, RING_TOP - 0.2, SPAWN_Z), { 255, 214, 70 }, { name = "Medal", material = "Neon", shadow = false })

	-- bordes blancos que brillan, como una pista
	local e = ROAD_HALF + 0.35
	local ringEdge = ROUND_OUT + 0.35
	local spawnEdge = SPAWN_R + 0.35
	local ringFront = ROUND_Z - math.sqrt(ringEdge ^ 2 - e ^ 2)
	local ringBack = ROUND_Z + math.sqrt(ringEdge ^ 2 - e ^ 2)
	local spawnFront = SPAWN_Z - math.sqrt(spawnEdge ^ 2 - e ^ 2)
	for _, s in { -1, 1 } do
		edgeLine(road, V(s * e, 0, APRON_Z + 0.35), V(s * e, 0, ringFront))
		edgeLine(road, V(s * e, 0, ringBack), V(s * e, 0, spawnFront))
		edgeLine(road, V(s * e, 0, APRON_Z + 0.35), V(s * (APRON_HALF + 0.35), 0, APRON_Z + 0.35))
		edgeLine(road, V(s * (APRON_HALF + 0.35), 0, 0), V(s * (APRON_HALF + 0.35), 0, APRON_Z + 0.35))
	end
	edgeRing(road, 0, ROUND_Z, ringEdge, { -1, 1 })
	edgeRing(road, 0, SPAWN_Z, spawnEdge, { -1 })
end

---------------------------------------------------------------------------
-- Colinas de cubos a cuadros
---------------------------------------------------------------------------
-- Alto (en cubos) de la columna i (a lo largo) y j (hacia afuera).
local function hillHeight(i, j, seed, lift)
	local wave = math.sin(i * 0.6 + seed) + math.sin(i * 0.27 + seed * 1.7) * 1.3
	return math.clamp(math.floor(2 + j * 0.85 + wave + 0.5), 1, 9) + lift
end

-- Franja de colinas: columnas de GRID que suben hacia "out" y ondulan a lo
-- largo de "along" (ejes del mundo). "inner" es la esquina donde empieza la
-- franja, sobre el borde que da al lobby. Lo que queda tapado por las columnas
-- vecinas se arma con un solo bloque; lo que se ve, con cubos a cuadros.
-- opts: openEnds (las puntas se ven), lift (cubos extra en toda la franja),
-- tops y sides (pares de colores del pasto y de la tierra).
-- Devuelve los topes de las columnas (para poner árboles y carteles arriba).
local function hills(parent, inner, along, out, length, rows, seed, opts)
	opts = opts or {}
	local openEnds = opts.openEnds
	local greens = opts.tops or GREENS
	local dirt = opts.sides or DIRT
	local n = math.max(1, math.floor(length / GRID + 0.5))
	local w = length / n
	local H = {}
	for i = 0, n - 1 do
		H[i] = {}
		for j = 0, rows - 1 do
			H[i][j] = hillHeight(i, j, seed, opts.lift or 0)
		end
	end
	local function size(a, o, h)
		return V(math.abs(along.X) * a + math.abs(out.X) * o, h, math.abs(along.Z) * a + math.abs(out.Z) * o)
	end
	local tops = {}
	for i = 0, n - 1 do
		for j = 0, rows - 1 do
			local h = H[i][j]
			local base = inner + along * (w * (i + 0.5)) + out * (GRID * (j + 0.5))
			local hidden = 0
			if j > 0 then
				local left = if H[i - 1] then H[i - 1][j] elseif openEnds then 0 else h
				local right = if H[i + 1] then H[i + 1][j] elseif openEnds then 0 else h
				hidden = math.min(H[i][j - 1], left, right, h - 1)
			end
			if hidden > 0 then
				Kit.block(parent, size(w, GRID, hidden * GRID), C(base + V(0, hidden * GRID / 2, 0)), dirt[2], {
					name = "Dirt",
					material = "Plastic",
				})
			end
			for k = hidden, h - 1 do
				local color = dirt[(i + j + k) % 2 + 1]
				local tall = if k == h - 1 then GRID - 2 else GRID
				Kit.block(parent, size(w, GRID, tall), C(base + V(0, k * GRID + tall / 2, 0)), color, {
					name = "Dirt",
					material = "Plastic",
				})
			end
			Kit.block(parent, size(w, GRID, 2), C(base + V(0, h * GRID - 1, 0)), greens[(i + j) % 2 + 1], {
				name = "HillTop",
				material = "Plastic",
			})
			table.insert(tops, { pos = base + V(0, h * GRID, 0), row = j })
		end
	end
	return tops
end
Lobby.hills = hills

-- Altura del tope más alto de las columnas dentro de un rectángulo (x0..x1, z0..z1).
function Lobby.topAt(tops, x0, x1, z0, z1)
	local best = 0
	for _, t in tops do
		local p = t.pos
		if p.X > x0 - GRID / 2 and p.X < x1 + GRID / 2 and p.Z > z0 - GRID / 2 and p.Z < z1 + GRID / 2 then
			best = math.max(best, p.Y)
		end
	end
	return best
end

---------------------------------------------------------------------------
-- Adornos de fiesta
---------------------------------------------------------------------------
local ORNAMENTS = { { 255, 70, 80 }, { 255, 210, 60 }, { 80, 170, 255 }, { 255, 255, 255 }, { 190, 110, 255 } }

local function star(parent, cf, size)
	local gold = { 255, 214, 60 }
	local opts = { material = "Neon", collide = false, shadow = false, name = "Star" }
	for _, yaw in { 0, math.pi / 2 } do
		local base = cf * CFrame.Angles(0, yaw, 0)
		Kit.triangle(parent, size, size * 0.86, 0.35, base * C(0, -size * 0.29, 0), gold, opts)
		Kit.triangle(parent, size, size * 0.86, 0.35, base * C(0, size * 0.29, 0) * CFrame.Angles(0, 0, math.pi), gold, opts)
	end
end

-- Pino decorado: pisos verdes, esferas de colores que brillan y estrella.
local function xmasTree(parent, cf, rng, scale, perTier)
	scale = scale or 1
	perTier = perTier or 6
	local m = Kit.model(parent, "XmasTree")
	local trunk = Kit.cyl(m, 3 * scale, 1.6 * scale, cf * C(0, 1.5 * scale, 0), { 110, 72, 46 }, { name = "Trunk", material = "Wood" })
	local y = 2.4 * scale
	local tiers = 4
	for i = 0, tiers - 1 do
		local d = 10 * scale * (1 - i * 0.21)
		local th = 3.4 * scale
		Kit.cyl(m, th, d, cf * C(0, y + th / 2, 0), if i % 2 == 0 then { 44, 156, 74 } else { 36, 140, 64 }, {
			name = "Leaves",
			material = "Plastic",
		})
		Kit.cyl(m, 0.7 * scale, d + 0.3 * scale, cf * C(0, y + 0.35 * scale, 0), { 30, 120, 56 }, { name = "Leaves", material = "Plastic" })
		local count = math.max(2, perTier - i)
		for k = 1, count do
			local a = (k / count) * 2 * math.pi + i * 0.7 + rng.range(-0.2, 0.2)
			local r = d / 2 - 0.15 * scale
			Kit.ball(m, 0.85 * scale, cf * C(math.cos(a) * r, y + 0.55 * scale, math.sin(a) * r), ORNAMENTS[(k + i) % #ORNAMENTS + 1], {
				name = "Ornament",
				material = "Neon",
				collide = false,
				shadow = false,
			})
		end
		y += th * 0.8
	end
	star(m, cf * C(0, y + 1.6 * scale, 0), 2.8 * scale)
	m.PrimaryPart = trunk
	return m
end

local function gift(parent, cf, size, color, ribbon)
	local m = Kit.model(parent, "Gift")
	local box = Kit.block(m, size, cf * C(0, size.Y / 2, 0), color, { name = "Box", material = "Plastic" })
	Kit.block(m, V(size.X + 0.1, size.Y + 0.1, size.Z * 0.2), cf * C(0, size.Y / 2, 0), ribbon, { material = "Plastic" })
	Kit.block(m, V(size.X * 0.2, size.Y + 0.1, size.Z + 0.1), cf * C(0, size.Y / 2, 0), ribbon, { material = "Plastic" })
	local b = math.min(size.X, size.Z) * 0.32
	Kit.ball(m, b, cf * C(-b * 0.45, size.Y + b * 0.3, 0), ribbon, NOCOL)
	Kit.ball(m, b, cf * C(b * 0.45, size.Y + b * 0.3, 0), ribbon, NOCOL)
	m.PrimaryPart = box
	return m
end

local GIFT_COLORS = {
	{ { 235, 60, 80 }, { 255, 220, 90 } },
	{ { 70, 150, 255 }, { 255, 255, 255 } },
	{ { 160, 90, 255 }, { 120, 255, 180 } },
	{ { 60, 200, 110 }, { 255, 80, 90 } },
	{ { 255, 190, 40 }, { 230, 60, 70 } },
}

local function giftPile(parent, cf, rng, count)
	for k = 1, count do
		local a = rng.range(0, 2 * math.pi)
		local r = rng.range(1.5, 6)
		local s = rng.range(1.6, 3.2)
		local colors = GIFT_COLORS[(k - 1) % #GIFT_COLORS + 1]
		gift(parent, cf * C(math.cos(a) * r, 0, math.sin(a) * r) * CFrame.Angles(0, rng.range(0, 6.28), 0), V(s, s * rng.range(0.7, 1.1), s), colors[1], colors[2])
	end
end

---------------------------------------------------------------------------
-- Cerca de madera alrededor de la plaza
---------------------------------------------------------------------------
local function woodFence(parent, from, to)
	local m = Kit.model(parent, "Fence")
	local delta = to - from
	local length = delta.Magnitude
	local rot = CFrame.lookAt(from, to)
	rot = rot - rot.Position
	local posts = math.max(2, math.floor(length / 6 + 0.5) + 1)
	local step = length / (posts - 1)
	for i = 0, posts - 1 do
		local cf = CFrame.new(from + delta.Unit * (step * i)) * rot
		Kit.block(m, V(1, 4.2, 1), cf * C(0, 2.1, 0), WOOD, { name = "Post", material = "Wood" })
		Kit.block(m, V(1.3, 0.5, 1.3), cf * C(0, 4.45, 0), Kit.shade(WOOD, -0.15), { name = "Cap", material = "Wood" })
	end
	local mid = CFrame.new(from + delta / 2) * rot
	for _, y in { 1.4, 3.1 } do
		Kit.block(m, V(0.5, 0.7, length), mid * C(0, y, 0), Kit.shade(WOOD, 0.12), { name = "Rail", material = "Wood" })
	end
	return m
end

---------------------------------------------------------------------------
-- Portal de la tienda
---------------------------------------------------------------------------
local function shopPortal(lobby, cf)
	local m = Kit.model(lobby, "Shop")
	local blue, blueDark, blueLight = { 64, 118, 228 }, { 42, 84, 186 }, { 120, 180, 255 }
	local gold, goldDark = { 255, 206, 44 }, { 236, 168, 26 }

	-- base escalonada con escalones al frente (-Z local)
	local base = Kit.block(m, V(26, 2, 14), cf * C(0, 1, 0), blueDark, { name = "Base", material = "Plastic" })
	Kit.block(m, V(22, 2, 10), cf * C(0, 3, 0), blue, { name = "Base", material = "Plastic" })
	Kit.block(m, V(12, 1, 2), cf * C(0, 0.5, -8), blue, { name = "Step", material = "Plastic" })
	Kit.block(m, V(12, 1, 2), cf * C(0, 2.5, -6), blueLight, { name = "Step", material = "Plastic" })
	for _, s in { -1, 1 } do
		Kit.block(m, V(3.2, 10, 3.2), cf * C(s * 12.4, 5, 0), blue, { name = "Pillar", material = "Plastic" })
		Kit.block(m, V(3.8, 1, 3.8), cf * C(s * 12.4, 10.5, 0), gold, { name = "PillarCap", material = "Plastic" })
		Kit.ball(m, 2.2, cf * C(s * 12.4, 11.8, 0), blueLight, { name = "Orb", material = "Neon" })
	end

	-- aro dorado de bloques con remaches
	local R, center = 10, cf * C(0, 15, 0)
	local segments = 28
	for k = 0, segments - 1 do
		local a = k * 2 * math.pi / segments
		local seg = center * CFrame.Angles(0, 0, a) * C(R, 0, 0)
		Kit.block(m, V(3, 2 * math.pi * R / segments + 0.15, 3), seg, if k % 2 == 0 then gold else goldDark, {
			name = "Ring",
			material = "Plastic",
		})
		if k % 2 == 0 then
			for _, z in { -1.55, 1.55 } do
				Kit.cylZ(m, 0.2, 0.8, seg * C(0, 0, z), { 255, 240, 170 }, { name = "Rivet", material = "Plastic", collide = false })
			end
		end
	end

	-- superficie del portal: al tocarla se abre la tienda
	local surface = Kit.cylZ(m, 0.4, (R - 1.4) * 2, center, { 170, 205, 255 }, {
		name = "PortalSurface",
		material = "Glass",
		transparency = 0.25,
		collide = false,
		shadow = false,
	})
	surface.CanTouch = true
	-- remolino: tres brazos de cada lado que el cliente hace girar
	local swirl = Kit.model(m, "Swirl")
	local hub = Kit.cylZ(swirl, 1.2, 2.2, center, { 255, 255, 255 }, { name = "Hub", material = "Neon", collide = false, shadow = false })
	for _, side in { -1, 1 } do
		for arm = 0, 2 do
			for t = 1, 9 do
				local r = 1 + t * 0.85
				local a = arm * 2 * math.pi / 3 + t * 0.42 * side
				local s = 0.55 + t * 0.12
				Kit.block(swirl, V(s, s * 1.6, 0.2), center * CFrame.Angles(0, 0, a) * C(r, 0, side * 0.35), if t % 2 == 0 then { 255, 255, 255 } else { 200, 225, 255 }, {
					name = "Arm",
					material = "Neon",
					collide = false,
					shadow = false,
				})
			end
		end
	end
	swirl.PrimaryPart = hub

	local sign = Kit.sign(m, "🛒 TIENDA", 18, 5, cf * C(0, 29.2, 0), {
		name = "ShopSign",
		bg = blue,
		fg = { 255, 220, 70 },
		both = true,
		pixels = 24,
		thickness = 1,
	})
	sign.CanCollide = false
	local light = Instance.new("PointLight")
	light.Color = Kit.color(blueLight)
	light.Range = 22
	light.Brightness = 1.6
	light.Parent = surface

	local spot = Kit.marker(m, "PromptSpot", cf * C(0, 4, -5))
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "ShopPrompt"
	prompt.ActionText = "Abrir tienda"
	prompt.ObjectText = "Mejoras"
	prompt.HoldDuration = 0
	prompt.MaxActivationDistance = 14
	prompt.RequiresLineOfSight = false
	prompt.Parent = spot
	m.PrimaryPart = base
	return m
end

---------------------------------------------------------------------------
-- Puestos (mostrador, toldo a rayas y cartel arriba)
---------------------------------------------------------------------------
local function stall(m, cf, stripes, iconName)
	local wood, light = { 196, 134, 82 }, { 236, 184, 124 }
	Kit.block(m, V(12, 3.2, 2.6), cf * C(0, 1.6, -2.2), wood, { name = "CounterBody", material = "WoodPlanks" })
	local counter = Kit.block(m, V(12.6, 0.5, 3.2), cf * C(0, 3.45, -2.2), light, { name = "Counter", material = "Wood" })
	Kit.block(m, V(12, 7, 0.6), cf * C(0, 3.5, 2.6), Kit.shade(wood, -0.12), { name = "BackWall", material = "WoodPlanks" })
	for _, s in { -1, 1 } do
		Kit.block(m, V(0.8, 8.6, 0.8), cf * C(s * 6.5, 4.3, -3.4), light, { name = "Post", material = "Wood" })
		Kit.block(m, V(0.8, 17.4, 0.8), cf * C(s * 6.5, 8.7, 2.6), light, { name = "Post", material = "Wood" })
	end
	-- toldo inclinado hacia adelante, con festón
	local n = 7
	local width = 14 / n
	for k = 0, n - 1 do
		local x = -7 + width * (k + 0.5)
		local color = stripes[k % 2 + 1]
		Kit.block(m, V(width, 0.4, 7.8), cf * C(x, 9.4, -0.4) * CFrame.Angles(rad(-10), 0, 0), color, {
			name = "Awning",
			material = "Plastic",
		})
		Kit.ellipsoid(m, V(width, 1.3, 0.5), cf * C(x, 8.55, -4.25), color, { name = "Scallop", collide = false })
	end
	if iconName then
		Props.icon(m, iconName, cf * C(0, 5.5, -2.2) * CFrame.Angles(0, 0.4, 0), 1.2)
	end
	return counter
end

local function addPrompt(parent, name, action, object)
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = name
	prompt.ActionText = action
	prompt.ObjectText = object
	prompt.HoldDuration = 0
	prompt.MaxActivationDistance = 12
	prompt.RequiresLineOfSight = false
	prompt.Parent = parent
	return prompt
end

local UPGRADE_STALLS = {
	{ id = "rope", pos = V(-29, 0, 56), dir = V(1, 0, 0), stripes = { { 235, 70, 80 }, { 255, 255, 255 } }, icon = "Rope" },
	{ id = "luck", pos = V(-29, 0, 73), dir = V(1, 0, 0), stripes = { { 70, 190, 100 }, { 255, 255, 255 } }, icon = "Clover" },
	{ id = "growth", pos = V(29, 0, 56), dir = V(-1, 0, 0), stripes = { { 255, 180, 40 }, { 255, 255, 255 } }, icon = "Arrow" },
	{ id = "slots", pos = V(29, 0, 73), dir = V(-1, 0, 0), stripes = { { 80, 150, 255 }, { 255, 255, 255 } }, icon = "House" },
}

local function buildStalls(lobby)
	local boards = Kit.folder(lobby, "UpgradeBoards")
	for _, spot in UPGRADE_STALLS do
		local upgrade = Upgrades.byId[spot.id]
		local cf = facing(spot.pos, spot.dir)
		local m = Kit.model(boards, spot.id)
		m:SetAttribute("UpgradeId", spot.id)
		local counter = stall(m, cf, spot.stripes, spot.icon)
		local board = Kit.sign(m, upgrade.icon .. " " .. string.upper(upgrade.name), 12, 6.5, cf * C(0, 13.6, 2.2), {
			name = "Board",
			bg = { 150, 105, 60 },
			material = "Wood",
			pixels = 30,
		})
		board:SetAttribute("UpgradeId", spot.id)
		local prompt = addPrompt(counter, "UpgradePrompt", "Mejorar", upgrade.name)
		prompt.KeyboardKeyCode = Enum.KeyCode.E
		m.PrimaryPart = board
	end

	-- puesto de venta: abre el panel de animales
	local cf = facing(V(31, 0, 34), flat(V(-0.5, 0, 1)))
	local sell = Kit.model(lobby, "SellStand")
	local counter = stall(sell, cf, { { 235, 60, 70 }, { 255, 214, 60 } }, "Coin")
	local sign = Kit.sign(sell, "💰 VENDER", 12, 5, cf * C(0, 13, 2.2), {
		name = "SellSign",
		bg = { 220, 50, 60 },
		fg = { 255, 236, 120 },
		pixels = 30,
	})
	sign.CanCollide = false
	-- pilas de monedas sobre el mostrador
	for k, x in { -4.2, -3, 3.2, 4.4 } do
		for level = 0, 1 + k % 2 do
			Kit.cyl(sell, 0.35, 1.3, cf * C(x, 3.9 + level * 0.37, -2.4), { 255, 204, 50 }, { name = "Coins", material = "Plastic", collide = false })
		end
	end
	addPrompt(counter, "SellPrompt", "Ver y vender", "Animales")
	sell.PrimaryPart = counter
end

---------------------------------------------------------------------------
-- Fuente con el cohete gigante (rotonda)
---------------------------------------------------------------------------
local function buildFountain(lobby)
	local statue = Kit.model(lobby, "RocketStatue")
	local center = C(0, 0, ROUND_Z)
	Kit.cyl(statue, 1.6, ROUND_IN * 2 - 0.6, center * C(0, 0.8, 0), { 236, 236, 244 }, { name = "Fountain", material = "Plastic" })
	Kit.cyl(statue, 0.6, ROUND_IN * 2 - 0.2, center * C(0, 1.7, 0), { 255, 255, 255 }, { name = "Rim", material = "Plastic" })
	Kit.cyl(statue, 1.2, ROUND_IN * 2 - 3, center * C(0, 1.5, 0), { 80, 180, 255 }, {
		name = "Water",
		material = "Glass",
		transparency = 0.3,
		collide = false,
	})
	Kit.cyl(statue, 4, 9, center * C(0, 2, 0), { 255, 196, 40 }, { name = "Plinth", material = "Plastic" })
	Kit.cyl(statue, 0.8, 10, center * C(0, 4.2, 0), { 255, 226, 120 }, { name = "PlinthCap", material = "Plastic" })
	-- chorritos de agua alrededor
	for k = 0, 7 do
		local a = k * math.pi / 4
		local r = ROUND_IN - 4.5
		Kit.cyl(statue, 3, 0.6, center * C(math.cos(a) * r, 3, math.sin(a) * r), { 170, 225, 255 }, {
			name = "Jet",
			material = "Glass",
			transparency = 0.35,
			collide = false,
			shadow = false,
		})
		Kit.ball(statue, 1.1, center * C(math.cos(a) * r, 4.6, math.sin(a) * r), { 200, 240, 255 }, {
			name = "Splash",
			material = "Glass",
			transparency = 0.3,
			collide = false,
			shadow = false,
		})
	end
	local rocket = Props.rocket(statue, "BigRocket", { body = { 250, 250, 255 }, accent = { 255, 80, 80 } }, 3.2)
	Kit.transform(rocket, center * C(0, 4.6, 0))
	statue.PrimaryPart = statue:FindFirstChild("Plinth")
end

---------------------------------------------------------------------------
-- Estatuas gigantes de mascotas (el servidor pone el modelo en el marcador)
---------------------------------------------------------------------------
local function petStatue(parent, cf, petId, scale, variant)
	local def = Pets.byId[petId]
	local m = Kit.model(parent, "Statue_" .. petId)
	local stone, gold = { 246, 242, 232 }, { 255, 204, 44 }
	local base = Kit.block(m, V(15, 2, 15), cf * C(0, 1, 0), stone, { name = "Plinth", material = "Plastic" })
	Kit.block(m, V(13, 2.4, 13), cf * C(0, 3.2, 0), gold, { name = "Plinth", material = "Plastic" })
	Kit.block(m, V(14, 0.6, 14), cf * C(0, 4.7, 0), stone, { name = "Plinth", material = "Plastic" })
	local marker = Kit.marker(m, "Statue", cf * C(0, 5, 0))
	marker:SetAttribute("PetId", petId)
	marker:SetAttribute("Scale", scale)
	marker:SetAttribute("Variant", variant or "normal")
	local plate = Kit.sign(m, string.upper(def and def.name or petId), 10, 1.8, cf * C(0, 3.2, -6.6), {
		name = "Plate",
		bg = { 70, 52, 40 },
		fg = { 255, 222, 120 },
		pixels = 30,
		thickness = 0.2,
	})
	plate.CanCollide = false
	m.PrimaryPart = base
	return m
end

---------------------------------------------------------------------------
-- Escultura de hielo
---------------------------------------------------------------------------
local function iceSculpture(parent, cf, rng)
	local m = Kit.model(parent, "IceSculpture")
	local ice = { 196, 232, 255 }
	local base = Kit.block(m, V(10, 2.4, 10), cf * C(0, 1.2, 0), ice, { name = "Pedestal", material = "Ice" })
	Kit.block(m, V(8, 1, 8), cf * C(0, 2.9, 0), Kit.shade(ice, 0.3), { name = "Pedestal", material = "Ice" })
	local rocket = Props.rocket(m, "IceRocket", {
		body = { 214, 242, 255 },
		accent = { 150, 214, 255 },
		window = { 235, 252, 255 },
	}, 1.8)
	for _, d in rocket:GetDescendants() do
		if d:IsA("BasePart") and d.Transparency < 1 then
			d.Material = Enum.Material.Ice
			d.Transparency = 0.15
		end
	end
	Kit.transform(rocket, cf * C(0, 3.4, 0))
	for k = 0, 3 do
		local a = k * math.pi / 2 + math.pi / 4
		Props.crystal(m, cf * C(math.cos(a) * 3.6, 3.4, math.sin(a) * 3.6), rng, { 170, 225, 255 })
	end
	m.PrimaryPart = base
	return m
end

---------------------------------------------------------------------------
-- Armado
---------------------------------------------------------------------------
function Lobby.build(map, rng)
	local lobby = Kit.folder(map, "Lobby")
	buildGround(lobby, rng)

	-- colinas alrededor de la plaza y a los costados de la entrada del cañón
	local hillsFolder = Kit.folder(lobby, "Hills")
	local depth = GRID * HILL_ROWS
	local tops = {}
	local function add(list)
		for _, t in list do
			table.insert(tops, t)
		end
	end
	add(hills(hillsFolder, V(-HALF_X - depth, 0, DEPTH), V(1, 0, 0), V(0, 0, 1), HALF_X * 2 + depth * 2, HILL_ROWS, 1.3))
	add(hills(hillsFolder, V(-HALF_X, 0, DEPTH), V(0, 0, -1), V(-1, 0, 0), DEPTH + depth, HILL_ROWS, 2.9))
	add(hills(hillsFolder, V(HALF_X, 0, -depth), V(0, 0, 1), V(1, 0, 0), DEPTH + depth, HILL_ROWS, 4.4))
	add(hills(hillsFolder, V(-HALF_X, 0, 0), V(1, 0, 0), V(0, 0, -1), HALF_X - 85, HILL_ROWS, 5.1, { openEnds = true }))
	add(hills(hillsFolder, V(85, 0, 0), V(1, 0, 0), V(0, 0, -1), HALF_X - 85, HILL_ROWS, 6.2, { openEnds = true }))
	-- pinos decorados arriba de las colinas
	local trees = Kit.folder(lobby, "HillTrees")
	for _, t in tops do
		if t.row >= 1 and rng.next() < 0.085 then
			local cf = C(t.pos) * CFrame.Angles(0, rng.range(0, 6.28), 0)
			if rng.next() < 0.6 then
				xmasTree(trees, cf, rng, rng.range(0.75, 1.05), 3)
			else
				Props.tree(trees, cf, rng, { 96, 210, 70 })
			end
		end
	end

	-- cerca de madera alrededor de la plaza
	local fences = Kit.folder(lobby, "Fences")
	local fx, fz = HALF_X - 2, DEPTH - 2
	for z = 2, fz - 1, 24 do
		local z1 = math.min(z + 24, fz)
		woodFence(fences, V(-fx, 0, z), V(-fx, 0, z1))
		woodFence(fences, V(fx, 0, z), V(fx, 0, z1))
	end
	for x = -fx, fx - 1, 24 do
		woodFence(fences, V(x, 0, fz), V(math.min(x + 24, fx), 0, fz))
	end
	for _, s in { -1, 1 } do
		woodFence(fences, V(s * (APRON_HALF + 3), 0, 2), V(s * 82, 0, 2))
		woodFence(fences, V(s * 82, 0, 2), V(s * fx, 0, 2))
	end

	buildFountain(lobby)
	shopPortal(lobby, facing(V(-31, 0, 34), flat(V(0.5, 0, 1))))
	buildStalls(lobby)

	local statues = Kit.folder(lobby, "Statues")
	petStatue(statues, facing(V(-30, 0, 142), flat(V(1, 0, 0.55))), "dragon", 4, "normal")
	petStatue(statues, facing(V(30, 0, 142), flat(V(-1, 0, 0.55))), "unicornio", 4.4, "dorado")

	-- árbol de fiesta con regalos y escultura de hielo junto al spawn
	local decor = Kit.folder(lobby, "Decor")
	xmasTree(decor, C(-32, 0, 174), rng, 2.1, 9)
	for k = 0, 7 do
		local a = k * math.pi / 4 + 0.3
		local colors = GIFT_COLORS[k % #GIFT_COLORS + 1]
		local s = 2 + (k % 3) * 0.6
		gift(decor, C(-32 + math.cos(a) * 12, 0, 174 + math.sin(a) * 12) * CFrame.Angles(0, a, 0), V(s, s, s), colors[1], colors[2])
	end
	iceSculpture(decor, facing(V(32, 0, 174), V(-1, 0, 0)), rng)
	giftPile(decor, C(-60, 0, 12), rng, 5)
	giftPile(decor, C(42, 0, 52), rng, 4)
	-- pinos chicos en el pasillo entre los corrales y la cerca
	for _, s in { -1, 1 } do
		for z = 14, 190, 44 do
			xmasTree(decor, C(s * 103, 0, z), rng, 0.8, 4)
		end
	end
	-- faroles a lo largo de la avenida
	for _, z in { 26, 46, 66, 138, 152 } do
		Props.lamp(decor, C(-(ROAD_HALF + 3.5), 0, z), { 255, 236, 170 })
		Props.lamp(decor, C(ROAD_HALF + 3.5, 0, z), { 255, 236, 170 })
	end
	-- flores en los canteros
	for _ = 1, 40 do
		local x = rng.range(-50, 50)
		local z = rng.range(20, 196)
		local nearRoad = math.abs(x) < ROAD_HALF + 5
		local nearRing = math.sqrt(x * x + (z - ROUND_Z) ^ 2) < ROUND_OUT + 3
		local nearSpawn = math.sqrt(x * x + (z - SPAWN_Z) ^ 2) < SPAWN_R + 3
		local nearStalls = math.abs(math.abs(x) - 30) < 10 and z < 84
		if not (nearRoad or nearRing or nearSpawn or nearStalls) then
			Props.flower(decor, C(x, 0, z), rng, { { 255, 110, 140 }, { 255, 255, 255 }, { 160, 120, 255 }, { 255, 170, 60 } })
		end
	end

	local sign = Kit.sign(lobby, "🚀 COHETES & MASCOTAS 🐾", 40, 8, facing(V(0, 34, 198), V(0, 0, -1)), {
		name = "TitleSign",
		bg = { 255, 196, 40 },
		fg = { 255, 255, 255 },
		pixels = 24,
		thickness = 1,
	})
	sign.CanCollide = false
	for _, x in { -17, 17 } do
		Kit.block(lobby, V(1.4, 34, 1.4), C(x, 17, 198.9), WOOD, { name = "SignPost", material = "Wood" })
	end

	-- spawn invisible sobre la plaza circular de ladrillos
	local spawn = Instance.new("SpawnLocation")
	spawn.Name = "Spawn"
	spawn.Anchored = true
	spawn.Size = V(10, 0.4, 10)
	spawn.CFrame = C(0, 0.2, SPAWN_Z)
	spawn.Transparency = 1
	spawn.Duration = 0
	spawn.Neutral = true
	spawn.Parent = lobby
	local decal = Instance.new("Decal")
	decal.Face = Enum.NormalId.Top
	decal.Transparency = 1
	decal.Parent = spawn
	return lobby
end

Lobby.constants = {
	halfX = HALF_X,
	depth = DEPTH,
	apronZ = APRON_Z,
	spawnZ = SPAWN_Z,
	roundZ = ROUND_Z,
}

return Lobby
