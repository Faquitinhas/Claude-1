--!strict
-- Cambia los modelos hechos con piezas por los modelos 3D de Blender, si están importados.
--
-- Origen: tools/blender/modelos.py exporta assets/blender/CoheteMascotas_Modelos.fbx.
-- En Studio se importa con "Importar 3D" y el resultado se deja en ServerStorage
-- (o en ReplicatedStorage / Workspace) con el nombre "BlenderModels". También se
-- acepta el nombre del archivo importado (CoheteMascotas_Modelos, cohete_y_huevos,
-- animales_<zona>).
--
-- Nombres que escriben tools/blender/kit.py (cohete y huevos) y bichos.py (animales):
--   <id>__<n>__<RRGGBB>[__<Material>][__Limb<parte>][__Fixed]
--   <id>__Root / <id>__Up / <id>__Front  marcadores: pivote, 1 stud arriba, 1 stud adelante
-- ids: rocket, egg_<zona>, pet_<mascota>
-- Los animales vienen pintados con colores por vértice (el color del nombre es
-- FFFFFF y la pieza queda blanca para que se vean). Limb<parte> marca lo que el
-- corral mueve al caminar (FL, FR, BL, BR, L, R, WL, WR, T) y Fixed lo que no se
-- tiñe en las variantes dorada y arcoíris (ojos, nariz, boca).
--
-- Con los marcadores se recupera el sistema de coordenadas de cada modelo, así que
-- no importa cómo lo rote o escale el importador. Lo que el código usa de los modelos
-- viejos (Attachments, luces, atributos, el PrimaryPart) se copia en piezas
-- invisibles con el mismo nombre. Si no hay nada importado, quedan los de piezas.

local BlenderModels = {}

BlenderModels.SOURCE_NAMES = {
	BlenderModels = true,
	CoheteMascotas_Modelos = true,
	cohete_y_huevos = true,
	animales_pradera = true,
	animales_bosque = true,
	animales_nieve = true,
	animales_luna = true,
}

local MATERIALS: { [string]: Enum.Material } = {
	Neon = Enum.Material.Neon,
	Glass = Enum.Material.Glass,
	Ice = Enum.Material.Ice,
	Metal = Enum.Material.Metal,
	Fabric = Enum.Material.Fabric,
	Bubble = Enum.Material.Glass, -- vidrio bien transparente (casco del gatonauta)
}

local TRANSPARENCY: { [string]: number } = {
	Glass = 0.2,
	Bubble = 0.65,
}

-- hijos de una pieza vieja que no hace falta copiar (forma o uniones de la pieza)
local SKIP_CHILDREN = { "DataModelMesh", "Decal", "Texture", "SurfaceAppearance", "JointInstance", "WeldConstraint" }

type Piece = {
	part: BasePart,
	name: string,
	color: Color3?,
	material: Enum.Material,
	transparency: number,
	limb: string?,
	fixed: boolean,
}
export type Entry = { pieces: { Piece }, markers: { [string]: BasePart } }

-- "rocket__3__FF8800__Neon" → id, resto
local function splitName(name: string): (string?, string?)
	return string.match(name, "^(.-)__(.+)$")
end

local function parseColor(hex: string): Color3
	local r = tonumber(string.sub(hex, 1, 2), 16) or 255
	local g = tonumber(string.sub(hex, 3, 4), 16) or 255
	local b = tonumber(string.sub(hex, 5, 6), 16) or 255
	return Color3.fromRGB(r, g, b)
end

-- Agrupa por id todas las piezas importadas que siguen la convención de nombres.
function BlenderModels.collect(sources: { Instance }): { [string]: Entry }
	local entries: { [string]: Entry } = {}
	local function entryFor(id: string): Entry
		local entry = entries[id]
		if not entry then
			entry = { pieces = {}, markers = {} }
			entries[id] = entry
		end
		return entry
	end
	for _, source in sources do
		for _, d in source:GetDescendants() do
			if not d:IsA("BasePart") then
				continue
			end
			-- el importador a veces mete cada malla en un Model con el nombre del objeto
			local name = d.Name
			local id, rest = splitName(name)
			if not id and d.Parent and d.Parent:IsA("Model") then
				name = d.Parent.Name
				id, rest = splitName(name)
			end
			if not id or not rest then
				continue
			end
			if rest == "Root" or rest == "Up" or rest == "Front" then
				entryFor(id).markers[rest] = d
				continue
			end
			local hex = string.match(rest, "^%d+__(%x%x%x%x%x%x)")
			if not hex then
				continue
			end
			local materialName = string.match(rest, "^%d+__%x%x%x%x%x%x__(%a+)")
			if materialName and (string.sub(materialName, 1, 4) == "Limb" or materialName == "Fixed") then
				materialName = nil
			end
			table.insert(entryFor(id).pieces, {
				part = d,
				name = name,
				color = parseColor(hex),
				material = materialName and MATERIALS[materialName] or Enum.Material.SmoothPlastic,
				transparency = materialName and TRANSPARENCY[materialName] or 0,
				limb = string.match(rest, "__Limb(%u+)"),
				fixed = string.find(rest, "__Fixed", 1, true) ~= nil,
			})
		end
	end
	return entries
