-- Modelos sueltos: cohete, huevos y decoración (árboles, rocas, cercas...).
-- Todos se construyen en espacio local con la base en y = 0.

local Kit = require("./Kit")

local Vector3, CFrame, Instance = Kit.Vector3, Kit.CFrame, Kit.Instance
local V = Vector3.new
local C = CFrame.new
local rad = math.rad

local Props = {}

---------------------------------------------------------------------------
-- Cohete
---------------------------------------------------------------------------
-- colors: body, accent, window
function Props.rocket(parent, name, colors, scale)
	colors = colors or {}
	local body = colors.body or { 245, 245, 250 }
	local accent = colors.accent or { 235, 64, 64 }
	local window = colors.window or { 90, 220, 255 }
	local m = Kit.model(parent, name or "Rocket")

	local bodyPart = Kit.cyl(m, 4.2, 2.2, C(0, 3.1, 0), body, { name = "Body", material = "SmoothPlastic" })
	Kit.cyl(m, 0.45, 2.3, C(0, 4.4, 0), accent, { name = "Stripe" })
	Kit.cyl(m, 0.3, 2.3, C(0, 1.4, 0), accent, { name = "StripeLow" })
	-- nariz (cono escalonado)
	Kit.cyl(m, 0.7, 2.0, C(0, 5.55, 0), accent, { name = "Nose1" })
	Kit.cyl(m, 0.6, 1.55, C(0, 6.2, 0), accent, { name = "Nose2" })
	Kit.cyl(m, 0.5, 1.05, C(0, 6.75, 0), accent, { name = "Nose3" })
	Kit.ball(m, 0.6, C(0, 7.1, 0), accent, { name = "Tip" })
	-- ventanita
	Kit.cylZ(m, 0.25, 1.0, C(0, 3.5, -1.05), { 200, 200, 210 }, { name = "WindowRim" })
	Kit.cylZ(m, 0.15, 0.75, C(0, 3.5, -1.16), window, { name = "Window", material = "Neon" })
	-- aletas
	for i = 0, 3 do
		local angle = rad(45 + i * 90)
		local cf = C(0, 0, 0) * CFrame.Angles(0, angle, 0)
		-- la cara vertical de la cuña (Z+) queda pegada al cuerpo y la pendiente baja hacia afuera
		Kit.wedge(m, V(0.25, 1.8, 1.2), cf * C(0, 1.4, -1.55), accent, { name = "Fin" })
	end
	-- tobera
	Kit.cyl(m, 0.6, 1.5, C(0, 0.7, 0), { 70, 70, 80 }, { name = "Nozzle", material = "Metal" })
	Kit.cyl(m, 0.1, 1.1, C(0, 0.38, 0), { 255, 150, 40 }, { name = "Flame", material = "Neon" })

	local exhaust = Instance.new("Attachment")
	exhaust.Name = "Exhaust"
	-- el cilindro está rotado: su X local apunta hacia arriba, así que -X es "hacia la tobera"
	exhaust.CFrame = C(-2.8, 0, 0)
	exhaust.Parent = bodyPart

	-- pieza invisible en la base: es el pivote del modelo (el cliente la
	-- usa para orientar el cohete en vuelo)
	local root = Kit.block(m, V(1, 1, 1), C(0, 0, 0), { 255, 255, 255 }, {
		name = "Root",
		transparency = 1,
		collide = false,
		shadow = false,
	})
	m.PrimaryPart = root
	if scale and scale ~= 1 then
		Kit.scale(m, scale, C())
	end
	return m
end

---------------------------------------------------------------------------
-- Huevos
---------------------------------------------------------------------------
-- Punto sobre la superficie de un elipsoide con radios a (X/Z) y b (Y).
local function ellipsoidPoint(a, b, theta, phi)
	local x = a * math.sin(phi) * math.cos(theta)
	local y = b * math.cos(phi)
	local z = a * math.sin(phi) * math.sin(theta)
	local normal = Vector3.new(x / (a * a), y / (b * b), z / (a * a)).Unit
	return Vector3.new(x, y, z), normal
end

