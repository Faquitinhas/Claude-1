--!strict
-- Fórmulas de la economía. Puras: reciben los datos de configuración como
-- parámetros para poder probarlas con Lune (tools/tests) sin Roblox.

local Economy = {}

Economy.perfectThreshold = 0.9 -- desde acá la tirada cuenta como "¡PERFECTO!"
Economy.perfectLuck = 1.5 -- suerte extra con tirada perfecta
Economy.perfectGrowth = 1.25 -- chance extra de que el huevo crezca
Economy.maxGrowthChance = 0.85 -- tope por etapa para que nunca sea seguro
Economy.hatchBonusSeconds = 15 -- al abrir el huevo cobrás 15 s de lo que genera
Economy.sellSeconds = 60 -- vender un animal paga 60 s de lo que genera
Economy.incomeTick = 1 -- cada cuántos segundos se cobra la parcela

-- Distancia del cohete según la barra (0..1) y el alcance de la cuerda.
function Economy.launchDistance(power: number, ropeRange: number, minDistance: number, mapMax: number): (number, boolean)
	power = math.clamp(power, 0, 1)
	local perfect = power >= Economy.perfectThreshold
	local range = math.min(ropeRange, mapMax)
	local distance = minDistance + (range - minDistance) * power
	return math.clamp(distance, minDistance, mapMax), perfect
end

-- Monedas por segundo que genera un animal en la parcela.
function Economy.income(zoneBase: number, rarityIncome: number, sizeIncome: number, variantIncome: number): number
	return zoneBase * rarityIncome * sizeIncome * variantIncome
end

-- Pesos de rareza ajustados por suerte: las rarezas altas suben más.
function Economy.rarityWeights(rarities: { { id: string, tier: number, weight: number } }, luck: number): { [string]: number }
	local weights = {}
	for _, rarity in rarities do
		weights[rarity.id] = rarity.weight * luck ^ rarity.tier
	end
	return weights
end

-- Elige una clave de una tabla de pesos con un número aleatorio 0..1.
function Economy.pickWeighted(weights: { [string]: number }, order: { string }, roll: number): string
	local total = 0
	for _, key in order do
		total += weights[key] or 0
	end
	local target = roll * total
	local acc = 0
	for _, key in order do
		acc += weights[key] or 0
		if target <= acc then
			return key
		end
	end
	return order[#order]
end

function Economy.weightShare(weights: { [string]: number }, key: string): number
	local total = 0
	for _, w in weights do
		total += w
	end
	if total <= 0 then
		return 0
	end
	return (weights[key] or 0) / total
end

-- Probabilidades de crecer en cada etapa (índice 1 = Normal, siempre 1).
function Economy.growthChances(sizes: { { chance: number } }, growthMult: number): { number }
	local chances = {}
	for i, size in sizes do
		if i == 1 then
			chances[i] = 1
		else
			chances[i] = math.min(size.chance * growthMult, Economy.maxGrowthChance)
		end
	end
	return chances
end

-- Tira las etapas en orden; devuelve hasta qué tamaño llegó (índice).
-- rolls: números 0..1, uno por etapa a partir de la 2.
function Economy.rollSize(chances: { number }, rolls: { number }): number
	local index = 1
	for i = 2, #chances do
		local roll = rolls[i - 1] or 1
		if roll < chances[i] then
			index = i
		else
			break
		end
	end
	return index
end

-- "1 en N" de llegar al menos a ese tamaño.
function Economy.sizeOdds(chances: { number }, index: number): number
	local p = 1
	for i = 2, index do
		p *= chances[i]
	end
	return 1 / p
end

-- Variante de color: primero la más rara.
function Economy.rollVariant(variants: { { id: string, chance: number } }, luck: number, roll: number): (string, number)
	local acc = 0
	for i = #variants, 2, -1 do
		local p = math.min(variants[i].chance * luck, 0.5)
		if roll < acc + p then
			return variants[i].id, p
		end
		acc += p
	end
	return variants[1].id, 1 - acc
end

return Economy
