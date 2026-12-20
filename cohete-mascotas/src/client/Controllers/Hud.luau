--!strict
-- HUD principal: monedas, ingreso por segundo, botones laterales y avisos.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))

local UI = require(script.Parent.Parent:WaitForChild("UI"):WaitForChild("UI"))
local Store = require(script.Parent:WaitForChild("Store"))
local Sound = require(script.Parent:WaitForChild("Sound"))
local Viewport = require(script.Parent:WaitForChild("Viewport"))

local player = Players.LocalPlayer

local Hud = {}

Hud.gui = nil :: ScreenGui?
Hud.openPanel = nil :: ((string) -> ())?

local sideButtons: Frame
local coinsLabel: TextLabel
local incomeLabel: TextLabel
local toastHolder: Frame
local shownCoins = 0

local KIND_COLORS = {
	info = { UI.colors.blue, UI.colors.blueDark },
	success = { UI.colors.green, UI.colors.greenDark },
	coins = { UI.colors.yellow, UI.colors.yellowDark },
	warn = { UI.colors.yellow, UI.colors.yellowDark },
	error = { UI.colors.red, UI.colors.redDark },
	rare = { UI.colors.purple, UI.colors.purpleDark },
}

function Hud.toast(text: string, kind: string?)
	local colors = KIND_COLORS[kind or "info"] or KIND_COLORS.info
	local toast = UI.new("Frame", {
		Size = UDim2.new(1, 0, 0, 44),
		Parent = toastHolder,
	})
	local face = UI.slab(toast, colors[1], colors[2], 14, 4)
	UI.label({ Text = text, Size = UDim2.new(1, -20, 1, -10), Position = UDim2.fromOffset(10, 5), Parent = face })
	local scale = UI.new("UIScale", { Scale = 0.6, Parent = toast })
	TweenService:Create(scale, TweenInfo.new(0.25, Enum.EasingStyle.Back), { Scale = 1 }):Play()
	if kind == "error" then
		Sound.play("error")
	elseif kind == "rare" then
		Sound.play("rare")
	end
	task.delay(if kind == "rare" then 6 else 3.2, function()
		TweenService:Create(scale, TweenInfo.new(0.2), { Scale = 0 }):Play()
		task.wait(0.2)
		toast:Destroy()
	end)
end

function Hud.setSideVisible(visible: boolean)
	if sideButtons then
		sideButtons.Visible = visible
	end
end

-- Botón cuadrado del costado con un ícono 3D (modelo de Assets).
local function sideButton(text: string, icon: string, color: Color3, dark: Color3, order: number, onClick: () -> ())
	local _, view = UI.iconButton({
		Text = text,
		Color = color,
		ColorDark = dark,
		Size = 84,
		LayoutOrder = order,
		Parent = sideButtons,
		OnClick = function()
			Sound.play("ui_click")
			onClick()
		end,
	})
	Viewport.icon(view, icon, { fov = 30, yaw = 24, pitch = 16, fill = 0.72 })
end

local function animateCoins()
	local target = Store.data.coins
	local start = shownCoins
	local t0 = os.clock()
	task.spawn(function()
		while os.clock() - t0 < 0.35 do
			local a = (os.clock() - t0) / 0.35
			shownCoins = start + (target - start) * a
			coinsLabel.Text = "$" .. Format.number(shownCoins)
			task.wait()
		end
		shownCoins = target
		coinsLabel.Text = "$" .. Format.number(target)
	end)
	incomeLabel.Text = "+$" .. Format.number(Store.data.income) .. "/s"
end