-- style: base, spots, spotMaterial, glow
function Props.egg(parent, name, style)
	local m = Kit.model(parent, name)
	local a, b = 1.25, 1.6
	local shell = Kit.ellipsoid(m, V(a * 2, b * 2, a * 2), C(0, b, 0), style.base, {
		name = "Shell",
		material = style.material or "SmoothPlastic",
	})
	local rng = Kit.rng(style.seed or 7)
	local count = style.spotCount or 9
	for i = 1, count do
		local theta = rng.range(0, math.pi * 2)
		local phi = rng.range(0.45, 2.5)
		local pos, normal = ellipsoidPoint(a, b, theta, phi)
		local d = rng.range(0.45, 0.8) * (style.spotScale or 1)
		local cf = CFrame.lookAt(pos + V(0, b, 0), pos + V(0, b, 0) + normal)
		Kit.ellipsoid(m, V(d, d, 0.18), cf, rng.pick(style.spots), {
			name = "Spot",
			material = style.spotMaterial or "SmoothPlastic",
			collide = false,
		})
	end
	if style.band then
		Kit.cyl(m, 0.35, a * 2 + 0.06, C(0, b * 0.95, 0), style.band, { name = "Band", collide = false })
	end
	if style.glow then
		local light = Instance.new("PointLight")
		light.Color = Kit.color(style.glow)
		light.Range = 10
		light.Brightness = 1.2
		light.Parent = shell
	end
	m.PrimaryPart = shell
	return m
end

Props.eggStyles = {
	pradera = { base = { 255, 247, 222 }, spots = { { 126, 211, 96 }, { 255, 214, 92 } }, seed = 11 },
	bosque = { base = { 186, 140, 96 }, spots = { { 76, 150, 70 }, { 120, 80, 50 } }, seed = 23 },
	nieve = { base = { 210, 238, 255 }, spots = { { 255, 255, 255 }, { 120, 190, 255 } }, seed = 37, material = "Glass" },
	luna = {
		base = { 70, 40, 140 },
		spots = { { 255, 120, 230 }, { 120, 230, 255 }, { 255, 255, 160 } },
		spotMaterial = "Neon",
		spotScale = 0.6,
		spotCount = 14,
		seed = 41,
		glow = { 200, 140, 255 },
	},
}

---------------------------------------------------------------------------
-- Decoración
---------------------------------------------------------------------------
function Props.tree(parent, cf, rng, leaf, trunk)
	local m = Kit.model(parent, "Tree")
	local h = rng.range(5, 8)
	local trunkPart = Kit.cyl(m, h, rng.range(1.2, 1.8), cf * C(0, h / 2, 0), trunk or { 130, 90, 60 }, { material = "Wood" })
	local leafColor = Kit.color(leaf)
	local s = rng.range(6, 9)
	Kit.ball(m, s, cf * C(0, h + s * 0.25, 0), leafColor, { material = "Grass" })
	Kit.ball(m, s * 0.75, cf * C(s * 0.35, h + s * 0.05, s * 0.1), Kit.shade(leafColor, -0.08), { material = "Grass" })
	Kit.ball(m, s * 0.7, cf * C(-s * 0.3, h + s * 0.1, -s * 0.2), Kit.shade(leafColor, 0.08), { material = "Grass" })
	m.PrimaryPart = trunkPart
	return m
end

function Props.pine(parent, cf, rng, leaf, snow)
	local m = Kit.model(parent, "Pine")
	local h = rng.range(3, 5)
	local trunkPart = Kit.cyl(m, h, 1.4, cf * C(0, h / 2, 0), { 110, 75, 50 }, { material = "Wood" })
	local tiers = 4
	local base = rng.range(8, 11)
	local y = h - 0.5
	for i = 0, tiers - 1 do
		local d = base * (1 - i * 0.22)
		local th = 3.2
		Kit.cyl(m, th, d, cf * C(0, y + th / 2, 0), leaf, { material = "Grass" })
		if snow then
			Kit.cyl(m, 0.5, d * 0.82, cf * C(0, y + th + 0.2, 0), { 250, 252, 255 }, { material = "Snow" })
		end
		y += th * 0.8
	end
	Kit.ball(m, 1.6, cf * C(0, y + 0.8, 0), snow and { 250, 252, 255 } or leaf, { material = snow and "Snow" or "Grass" })
	m.PrimaryPart = trunkPart
	return m
end

