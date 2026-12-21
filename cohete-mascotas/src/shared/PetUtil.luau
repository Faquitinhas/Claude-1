--!strict
-- Funciones de mascotas que usan servidor y cliente: ganancias, textos y
-- cómo armar el modelo 3D (escala por tamaño y colores de la variante).

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Config = script.Parent:WaitForChild("Config")
local Pets = require(Config:WaitForChild("Pets"))
local Rarities = require(Config:WaitForChild("Rarities"))
local Zones = require(Config:WaitForChild("Zones"))
local Economy = require(Config:WaitForChild("Economy"))

export type PetRecord = {
	id: string,
	size: string,
	variant: string,
	placed: boolean?,
}

local PetUtil = {}

function PetUtil.income(record: PetRecord): number
	local def = Pets.byId[record.id]
	if not def then
		return 0
	end
	local zone = Zones.byId[def.zone]
	local rarity = Rarities.byId[def.rarity]
	local size = Rarities.sizeById[record.size] or Rarities.sizes[1]
	local variant = Rarities.variantById[record.variant] or Rarities.variants[1]
	return Economy.income(zone.baseIncome, rarity.income, size.income, variant.income)
end

-- "Zorro Dorado GIGANTE"
function PetUtil.title(record: PetRecord): string
	local def = Pets.byId[record.id]
	local name = if def then def.name else record.id
	local variant = Rarities.variantById[record.variant]
	if variant and variant.name ~= "" then
		name ..= " " .. variant.name
	end
	return name
end

function PetUtil.sizeName(record: PetRecord): string
	local size = Rarities.sizeById[record.size]
	return if size then size.name else ""
end

function PetUtil.rarityColor(record: PetRecord): Color3
	local def = Pets.byId[record.id]
	local rarity = def and Rarities.byId[def.rarity]
	local c = if rarity then rarity.color else { 255, 255, 255 }
	return Color3.fromRGB(c[1], c[2], c[3])
end

function PetUtil.toColor(c: { number }): Color3
	return Color3.fromRGB(c[1], c[2], c[3])
end

local GOLD = Color3.fromRGB(255, 200, 60)

local function isDark(color: Color3): boolean
	return color.R + color.G + color.B < 0.35
end

-- Pinta el modelo según la variante (dorado o arcoíris). Los ojos (oscuros, o
-- marcados Fixed en los modelos de Blender) quedan igual.
function PetUtil.applyVariant(model: Model, variant: string)
	if variant == "normal" or variant == "" then
		return
	end
	local index = 0
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d.Transparency < 1 and not isDark(d.Color) and not d:GetAttribute("Fixed") then
			index += 1
			if variant == "dorado" then
				d.Color = d.Color:Lerp(GOLD, 0.75)
				d.Reflectance = 0.2
			elseif variant == "arcoiris" then
				local y = d.Position.Y - model:GetPivot().Position.Y
				local hue = (y * 0.12 + index * 0.07) % 1
				d.Color = Color3.fromHSV(hue, 0.55, 1)
			end
		end
	end
	local root = model.PrimaryPart
	if root then
		local sparkles = Instance.new("Sparkles")
		sparkles.SparkleColor = if variant == "dorado" then GOLD else Color3.fromRGB(255, 140, 230)
		sparkles.Parent = root
	end
end

-- Escala un modelo alrededor de su pivote. "scale" es absoluta (1 = original).
-- No usamos Model:ScaleTo porque las piezas usan SpecialMesh esféricos que ya
-- se estiran con el tamaño de la pieza.
function PetUtil.setScale(model: Model, scale: number)
	local current = (model:GetAttribute("CurrentScale") :: number?) or 1
	local k = scale / current
	if math.abs(k - 1) < 1e-4 then
		return
	end
	local pivot = model:GetPivot()
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") then
			local rel = pivot:ToObjectSpace(d.CFrame)
			d.Size *= k
			d.CFrame = pivot * (rel - rel.Position + rel.Position * k)
		elseif d:IsA("Attachment") then
			d.Position *= k
		end
	end
	model:SetAttribute("CurrentScale", scale)
end

-- Clona el modelo de la mascota desde ReplicatedStorage.Assets.Pets.
-- scale: escala final del modelo (1 = tamaño original).
function PetUtil.createModel(record: PetRecord, scale: number?): Model?
	local assets = ReplicatedStorage:FindFirstChild("Assets")
	local folder = assets and assets:FindFirstChild("Pets")
	local template = folder and folder:FindFirstChild(record.id)
	if not template or not template:IsA("Model") then
		warn("Falta el modelo de la mascota:", record.id)
		return nil
	end
	local model = template:Clone()
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") then
			d.Anchored = true
			d.CanCollide = false
			d.CanTouch = false
			d.CanQuery = false
			d.Massless = true
		end
	end
	if scale and scale ~= 1 then
		PetUtil.setScale(model, scale)
	end
	PetUtil.applyVariant(model, record.variant)
	return model
end

-- Escala de la mascota en la parcela según el tamaño del huevo.
function PetUtil.plotScale(record: PetRecord): number
	local index = Rarities.sizeIndex[record.size] or 1
	return 0.85 + (index - 1) * 0.25
end

-- Escala al salir del huevo (más grande para el festejo).
function PetUtil.revealScale(record: PetRecord): number
	local size = Rarities.sizeById[record.size]
	return 1.2 * (if size then size.scale else 1)
end

function PetUtil.oddsText(odds: number): string
	if odds < 1.5 then
		return "1 en 1"
	end
	local n = math.floor(odds + 0.5)
	local text = tostring(n)
	-- separador de miles con punto
	local formatted = string.reverse(text):gsub("(%d%d%d)", "%1."):reverse()
	formatted = string.gsub(formatted, "^%.", "")
	return "1 en " .. formatted
end

return PetUtil
