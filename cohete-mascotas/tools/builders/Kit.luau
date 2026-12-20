-- Kit de construcción para Lune: atajos para crear piezas de Roblox.
-- Todo se construye con CFrame explícito (en Lune, asignar .Position no
-- actualiza el CFrame), así que cada helper recibe un CFrame.

local roblox = require("@lune/roblox")

local Instance = roblox.Instance
local Vector3 = roblox.Vector3
local Vector2 = roblox.Vector2
local CFrame = roblox.CFrame
local Color3 = roblox.Color3
local Enum = roblox.Enum
local UDim2 = roblox.UDim2
local Font = roblox.Font

local Kit = {}

Kit.roblox = roblox
Kit.Instance = Instance
Kit.Vector3 = Vector3
Kit.Vector2 = Vector2
Kit.CFrame = CFrame
Kit.Color3 = Color3
Kit.Enum = Enum
Kit.UDim2 = UDim2
Kit.Font = Font

local rad = math.rad

function Kit.rgb(t)
	return Color3.fromRGB(t[1], t[2], t[3])
end

function Kit.hex(hex)
	hex = string.gsub(hex, "#", "")
	local r = tonumber(string.sub(hex, 1, 2), 16)
	local g = tonumber(string.sub(hex, 3, 4), 16)
	local b = tonumber(string.sub(hex, 5, 6), 16)
	return Color3.fromRGB(r, g, b)
end

function Kit.color(value)
	if typeof(value) == "Color3" then
		return value
	elseif type(value) == "string" then
		return Kit.hex(value)
	elseif type(value) == "table" then
		return Kit.rgb(value)
	end
	return Color3.fromRGB(255, 255, 255)
end

-- Aclara/oscurece un color: amount > 0 aclara, < 0 oscurece.
function Kit.shade(value, amount)
	local c = Kit.color(value)
	if amount >= 0 then
		return Color3.new(c.R + (1 - c.R) * amount, c.G + (1 - c.G) * amount, c.B + (1 - c.B) * amount)
	end
	local k = 1 + amount
	return Color3.new(c.R * k, c.G * k, c.B * k)
end

function Kit.folder(parent, name)
	local f = Instance.new("Folder")
	f.Name = name
	f.Parent = parent
	return f
end

function Kit.model(parent, name)
	local m = Instance.new("Model")
	m.Name = name
	m.Parent = parent
	return m
end

local MATERIALS = Enum.Material

-- opts: material, transparency, collide, shadow, reflectance, class, shape, name
function Kit.part(parent, size, cf, color, opts)
	opts = opts or {}
	local p = Instance.new(opts.class or "Part")
	p.Name = opts.name or "Part"
	p.Anchored = true
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	if opts.shape then
		p.Shape = Enum.PartType[opts.shape]
	end
	p.Size = size
	p.CFrame = cf
	p.Color = Kit.color(color)
	p.Material = if opts.material then MATERIALS[opts.material] else MATERIALS.SmoothPlastic
	p.Transparency = opts.transparency or 0
	p.Reflectance = opts.reflectance or 0
	p.CanCollide = if opts.collide == nil then true else opts.collide
	p.CastShadow = if opts.shadow == nil then true else opts.shadow
	if opts.collide == false then
		p.CanQuery = opts.query == true
		p.CanTouch = false
	end
	p.Parent = parent
	return p
end

function Kit.block(parent, size, cf, color, opts)
	return Kit.part(parent, size, cf, color, opts)
end

function Kit.ball(parent, diameter, cf, color, opts)
	opts = table.clone(opts or {}) -- copia: nunca modificar la tabla de quien llama
	opts.shape = "Ball"
	return Kit.part(parent, Vector3.new(diameter, diameter, diameter), cf, color, opts)
end

-- Cilindro vertical (eje Y). cf = centro.
function Kit.cyl(parent, height, diameter, cf, color, opts)
	opts = table.clone(opts or {}) -- copia: nunca modificar la tabla de quien llama
	opts.shape = "Cylinder"
	return Kit.part(parent, Vector3.new(height, diameter, diameter), cf * CFrame.Angles(0, 0, rad(90)), color, opts)
end

-- Cilindro con eje a lo largo del Z local del cf (útil para patas inclinadas, etc).
function Kit.cylZ(parent, length, diameter, cf, color, opts)
	opts = table.clone(opts or {}) -- copia: nunca modificar la tabla de quien llama
	opts.shape = "Cylinder"
	return Kit.part(parent, Vector3.new(length, diameter, diameter), cf * CFrame.Angles(0, rad(90), 0), color, opts)
end

-- Elipsoide: Part con SpecialMesh esférico estirado al tamaño de la pieza.
function Kit.ellipsoid(parent, size, cf, color, opts)
	local p = Kit.part(parent, size, cf, color, opts)
	local mesh = Instance.new("SpecialMesh")
	mesh.MeshType = Enum.MeshType.Sphere
	mesh.Parent = p
	return p
