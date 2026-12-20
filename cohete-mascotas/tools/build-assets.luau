-- Genera assets/Map.rbxm y assets/Assets.rbxm con Lune.
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/build-assets

local fs = require("@lune/fs")
local roblox = require("@lune/roblox")

local Map = require("./builders/Map")
local Assets = require("./builders/Assets")

local function count(root)
	local n = 0
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") then
			n += 1
		end
	end
	return n
end

local map = Map.build(nil)
fs.writeFile("assets/Map.rbxm", roblox.serializeModel({ map }))
print(string.format("Map.rbxm: %d piezas", count(map)))

local assets = Assets.build()
fs.writeFile("assets/Assets.rbxm", roblox.serializeModel({ assets }))
print(string.format("Assets.rbxm: %d piezas", count(assets)))
