--!strict
-- Últimos datos del jugador que mandó el servidor (evento "Sync").

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Net = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Net"))

local Store = {}

Store.data = {
	coins = 0,
	income = 0,
	upgrades = {},
	pets = {},
	index = {},
	hatched = 0,
	launches = 0,
	bestOdds = 0,
	bestName = "",
	settings = { music = true, sfx = true },
	loaded = false,
} :: any

local changed = Instance.new("BindableEvent")
local coinsChanged = Instance.new("BindableEvent")
Store.changed = changed.Event -- cambios grandes (mascotas, mejoras)
Store.coinsChanged = coinsChanged.Event -- monedas e ingreso

function Store.init()
	Net.event("Sync").OnClientEvent:Connect(function(payload)
		if type(payload) ~= "table" then
			return
		end
		Store.data.coins = payload.coins or Store.data.coins
		Store.data.income = payload.income or Store.data.income
		if not payload.light then
			for key, value in payload do
				Store.data[key] = value
			end
			Store.data.loaded = true
			changed:Fire()
		end
		coinsChanged:Fire()
	end)
end

return Store
