-- Animales de bloques (estilo studs), armados con los datos que escribe
-- tools/blender/voxeles.py en tools/builders/data/voxel_pets.json: la misma
-- forma y pintura que los modelos de Blender, pasadas a cajas de plástico.
-- Así el juego trae los animales nuevos adentro, sin importar nada en Studio.
--
-- Cada modelo mira hacia -Z con las patas en y = 0; "Root" (invisible) es el
-- PrimaryPart. Las piezas que mueve el corral llevan el atributo Limb y las que
-- no se tiñen en las variantes (ojos, nariz, collar) el atributo Fixed.

local fs = require("@lune/fs")
local serde = require("@lune/serde")

local Kit = require("./Kit")

local Vector3, CFrame, Enum = Kit.Vector3, Kit.CFrame, Kit.roblox.Enum
local V = Vector3.new
local C = CFrame.new

local Voxels = {}

local DATA_PATH = "tools/builders/data/voxel_pets.json"
local STUD_TOP = 0.6 -- tapas de al menos 0.6 x 0.6 llevan studs (las chiquitas no)

local data = nil
local function load()
	if data == nil then
		data = if fs.isFile(DATA_PATH) then serde.decode("json", fs.readFile(DATA_PATH)) else {}
	end
	return data
end

-- Los datos usan el nombre de Blender ("pet_zorro"); el juego, el id ("zorro").
local function entry(id)
	local all = load()
	return all[id] or all["pet_" .. id]
end

function Voxels.has(id)
	return entry(id) ~= nil
end

-- Variación chiquita de tono por caja (mosaico de ladrillos), siempre igual.
local function jitter(id, i)
	local h = 0
	local s = id .. "#" .. tostring(i)
	for k = 1, #s do
		h = (h * 31 + string.byte(s, k)) % 1000003
	end
	return (h % 1000) / 1000 * 0.05 - 0.025
end

local function tint(c, amount)
	local k = 1 + amount
	return {
		math.clamp(math.floor(c[1] * k + 0.5), 0, 255),
		math.clamp(math.floor(c[2] * k + 0.5), 0, 255),
		math.clamp(math.floor(c[3] * k + 0.5), 0, 255),
	}
end

function Voxels.build(parent, id)
	local d = entry(id)
	assert(d, "Faltan los bloques del animal: " .. id)
	local m = Kit.model(parent, id)
	for i, b in d.boxes do
		local neon = b.mat == "Neon"
		local glass = b.mat == "Bubble" or b.mat == "Glass"
		local color = if neon or b.fixed then b.c else tint(b.c, jitter(id, i))
		local size = V(b.s[1], b.s[2], b.s[3])
		local p = Kit.block(m, size, C(b.p[1], b.p[2], b.p[3]), color, {
			name = if b.limb then "Limb" .. b.limb elseif b.fixed then "Detail" else "Brick",
			material = if neon then "Neon" else "Plastic",
			transparency = if b.mat == "Bubble" then 0.72 elseif glass then 0.3 else 0,
			collide = false,
			shadow = not glass and not neon,
		})
		if not neon and not glass and b.s[1] >= STUD_TOP and b.s[3] >= STUD_TOP then
			p.TopSurface = Enum.SurfaceType.Studs
		end
		if b.limb then
			p:SetAttribute("Limb", b.limb)
		end
		if b.fixed then
			p:SetAttribute("Fixed", true)
		end
	end
	local root = Kit.block(m, V(1, 1, 1), C(0, 0, 0), { 255, 255, 255 }, {
		name = "Root",
		transparency = 1,
		collide = false,
		shadow = false,
	})
	m.PrimaryPart = root
	m:SetAttribute("Height", d.height)
	m:SetAttribute("Style", "Bloques")
	return m
end

return Voxels
