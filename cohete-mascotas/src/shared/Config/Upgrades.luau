--!strict
-- Mejoras que se compran con monedas. Datos puros + fórmulas simples.

export type Upgrade = {
	id: string,
	name: string,
	description: string,
	icon: string, -- emoji que se muestra en la tienda y en los carteles
	maxLevel: number,
	baseCost: number,
	costGrowth: number,
	base: number, -- valor en nivel 0
	perLevel: number, -- cuánto suma cada nivel
	unit: string, -- cómo mostrar el valor: "m" (distancia), "x", "n"
}

local Upgrades = {}

Upgrades.list = {
	{
		id = "rope",
		name = "Cuerda",
		description = "Tirás más fuerte: el cohete llega más lejos y a zonas nuevas.",
		icon = "🪢",
		maxLevel = 10,
		baseCost = 150,
		costGrowth = 7.5,
		base = 140,
		perLevel = 58,
		unit = "m",
	},
	{
		id = "luck",
		name = "Suerte",
		description = "Más chances de animales raros y variantes de color.",
		icon = "🍀",
		maxLevel = 10,
		baseCost = 300,
		costGrowth = 5.5,
		base = 1,
		perLevel = 0.15,
		unit = "x",
	},
	{
		id = "growth",
		name = "Huevo Fértil",
		description = "El huevo tiene más chances de crecer (más grande = más plata).",
		icon = "🥚",
		maxLevel = 10,
		baseCost = 400,
		costGrowth = 5.5,
		base = 1,
		perLevel = 0.1,
		unit = "x",
	},
	{
		id = "slots",
		name = "Parcela",
		description = "Más lugares en tu parcela para animales que generan plata.",
		icon = "🐾",
		maxLevel = 7,
		baseCost = 1000,
		costGrowth = 9,
		base = 6,
		perLevel = 2,
		unit = "n",
	},
} :: { Upgrade }

Upgrades.byId = {} :: { [string]: Upgrade }
for _, upgrade in Upgrades.list do
	Upgrades.byId[upgrade.id] = upgrade
end

function Upgrades.cost(upgrade: Upgrade, level: number): number
	return math.floor(upgrade.baseCost * upgrade.costGrowth ^ level + 0.5)
end

function Upgrades.value(upgrade: Upgrade, level: number): number
	return upgrade.base + upgrade.perLevel * math.clamp(level, 0, upgrade.maxLevel)
end

return Upgrades
