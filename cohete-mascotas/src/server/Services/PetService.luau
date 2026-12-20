--!strict
-- Sorteo de mascotas e inventario: agregar, colocar en la parcela, vender.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Pets = require(Config:WaitForChild("Pets"))
local Rarities = require(Config:WaitForChild("Rarities"))
local Upgrades = require(Config:WaitForChild("Upgrades"))
local Economy = require(Config:WaitForChild("Economy"))

local DataService = require(script.Parent:WaitForChild("DataService"))

export type Roll = {
	petId: string,
	rarityId: string,
	sizeIndex: number,
	variantId: string,
	chances: { number }, -- probabilidad de cada etapa de crecimiento
	odds: number, -- "1 en N" del resultado completo
}

local PetService = {}

local MAX_INVENTORY = 150
local rng = Random.new()
local rarityOrder = {}
for _, rarity in Rarities.list do
	table.insert(rarityOrder, rarity.id)
end

-- Se llama cuando cambian las mascotas colocadas (PlotService lo engancha).
PetService.onPlacedChanged = nil :: ((Player) -> ())?

local function changed(player: Player)
	if PetService.onPlacedChanged then
		PetService.onPlacedChanged(player)
	end
	DataService.sync(player)
end

function PetService.slotCount(player: Player): number
	local data = DataService.get(player)
	local level = if data then data.upgrades.slots or 0 else 0
	return Upgrades.value(Upgrades.byId.slots, level)
end

function PetService.placedCount(player: Player): number
	local data = DataService.get(player)
	local n = 0
	if data then
		for _, pet in data.pets do
			if pet.placed then
				n += 1
			end
		end
	end
	return n
end

function PetService.totalIncome(player: Player): number
	local data = DataService.get(player)
	local total = 0
	if data then
		for _, pet in data.pets do
			if pet.placed then
				total += PetUtil.income(pet)
			end
		end
	end
	return total
end

-- Sortea qué sale del huevo en una zona.
function PetService.roll(zoneId: string, luck: number, growthMult: number): Roll
	local zonePets = Pets.byZone[zoneId]
	local weights = Economy.rarityWeights(Rarities.list, luck)
	-- sólo rarezas que existen en esta zona
	for id in weights do
		if not zonePets[id] then
			weights[id] = 0
		end
	end
	local rarityId = Economy.pickWeighted(weights, rarityOrder, rng:NextNumber())
	local options = zonePets[rarityId]
	local def = options[rng:NextInteger(1, #options)]

	local chances = Economy.growthChances(Rarities.sizes, growthMult)
	local rolls = {}
	for i = 2, #chances do
		rolls[i - 1] = rng:NextNumber()
	end
	local sizeIndex = Economy.rollSize(chances, rolls)
	local variantId, variantP = Economy.rollVariant(Rarities.variants, luck, rng:NextNumber())

	local pRarity = Economy.weightShare(weights, rarityId)
	local odds = 1 / (pRarity / #options) * Economy.sizeOdds(chances, sizeIndex)
	if variantId ~= "normal" then
		odds /= variantP
	end
	return {
		petId = def.id,
		rarityId = rarityId,
		sizeIndex = sizeIndex,
		variantId = variantId,
		chances = chances,
		odds = odds,
	}
end

-- Agrega la mascota al inventario y la coloca si hay lugar.
-- Devuelve uid (o nil si el inventario estaba lleno y se vendió sola).
function PetService.give(player: Player, roll: Roll): (string?, boolean, number)
	local data = DataService.get(player)
	if not data then
		return nil, false, 0
	end
	local record = {
		id = roll.petId,
		size = Rarities.sizes[roll.sizeIndex].id,
		variant = roll.variantId,
		placed = false,
		at = os.time(),
	}
	local income = PetUtil.income(record)
	local count = 0
	for _ in data.pets do
		count += 1
	end
	if count >= MAX_INVENTORY then
		local value = math.floor(income * Economy.sellSeconds)
		DataService.addCoins(player, value)
		DataService.notify(player, "Inventario lleno: se vendió sola por $" .. Format.number(value), "warn")
		return nil, false, income
	end
	local uid = "p" .. data.nextUid
	data.nextUid += 1
	data.pets[uid] = record
	local placed = false
	if PetService.placedCount(player) < PetService.slotCount(player) then
		record.placed = true
		placed = true
	else
		-- si es mejor que la peor colocada, la reemplaza
		local worstUid, worstIncome = nil, math.huge
		for otherUid, pet in data.pets do
			if pet.placed then
				local value = PetUtil.income(pet)
				if value < worstIncome then
					worstUid, worstIncome = otherUid, value
				end
			end
		end
		if worstUid and income > worstIncome then
			data.pets[worstUid].placed = false
			record.placed = true
			placed = true
		end
	end
	changed(player)
	return uid, placed, income
end

function PetService.place(player: Player, uid: string)
	local data = DataService.get(player)
	local pet = data and data.pets[uid]
	if not pet or pet.placed then
		return
	end
	if PetService.placedCount(player) >= PetService.slotCount(player) then
		DataService.notify(player, "Tu parcela está llena. Sacá un animal o comprá más lugar.", "warn")
		return
	end
	pet.placed = true
	changed(player)
end

function PetService.unplace(player: Player, uid: string)
	local data = DataService.get(player)
	local pet = data and data.pets[uid]
	if not pet or not pet.placed then
		return
	end
	pet.placed = false
	changed(player)
end

function PetService.sell(player: Player, uid: string)
	local data = DataService.get(player)
	local pet = data and data.pets[uid]
	if not data or not pet then
		return
	end
	local value = math.floor(PetUtil.income(pet) * Economy.sellSeconds)
	data.pets[uid] = nil
	DataService.addCoins(player, value)
	DataService.notify(player, "Vendiste " .. PetUtil.title(pet) .. " por $" .. Format.number(value), "coins")
	changed(player)
end

function PetService.placeBest(player: Player)
	local data = DataService.get(player)
	if not data then
		return
	end
	local list = {}
	for uid, pet in data.pets do
		pet.placed = false
		table.insert(list, { uid = uid, income = PetUtil.income(pet) })
	end
	table.sort(list, function(a, b)
		return a.income > b.income
	end)
	for i = 1, math.min(#list, PetService.slotCount(player)) do
		data.pets[list[i].uid].placed = true
	end
	changed(player)
end

-- Límite simple de pedidos por segundo para cada jugador.
local lastCall: { [Player]: number } = {}
local function throttle(player: Player): boolean
	local now = os.clock()
	if lastCall[player] and now - lastCall[player] < 0.15 then
		return false
	end
	lastCall[player] = now
	return true
end

function PetService.init()
	Net.event("EquipPet").OnServerEvent:Connect(function(player, uid)
		if type(uid) == "string" and throttle(player) then
			PetService.place(player, uid)
		end
	end)
	Net.event("UnequipPet").OnServerEvent:Connect(function(player, uid)
		if type(uid) == "string" and throttle(player) then
			PetService.unplace(player, uid)
		end
	end)
	Net.event("SellPet").OnServerEvent:Connect(function(player, uid)
		if type(uid) == "string" and throttle(player) then
			PetService.sell(player, uid)
		end
	end)
	Net.event("EquipBest").OnServerEvent:Connect(function(player)
		if throttle(player) then
			PetService.placeBest(player)
		end
	end)
	game:GetService("Players").PlayerRemoving:Connect(function(player)
		lastCall[player] = nil
	end)
end

return PetService
