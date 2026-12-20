-- Modelos que el juego clona en tiempo de ejecución (ReplicatedStorage.Assets).

local Kit = require("./Kit")
local Props = require("./Props")
local Animals = require("./Animals")
local Pets = require("../../src/shared/Config/Pets")
local Zones = require("../../src/shared/Config/Zones")

local Assets = {}

function Assets.build()
	local root = Kit.Instance.new("Folder")
	root.Name = "Assets"
	Props.rocket(root, "Rocket")
	Props.icons(root)
	local eggs = Kit.folder(root, "Eggs")
	for _, zone in Zones.list do
		Props.egg(eggs, zone.id, Props.eggStyles[zone.id])
	end
	local pets = Kit.folder(root, "Pets")
	for _, pet in Pets.list do
		local model = Animals.build(pets, pet.id)
		model:SetAttribute("DisplayName", pet.name)
	end
	return root
end

return Assets
