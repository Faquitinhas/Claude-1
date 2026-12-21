--!strict
-- Animales que pueden salir de los huevos, por zona. Datos puros.
-- El aspecto 3D de cada animal se genera en tools/builders/Animals.luau
-- y queda guardado como modelo en ReplicatedStorage.Assets.Pets.<id>.

export type PetDef = {
	id: string,
	name: string,
	zone: string,
	rarity: string,
	-- cómo se mueve en el corral: "walk" (por defecto), "hop", "waddle", "slide", "fly"
	gait: string?,
	-- velocidad relativa al caminar (1 = normal)
	pace: number?,
}

local Pets = {}

Pets.list = {
	-- Pradera
	{ id = "pollito", name = "Pollito", zone = "pradera", rarity = "comun", gait = "hop", pace = 0.9 },
	{ id = "conejo", name = "Conejo", zone = "pradera", rarity = "comun", gait = "hop" },
	{ id = "cerdito", name = "Cerdito", zone = "pradera", rarity = "comun" },
	{ id = "oveja", name = "Oveja", zone = "pradera", rarity = "raro", pace = 0.8 },
	{ id = "vaca", name = "Vaca", zone = "pradera", rarity = "raro", pace = 0.7 },
	{ id = "caballo", name = "Caballo", zone = "pradera", rarity = "epico", pace = 1.2 },
	{ id = "unicornio", name = "Unicornio", zone = "pradera", rarity = "legendario", pace = 1.2 },
	-- Bosque
	{ id = "ardilla", name = "Ardilla", zone = "bosque", rarity = "comun" },
	{ id = "erizo", name = "Erizo", zone = "bosque", rarity = "comun", pace = 0.8 },
	{ id = "mapache", name = "Mapache", zone = "bosque", rarity = "comun" },
	{ id = "zorro", name = "Zorro", zone = "bosque", rarity = "raro" },
	{ id = "buho", name = "Búho", zone = "bosque", rarity = "raro", gait = "hop", pace = 0.8 },
	{ id = "oso", name = "Oso", zone = "bosque", rarity = "epico", pace = 0.75 },
	{ id = "ciervo_mistico", name = "Ciervo Místico", zone = "bosque", rarity = "legendario", pace = 1.1 },
	-- Nieve
	{ id = "pinguino", name = "Pingüino", zone = "nieve", rarity = "comun", gait = "waddle", pace = 0.75 },
	{ id = "foca", name = "Foca", zone = "nieve", rarity = "comun", gait = "slide", pace = 0.6 },
	{ id = "liebre", name = "Liebre Ártica", zone = "nieve", rarity = "comun", gait = "hop", pace = 1.1 },
	{ id = "zorro_artico", name = "Zorro Ártico", zone = "nieve", rarity = "raro" },
	{ id = "morsa", name = "Morsa", zone = "nieve", rarity = "raro", gait = "slide", pace = 0.5 },
	{ id = "oso_polar", name = "Oso Polar", zone = "nieve", rarity = "epico", pace = 0.75 },
	{ id = "mamut", name = "Mamut", zone = "nieve", rarity = "legendario", pace = 0.6 },
	-- Luna
	{ id = "conejo_lunar", name = "Conejo Lunar", zone = "luna", rarity = "comun", gait = "hop" },
	{ id = "gatonauta", name = "Gatonauta", zone = "luna", rarity = "comun" },
	{ id = "slime", name = "Slime Estelar", zone = "luna", rarity = "comun", gait = "hop", pace = 0.7 },
	{ id = "perro_robot", name = "Perro Robot", zone = "luna", rarity = "raro" },
	{ id = "ajolote", name = "Ajolote Cósmico", zone = "luna", rarity = "raro", gait = "waddle", pace = 0.7 },
	{ id = "fenix", name = "Fénix Estelar", zone = "luna", rarity = "epico", gait = "fly" },
	{ id = "dragon", name = "Dragón Nebular", zone = "luna", rarity = "legendario", gait = "fly", pace = 0.9 },
} :: { PetDef }

Pets.byId = {} :: { [string]: PetDef }
Pets.byZone = {} :: { [string]: { [string]: { PetDef } } } -- zona -> rareza -> lista

for _, pet in Pets.list do
	Pets.byId[pet.id] = pet
	local zoneTable = Pets.byZone[pet.zone]
	if not zoneTable then
		zoneTable = {}
		Pets.byZone[pet.zone] = zoneTable
	end
	local rarityList = zoneTable[pet.rarity]
	if not rarityList then
		rarityList = {}
		zoneTable[pet.rarity] = rarityList
	end
	table.insert(rarityList, pet)
end

Pets.maxInventory = 60

return Pets