function Props.rock(parent, cf, rng, color, material)
	local m = Kit.model(parent, "Rock")
	local s = rng.range(2.5, 6)
	local main = Kit.part(
		m,
		V(s * 1.3, s * 0.8, s),
		cf * C(0, s * 0.3, 0) * CFrame.Angles(rng.range(-0.3, 0.3), rng.range(0, 6.28), rng.range(-0.3, 0.3)),
		color,
		{ material = material or "Slate" }
	)
	Kit.part(
		m,
		V(s * 0.7, s * 0.6, s * 0.7),
		cf * C(s * 0.5, s * 0.2, s * 0.3) * CFrame.Angles(rng.range(-0.5, 0.5), rng.range(0, 6.28), 0),
		Kit.shade(color, -0.1),
		{ material = material or "Slate" }
	)
	m.PrimaryPart = main
	return m
end

function Props.flower(parent, cf, rng, colors)
	local m = Kit.model(parent, "Flower")
	local stem = Kit.cyl(m, 1.2, 0.18, cf * C(0, 0.6, 0), { 70, 160, 60 }, { collide = false })
	local petal = rng.pick(colors)
	for i = 0, 4 do
		local a = i * (math.pi * 2 / 5)
		Kit.ball(m, 0.45, cf * C(math.cos(a) * 0.3, 1.25, math.sin(a) * 0.3), petal, { collide = false })
	end
	Kit.ball(m, 0.35, cf * C(0, 1.3, 0), { 255, 220, 80 }, { collide = false })
	m.PrimaryPart = stem
	return m
end

function Props.fence(parent, from, to, color)
	local m = Kit.model(parent, "Fence")
	local delta = to - from
	local length = delta.Magnitude
	local dir = delta.Unit
	local posts = math.max(2, math.floor(length / 6) + 1)
	local look = CFrame.lookAt(from, to)
	for i = 0, posts - 1 do
		local p = from + dir * (length * i / (posts - 1))
		Kit.block(m, V(0.6, 3.2, 0.6), CFrame.new(p) * (look - look.Position) * C(0, 1.6, 0), color, { material = "WoodPlanks" })
	end
	local mid = from + delta / 2
	local rot = look - look.Position
	Kit.block(m, V(0.3, 0.45, length), CFrame.new(mid) * rot * C(0, 2.4, 0), color, { material = "WoodPlanks" })
	Kit.block(m, V(0.3, 0.45, length), CFrame.new(mid) * rot * C(0, 1.3, 0), color, { material = "WoodPlanks" })
	return m
end

function Props.lamp(parent, cf, color)
	local m = Kit.model(parent, "Lamp")
	local pole = Kit.cyl(m, 9, 0.6, cf * C(0, 4.5, 0), { 60, 60, 70 }, { material = "Metal" })
	Kit.cyl(m, 0.6, 1.4, cf * C(0, 0.3, 0), { 60, 60, 70 }, { material = "Metal" })
	local bulb = Kit.ball(m, 1.8, cf * C(0, 9.6, 0), color or { 255, 236, 170 }, { material = "Neon" })
	local light = Instance.new("PointLight")
	light.Range = 16
	light.Brightness = 1.4
	light.Color = Kit.color(color or { 255, 236, 170 })
	light.Parent = bulb
	m.PrimaryPart = pole
	return m
end

function Props.crystal(parent, cf, rng, color)
	local m = Kit.model(parent, "Crystal")
	local h = rng.range(3, 7)
	local main = Kit.part(
		m,
		V(1.2, h, 1.2),
		cf * C(0, h / 2, 0) * CFrame.Angles(rng.range(-0.25, 0.25), rng.range(0, 6.28), rng.range(-0.25, 0.25)),
		color,
		{ material = "Neon", transparency = 0.15 }
	)
	Kit.part(m, V(0.8, h * 0.6, 0.8), cf * C(0.9, h * 0.3, 0.4) * CFrame.Angles(0.4, 0.3, 0.3), color, {
		material = "Neon",
		transparency = 0.15,
	})
	m.PrimaryPart = main
	return m
end

function Props.hay(parent, cf)
	local m = Kit.model(parent, "Hay")
	local p = Kit.cylZ(m, 3.4, 3.4, cf * C(0, 1.7, 0) * CFrame.Angles(0, rad(90), 0), { 230, 195, 100 }, {
		material = "Fabric",
	})
	m.PrimaryPart = p
	return m
end

