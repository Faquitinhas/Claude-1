-- Tests de los datos y fórmulas del juego (no necesitan Roblox).
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/tests/run

local process = require("@lune/process")

local Zones = require("../../src/shared/Config/Zones")
local Rarities = require("../../src/shared/Config/Rarities")
local Economy = require("../../src/shared/Config/Economy")
local Upgrades = require("../../src/shared/Config/Upgrades")
local Pets = require("../../src/shared/Config/Pets")
local Animals = require("../builders/Animals")
local Props = require("../builders/Props")
local Kit = require("../builders/Kit")

local passed, failed = 0, 0
local function test(name: string, fn: () -> ())
	local ok, err = pcall(fn)
	if ok then
		passed += 1
	else
		failed += 1
		print("✗ " .. name .. "\n    " .. tostring(err))
	end
end
local function check(cond: any, message: string)
	if not cond then
		error(message, 2)
	end
end
local function near(a: number, b: number, eps: number?): boolean
	return math.abs(a - b) <= (eps or 1e-6)
end

-- Zonas -------------------------------------------------------------------
test("las zonas son contiguas y empiezan en 0", function()
	check(Zones.list[1].from == 0, "la primera zona no empieza en 0")
	for i = 2, #Zones.list do
		check(Zones.list[i].from == Zones.list[i - 1].to, "hueco entre zonas " .. i - 1 .. " y " .. i)
		check(Zones.list[i].baseIncome > Zones.list[i - 1].baseIncome, "la zona " .. i .. " no paga más que la anterior")
	end
	check(Zones.maxRange == Zones.list[#Zones.list].to, "maxRange no coincide con la última zona")
end)

test("zoneAt devuelve la zona correcta en los bordes", function()
	check(Zones.zoneAt(0).id == "pradera", "0 → pradera")
	check(Zones.zoneAt(179.9).id == "pradera", "179.9 → pradera")
	check(Zones.zoneAt(180).id == "bosque", "180 → bosque")
	check(Zones.zoneAt(10_000).id == Zones.list[#Zones.list].id, "más allá del mapa → última zona")
end)

-- Lanzamiento -------------------------------------------------------------
test("la barra en 0 tira a la distancia mínima y en 1 al alcance de la cuerda", function()
	local d0, p0 = Economy.launchDistance(0, 300, 18, 720)
	local d1, p1 = Economy.launchDistance(1, 300, 18, 720)
	check(d0 == 18 and not p0, "power 0")
	check(d1 == 300 and p1, "power 1")
	local dmid = Economy.launchDistance(0.5, 300, 18, 720)
	check(near(dmid, 159), "power 0.5 da " .. dmid)
	check(Economy.launchDistance(2, 300, 18, 720) == 300, "power se limita a 1")
	check(Economy.launchDistance(1, 9999, 18, 720) == 720, "la cuerda no pasa el final del mapa")
end)

test("la tirada perfecta arranca en el umbral", function()
	local _, a = Economy.launchDistance(Economy.perfectThreshold - 0.001, 300, 18, 720)
	local _, b = Economy.launchDistance(Economy.perfectThreshold, 300, 18, 720)
	check(not a and b, "umbral de PERFECTO")
end)

-- Mejoras -----------------------------------------------------------------
test("la cuerda al máximo llega al final del mapa y cada zona se puede alcanzar", function()
	local rope = Upgrades.byId.rope
	check(Upgrades.value(rope, rope.maxLevel) >= Zones.maxRange, "la cuerda al máximo no llega al final")
	check(Upgrades.value(rope, 0) > Zones.list[1].to * 0.5, "la cuerda inicial es demasiado corta")
	for i = 2, #Zones.list do
		local level = nil
		for l = 0, rope.maxLevel do
			if Upgrades.value(rope, l) > Zones.list[i].from then
				level = l
				break
			end
		end
		check(level ~= nil, "la zona " .. Zones.list[i].id .. " no se alcanza nunca")
	end
end)

test("los precios de las mejoras suben con el nivel", function()
	for _, u in Upgrades.list do
		for l = 1, u.maxLevel - 1 do
			check(Upgrades.cost(u, l) > Upgrades.cost(u, l - 1), u.id .. " nivel " .. l)
		end
		check(Upgrades.value(u, 0) == u.base, u.id .. " valor base")
	end
end)

-- Rarezas, tamaños y variantes ----------------------------------------------
test("pickWeighted respeta los pesos", function()
	local weights = { a = 1, b = 3 }
	local order = { "a", "b" }
	check(Economy.pickWeighted(weights, order, 0) == "a", "roll 0")
	check(Economy.pickWeighted(weights, order, 0.25) == "a", "roll 0.25")
	check(Economy.pickWeighted(weights, order, 0.26) == "b", "roll 0.26")
	check(Economy.pickWeighted(weights, order, 1) == "b", "roll 1")
	check(near(Economy.weightShare(weights, "b"), 0.75), "weightShare")
end)

test("la suerte sube más a las rarezas altas", function()
	local w1 = Economy.rarityWeights(Rarities.list, 1)
	local w2 = Economy.rarityWeights(Rarities.list, 2)
	local l1 = Economy.weightShare(w1, "legendario")
	local l2 = Economy.weightShare(w2, "legendario")
	local c1 = Economy.weightShare(w1, "comun")
	local c2 = Economy.weightShare(w2, "comun")
	check(l2 > l1 * 4, "legendario con suerte x2")
	check(c2 < c1, "común baja con suerte")
end)

test("el huevo crece por etapas y las chances tienen tope", function()
	local chances = Economy.growthChances(Rarities.sizes, 1)
	check(chances[1] == 1, "Normal siempre")
	check(Economy.rollSize(chances, { 0.99 }) == 1, "falla el primer intento")
	check(Economy.rollSize(chances, { 0, 0, 0.99 }) == 3, "llega a ENORME")
	check(Economy.rollSize(chances, { 0, 0, 0, 0 }) == #Rarities.sizes, "llega a COLOSAL")
	local big = Economy.growthChances(Rarities.sizes, 100)
	for i = 2, #big do
		check(big[i] <= Economy.maxGrowthChance, "tope en la etapa " .. i)
	end
	check(near(Economy.sizeOdds(chances, 2), 1 / chances[2]), "odds GRANDE")
	check(Economy.sizeOdds(chances, #chances) > 100, "COLOSAL debería ser rarísimo (más de 1 en 100)")
end)

test("las variantes salen primero la más rara", function()
	local id, p = Economy.rollVariant(Rarities.variants, 1, 0)
	check(id == "arcoiris" and near(p, 1 / 250), "roll 0 → arcoíris")
	id = Economy.rollVariant(Rarities.variants, 1, 1 / 250 + 0.001)
	check(id == "dorado", "después del arcoíris viene el dorado")
	id = Economy.rollVariant(Rarities.variants, 1, 0.5)
	check(id == "normal", "roll 0.5 → normal")
end)

test("tamaños ordenados: más grande paga más", function()
	for i = 2, #Rarities.sizes do
		check(Rarities.sizes[i].income > Rarities.sizes[i - 1].income, "ingreso del tamaño " .. i)
		check(Rarities.sizes[i].scale > Rarities.sizes[i - 1].scale, "escala del tamaño " .. i)
	end
end)

-- Animales -----------------------------------------------------------------
test("cada zona tiene animales de todas las rarezas", function()
	for _, zone in Zones.list do
		for _, rarity in Rarities.list do
			local list = Pets.byZone[zone.id] and Pets.byZone[zone.id][rarity.id]
			check(list and #list > 0, zone.id .. " no tiene " .. rarity.id)
		end
	end
end)

test("cada animal tiene modelo 3D y cada zona su huevo", function()
	local folder = Kit.Instance.new("Folder")
	for _, pet in Pets.list do
		local model = Animals.build(folder, pet.id)
		check(model and model.PrimaryPart, "falta modelo o Root para " .. pet.id)
	end
	for _, zone in Zones.list do
		check(Props.eggStyles[zone.id], "falta estilo de huevo para " .. zone.id)
	end
end)

-- Balance (informativo) -------------------------------------------------------
local function expectedIncome(zone, luck: number, growth: number): number
	local weights = Economy.rarityWeights(Rarities.list, luck)
	local chances = Economy.growthChances(Rarities.sizes, growth)
	local rarityAvg = 0
	for _, r in Rarities.list do
		rarityAvg += Economy.weightShare(weights, r.id) * r.income
	end
	local sizeAvg, reach = 0, 1
	for i, s in Rarities.sizes do
		reach *= chances[i]
		local stop = if i < #chances then 1 - chances[i + 1] else 1
		sizeAvg += reach * stop * s.income
	end
	local variantAvg = 0
	local rest = 1
	for i = #Rarities.variants, 2, -1 do
		local v = Rarities.variants[i]
		local p = math.min(v.chance * luck, 0.5)
		variantAvg += p * v.income
		rest -= p
	end
	variantAvg += rest
	return zone.baseIncome * rarityAvg * sizeAvg * variantAvg
end

test("el ingreso esperado crece zona a zona", function()
	local last = 0
	for _, zone in Zones.list do
		local e = expectedIncome(zone, 1, 1)
		check(e > last, zone.id)
		last = e
	end
end)

print("\nIngreso esperado por animal (monedas/s), sin mejoras:")
for _, zone in Zones.list do
	print(string.format("  %-14s %8.1f", zone.name, expectedIncome(zone, 1, 1)))
end
print("Con Suerte y Huevo Fértil al máximo:")
local maxLuck = Upgrades.value(Upgrades.byId.luck, Upgrades.byId.luck.maxLevel)
local maxGrowth = Upgrades.value(Upgrades.byId.growth, Upgrades.byId.growth.maxLevel)
for _, zone in Zones.list do
	print(string.format("  %-14s %8.1f", zone.name, expectedIncome(zone, maxLuck, maxGrowth)))
end

print(string.format("\n%d tests OK, %d fallaron", passed, failed))
if failed > 0 then
	process.exit(1)
end