end

-- Sistema de coordenadas del modelo según sus marcadores, y cuántos studs del
-- mundo importado mide 1 stud del modelo.
function BlenderModels.basis(markers: { [string]: BasePart }): (CFrame?, number)
	local root, up, front = markers.Root, markers.Up, markers.Front
	if not (root and up and front) then
		return nil, 1
	end
	local origin = root.CFrame.Position
	local upVec = up.CFrame.Position - origin
	local scale = upVec.Magnitude
	if scale < 1e-4 then
		return nil, 1
	end
	local y = upVec.Unit
	local f = front.CFrame.Position - origin
	f -= y * f:Dot(y)
	if f.Magnitude < 1e-4 then
		return nil, 1
	end
	local z = -f.Unit -- el frente del modelo es -Z
	local x = y:Cross(z)
	return CFrame.fromMatrix(origin, x, y, z), scale
end

local function pivotOf(model: Model): CFrame
	local primary = model.PrimaryPart
	if primary then
		return primary.CFrame
	end
	return model.WorldPivot
end

local function holder(name: string, cf: CFrame, size: Vector3, parent: Instance): BasePart
	local filler = Instance.new("Part")
	filler.Name = name
	filler.Size = size
	filler.CFrame = cf
	filler.Transparency = 1
	filler.Anchored = true
	filler.CanCollide = false
	filler.CanTouch = false
	filler.CanQuery = false
	filler.CastShadow = false
	filler.Massless = true
	filler.Parent = parent
	return filler
end

local function shouldCopy(child: Instance): boolean
	if child:IsA("BasePart") then
		return false
	end
	for _, class in SKIP_CHILDREN do
		if child:IsA(class) then
			return false
		end
	end
	return true
end

-- Punto más alto del modelo medido desde el pivote (para el atributo Height).
local function topAbove(parts: { BasePart }, pivot: CFrame): number
	local top = 0
	for _, part in parts do
		local half = part.Size / 2
		for _, sx in { -1, 1 } do
			for _, sy in { -1, 1 } do
				for _, sz in { -1, 1 } do
					local corner = part.CFrame:PointToWorldSpace(Vector3.new(half.X * sx, half.Y * sy, half.Z * sz))
					top = math.max(top, pivot:PointToObjectSpace(corner).Y)
				end
			end
		end
	end
	return top
end

-- Arma el modelo nuevo a partir del viejo (mismo nombre, pivote y atributos).
function BlenderModels.rebuild(old: Model, entry: Entry): Model?
	local basis, scale = BlenderModels.basis(entry.markers)
	if not basis or #entry.pieces == 0 then
		return nil
	end
	local pivot = pivotOf(old)
	local model = Instance.new("Model")
	model.Name = old.Name
	for key, value in old:GetAttributes() do
		model:SetAttribute(key, value)
	end

	local meshes = {}
	for _, piece in entry.pieces do
		local source = piece.part
		local part = source:Clone()
		part.Name = piece.name
		for _, child in part:GetChildren() do
			child:Destroy()
		end
		local rel = basis:ToObjectSpace(source.CFrame)
		part.Size = source.Size / scale
		part.CFrame = pivot * (rel - rel.Position + rel.Position / scale)
		if part:IsA("MeshPart") then
			part.TextureID = ""
		end
		part.Color = piece.color or part.Color
		part.Material = piece.material
		part.Transparency = piece.transparency
		if piece.limb then
			part:SetAttribute("Limb", piece.limb)
		end
		if piece.fixed then
			part:SetAttribute("Fixed", true)
		end
		part.Reflectance = 0
		part.Anchored = true
		part.CanCollide = false
		part.CanTouch = false
		part.CanQuery = false
		part.Massless = true
		part.CastShadow = true
		part.Parent = model
		table.insert(meshes, part)
	end

	-- piezas viejas que el código busca por nombre o que llevan cosas adentro
	local primaryName = old.PrimaryPart and old.PrimaryPart.Name or "Root"
	local primary: BasePart? = nil
	for _, d in old:GetDescendants() do
		if not d:IsA("BasePart") then
			continue
		end
		local extras = {}
		for _, child in d:GetChildren() do
			if shouldCopy(child) then
				table.insert(extras, child)
			end
		end
		local isPrimary = d == old.PrimaryPart
		if not isPrimary and #extras == 0 then
			continue
		end
		local size = if d.Transparency >= 1 then d.Size else Vector3.new(0.4, 0.4, 0.4)
		local part = holder(d.Name, d.CFrame, size, model)
		for _, child in extras do
			child:Clone().Parent = part
		end
		if isPrimary then
			primary = part
		end
	end
	if not primary then
		primary = holder(primaryName, pivot, Vector3.new(0.4, 0.4, 0.4), model)
	end
	model.PrimaryPart = primary

	if old:GetAttribute("Height") ~= nil then
		model:SetAttribute("Height", math.floor(topAbove(meshes, pivot) * 100 + 0.5) / 100)
	end
	model:SetAttribute("Source", "Blender")
	return model