function Props.mushroom(parent, cf, rng)
	local m = Kit.model(parent, "Mushroom")
	local s = rng.range(0.8, 1.6)
	local stem = Kit.cyl(m, 1.6 * s, 0.8 * s, cf * C(0, 0.8 * s, 0), { 245, 235, 220 }, { collide = false })
	Kit.ellipsoid(m, V(2.4 * s, 1.3 * s, 2.4 * s), cf * C(0, 1.7 * s, 0), { 220, 60, 60 }, { collide = false })
	for i = 0, 3 do
		local a = i * 1.7
		Kit.ball(m, 0.4 * s, cf * C(math.cos(a) * 0.6 * s, 2.15 * s, math.sin(a) * 0.6 * s), { 255, 255, 255 }, {
			collide = false,
		})
	end
	m.PrimaryPart = stem
	return m
end

function Props.snowman(parent, cf)
	local m = Kit.model(parent, "Snowman")
	local base = Kit.ball(m, 5, cf * C(0, 2.3, 0), { 250, 252, 255 }, { material = "Snow" })
	Kit.ball(m, 3.6, cf * C(0, 5.6, 0), { 250, 252, 255 }, { material = "Snow" })
	Kit.ball(m, 2.6, cf * C(0, 8.1, 0), { 250, 252, 255 }, { material = "Snow" })
	Kit.ball(m, 0.35, cf * C(-0.45, 8.4, -1.15), { 20, 20, 20 })
	Kit.ball(m, 0.35, cf * C(0.45, 8.4, -1.15), { 20, 20, 20 })
	Kit.cylZ(m, 1.2, 0.35, cf * C(0, 8.1, -1.6), { 255, 140, 40 })
	Kit.cyl(m, 0.5, 2.0, cf * C(0, 9.3, 0), { 40, 40, 50 })
	Kit.cyl(m, 1.3, 1.3, cf * C(0, 10.1, 0), { 40, 40, 50 })
	m.PrimaryPart = base
	return m
end

function Props.crater(parent, cf, rng, color)
	local m = Kit.model(parent, "Crater")
	local d = rng.range(10, 18)
	local rim = Kit.cyl(m, 1.2, d, cf * C(0, 0.3, 0), Kit.shade(color, 0.1), { material = "Slate" })
	Kit.cyl(m, 1.3, d * 0.75, cf * C(0, 0.35, 0), Kit.shade(color, -0.2), { material = "Slate" })
	m.PrimaryPart = rim
	return m
end

---------------------------------------------------------------------------
-- Íconos 3D de la interfaz (se ven dentro de ViewportFrames)
---------------------------------------------------------------------------
-- Cada ícono está centrado en el origen y mira hacia -Z, como los animales.
local NOCOL = { collide = false, shadow = false }
local function mat(name)
	return { collide = false, shadow = false, material = name }
end

local ICONS = {}

function ICONS.Coin(m)
	local gold, deep, light = { 255, 200, 50 }, { 235, 160, 25 }, { 255, 228, 120 }
	Kit.cylZ(m, 0.5, 3, C(0, 0, 0), deep, NOCOL)
	Kit.cylZ(m, 0.56, 2.55, C(0, 0, 0), gold, NOCOL)
	Kit.cylZ(m, 0.62, 1.8, C(0, 0, 0), deep, NOCOL)
	-- medalla en relieve en el centro
	Kit.cylZ(m, 0.74, 1.15, C(0, 0, 0), light, NOCOL)
end

function ICONS.Arrow(m)
	local green, dark = { 110, 230, 100 }, { 50, 170, 60 }
	Kit.block(m, V(1.3, 1.6, 0.9), C(0, -0.8, 0), green, NOCOL)
	Kit.triangle(m, 3, 1.6, 0.9, C(0, 0, 0), green, NOCOL)
	Kit.block(m, V(1.3, 0.25, 0.95), C(0, -1.55, 0), dark, NOCOL)
end

function ICONS.Book(m)
	local cover, spine, gold = { 170, 110, 255 }, { 120, 70, 210 }, { 255, 205, 60 }
	Kit.block(m, V(2.4, 3, 0.7), C(0, 0, 0), cover, NOCOL)
	Kit.block(m, V(2.2, 2.8, 0.72), C(0.14, 0, 0.02), { 250, 248, 240 }, NOCOL)
	Kit.block(m, V(2.3, 2.9, 0.12), C(0.05, 0, -0.37), cover, NOCOL)
	Kit.block(m, V(0.35, 3.02, 0.82), C(-1.12, 0, 0), spine, NOCOL)
	Kit.block(m, V(0.28, 3.04, 0.14), C(-0.55, 0, -0.44), gold, NOCOL)
	Kit.cylZ(m, 0.16, 1.1, C(0.3, 0.25, -0.43), gold, NOCOL)
	Kit.cylZ(m, 0.2, 0.6, C(0.3, 0.25, -0.45), { 255, 240, 170 }, NOCOL)
