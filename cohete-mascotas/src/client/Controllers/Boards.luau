--!strict
-- Carteles de mejoras del lobby: cada jugador ve su propio nivel y precio.
-- (Los SurfaceGui creados por el cliente sólo los ve ese jugador.)

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Format = require(Shared:WaitForChild("Format"))
local Config = Shared:WaitForChild("Config")
local Upgrades = require(Config:WaitForChild("Upgrades"))

local UI = require(script.Parent.Parent:WaitForChild("UI"):WaitForChild("UI"))
local Store = require(script.Parent:WaitForChild("Store"))

local Boards = {}

type BoardUi = { title: TextLabel, level: TextLabel, price: TextLabel, priceBox: Frame, upgrade: Upgrades.Upgrade }
local boards: { BoardUi } = {}

local function build(board: BasePart, upgrade: Upgrades.Upgrade)
	for _, child in board:GetChildren() do
		if child:IsA("SurfaceGui") then
			child.Enabled = false
		end
	end
	local gui = UI.new("SurfaceGui", {
		Name = "LocalBoard",
		Face = Enum.NormalId.Front,
		SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud,
		PixelsPerStud = 40,
		LightInfluence = 0,
		Parent = board,
	})
	local title = UI.label({
		Text = upgrade.icon .. " " .. string.upper(upgrade.name),
		Size = UDim2.new(0.9, 0, 0.26, 0),
		Position = UDim2.fromScale(0.05, 0.04),
		StrokeThickness = 4,
		Parent = gui,
	})
	local level = UI.label({
		Text = "",
		Size = UDim2.new(0.9, 0, 0.22, 0),
		Position = UDim2.fromScale(0.05, 0.32),
		TextColor3 = Color3.fromRGB(255, 240, 160),
		StrokeThickness = 3,
		Parent = gui,
	})
	local priceBox = UI.new("Frame", {
		Size = UDim2.fromScale(0.7, 0.3),
		Position = UDim2.fromScale(0.15, 0.6),
		BackgroundColor3 = UI.colors.white,
		Parent = gui,
	}, { UI.corner(16), UI.stroke(5), UI.gradient(UI.colors.green, UI.colors.greenDark) })
	local price = UI.label({
		Text = "",
		Size = UDim2.new(1, -20, 1, -12),
		Position = UDim2.fromOffset(10, 6),
		StrokeThickness = 4,
		Parent = priceBox,
	})
	table.insert(boards, { title = title, level = level, price = price, priceBox = priceBox, upgrade = upgrade })
end

local function unitText(upgrade: Upgrades.Upgrade, value: number): string
	if upgrade.unit == "m" then
		return math.floor(value) .. "m"
	elseif upgrade.unit == "x" then
		return Format.multiplier(value)
	end
	return tostring(math.floor(value))
end

local function refresh()
	local levels = Store.data.upgrades or {}
	for _, b in boards do
		local lvl = levels[b.upgrade.id] or 0
		local gradient = b.priceBox:FindFirstChildOfClass("UIGradient")
		if lvl >= b.upgrade.maxLevel then
			b.level.Text = unitText(b.upgrade, Upgrades.value(b.upgrade, lvl)) .. " (máx)"
			b.price.Text = "MÁXIMO"
			if gradient then
				gradient.Color = ColorSequence.new(Color3.fromRGB(190, 190, 200), Color3.fromRGB(140, 140, 150))
			end
		else
			b.level.Text = unitText(b.upgrade, Upgrades.value(b.upgrade, lvl)) .. "  >  " .. unitText(b.upgrade, Upgrades.value(b.upgrade, lvl + 1))
			local cost = Upgrades.cost(b.upgrade, lvl)
			b.price.Text = "$" .. Format.number(cost)
			if gradient then
				local affordable = Store.data.coins >= cost
				gradient.Color = if affordable
					then ColorSequence.new(UI.colors.green, UI.colors.greenDark)
					else ColorSequence.new(UI.colors.red, UI.colors.redDark)
			end
		end
	end
end

function Boards.init()
	local folder = workspace:WaitForChild("Map"):WaitForChild("Lobby"):WaitForChild("UpgradeBoards")
	for _, model in folder:GetChildren() do
		local id = model:GetAttribute("UpgradeId")
		local board = model:FindFirstChild("Board")
		local upgrade = if type(id) == "string" then Upgrades.byId[id] else nil
		if upgrade and board and board:IsA("BasePart") then
			build(board, upgrade)
		end
	end
	Store.changed:Connect(refresh)
	Store.coinsChanged:Connect(refresh)
	refresh()
end

return Boards
