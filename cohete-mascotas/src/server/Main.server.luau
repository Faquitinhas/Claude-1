--!strict
-- Arranque del servidor: inicializa los servicios en orden.

local Lighting = game:GetService("Lighting")

local Services = script.Parent:WaitForChild("Services")
local BlenderModels = require(Services:WaitForChild("BlenderModels"))
local DataService = require(Services:WaitForChild("DataService"))
local PetService = require(Services:WaitForChild("PetService"))
local PlotService = require(Services:WaitForChild("PlotService"))
local UpgradeService = require(Services:WaitForChild("UpgradeService"))
local LaunchService = require(Services:WaitForChild("LaunchService"))
local LobbyService = require(Services:WaitForChild("LobbyService"))

-- nubes (Terrain no se puede preparar desde Rojo, así que se crean acá)
if not workspace.Terrain:FindFirstChildOfClass("Clouds") then
	local clouds = Instance.new("Clouds")
	clouds.Cover = 0.55
	clouds.Density = 0.6
	clouds.Color = Color3.fromRGB(255, 255, 255)
	clouds.Parent = workspace.Terrain
end
Lighting:SetAttribute("Ready", true)

-- modelos 3D de Blender (si están importados en el lugar) antes de que nadie clone nada
local ok, err = pcall(BlenderModels.apply)
if not ok then
	warn("[Blender] no se pudieron cargar los modelos 3D:", err)
end

DataService.init()
PetService.init()
PlotService.init()
UpgradeService.init()
LaunchService.init()
LobbyService.init()

print("[Cohetes & Mascotas] servidor listo")