end

function Kit.wedge(parent, size, cf, color, opts)
	opts = table.clone(opts or {}) -- copia: nunca modificar la tabla de quien llama
	opts.class = "WedgePart"
	return Kit.part(parent, size, cf, color, opts)
end

-- Triángulo isósceles mirando hacia -Z (de frente) hecho con dos cuñas.
-- cf = centro de la base del triángulo.
function Kit.triangle(parent, width, height, thickness, cf, color, opts)
	local half = width / 2
	local size = Vector3.new(thickness, height, half)
	local left = Kit.wedge(parent, size, cf * CFrame.new(-half / 2, height / 2, 0) * CFrame.Angles(0, rad(90), 0), color, opts)
	local right =
		Kit.wedge(parent, size, cf * CFrame.new(half / 2, height / 2, 0) * CFrame.Angles(0, rad(-90), 0), color, opts)
	return left, right
end

-- Cono aproximado con cilindros apilados. cf = centro de la base, eje +Y.
function Kit.cone(parent, height, diameter, cf, color, opts, steps)
	steps = steps or 4
	local parts = {}
	local stepH = height / steps
	for i = 0, steps - 1 do
		local d = diameter * (1 - i / steps)
		local o = table.clone(opts or {})
		table.insert(parts, Kit.cyl(parent, stepH, d, cf * CFrame.new(0, stepH * (i + 0.5), 0), color, o))
	end
	return parts
end

-- Aplica una transformación a todas las piezas de un modelo (como PivotTo).
function Kit.transform(root, cf)
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") then
			d.CFrame = cf * d.CFrame
		end
	end
	if root:IsA("BasePart") then
		root.CFrame = cf * root.CFrame
	end
end

-- Escala un modelo (piezas y posiciones) alrededor de un origen.
function Kit.scale(root, factor, origin)
	origin = origin or CFrame.new()
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") then
			local rel = origin:ToObjectSpace(d.CFrame)
			local pos = rel.Position * factor
			local rot = rel - rel.Position
			d.CFrame = origin * (CFrame.new(pos) * rot)
			d.Size = d.Size * factor
		end
	end
end

function Kit.font(name)
	return Font.fromEnum(Enum.Font[name or "FredokaOne"])
end

-- Cartel con texto en una o dos caras.
-- opts: bg, fg, stroke, font, both (también atrás), material, thickness, pixels
function Kit.sign(parent, text, width, height, cf, opts)
	opts = opts or {}
	local thickness = opts.thickness or 0.6
	local board = Kit.block(parent, Vector3.new(width, height, thickness), cf, opts.bg or { 40, 40, 60 }, {
		material = opts.material or "SmoothPlastic",
		name = opts.name or "Sign",
		collide = opts.collide,
	})
	local faces = { Enum.NormalId.Front }
	if opts.both then
		table.insert(faces, Enum.NormalId.Back)
	end
	for _, face in faces do
		local gui = Instance.new("SurfaceGui")
		gui.Name = "Gui" .. face.Name
		gui.Face = face
		gui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
		gui.PixelsPerStud = opts.pixels or 40
		gui.LightInfluence = 0
		gui.Parent = board
		local label = Instance.new("TextLabel")
		label.Name = "Label"
		label.BackgroundTransparency = 1
		label.Size = UDim2.fromScale(1, 1)
		label.Text = text
		label.TextScaled = true
		label.FontFace = Kit.font(opts.font)
		label.TextColor3 = Kit.color(opts.fg or { 255, 255, 255 })
		label.TextStrokeTransparency = opts.stroke == false and 1 or 0.3
		label.Parent = gui
		local pad = Instance.new("UIPadding")
		pad.PaddingLeft = roblox.UDim.new(0.06, 0)
		pad.PaddingRight = roblox.UDim.new(0.06, 0)
		pad.PaddingTop = roblox.UDim.new(0.1, 0)
		pad.PaddingBottom = roblox.UDim.new(0.1, 0)
		pad.Parent = label
	end
	return board
end

-- Marcador invisible (para posiciones que lee el código del juego).
function Kit.marker(parent, name, cf, size)
	return Kit.block(parent, size or Vector3.new(1, 1, 1), cf, { 255, 0, 255 }, {
		name = name,
		transparency = 1,
		collide = false,
		shadow = false,
	})
end

-- Generador pseudoaleatorio determinista para que el mapa salga siempre igual.
function Kit.rng(seed)
	local state = seed
	local r = {}
	function r.next()
		state = (state * 1103515245 + 12345) % 2147483648
		return state / 2147483648
	end
	function r.range(a, b)
		return a + (b - a) * r.next()
	end
	function r.int(a, b)
		return math.floor(r.range(a, b + 1 - 1e-9))
	end
	function r.pick(list)
		return list[r.int(1, #list)]
	end
	return r
end

return Kit
