--!strict
-- Lobby: pone las estatuas gigantes de mascotas sobre sus pedestales.
-- Usan el mismo modelo que las mascotas (el de Blender si está importado),
-- por eso se arman después de BlenderModels.apply.
--
-- Marcadores: Map.Lobby.Statues.*.Statue con atributos PetId, Scale y Variant.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local PetUtil = require(Shared:WaitForChild("PetUtil"))

local LobbyService = {}

function LobbyService.init()
	local lobby = workspace:WaitForChild("Map"):WaitForChild("Lobby")
	local statues = lobby:FindFirstChild("Statues")
	if not statues then
		return
	end
	for _, marker in statues:GetDescendants() do
		if marker:IsA("BasePart") and marker.Name == "Statue" then
			local id = marker:GetAttribute("PetId")
			local scale = marker:GetAttribute("Scale")
			local variant = marker:GetAttribute("Variant")
			if type(id) == "string" then
				local record: PetUtil.PetRecord = {
					id = id,
					size = "normal",
					variant = if type(variant) == "string" then variant else "normal",
				}
				local model = PetUtil.createModel(record, if type(scale) == "number" then scale else 4)
				if model then
					model.Name = "PetStatue"
					model:PivotTo(marker.CFrame)
					model.Parent = marker.Parent
				end
			end
		end
	end
end

return LobbyService
