--!strict
-- Paneles: Animales (inventario y parcela), Mejoras e Índice.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Pets = require(Config:WaitForChild("Pets"))
local Rarities = require(Config:WaitForChild("Rarities"))
local Upgrades = require(Config:WaitForChild("Upgrades"))
local Zones = require(Config:WaitForChild("Zones"))

local UI = require(script.Parent.Parent:WaitForChild("UI"):WaitForChild("UI"))
local Store = require(script.Parent:WaitForChild("Store"))
local Sound = require(script.Parent:WaitForChild("Sound"))
local Viewport = require(script.Parent:WaitForChild("Viewport"))
local Hud = require(script.Parent:WaitForChild("Hud"))

local Panels = {}

local panels: { [string]: Frame } = {}
local refreshers: { [string]: () -> () } = {}
local current: string? = nil

local function close()
	if current and panels[current] then
		panels[current].Visible = false
	end
	current = nil
end

function Panels.open(name: string)
	if current == name then
		close()
		return
	end
	close()
	local frame = panels[name]
	if not frame then
		return
	end
	current = name
	Sound.play("ui_open")
	if refreshers[name] then
		refreshers[name]()
	end
	UI.pop(frame)
end

function Panels.close()
	close()
end

local function formatUpgradeValue(upgrade: Upgrades.Upgrade, value: number): string
	if upgrade.unit == "m" then
		return math.floor(value) .. "m"
	elseif upgrade.unit == "x" then
		return Format.multiplier(value)
	end
	return tostring(math.floor(value))
end