function Hud.init()
	local gui = UI.new("ScreenGui", {
		Name = "Game",
		ResetOnSpawn = false,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		Parent = player:WaitForChild("PlayerGui"),
	})
	Hud.gui = gui

	-- monedas (abajo a la izquierda): moneda 3D sobre una pastilla oscura
	local coinsFrame = UI.new("Frame", {
		Name = "Coins",
		Size = UDim2.fromOffset(290, 92),
		Position = UDim2.new(0, 16, 1, -22),
		AnchorPoint = Vector2.new(0, 1),
		BackgroundTransparency = 1,
		Parent = gui,
	})
	local pill = UI.new("Frame", {
		Name = "Pill",
		Size = UDim2.new(1, -44, 0, 66),
		Position = UDim2.fromOffset(44, 14),
		Parent = coinsFrame,
	})
	local pillFace = UI.slab(pill, Color3.fromRGB(70, 80, 150), Color3.fromRGB(25, 28, 70), 33, 5)
	local coinView = UI.new("ViewportFrame", {
		Name = "Coin",
		Size = UDim2.fromOffset(92, 92),
		BackgroundTransparency = 1,
		ZIndex = 2,
		Parent = coinsFrame,
	})
	Viewport.icon(coinView, "Coin", { fov = 30, yaw = 28, pitch = 10, fill = 0.62 })
	coinsLabel = UI.label({
		Text = "$0",
		Size = UDim2.new(1, -66, 0, 38),
		Position = UDim2.fromOffset(56, 2),
		TextXAlignment = Enum.TextXAlignment.Left,
		TextColor3 = Color3.fromRGB(255, 225, 90),
		StrokeThickness = 3,
		Parent = pillFace,
	})
	incomeLabel = UI.label({
		Text = "+$0/s",
		Size = UDim2.new(1, -66, 0, 22),
		Position = UDim2.fromOffset(58, 40),
		TextXAlignment = Enum.TextXAlignment.Left,
		TextColor3 = Color3.fromRGB(150, 255, 140),
		Parent = pillFace,
	})

	-- botones laterales
	sideButtons = UI.new("Frame", {
		Name = "Side",
		Size = UDim2.fromOffset(180, 312),
		Position = UDim2.new(0, 16, 0.5, -20),
		AnchorPoint = Vector2.new(0, 0.5),
		BackgroundTransparency = 1,
		Parent = gui,
	}, {
		UI.new("UIGridLayout", {
			CellSize = UDim2.fromOffset(84, 84),
			CellPadding = UDim2.fromOffset(12, 28),
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})
	local function open(name: string)
		return function()
			if Hud.openPanel then
				Hud.openPanel(name)
			end
		end
	end
	sideButton("Animales", "pet:zorro", UI.colors.yellow, UI.colors.yellowDark, 1, open("animals"))
	sideButton("Mejoras", "Arrow", UI.colors.green, UI.colors.greenDark, 2, open("upgrades"))
	sideButton("Índice", "Book", UI.colors.blue, UI.colors.blueDark, 3, open("index"))
	sideButton("Parcela", "House", UI.colors.purple, UI.colors.purpleDark, 4, function()
		Net.event("Teleport"):FireServer("home")
	end)
	sideButton("Lanzar", "rocket", UI.colors.red, UI.colors.redDark, 5, function()
		Net.event("Teleport"):FireServer("pads")
	end)

	-- sonido on/off (arriba a la derecha)
	local soundButton
	soundButton = UI.button({
		Text = "🔊",
		Color = UI.colors.white,
		ColorDark = Color3.fromRGB(200, 200, 210),
		Size = UDim2.fromOffset(52, 52),
		Position = UDim2.new(1, -16, 0, 60),
		AnchorPoint = Vector2.new(1, 0),
		Parent = gui,
		OnClick = function()
			Sound.enabled = not Sound.enabled
			UI.setButtonText(soundButton, if Sound.enabled then "🔊" else "🔇")
			Net.event("SetSetting"):FireServer("sfx", Sound.enabled)
		end,
	})

	-- avisos (arriba al centro)
	toastHolder = UI.new("Frame", {
		Name = "Toasts",
		Size = UDim2.fromOffset(520, 300),
		Position = UDim2.new(0.5, 0, 0, 70),
		AnchorPoint = Vector2.new(0.5, 0),
		BackgroundTransparency = 1,
		Parent = gui,
	}, {
		UI.new("UIListLayout", {
			Padding = UDim.new(0, 12),
			HorizontalAlignment = Enum.HorizontalAlignment.Center,
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})

	Store.coinsChanged:Connect(animateCoins)
	Store.changed:Connect(function()
		if Store.data.settings and Store.data.settings.sfx == false then
			Sound.enabled = false
			UI.setButtonText(soundButton, "🔇")
		end
	end)
	Net.event("Notify").OnClientEvent:Connect(function(text, kind)
		if type(text) == "string" then
			Hud.toast(text, kind)
		end
	end)
end

return Hud
