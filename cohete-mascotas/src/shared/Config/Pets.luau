--!strict
-- Animales que pueden salir de los huevos, por zona. Datos puros.
-- El aspecto 3D de cada animal se genera en tools/builders/Animals.luau
-- y queda guardado como modelo en ReplicatedStorage.Assets.Pets.<id>.

export type PetDef = {
	id: string,
	name: string,
	zone: string,
	rarity: string,
}

local Pets = {}

Pets.list = {
	-- Pradera
	{ id = "pollito", name = "Pollito", zone = "pradera", rarity = "comun" },
	{ id = "conejo", name = "Conejo", zone = "pradera", rarity = "comun" },
	{ id = "cerdito", name = "Cerdito", zone = "pradera", rarity = "comun" },
	{ id = "oveja", name = "Oveja", zone = "pradera", rarity = "raro" },
	{ id = "vaca", name = "Vaca", zone = "pradera", rarity = "raro" },
	{ id = "caballo", name = "Caballo", zone = "pradera", rarity = "epico" },
	{ id = "unicornio", name = "Unicornio", zone = "pradera", rarity = "legendario" },
	-- Bosque
	{ id = "ardilla", name = "Ardilla", zone = "bosque", rarity = "comun" },
	{ id = "erizo", name = "Erizo", zone = "bosque", rarity = "comun" },
	{ id = "mapache", name = "Mapache", zone = "bosque", rarity = "comun" },
	{ id = "zorro", name = "Zorro", zone = "bosque", rarity = "raro" },
	{ id = "buho", name = "Búho", zone = "bosque", rarity = "raro" },
	{ id = "oso", name = "Oso", zone = "bosque", rarity = "epico" },
	{ id = "ciervo_mistico", name = "Ciervo Místico", zone = "bosque", rarity = "legendario" },
	-- Nieve
	{ id = "pinguino", name = "Pingüino", zone = "nieve", rarity = "comun" },
	{ id = "foca", name = "Foca", zone = "nieve", rarity = "comun" },
	{ id = "liebre", name = "Liebre Ártica", zone = "nieve", rarity = "comun" },
	{ id = "zorro_artico", name = "Zorro Ártico", zone = "nieve", rarity = "raro" },
	{ id = "morsa", name = "Morsa", zone = "nieve", rarity = "raro" },
	{ id = "oso_polar", name = "Oso Polar", zone = "nieve", rarity = "epico" },
	{ id = "mamut", name = "Mamut", zone = "nieve", rarity = "legendario" },
	-- Luna
	{ id = "conejo_lunar", name = "Conejo Lunar", zone = "luna", rarity = "comun" },
	{ id = "gatonauta", name = "Gatonauta", zone = "luna", rarity = "comun" },
	{ id = "slime", name = "Slime Estelar", zone = "luna", rarity = "comun" },
	{ id = "perro_robot", name = "Perro Robot", zone = "luna", rarity = "raro" },
	{ id = "ajolote", name = "Ajolote Cósmico", zone = "luna", rarity = "raro" },
	{ id = "fenix", name = "Fénix Estelar", zone = "luna", rarity = "epico" },
	{ id = "dragon", name = "Dragón Nebular", zone = "luna", rarity = "legendario" },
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
