--!strict
-- Rarezas, tamaños del huevo y variantes. Datos puros (sin APIs de Roblox).

export type Rarity = {
	id: string,
	name: string,
	tier: number, -- 0 = común ... 3 = legendario
	weight: number, -- peso base para el sorteo
	income: number, -- multiplica las monedas por segundo
	color: { number },
}

export type SizeTier = {
	id: string,
	name: string,
	chance: number, -- probabilidad base de crecer hasta este tamaño desde el anterior
	income: number,
	scale: number, -- escala visual del huevo y del animal
	color: { number },
}

export type Variant = {
	id: string,
	name: string,
	chance: number,
	income: number,
	color: { number },
}

local Rarities = {}

Rarities.list = {
	{ id = "comun", name = "Común", tier = 0, weight = 100, income = 1, color = { 210, 210, 215 } },
	{ id = "raro", name = "Raro", tier = 1, weight = 30, income = 2.5, color = { 80, 170, 255 } },
	{ id = "epico", name = "Épico", tier = 2, weight = 7, income = 6, color = { 190, 90, 255 } },
	{ id = "legendario", name = "Legendario", tier = 3, weight = 1, income = 15, color = { 255, 196, 40 } },
} :: { Rarity }

Rarities.byId = {} :: { [string]: Rarity }
for _, rarity in Rarities.list do
	Rarities.byId[rarity.id] = rarity
end

-- El huevo nace "Normal" y en cada etapa tira para ver si crece.
-- "chance" es la probabilidad de pasar del tamaño anterior a este.
Rarities.sizes = {
	{ id = "normal", name = "Normal", chance = 1, income = 1, scale = 1, color = { 255, 255, 255 } },
	{ id = "grande", name = "GRANDE", chance = 0.25, income = 2, scale = 1.35, color = { 120, 230, 120 } },
	{ id = "enorme", name = "ENORME", chance = 0.25, income = 4, scale = 1.75, color = { 90, 190, 255 } },
	{ id = "gigante", name = "GIGANTE", chance = 0.4, income = 8, scale = 2.25, color = { 200, 110, 255 } },
	{ id = "colosal", name = "COLOSAL", chance = 0.3, income = 16, scale = 2.9, color = { 255, 90, 120 } },
} :: { SizeTier }

Rarities.sizeById = {} :: { [string]: SizeTier }
Rarities.sizeIndex = {} :: { [string]: number }
for i, size in Rarities.sizes do
	Rarities.sizeById[size.id] = size
	Rarities.sizeIndex[size.id] = i
end

-- Variantes de color (se sortean aparte del tamaño).
Rarities.variants = {
	{ id = "normal", name = "", chance = 1, income = 1, color = { 255, 255, 255 } },
	{ id = "dorado", name = "Dorado", chance = 1 / 30, income = 3, color = { 255, 205, 60 } },
	{ id = "arcoiris", name = "Arcoíris", chance = 1 / 250, income = 10, color = { 255, 120, 220 } },
} :: { Variant }

Rarities.variantById = {} :: { [string]: Variant }
for _, variant in Rarities.variants do
	Rarities.variantById[variant.id] = variant
end

return Rarities