---------------------------------------------------------------------------
-- Animales
---------------------------------------------------------------------------
local function buildAnimals(gui: ScreenGui)
	local frame, content = UI.panel({
		Title = "🐾 Mis Animales",
		Size = UDim2.fromOffset(440, 560),
		Position = UDim2.new(1, -16, 0.5, 0),
		AnchorPoint = Vector2.new(1, 0.5),
		Parent = gui,
		OnClose = close,
	})
	panels.animals = frame
	local header = UI.label({
		Text = "En tu parcela 0/6",
		Size = UDim2.new(1, 0, 0, 30),
		TextColor3 = UI.colors.ink,
		NoStroke = true,
		TextXAlignment = Enum.TextXAlignment.Left,
		Parent = content,
	})
	local list = UI.new("ScrollingFrame", {
		Size = UDim2.new(1, 0, 1, -100),
		Position = UDim2.fromOffset(0, 36),
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		ScrollBarThickness = 8,
		AutomaticCanvasSize = Enum.AutomaticSize.Y,
		CanvasSize = UDim2.new(),
		Parent = content,
	}, {
		UI.new("UIListLayout", { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder }),
		UI.new("UIPadding", { PaddingRight = UDim.new(0, 10), PaddingTop = UDim.new(0, 4), PaddingLeft = UDim.new(0, 4) }),
	})
	UI.button({
		Text = "⭐ COLOCAR LOS MEJORES",
		Size = UDim2.new(1, 0, 0, 54),
		Position = UDim2.new(0, 0, 1, 0),
		AnchorPoint = Vector2.new(0, 1),
		Parent = content,
		OnClick = function()
			Sound.play("ui_click")
			Net.event("EquipBest"):FireServer()
		end,
	})
	local empty = UI.label({
		Text = "Todavía no tenés animales.\n¡Andá a una plataforma y lanzá un cohete!",
		Size = UDim2.new(1, -20, 0, 80),
		Position = UDim2.new(0, 10, 0.3, 0),
		TextColor3 = UI.colors.ink,
		NoStroke = true,
		Parent = content,
	})

	local lastSignature = ""
	refreshers.animals = function()
		local pets = table.clone(Store.data.pets or {})
		table.sort(pets, function(a, b)
			if a.placed ~= b.placed then
				return a.placed
			end
			if a.income ~= b.income then
				return a.income > b.income
			end
			return a.uid < b.uid
		end)
		local placed = 0
		local parts = {}
		for _, pet in pets do
			if pet.placed then
				placed += 1
			end
			table.insert(parts, pet.uid .. (if pet.placed then "+" else "-"))
		end
		local slots = Upgrades.value(Upgrades.byId.slots, (Store.data.upgrades or {}).slots or 0)
		header.Text = string.format("En tu parcela %d/%d   ·   Total %d", placed, slots, #pets)
		empty.Visible = #pets == 0
		local signature = table.concat(parts, ",")
		if signature == lastSignature then
			return
		end
		lastSignature = signature
		for _, child in list:GetChildren() do
			if child:IsA("Frame") then
				child:Destroy()
			end
		end
		for order, pet in pets do
			local rarityColor = PetUtil.rarityColor(pet)
			local row = UI.new("Frame", {
				Size = UDim2.new(1, 0, 0, 84),
				BackgroundColor3 = if pet.placed then Color3.fromRGB(225, 255, 215) else UI.colors.white,
				LayoutOrder = order,
				Parent = list,
			}, {
				UI.corner(12),
				UI.stroke(3, rarityColor),
			})
			local icon = UI.new("ViewportFrame", {
				Size = UDim2.fromOffset(72, 72),
				Position = UDim2.fromOffset(6, 6),
				BackgroundColor3 = Color3.fromRGB(235, 240, 255),
				Parent = row,
			}, { UI.corner(10) })
			Viewport.pet(icon, pet)
			local def = Pets.byId[pet.id]
			local rarity = def and Rarities.byId[def.rarity]
			local sizeText = PetUtil.sizeName(pet)
			UI.label({
				Text = PetUtil.title(pet),
				Size = UDim2.new(1, -200, 0, 28),
				Position = UDim2.fromOffset(86, 6),
				TextXAlignment = Enum.TextXAlignment.Left,
				TextColor3 = rarityColor,
				Parent = row,
			})
			UI.label({
				Text = (if rarity then rarity.name else "") .. (if sizeText ~= "Normal" then " · " .. sizeText else ""),
				Size = UDim2.new(1, -200, 0, 20),
				Position = UDim2.fromOffset(86, 34),
				TextXAlignment = Enum.TextXAlignment.Left,
				TextColor3 = UI.colors.ink,
				NoStroke = true,
				Parent = row,
			})
			UI.label({
				Text = "$" .. Format.number(pet.income) .. "/s",
				Size = UDim2.new(1, -200, 0, 22),
				Position = UDim2.fromOffset(86, 56),
				TextXAlignment = Enum.TextXAlignment.Left,
				TextColor3 = Color3.fromRGB(70, 200, 70),
				Parent = row,
			})
			UI.button({
				Text = if pet.placed then "Quitar" else "Colocar",
				Color = if pet.placed then UI.colors.blue else UI.colors.green,
				ColorDark = if pet.placed then UI.colors.blueDark else UI.colors.greenDark,
				Size = UDim2.fromOffset(100, 34),
				Position = UDim2.new(1, -8, 0, 6),
				AnchorPoint = Vector2.new(1, 0),
				Parent = row,
				OnClick = function()
					Sound.play("ui_click")
					Net.event(if pet.placed then "UnequipPet" else "EquipPet"):FireServer(pet.uid)
				end,
			})
			local confirm = false
			local sell
			sell = UI.button({
				Text = "Vender",
				Color = UI.colors.red,
				ColorDark = UI.colors.redDark,
				Size = UDim2.fromOffset(100, 34),
				Position = UDim2.new(1, -8, 1, -6),
				AnchorPoint = Vector2.new(1, 1),
				Parent = row,
				OnClick = function()
					Sound.play("ui_click")
					if not confirm then
						confirm = true
						UI.setButtonText(sell, "¿Seguro?")
						task.delay(2.5, function()
							confirm = false
							if sell.Parent then
								UI.setButtonText(sell, "Vender")
							end
						end)
						return
					end
					Net.event("SellPet"):FireServer(pet.uid)
				end,
			})
		end
	end
end

---------------------------------------------------------------------------
-- Mejoras
---------------------------------------------------------------------------
-- Ícono 3D de cada mejora (modelos de Assets.Icons, o el huevo de la pradera).
local UPGRADE_ICONS = {
	rope = "Rope",
	luck = "Clover",
	growth = "egg:pradera",
	slots = "House",
}

local function buildUpgrades(gui: ScreenGui)
	local frame, content = UI.panel({
		Title = "⬆️ Mejoras",
		Size = UDim2.fromOffset(560, 520),
		Parent = gui,
		Color = UI.colors.green,
		OnClose = close,
	})
	panels.upgrades = frame
	UI.new("UIListLayout", { Padding = UDim.new(0, 12), SortOrder = Enum.SortOrder.LayoutOrder, Parent = content })
	local rows = {}
	for order, upgrade in Upgrades.list do
		local holder = UI.new("Frame", {
			Size = UDim2.new(1, 0, 0, 96),
			LayoutOrder = order,
			Parent = content,
		})
		local row = UI.slab(holder, UI.colors.white, Color3.fromRGB(215, 200, 170), 14, 5)
		local iconView = UI.new("ViewportFrame", {
			Name = "Icon",
			Size = UDim2.fromOffset(84, 84),
			Position = UDim2.fromOffset(4, 6),
			BackgroundTransparency = 1,
			Parent = row,
		})
		Viewport.icon(iconView, UPGRADE_ICONS[upgrade.id] or "Arrow", { fov = 30, yaw = 26, pitch = 14, fill = 0.7 })
		local title = UI.label({
			Text = upgrade.name,
			Size = UDim2.new(1, -260, 0, 30),
			Position = UDim2.fromOffset(88, 8),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextColor3 = UI.colors.ink,
			NoStroke = true,
			Parent = row,
		})
		UI.label({
			Text = upgrade.description,
			Size = UDim2.new(1, -260, 0, 36),
			Position = UDim2.fromOffset(88, 38),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextColor3 = Color3.fromRGB(90, 90, 110),
			NoStroke = true,
			TextWrapped = true,
			Parent = row,
		})
		local value = UI.label({
			Text = "",
			Size = UDim2.new(1, -260, 0, 20),
			Position = UDim2.fromOffset(88, 74),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextColor3 = Color3.fromRGB(60, 170, 60),
			NoStroke = true,
			Parent = row,
		})
		local buy = UI.button({
			Text = "",
			Size = UDim2.fromOffset(150, 60),
			Position = UDim2.new(1, -12, 0.5, 0),
			AnchorPoint = Vector2.new(1, 0.5),
			Parent = row,
			OnClick = function()
				Sound.play("ui_click")
				Net.event("BuyUpgrade"):FireServer(upgrade.id)
			end,
		})
		rows[upgrade.id] = { title = title, value = value, buy = buy }
	end
	refreshers.upgrades = function()
		local levels = Store.data.upgrades or {}
		for _, upgrade in Upgrades.list do
			local row = rows[upgrade.id]
			local level = levels[upgrade.id] or 0
			row.title.Text = string.format("%s  (Nv %d/%d)", upgrade.name, level, upgrade.maxLevel)
			local now = Upgrades.value(upgrade, level)
			if level >= upgrade.maxLevel then
				row.value.Text = formatUpgradeValue(upgrade, now) .. "  (máximo)"
				UI.setButtonText(row.buy, "MÁXIMO")
				UI.setButtonColor(row.buy, Color3.fromRGB(190, 190, 200), Color3.fromRGB(140, 140, 150))
			else
				local nextValue = Upgrades.value(upgrade, level + 1)
				row.value.Text = formatUpgradeValue(upgrade, now) .. "  →  " .. formatUpgradeValue(upgrade, nextValue)
				local cost = Upgrades.cost(upgrade, level)
				UI.setButtonText(row.buy, "$" .. Format.number(cost))
				if Store.data.coins >= cost then
					UI.setButtonColor(row.buy, UI.colors.green, UI.colors.greenDark)
				else
					UI.setButtonColor(row.buy, Color3.fromRGB(190, 190, 200), Color3.fromRGB(140, 140, 150))
				end
			end
		end
	end
end

---------------------------------------------------------------------------
-- Índice
---------------------------------------------------------------------------
local function buildIndex(gui: ScreenGui)
	local frame, content = UI.panel({
		Title = "📖 Índice de Animales",
		Size = UDim2.fromOffset(700, 560),
		Parent = gui,
		Color = UI.colors.blue,
		OnClose = close,
	})
	panels.index = frame
	local progress = UI.label({
		Text = "",
		Size = UDim2.new(1, 0, 0, 28),
		TextColor3 = UI.colors.ink,
		NoStroke = true,
		Parent = content,
	})
	local scroll = UI.new("ScrollingFrame", {
		Size = UDim2.new(1, 0, 1, -36),
		Position = UDim2.fromOffset(0, 34),
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		ScrollBarThickness = 8,
		AutomaticCanvasSize = Enum.AutomaticSize.Y,
		CanvasSize = UDim2.new(),
		Parent = content,
	}, {
		UI.new("UIListLayout", { Padding = UDim.new(0, 10), SortOrder = Enum.SortOrder.LayoutOrder }),
	})
	local cells: { [string]: { view: ViewportFrame, label: TextLabel } } = {}
	for order, zone in Zones.list do
		local section = UI.new("Frame", {
			Size = UDim2.new(1, -12, 0, 170),
			BackgroundTransparency = 1,
			LayoutOrder = order,
			Parent = scroll,
		})
		UI.label({
			Text = zone.name .. "  (" .. zone.from .. "–" .. zone.to .. "m)",
			Size = UDim2.new(1, 0, 0, 28),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextColor3 = PetUtil.toColor(zone.accent),
			Parent = section,
		})
		local grid = UI.new("Frame", {
			Size = UDim2.new(1, 0, 0, 136),
			Position = UDim2.fromOffset(0, 32),
			BackgroundTransparency = 1,
			Parent = section,
		}, {
			UI.new("UIGridLayout", {
				CellSize = UDim2.fromOffset(88, 130),
				CellPadding = UDim2.fromOffset(6, 6),
				SortOrder = Enum.SortOrder.LayoutOrder,
			}),
		})
		local i = 0
		for _, rarity in Rarities.list do
			for _, def in (Pets.byZone[zone.id] or {})[rarity.id] or {} do
				i += 1
				local cell = UI.new("Frame", {
					BackgroundColor3 = UI.colors.white,
					LayoutOrder = i,
					Parent = grid,
				}, { UI.corner(10), UI.stroke(3, PetUtil.toColor(rarity.color)) })
				local view = UI.new("ViewportFrame", {
					Size = UDim2.new(1, -8, 0, 84),
					Position = UDim2.fromOffset(4, 4),
					BackgroundTransparency = 1,
					Parent = cell,
				})
				local label = UI.label({
					Text = "???",
					Size = UDim2.new(1, -6, 0, 36),
					Position = UDim2.fromOffset(3, 90),
					TextColor3 = PetUtil.toColor(rarity.color),
					StrokeThickness = 1.5,
					Parent = cell,
				})
				cells[def.id] = { view = view, label = label }
			end
		end
	end
	local built: { [string]: boolean? } = {}
	refreshers.index = function()
		local found = 0
		for id, cell in cells do
			local known = (Store.data.index or {})[id] == true
			if known then
				found += 1
			end
			local state = if known then true else false
			if built[id] ~= state then
				built[id] = state
				Viewport.pet(cell.view, { id = id, size = "normal", variant = "normal" }, not known)
				cell.label.Text = if known then Pets.byId[id].name else "???"
			end
		end
		progress.Text = string.format("Descubiertos: %d / %d", found, #Pets.list)
	end
end

function Panels.init()
	local gui = Hud.gui :: ScreenGui
	buildAnimals(gui)
	buildUpgrades(gui)
	buildIndex(gui)
	Hud.openPanel = Panels.open
	Store.changed:Connect(function()
		if current and refreshers[current] then
			refreshers[current]()
		end
	end)
	Store.coinsChanged:Connect(function()
		if current == "upgrades" then
			refreshers.upgrades()
		end
	end)
	-- abrir paneles desde el mundo (por ejemplo, tocando un cartel)
	Panels.refreshAll = function()
		for _, fn in refreshers do
			fn()
		end
	end
end

Panels.refreshAll = nil :: (() -> ())?

return Panels