end

-- Dónde va cada id dentro de ReplicatedStorage.Assets.
function BlenderModels.templateFor(assets: Instance, id: string): Model?
	local found: Instance? = nil
	if id == "rocket" then
		found = assets:FindFirstChild("Rocket")
	elseif string.sub(id, 1, 4) == "egg_" then
		local eggs = assets:FindFirstChild("Eggs")
		found = eggs and eggs:FindFirstChild(string.sub(id, 5))
	elseif string.sub(id, 1, 4) == "pet_" then
		local pets = assets:FindFirstChild("Pets")
		found = pets and pets:FindFirstChild(string.sub(id, 5))
	end
	if found and found:IsA("Model") then
		return found
	end
	return nil
end

-- Reemplaza las plantillas de Assets. Devuelve los modelos nuevos por id.
function BlenderModels.replaceTemplates(sources: { Instance }, assets: Instance): { [string]: Model }
	local replaced: { [string]: Model } = {}
	for id, entry in BlenderModels.collect(sources) do
		local old = BlenderModels.templateFor(assets, id)
		if not old then
			warn("[Blender] no hay plantilla para", id)
			continue
		end
		local model = BlenderModels.rebuild(old, entry)
		if not model then
			warn("[Blender] faltan marcadores o mallas en", id)
			continue
		end
		local parent = old.Parent
		old:Destroy()
		model.Parent = parent
		replaced[id] = model
	end
	return replaced
end

local function findSources(containers: { Instance }): { Instance }
	local found = {}
	for _, container in containers do
		for _, child in container:GetChildren() do
			if BlenderModels.SOURCE_NAMES[child.Name] then
				table.insert(found, child)
			end
		end
	end
	return found
end

-- Punto de entrada del servidor: se llama antes de iniciar los servicios.
function BlenderModels.apply(): number
	local ReplicatedStorage = game:GetService("ReplicatedStorage")
	local ServerStorage = game:GetService("ServerStorage")
	local sources = findSources({ ServerStorage, ReplicatedStorage, workspace })
	local assets = ReplicatedStorage:FindFirstChild("Assets")
	if #sources == 0 or not assets then
		return 0
	end
	local replaced = BlenderModels.replaceTemplates(sources, assets)

	-- la estatua del lobby también usa el cohete nuevo
	local rocket = replaced.rocket
	local map = workspace:FindFirstChild("Map")
	local statue = map and map:FindFirstChild("RocketStatue", true)
	local big = statue and statue:FindFirstChild("BigRocket")
	if rocket and big and big:IsA("Model") then
		local copy = rocket:Clone()
		copy.Name = "BigRocket"
		copy:PivotTo(big:GetPivot())
		copy:ScaleTo(3.2)
		copy.Parent = big.Parent
		big:Destroy()
	end

	-- lo importado en Workspace no tiene que quedar a la vista
	for _, source in sources do
		if source:IsDescendantOf(workspace) then
			source:Destroy()
		end
	end

	local count = 0
	for _ in replaced do
		count += 1
	end
	print(string.format("[Blender] %d modelos 3D reemplazaron a los de piezas", count))
	return count
end

return BlenderModels