end

function ICONS.House(m)
	local wall, roof = { 250, 246, 235 }, { 255, 110, 100 }
	Kit.block(m, V(2.6, 1.9, 2.2), C(0, -0.55, 0), wall, NOCOL)
	Kit.triangle(m, 3.2, 1.4, 2.5, C(0, 0.4, 0), roof, NOCOL)
	Kit.block(m, V(0.7, 1.1, 0.12), C(-0.45, -0.95, -1.12), { 190, 120, 70 }, NOCOL)
	Kit.block(m, V(0.6, 0.6, 0.12), C(0.6, -0.4, -1.12), { 120, 210, 255 }, mat("Neon"))
	Kit.block(m, V(0.4, 0.8, 0.4), C(0.8, 1.05, 0.3), { 220, 80, 70 }, NOCOL)
end

function ICONS.Clover(m)
	local green, dark = { 120, 220, 110 }, { 60, 160, 70 }
	for i = 0, 3 do
		local a = rad(45 + i * 90)
		local cf = C(math.cos(a) * 0.75, math.sin(a) * 0.75 + 0.3, 0)
		Kit.ellipsoid(m, V(1.45, 1.45, 0.55), cf, green, NOCOL)
	end
	Kit.ball(m, 0.6, C(0, 0.3, -0.1), dark, NOCOL)
	Kit.cylZ(m, 1.4, 0.25, C(0.35, -1.05, 0) * CFrame.Angles(0, 0, rad(25)) * CFrame.Angles(rad(90), 0, 0), dark, NOCOL)
end

function ICONS.Lock(m)
	local gold, silver = { 255, 200, 60 }, { 200, 205, 215 }
	Kit.block(m, V(2.4, 1.9, 1.1), C(0, -0.55, 0), gold, NOCOL)
	Kit.cyl(m, 1.1, 0.38, C(-0.75, 0.8, 0), silver, mat("Metal"))
	Kit.cyl(m, 1.1, 0.38, C(0.75, 0.8, 0), silver, mat("Metal"))
	Kit.block(m, V(1.88, 0.38, 0.38), C(0, 1.35, 0), silver, mat("Metal"))
	Kit.ball(m, 0.38, C(-0.75, 1.35, 0), silver, mat("Metal"))
	Kit.ball(m, 0.38, C(0.75, 1.35, 0), silver, mat("Metal"))
	Kit.cylZ(m, 0.2, 0.45, C(0, -0.4, -0.55), { 90, 60, 40 }, NOCOL)
	Kit.block(m, V(0.18, 0.5, 0.2), C(0, -0.75, -0.55), { 90, 60, 40 }, NOCOL)
end

function ICONS.Rope(m)
	local rope, line = { 235, 205, 140 }, { 200, 160, 95 }
	for i = 0, 2 do
		Kit.cyl(m, 0.42, 2.6 - i * 0.12, C(0, -0.6 + i * 0.44, 0), if i % 2 == 0 then rope else line, NOCOL)
	end
	Kit.cyl(m, 1.4, 1.1, C(0, -0.15, 0), { 120, 90, 60 }, NOCOL)
	Kit.cylZ(m, 1.4, 0.45, C(1.3, 0.3, -0.6) * CFrame.Angles(0, rad(50), 0), { 255, 110, 100 }, NOCOL)
end

-- Un ícono suelto como adorno del mapa (por ejemplo, sobre un mostrador).
function Props.icon(parent, name, cf, scale)
	local m = Kit.model(parent, name .. "Icon")
	ICONS[name](m)
	if scale and scale ~= 1 then
		Kit.scale(m, scale, C())
	end
	Kit.transform(m, cf)
	return m
end

function Props.icons(parent)
	local folder = Kit.folder(parent, "Icons")
	for name, build in ICONS do
		local m = Kit.model(folder, name)
		build(m)
	end
	return folder
end

return Props
