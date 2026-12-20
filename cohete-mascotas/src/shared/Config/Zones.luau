--!strict
-- Zonas del cañón. Datos puros: este módulo no usa APIs de Roblox para que
-- también lo pueda leer Lune (tools/) al generar el mapa y en los tests.
--
-- El cañón sale del lobby en línea recta. Cuanto más lejos cae el cohete,
-- más avanzada es la zona y mejores son sus animales.

export type Zone = {
	id: string,
	name: string,
	order: number,
	from: number, -- distancia (studs) desde la línea de lanzamiento donde empieza
	to: number, -- distancia donde termina
	baseIncome: number, -- monedas por segundo de un animal común, normal
	floor: { { number } }, -- dos colores del piso a cuadros
	wallTop: { number },
	wallSide: { { number } },
	accent: { number },
}

local Zones = {}

Zones.list = {
	{
		id = "pradera",
		name = "Pradera",
		order = 1,
		from = 0,
		to = 180,
		baseIncome = 1,
		floor = { { 110, 220, 70 }, { 96, 204, 60 } },
		wallTop = { 104, 214, 66 },
		wallSide = { { 150, 102, 62 }, { 134, 90, 54 } },
		accent = { 255, 214, 92 },
	},
	{
		id = "bosque",
		name = "Bosque",
		order = 2,
		from = 180,
		to = 360,
		baseIncome = 5,
		floor = { { 70, 160, 70 }, { 60, 146, 62 } },
		wallTop = { 50, 128, 58 },
		wallSide = { { 110, 84, 64 }, { 96, 72, 56 } },
		accent = { 196, 128, 72 },
	},
	{
		id = "nieve",
		name = "Nieve",
		order = 3,
		from = 360,
		to = 540,
		baseIncome = 25,
		floor = { { 236, 246, 255 }, { 214, 234, 252 } },
		wallTop = { 250, 252, 255 },
		wallSide = { { 140, 190, 235 }, { 120, 172, 222 } },
		accent = { 120, 200, 255 },
	},
	{
		id = "luna",
		name = "Cráter Lunar",
		order = 4,
		from = 540,
		to = 720,
		baseIncome = 125,
		floor = { { 96, 70, 160 }, { 82, 58, 142 } },
		wallTop = { 190, 120, 255 },
		wallSide = { { 70, 50, 120 }, { 58, 40, 104 } },
		accent = { 255, 120, 230 },
	},
} :: { Zone }

Zones.byId = {} :: { [string]: Zone }
for _, zone in Zones.list do
	Zones.byId[zone.id] = zone
end

Zones.maxRange = Zones.list[#Zones.list].to
Zones.minDistance = 18 -- aunque tires muy flojo, el cohete sale un poco

function Zones.zoneAt(distance: number): Zone
	for _, zone in Zones.list do
		if distance < zone.to then
			return zone
		end
	end
	return Zones.list[#Zones.list]
end

return Zones
