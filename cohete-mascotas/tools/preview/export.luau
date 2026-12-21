-- Exporta las piezas del mapa y de los modelos a JSON para verlas en el
-- navegador (tools/preview/index.html) sin abrir Roblox Studio.
-- Uso: lune run tools/preview/export

local fs = require("@lune/fs")
local serde = require("@lune/serde")
local roblox = require("@lune/roblox")

local function shapeOf(part)
	if part:IsA("WedgePart") then
		return "Wedge"
	end
	if part:FindFirstChildOfClass("SpecialMesh") then
		return "Ellipsoid"
	end
	if part:IsA("Part") then
		return part.Shape.Name
	end
	return "Block"
end

local function export(root, offset)
	local out = {}
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") and d.Transparency < 1 then
			local cf = d.CFrame
			if offset then
				cf = offset * cf
			end
			local c = { cf:GetComponents() }
			table.insert(out, {
				s = shapeOf(d),
				z = { d.Size.X, d.Size.Y, d.Size.Z },
				c = c,
				k = { math.floor(d.Color.R * 255), math.floor(d.Color.G * 255), math.floor(d.Color.B * 255) },
				t = d.Transparency,
				n = d.Material.Name == "Neon",
				m = d.Material.Name,
			})
		end
	end
	return out
end

local map = roblox.deserializeModel(fs.readFile("assets/Map.rbxm"))[1]
local assets = roblox.deserializeModel(fs.readFile("assets/Assets.rbxm"))[1]

-- fila de animales (para revisar el modelado)
local lineup = {}
local x = 0
for i, pet in assets.Pets:GetChildren() do
	local col = (i - 1) % 7
	local row = math.floor((i - 1) / 7)
	local off = roblox.CFrame.new(col * 9, 0, row * 10) * roblox.CFrame.Angles(0, math.rad(-25), 0)
	for _, p in export(pet, off) do
		table.insert(lineup, p)
	end
end
for i, egg in assets.Eggs:GetChildren() do
	for _, p in export(egg, roblox.CFrame.new(-12, 0, (i - 1) * 6)) do
		table.insert(lineup, p)
	end
end
for _, p in export(assets.Rocket, roblox.CFrame.new(-22, 0, 10)) do
	table.insert(lineup, p)
end

-- cada modelo por separado, centrado en su pieza principal (para los íconos 3D)
local function pivotOf(model)
	local primary = model.PrimaryPart
	return if primary then primary.CFrame else roblox.CFrame.new()
end
local icons = { rocket = export(assets.Rocket, pivotOf(assets.Rocket):Inverse()) }
for _, egg in assets.Eggs:GetChildren() do
	icons["egg_" .. egg.Name] = export(egg, pivotOf(egg):Inverse())
end
for _, pet in assets.Pets:GetChildren() do
	icons["pet_" .. pet.Name] = export(pet, pivotOf(pet):Inverse())
end
for _, icon in assets.Icons:GetChildren() do
	icons["ui_" .. icon.Name] = export(icon, roblox.CFrame.new())
end

-- corral con animales sueltos (como los deja el servidor al azar)
local corral = export(map)
do
	local seed = 99
	local function rand()
		seed = (seed * 1103515245 + 12345) % 2147483648
		return seed / 2147483648
	end
	local pets = assets.Pets:GetChildren()
	for _, plotName in { "Plot1", "Plot2", "Plot5" } do
		local walk = map.Plots[plotName].Walkable
		local half = walk.Size / 2
		for i = 1, 12 do
			local pet = pets[(i * 5 + #plotName) % #pets + 1]
			local at = walk.CFrame
				* roblox.CFrame.new((rand() * 2 - 1) * (half.X - 3), 0, (rand() * 2 - 1) * (half.Z - 3))
				* roblox.CFrame.Angles(0, rand() * 6.28, 0)
			local scale = 0.85 + (i % 4) * 0.25
			local pivot = pivotOf(pet)
			for _, part in export(pet, nil) do
				local c = part.c
				local cf = roblox.CFrame.new(table.unpack(c))
				local rel = pivot:ToObjectSpace(cf)
				local placed = at * (roblox.CFrame.new(rel.Position * scale) * (rel - rel.Position))
				part.c = { placed:GetComponents() }
				part.z = { part.z[1] * scale, part.z[2] * scale, part.z[3] * scale }
				table.insert(corral, part)
			end
		end
	end
end

fs.writeDir("tools/preview/data")
fs.writeFile("tools/preview/data/corral.json", serde.encode("json", corral))
fs.writeFile("tools/preview/data/icons.json", serde.encode("json", icons))
fs.writeFile("tools/preview/data/map.json", serde.encode("json", export(map)))
fs.writeFile("tools/preview/data/lineup.json", serde.encode("json", lineup))
print("ok", #lineup)
