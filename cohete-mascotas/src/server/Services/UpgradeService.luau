--!strict
-- Compra de mejoras (desde la tienda o desde los carteles del lobby).

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local Config = Shared:WaitForChild("Config")
local Upgrades = require(Config:WaitForChild("Upgrades"))

local DataService = require(script.Parent:WaitForChild("DataService"))
local PlotService = require(script.Parent:WaitForChild("PlotService"))

local UpgradeService = {}

function UpgradeService.level(player: Player, id: string): number
	local data = DataService.get(player)
	return if data then data.upgrades[id] or 0 else 0
end

function UpgradeService.value(player: Player, id: string): number
	return Upgrades.value(Upgrades.byId[id], UpgradeService.level(player, id))
end

function UpgradeService.buy(player: Player, id: string)
	local upgrade = Upgrades.byId[id]
	local data = DataService.get(player)
	if not upgrade or not data then
		return
	end
	local level = data.upgrades[id] or 0
	if level >= upgrade.maxLevel then
		DataService.notify(player, upgrade.name .. " ya está al máximo.", "info")
		return
	end
	local cost = Upgrades.cost(upgrade, level)
	if not DataService.trySpend(player, cost) then
		DataService.notify(player, "Te faltan $" .. Format.number(cost - data.coins) .. " para " .. upgrade.name .. ".", "error")
		return
	end
	data.upgrades[id] = level + 1
	DataService.notify(player, upgrade.icon .. " " .. upgrade.name .. " nivel " .. (level + 1) .. "!", "success")
	if id == "slots" then
		PlotService.refresh(player)
	end
	DataService.sync(player)
end

function UpgradeService.init()
	local last: { [Player]: number } = {}
	Net.event("BuyUpgrade").OnServerEvent:Connect(function(player, id)
		local now = os.clock()
		if type(id) ~= "string" or (last[player] and now - last[player] < 0.2) then
			return
		end
		last[player] = now
		UpgradeService.buy(player, id)
	end)
	game:GetService("Players").PlayerRemoving:Connect(function(player)
		last[player] = nil
	end)

	-- carteles del lobby
	local boards = workspace:WaitForChild("Map"):WaitForChild("Lobby"):WaitForChild("UpgradeBoards")
	for _, prompt in boards:GetDescendants() do
		if prompt:IsA("ProximityPrompt") then
			local holder = prompt:FindFirstAncestorWhichIsA("Model")
			local id = holder and holder:GetAttribute("UpgradeId")
			if type(id) == "string" then
				prompt.Triggered:Connect(function(player)
					UpgradeService.buy(player, id)
				end)
			end
		end
	end
end

return UpgradeService
