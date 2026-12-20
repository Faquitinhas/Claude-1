-- Simulación de una partida para ajustar el balance (precios, ingresos).
-- Un jugador "bot" tira sin parar, coloca a los mejores animales y compra
-- mejoras con una estrategia simple. Muestra en qué minuto llega a cada zona.
--
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/tests/balance [semilla]

local process = require("@lune/process")

local Zones = require("../../src/shared/Config/Zones")
local Rarities = require("../../src/shared/Config/Rarities")
local Economy = require("../../src/shared/Config/Economy")
local Upgrades = require("../../src/shared/Config/Upgrades")

local seed = tonumber(process.args[1]) or 1
math.randomseed(seed)

local HOURS = 3
local levels = { rope = 0, luck = 0, growth = 0, slots = 0 }
local coins = 0
local placed: { number } = {} -- ingresos de los animales colocados
local t = 0
local firstIn: { [string]: number } = {}
local bought: { string } = {}
local launches = 0

local function value(id: string): number
	return Upgrades.value(Upgrades.byId[id], levels[id])
end

local function income(): number
	local sum = 0
	for _, v in placed do
		sum += v
	end
	return sum
end

local function give(v: number)
	local slots = value("slots")
	if #placed < slots then
		table.insert(placed, v)
	else
		table.sort(placed)
		if v > placed[1] then
			placed[1] = v
		end
	end
end

local function tryBuy(id: string): boolean
	local u = Upgrades.byId[id]
	if levels[id] >= u.maxLevel then
		return false
	end
	local cost = Upgrades.cost(u, levels[id])
	if coins >= cost then
		coins -= cost
		levels[id] += 1
		table.insert(bought, string.format("%6.1f min  %s %d", t / 60, u.name, levels[id]))
		return true
	end
	return false
end

local function shop()
	-- prioridad: cuerda; después lo que sea barato comparado con la cuerda
	local rope = Upgrades.byId.rope
	local ropeCost = if levels.rope < rope.maxLevel then Upgrades.cost(rope, levels.rope) else math.huge
	tryBuy("rope")
	for _, id in { "slots", "growth", "luck" } do
		local u = Upgrades.byId[id]
		if levels[id] < u.maxLevel and Upgrades.cost(u, levels[id]) < ropeCost * 0.35 then
			tryBuy(id)
		end
	end
end

while t < HOURS * 3600 do
	-- tirada: el bot apunta alto pero no siempre le pega
	local power = math.clamp(0.72 + math.random() * 0.3, 0, 1)
	local distance, perfect = Economy.launchDistance(power, value("rope"), Zones.minDistance, Zones.maxRange)
	local zone = Zones.zoneAt(distance)
	local luck = value("luck") * (if perfect then Economy.perfectLuck else 1)
	local growth = value("growth") * (if perfect then Economy.perfectGrowth else 1)

	local weights = Economy.rarityWeights(Rarities.list, luck)
	local order = {}
	for _, r in Rarities.list do
		table.insert(order, r.id)
	end
	local rarity = Rarities.byId[Economy.pickWeighted(weights, order, math.random())]
	local chances = Economy.growthChances(Rarities.sizes, growth)
	local rolls = {}
	for i = 2, #chances do
		rolls[i - 1] = math.random()
	end
	local sizeIndex = Economy.rollSize(chances, rolls)
	local size = Rarities.sizes[sizeIndex]
	local variant = Rarities.variantById[(Economy.rollVariant(Rarities.variants, luck, math.random()))]
	local v = Economy.income(zone.baseIncome, rarity.income, size.income, variant.income)

	-- tiempo de un ciclo: tirar + vuelo + etapas del huevo + pantalla final
	local cycle = 1.5 + (1.3 + distance / 200) + (sizeIndex - 1) * 1.5 + 1.5 + 0.9 + 2.5
	t += cycle
	coins += income() * cycle + v * Economy.hatchBonusSeconds
	give(v)
	launches += 1
	firstIn[zone.id] = firstIn[zone.id] or t
	shop()
end

print(string.format("Simulación de %d h (semilla %d), %d tiradas", HOURS, seed, launches))
print("\nPrimera vez en cada zona:")
for _, zone in Zones.list do
	local at = firstIn[zone.id]
	print(string.format("  %-14s %s", zone.name, if at then string.format("%.1f min", at / 60) else "nunca"))
end
print(string.format("\nIngreso final: %.0f monedas/s con %d animales", income(), #placed))
print("Niveles finales:", levels.rope, levels.luck, levels.growth, levels.slots, "(cuerda, suerte, huevo, parcela)")
print("\nCompras:")
for _, line in bought do
	print(line)
end
