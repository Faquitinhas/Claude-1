--!strict
-- Crea (servidor) u obtiene (cliente) los RemoteEvents del juego.

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Net = {}

Net.names = {
	-- servidor -> cliente
	"Sync", -- datos del jugador
	"Notify", -- mensaje emergente
	"EnterLaunch", -- el jugador tomó una plataforma
	"ExitLaunch",
	"RocketLaunched", -- a todos: animar un cohete volando
	"EggLanded", -- al dueño: empieza la fase de crecer el huevo
	"EggGrew", -- al dueño: nuevo tamaño
	"EggHatched", -- al dueño: resultado (mascota + monedas)
	"HatchEffect", -- a todos: efecto visual de eclosión
	-- cliente -> servidor
	"Launch",
	"LeavePad",
	"RequestRocket", -- volví a apuntar: que aparezca el próximo cohete
	"TapEgg",
	"HatchNow",
	"BuyUpgrade",
	"UnlockZone",
	"EquipPet",
	"UnequipPet",
	"EquipBest",
	"SellPet",
	"Rebirth",
	"Teleport",
	"SetSetting",
}

local folder: Folder

local function getFolder(): Folder
	if folder then
		return folder
	end
	if RunService:IsServer() then
		local existing = ReplicatedStorage:FindFirstChild("Remotes")
		if existing and existing:IsA("Folder") then
			folder = existing
		else
			local created = Instance.new("Folder")
			created.Name = "Remotes"
			created.Parent = ReplicatedStorage
			folder = created
		end
		for _, name in Net.names do
			if not folder:FindFirstChild(name) then
				local remote = Instance.new("RemoteEvent")
				remote.Name = name
				remote.Parent = folder
			end
		end
	else
		folder = ReplicatedStorage:WaitForChild("Remotes") :: Folder
	end
	return folder
end

function Net.event(name: string): RemoteEvent
	local remote = getFolder():WaitForChild(name, 30)
	assert(remote and remote:IsA("RemoteEvent"), "Remote no encontrado: " .. name)
	return remote
end

return Net
