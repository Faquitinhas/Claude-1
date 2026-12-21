--!strict
-- Modo lanzamiento: barra de timing, tirar de la cuerda, cámara que sigue
-- al cohete, el huevo que crece y la pantalla del animal que salió.
-- Cuando el cohete está listo la cámara pasa por arriba del hombro y se abre
-- la mira (Scope.luau): mientras la barra sube y baja, la mira recorre el
-- cañón hasta el punto donde caería el cohete.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Zones = require(Config:WaitForChild("Zones"))
local Rarities = require(Config:WaitForChild("Rarities"))
local Economy = require(Config:WaitForChild("Economy"))

local UI = require(script.Parent.Parent:WaitForChild("UI"):WaitForChild("UI"))
local Hud = require(script.Parent:WaitForChild("Hud"))
local Panels = require(script.Parent:WaitForChild("Panels"))
local Sound = require(script.Parent:WaitForChild("Sound"))
local Rockets = require(script.Parent:WaitForChild("Rockets"))
local Pads = require(script.Parent:WaitForChild("Pads"))
local Scope = require(script.Parent:WaitForChild("Scope"))
local Effects = require(script.Parent:WaitForChild("Effects"))

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera

local Launch = {}

local EGG_BASE_HEIGHT = 1.6
local STAGE_TIME = 1.5
local BAR_HEIGHT = 380
local HINT_PULL = "Mantené apretado CLICK o ESPACIO para tirar de la cuerda.\nSoltá cuando la barra esté bien arriba."
local HINT_SUMMON = "✨ ¡Está apareciendo tu cohete!"

type State = "idle" | "aiming" | "pulling" | "flying" | "egg" | "reveal"
local state: State = "idle"
local padInfo: any = nil
local padModel: Model? = nil
local onPad = false

-- tirar de la cuerda
local pullPhase = 0
local pullTime = 0
local power = 0
local pullInput: any = nil
local rootBase: CFrame? = nil
local rocketBase: CFrame? = nil
local waitingSince = 0
local launchSeen = false -- llegó la confirmación del servidor (RocketLaunched)
local rocketShown: boolean? = nil -- último estado mostrado (cohete listo o apareciendo)
local lastRocketRequest = 0

-- cámara
local camTarget: CFrame? = nil
local camShake = 0
local followRocket: Model? = nil
local eggInfo: any = nil
local eggScale = 1
local eggEventTime = 0
local revealInfo: any = nil
local revealTime = 0

-- mira
local SWOOP_TIME = 1.1
local NORMAL_FOV = 70
type ScopePhase = "none" | "swoop" | "open"
local scopePhase: ScopePhase = "none"
local swoopFrom: CFrame? = nil
local swoopT = 0
local camDirect: CFrame? = nil -- cámara puesta tal cual, sin suavizar
local fovTarget = NORMAL_FOV
local scopeDistance = 0
local floorParams = RaycastParams.new()
floorParams.FilterType = Enum.RaycastFilterType.Include

-- interfaz
local launchGui: Frame
local bar: Frame
local bands: Frame
local marker: Frame
local markerLabel: TextLabel
local hint: TextLabel
local lockedLabel: TextLabel
local leaveButton: TextButton
local pullButton: TextButton
local popText: TextLabel
local stageFrame: Frame
local stageTitle: TextLabel
local stageOdds: TextLabel
local stageZone: TextLabel
local flash: Frame
local reveal: Frame
local revealName: TextLabel
local revealRarity: TextLabel
local revealSize: TextLabel
local revealOdds: TextLabel
local revealIncome: TextLabel
local revealNew: TextLabel
local sellButton: TextButton

local origin: BasePart

---------------------------------------------------------------------------
-- utilidades
---------------------------------------------------------------------------
local function character(): (Model?, BasePart?)
	local char = player.Character
	local root = char and char:FindFirstChild("HumanoidRootPart")
	if root and root:IsA("BasePart") then
		return char, root
	end
	return char, nil
end

local function popup(text: string, color: Color3)
	popText.Text = text
	popText.TextColor3 = color
	popText.Visible = true
	local scale = popText:FindFirstChildOfClass("UIScale") :: UIScale
	scale.Scale = 0.4
	TweenService:Create(scale, TweenInfo.new(0.35, Enum.EasingStyle.Back), { Scale = 1 }):Play()
	task.delay(1.2, function()
		if popText.Text == text then
			popText.Visible = false
		end
	end)
end

local function doFlash(strength: number?)
	flash.BackgroundTransparency = 1 - (strength or 0.9)
	TweenService:Create(flash, TweenInfo.new(0.5), { BackgroundTransparency = 1 }):Play()
end

local function resetScope()
	Scope.hide()
	scopePhase = "none"
	swoopFrom = nil
	camDirect = nil
	scopeDistance = 0
	fovTarget = NORMAL_FOV
end

local function setCameraScriptable(on: boolean)
	if on then
		camera.CameraType = Enum.CameraType.Scriptable
	else
		resetScope()
		camera.FieldOfView = NORMAL_FOV
		camera.CameraType = Enum.CameraType.Custom
		local char = player.Character
		local humanoid = char and char:FindFirstChildOfClass("Humanoid")
		if humanoid then
			camera.CameraSubject = humanoid
		end
		camTarget = nil
	end
end

local function fractionFor(distance: number): number
	if not padInfo then
		return 0
	end
	local range = math.min(padInfo.ropeRange, padInfo.maxRange)
	return math.clamp((distance - padInfo.minDistance) / (range - padInfo.minDistance), 0, 1)
end

local function previewDistance(p: number): number
	local d = Economy.launchDistance(p, padInfo.ropeRange, padInfo.minDistance, padInfo.maxRange)
	return d
end

---------------------------------------------------------------------------
-- barra de timing
---------------------------------------------------------------------------
local function buildBands()
	bands:ClearAllChildren()
	if not padInfo then
		return
	end
	for _, zone in Zones.list do
		local a = fractionFor(zone.from)
		local b = fractionFor(zone.to)
		if zone.from < padInfo.ropeRange and b > a then
			local color = PetUtil.toColor(zone.accent)
			local band = UI.new("Frame", {
				Size = UDim2.new(1, 0, b - a, 0),
				Position = UDim2.fromScale(0, 1 - b),
				BackgroundColor3 = color,
				BorderSizePixel = 0,
				Parent = bands,
			})
			UI.label({
				Text = zone.name,
				Size = UDim2.new(0, 150, 0, 26),
				Position = UDim2.new(1, 14, 0.5, 0),
				AnchorPoint = Vector2.new(0, 0.5),
				TextXAlignment = Enum.TextXAlignment.Left,
				TextColor3 = color,
				Parent = band,
			})
		end
	end
	-- franja de tirada perfecta
	local perfect = UI.new("Frame", {
		Size = UDim2.new(1, 0, 1 - Economy.perfectThreshold, 0),
		BackgroundColor3 = Color3.fromRGB(255, 255, 255),
		BackgroundTransparency = 0.35,
		BorderSizePixel = 0,
		Parent = bands,
	})
	UI.label({ Text = "PERFECTO", Size = UDim2.new(1, -4, 1, -4), Position = UDim2.fromOffset(2, 2), StrokeThickness = 1.5, Parent = perfect })
	local nextZone = nil
	for _, zone in Zones.list do
		if zone.from >= padInfo.ropeRange then
			nextZone = zone
			break
		end
	end
	lockedLabel.Text = if nextZone then "🔒 " .. nextZone.name .. ": mejorá la Cuerda 🪢" else "🎯 ¡Llegás a todas las zonas!"
end

local function updateMarker()
	marker.Position = UDim2.new(0, -14, 1 - power, 0)
	if padInfo then
		local d = previewDistance(power)
		local zone = Zones.zoneAt(d)
		markerLabel.Text = string.format("%s · %dm", zone.name, math.floor(d))
		markerLabel.TextColor3 = if power >= Economy.perfectThreshold then Color3.fromRGB(255, 255, 140) else Color3.new(1, 1, 1)
	end
end

local function buildGui(gui: ScreenGui)
	launchGui = UI.new("Frame", {
		Name = "Launch",
		Size = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Visible = false,
		Parent = gui,
	})
	Scope.build(launchGui) -- primero: queda debajo de la barra y los botones
	bar = UI.new("Frame", {
		Name = "PowerBar",
		Size = UDim2.fromOffset(56, BAR_HEIGHT),
		Position = UDim2.new(0, 60, 0.5, 0),
		AnchorPoint = Vector2.new(0, 0.5),
		BackgroundColor3 = Color3.fromRGB(40, 36, 60),
		Parent = launchGui,
	}, { UI.corner(14), UI.stroke(4) })
	bands = UI.new("Frame", {
		Size = UDim2.new(1, -10, 1, -10),
		Position = UDim2.fromOffset(5, 5),
		BackgroundTransparency = 1,
		ClipsDescendants = false,
		Parent = bar,
	})
	marker = UI.new("Frame", {
		Size = UDim2.new(1, 28, 0, 10),
		Position = UDim2.new(0, -14, 1, 0),
		AnchorPoint = Vector2.new(0, 0.5),
		BackgroundColor3 = Color3.new(1, 1, 1),
		ZIndex = 5,
		Parent = bar,
	}, { UI.corner(5), UI.stroke(3) })
	markerLabel = UI.label({
		Text = "",
		Size = UDim2.fromOffset(240, 34),
		Position = UDim2.new(1, 160, 0.5, 0),
		AnchorPoint = Vector2.new(0, 0.5),
		TextXAlignment = Enum.TextXAlignment.Left,
		StrokeThickness = 3,
		ZIndex = 5,
		Parent = marker,
	})
	UI.label({
		Text = "🪢 FUERZA",
		Size = UDim2.fromOffset(160, 32),
		Position = UDim2.new(0.5, 0, 0, -8),
		AnchorPoint = Vector2.new(0.5, 1),
		Parent = bar,
	})
	lockedLabel = UI.label({
		Text = "",
		Size = UDim2.fromOffset(300, 26),
		Position = UDim2.new(0, 0, 1, 12),
		TextXAlignment = Enum.TextXAlignment.Left,
		TextColor3 = Color3.fromRGB(255, 230, 150),
		Parent = bar,
	})
	hint = UI.label({
		Text = HINT_PULL,
		Size = UDim2.fromOffset(640, 60),
		Position = UDim2.new(0.5, 0, 1, -24),
		AnchorPoint = Vector2.new(0.5, 1),
		Parent = launchGui,
	})
	leaveButton = UI.button({
		Text = "SALIR (Q)",
		Color = UI.colors.red,
		ColorDark = UI.colors.redDark,
		Size = UDim2.fromOffset(150, 50),
		Position = UDim2.new(1, -16, 0, 120),
		AnchorPoint = Vector2.new(1, 0),
		Parent = launchGui,
		OnClick = function()
			if state == "aiming" then
				Net.event("LeavePad"):FireServer()
			end
		end,
	})
	pullButton = UI.button({
		Text = "TIRAR 🪢",
		Color = UI.colors.yellow,
		ColorDark = UI.colors.yellowDark,
		Size = UDim2.fromOffset(170, 170),
		Position = UDim2.new(1, -40, 1, -110),
		AnchorPoint = Vector2.new(1, 1),
		Radius = 85, -- redondo
		Parent = launchGui,
	})

	popText = UI.label({
		Text = "",
		Size = UDim2.fromOffset(700, 90),
		Position = UDim2.new(0.5, 0, 0.32, 0),
		AnchorPoint = Vector2.new(0.5, 0.5),
		StrokeThickness = 5,
		Visible = false,
		Parent = gui,
	})
	UI.new("UIScale", { Parent = popText })

	stageFrame = UI.new("Frame", {
		Size = UDim2.fromOffset(600, 170),
		Position = UDim2.new(0.5, 0, 0, 70),
		AnchorPoint = Vector2.new(0.5, 0),
		BackgroundTransparency = 1,
		Visible = false,
		Parent = gui,
	})
	stageZone = UI.label({ Text = "", Size = UDim2.new(1, 0, 0, 34), Parent = stageFrame })
	stageOdds = UI.label({
		Text = "",
		Size = UDim2.new(1, 0, 0, 56),
		Position = UDim2.fromOffset(0, 40),
		TextColor3 = Color3.fromRGB(255, 160, 230),
		StrokeThickness = 4,
		Parent = stageFrame,
	})
	stageTitle = UI.label({
		Text = "",
		Size = UDim2.new(1, 0, 0, 70),
		Position = UDim2.fromOffset(0, 98),
		StrokeThickness = 5,
		Parent = stageFrame,
	})
	UI.new("UIScale", { Parent = stageTitle })

	flash = UI.new("Frame", {
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = Color3.new(1, 1, 1),
		BackgroundTransparency = 1,
		ZIndex = 50,
		Parent = gui,
	})

	-- tarjeta del animal que salió
	reveal = UI.new("Frame", {
		Name = "Reveal",
		Size = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Visible = false,
		ZIndex = 20,
		Parent = gui,
	})
	revealNew = UI.label({
		Text = "¡NUEVO!",
		Size = UDim2.fromOffset(220, 40),
		Position = UDim2.new(0.5, 0, 0, 40),
		AnchorPoint = Vector2.new(0.5, 0),
		TextColor3 = Color3.fromRGB(255, 230, 90),
		ZIndex = 21,
		Parent = reveal,
	})
	revealName = UI.label({
		Text = "",
		Size = UDim2.fromOffset(820, 80),
		Position = UDim2.new(0.5, 0, 0, 84),
		AnchorPoint = Vector2.new(0.5, 0),
		StrokeThickness = 5,
		ZIndex = 21,
		Parent = reveal,
	})
	revealRarity = UI.label({
		Text = "",
		Size = UDim2.fromOffset(500, 40),
		Position = UDim2.new(0.5, 0, 0, 166),
		AnchorPoint = Vector2.new(0.5, 0),
		ZIndex = 21,
		Parent = reveal,
	})
	revealOdds = UI.label({
		Text = "",
		Size = UDim2.fromOffset(500, 40),
		Position = UDim2.new(0.5, 0, 0, 208),
		AnchorPoint = Vector2.new(0.5, 0),
		TextColor3 = Color3.fromRGB(255, 160, 230),
		ZIndex = 21,
		Parent = reveal,
	})
	revealSize = UI.label({
		Text = "",
		Size = UDim2.fromOffset(500, 60),
		Position = UDim2.new(0.5, 0, 1, -210),
		AnchorPoint = Vector2.new(0.5, 0),
		StrokeThickness = 5,
		ZIndex = 21,
		Parent = reveal,
	})
	revealIncome = UI.label({
		Text = "",
		Size = UDim2.fromOffset(700, 40),
		Position = UDim2.new(0.5, 0, 1, -146),
		AnchorPoint = Vector2.new(0.5, 0),
		TextColor3 = Color3.fromRGB(150, 255, 130),
		ZIndex = 21,
		Parent = reveal,
	})
	local buttons = UI.new("Frame", {
		Size = UDim2.fromOffset(420, 60),
		Position = UDim2.new(0.5, 0, 1, -30),
		AnchorPoint = Vector2.new(0.5, 1),
		BackgroundTransparency = 1,
		ZIndex = 21,
		Parent = reveal,
	}, {
		UI.new("UIListLayout", {
			FillDirection = Enum.FillDirection.Horizontal,
			HorizontalAlignment = Enum.HorizontalAlignment.Center,
			Padding = UDim.new(0, 16),
		}),
	})
	sellButton = UI.button({
		Text = "VENDER",
		Color = UI.colors.red,
		ColorDark = UI.colors.redDark,
		Size = UDim2.fromOffset(190, 56),
		Parent = buttons,
		OnClick = function()
			if revealInfo and revealInfo.uid then
				Net.event("SellPet"):FireServer(revealInfo.uid)
			end
			Launch.closeReveal()
		end,
	})
	UI.button({
		Text = "¡GENIAL!",
		Size = UDim2.fromOffset(190, 56),
		Parent = buttons,
		OnClick = function()
			Launch.closeReveal()
		end,
	})
end

---------------------------------------------------------------------------
-- estados
---------------------------------------------------------------------------
local function aimCamera(): CFrame?
	local spot = padModel and padModel:FindFirstChild("PlayerSpot")
	if not spot or not spot:IsA("BasePart") then
		return nil
	end
	local cf = spot.CFrame
	local eye = (cf * CFrame.new(4, 6, 14)).Position
	local look = cf.Position + cf.LookVector * 70 + Vector3.new(0, 4, 0)
	return CFrame.lookAt(eye, look)
end

-- Mientras aparece el cohete la cámara lo encuadra de costado.
local function summonCamera(): CFrame?
	local spot = padModel and padModel:FindFirstChild("PlayerSpot")
	local rest = padInfo and Pads.restCFrame(padInfo.pad)
	if not spot or not spot:IsA("BasePart") or not rest then
		return nil
	end
	local eye = (spot.CFrame * CFrame.new(8, 4, 4)).Position
	return CFrame.lookAt(eye, rest.Position + Vector3.new(0, 5, 0))
end

local function groundAt(position: Vector3): Vector3
	local result = workspace:Raycast(position + Vector3.new(0, 60, 0), Vector3.new(0, -200, 0), floorParams)
	if result then
		return result.Position
	end
	return Vector3.new(position.X, origin.Position.Y - origin.Size.Y / 2, position.Z)
end

-- Más lejos, más zoom.
local function scopeFov(distance: number): number
	return 62 - 34 * math.sqrt(math.clamp(distance / Zones.maxRange, 0, 1))
end

-- La mira: desde arriba y atrás del jugador, mirando el punto de caída.
local function scopeCamera(distance: number): (CFrame?, Vector3)
	local ground = groundAt((origin.CFrame * CFrame.new(0, 0, -distance)).Position)
	local spot = padModel and padModel:FindFirstChild("PlayerSpot")
	if not spot or not spot:IsA("BasePart") then
		return nil, ground
	end
	local eye = (spot.CFrame * CFrame.new(0, 11, 8)).Position
	return CFrame.lookAt(eye, ground + Vector3.new(0, 1.5, 0)), ground
end

-- Pasa de la cámara de costado a la mira por arriba del hombro y después
-- sigue la fuerza de la barra.
local function updateScope(dt: number)
	if not padInfo then
		return
	end
	local distance = previewDistance(power)
	if scopeDistance <= 0 then
		scopeDistance = distance
	end
	scopeDistance += (distance - scopeDistance) * (1 - math.exp(-dt * 8))
	local view, ground = scopeCamera(scopeDistance)
	if not view then
		return
	end
	local zone = Zones.zoneAt(scopeDistance)
	local color = PetUtil.toColor(zone.accent)

	if scopePhase == "none" then
		scopePhase = "swoop"
		swoopFrom = camera.CFrame
		swoopT = 0
		Sound.play("ui_open")
	end
	if scopePhase == "swoop" then
		swoopT = math.min(1, swoopT + dt / SWOOP_TIME)
		local e = swoopT * swoopT * (3 - 2 * swoopT)
		local from = swoopFrom or camera.CFrame
		-- arco: sube por encima del jugador y baja hasta el ojo de la mira
		local _, root = character()
		local over = (if root then root.Position else from.Position) + Vector3.new(0, 18, 0)
		local a = from.Position:Lerp(over, e)
		local b = over:Lerp(view.Position, e)
		camDirect = CFrame.new(a:Lerp(b, e)) * from.Rotation:Lerp(view.Rotation, e)
		fovTarget = NORMAL_FOV + (scopeFov(scopeDistance) - NORMAL_FOV) * e
		if swoopT >= 0.85 then
			Scope.open()
		end
		if swoopT >= 1 then
			scopePhase = "open"
		end
	else
		local jitter = if state == "pulling" then power * 0.004 else 0
		camDirect = view * CFrame.Angles((math.random() - 0.5) * jitter, (math.random() - 0.5) * jitter, 0)
		fovTarget = scopeFov(scopeDistance)
	end
	Scope.setInfo(zone.name, scopeDistance, color)
	Scope.showRing(CFrame.new(ground) * origin.CFrame.Rotation, color)
	Scope.shake(if state == "pulling" then power else 0)
end

local function rocketReady(): boolean
	return padInfo ~= nil and Pads.isReady(padInfo.pad)
end

-- Muestra la barra y el botón sólo cuando el cohete ya está en la base.
local function showRocketState(ready: boolean)
	if rocketShown == ready then
		return
	end
	rocketShown = ready
	hint.Text = if ready then HINT_PULL else HINT_SUMMON
	pullButton.Visible = ready
	bar.Visible = ready
end

local function enterAiming()
	state = "aiming"
	power = 0
	resetScope()
	updateMarker()
	launchGui.Visible = true
	hint.Visible = true
	leaveButton.Visible = true
	stageFrame.Visible = false
	rocketShown = nil
	showRocketState(rocketReady())
	if padInfo then
		Pads.setTension(padInfo.pad, 0)
	end
	setCameraScriptable(true)
	camTarget = if rocketReady() then aimCamera() else summonCamera() or aimCamera()
end

local function startPull(input: any)
	if state ~= "aiming" or not onPad then
		return
	end
	if not rocketReady() then
		Sound.play("error")
		return
	end
	state = "pulling"
	pullInput = input
	pullPhase = 0
	pullTime = 0
	power = 0
	local _, root = character()
	rootBase = if root then root.CFrame else nil
	rocketBase = Pads.restCFrame(padInfo.pad)
	Sound.play("rope_pull")
	hint.Visible = false
end

local function releasePull()
	if state ~= "pulling" then
		return
	end
	local _, root = character()
	if root and rootBase then
		root.CFrame = rootBase
	end
	local rocket = padInfo and Pads.rocket(padInfo.pad)
	if rocket and rocketBase then
		rocket:PivotTo(rocketBase)
	end
	state = "flying"
	waitingSince = os.clock()
	launchSeen = false
	followRocket = nil
	leaveButton.Visible = false
	pullButton.Visible = false
	-- la mira se cierra y la cámara corta atrás del jugador para ver la salida
	scopePhase = "none"
	Scope.close(function()
		if state ~= "flying" or scopePhase ~= "none" then
			return
		end
		camDirect = nil
		fovTarget = NORMAL_FOV
		camera.FieldOfView = NORMAL_FOV
		local back = aimCamera()
		if back and camera.CameraType == Enum.CameraType.Scriptable then
			camera.CFrame = back
			camTarget = if followRocket then camTarget else back
		end
	end)
	if power >= Economy.perfectThreshold then
		popup("¡PERFECTO!", Color3.fromRGB(255, 240, 90))
		Sound.play("perfect")
	end
	Net.event("Launch"):FireServer(power)
end

local function exitLaunch()
	onPad = false
	padInfo = nil
	padModel = nil
	if state == "aiming" or state == "pulling" then
		state = "idle"
	end
	launchGui.Visible = false
	Hud.setSideVisible(true)
	resetScope()
	if state == "idle" then
		setCameraScriptable(false)
	end
end

function Launch.closeReveal()
	if state ~= "reveal" then
		reveal.Visible = false
		return
	end
	reveal.Visible = false
	revealInfo = nil
	Sound.play("ui_click")
	if onPad then
		enterAiming()
	else
		state = "idle"
		launchGui.Visible = false
		Hud.setSideVisible(true)
		setCameraScriptable(false)
	end
end

local function showReveal(info: any)
	revealInfo = info
	revealTime = os.clock()
	state = "reveal"
	stageFrame.Visible = false
	local rarity = Rarities.byId[info.rarity]
	local rarityColor = if rarity then PetUtil.toColor(rarity.color) else Color3.new(1, 1, 1)
	revealName.Text = string.upper(info.title)
	revealName.TextColor3 = rarityColor
	revealRarity.Text = (if rarity then rarity.name else "") .. " · " .. info.zoneName
	revealRarity.TextColor3 = rarityColor
	revealOdds.Text = "[" .. PetUtil.oddsText(info.odds) .. "]"
	local size = Rarities.sizeById[info.size]
	revealSize.Text = if size and size.id ~= "normal" then size.name else ""
	revealSize.TextColor3 = if size then PetUtil.toColor(size.color) else Color3.new(1, 1, 1)
	local where = if info.placed then "suelto en tu corral" else "(guardado: tu corral está lleno)"
	revealIncome.Text = string.format("+$%s/s %s   ·   +$%s ya!", Format.number(info.income), where, Format.number(info.bonus))
	revealNew.Visible = info.isNew == true
	sellButton.Visible = info.uid ~= nil
	UI.setButtonText(sellButton, "VENDER $" .. Format.number(math.floor(info.income * Economy.sellSeconds)))
	reveal.Visible = true
	doFlash(1)
	Sound.play("hatch")
	Sound.play("coins")
	if info.rarity == "legendario" or info.rarity == "epico" or info.odds >= 500 then
		Sound.play("rare")
	end
	for _, label in { revealName, revealSize } do
		local scale = label:FindFirstChildOfClass("UIScale") or UI.new("UIScale", { Parent = label })
		scale.Scale = 0.3
		TweenService:Create(scale, TweenInfo.new(0.45, Enum.EasingStyle.Back), { Scale = 1 }):Play()
	end
	task.delay(9, function()
		if revealInfo == info then
			Launch.closeReveal()
		end
	end)
end

---------------------------------------------------------------------------
-- cada frame
---------------------------------------------------------------------------
local function eggPivot(scale: number): CFrame?
	if not eggInfo then
		return nil
	end
	local ground: Vector3 = eggInfo.position
	local facing = origin.CFrame.LookVector * -1
	local center = ground + Vector3.new(0, EGG_BASE_HEIGHT * scale, 0)
	return CFrame.lookAt(center, center + facing)
end

local function onRender(dt: number)
	if state == "aiming" and padInfo then
		local ready = rocketReady()
		showRocketState(ready)
		camTarget = if ready then aimCamera() else summonCamera() or aimCamera()
		if ready then
			updateScope(dt)
		end
		-- después de un tiro la plataforma queda vacía: pedir el próximo cohete
		if Pads.state(padInfo.pad) == "none" and os.clock() - lastRocketRequest > 1.5 then
			lastRocketRequest = os.clock()
			Net.event("RequestRocket"):FireServer()
		end
	elseif state == "pulling" then
		pullTime += dt
		local period = math.max(0.75, 1.45 - pullTime * 0.06)
		pullPhase += dt / period
		power = 0.5 - 0.5 * math.cos(pullPhase * math.pi * 2)
		updateMarker()
		-- el personaje se inclina hacia atrás y la cuerda se estira
		local _, root = character()
		if root and rootBase then
			local lean = 0.35 + 0.65 * power
			root.CFrame = rootBase * CFrame.new(0, -0.2 * lean, 1.5 * lean) * CFrame.Angles(0.32 * lean, 0, 0)
		end
		local rocket = padInfo and Pads.rocket(padInfo.pad)
		if rocket and rocketBase then
			local shake = power * 0.12
			-- el cohete se inclina un poco hacia el jugador cuando la cuerda se tensa
			local tilt = CFrame.Angles(-0.05 * power, 0, 0)
			rocket:PivotTo(rocketBase * tilt * CFrame.new(math.random() * shake - shake / 2, 0, math.random() * shake - shake / 2))
		end
		if padInfo then
			Pads.setTension(padInfo.pad, 0.55 + 0.45 * power)
		end
		updateScope(dt)
		if pullTime > 8 then
			releasePull()
		end
	elseif state == "flying" then
		if followRocket and followRocket.Parent then
			local pos = followRocket:GetPivot().Position
			local back = origin.CFrame.LookVector * -1
			camTarget = CFrame.lookAt(pos + back * 24 + Vector3.new(0, 9, 0), pos + origin.CFrame.LookVector * 10)
		elseif not launchSeen and os.clock() - waitingSince > 3 and not eggInfo then
			-- el servidor no aceptó el tiro (por ejemplo, todavía estaba ocupado)
			if onPad then
				enterAiming()
			end
		end
	elseif state == "egg" and eggInfo then
		local base = eggPivot(eggScale)
		local egg: Model? = eggInfo.egg
		if base then
			local center = base.Position
			local back = origin.CFrame.LookVector * -1
			local distance = 11 + eggScale * 5
			camTarget = CFrame.lookAt(center + back * distance + Vector3.new(0, 2 + eggScale * 1.5, 0), center + Vector3.new(0, eggScale * 0.4, 0))
			-- el huevo tiembla cada vez más antes de intentar crecer
			local t = os.clock() - eggEventTime
			if egg and egg.Parent and t > 0.35 then
				local amp = math.clamp((t - 0.35) / (STAGE_TIME - 0.35), 0, 1) * 0.2
				local h = EGG_BASE_HEIGHT * eggScale
				egg:PivotTo(base * CFrame.new(0, -h, 0) * CFrame.Angles(0, 0, math.sin(t * 30) * amp) * CFrame.new(0, h, 0))
			end
		end
	elseif state == "reveal" and revealInfo then
		local position: Vector3 = revealInfo.position
		local size = Rarities.sizeById[revealInfo.size]
		local s = if size then size.scale else 1
		local angle = (os.clock() - revealTime) * 0.25
		local back = origin.CFrame.LookVector * -1
		local offset = CFrame.fromAxisAngle(Vector3.yAxis, math.sin(angle) * 0.5):VectorToWorldSpace(back)
		local distance = 10 + s * 5
		camTarget = CFrame.lookAt(position + offset * distance + Vector3.new(0, 3 + s * 1.5, 0), position + Vector3.new(0, 1.5 * s, 0))
	end

	if camera.CameraType == Enum.CameraType.Scriptable then
		if camDirect then
			camera.CFrame = camDirect
			camera.FieldOfView = fovTarget
		elseif camTarget then
			local alpha = 1 - math.exp(-dt * (if state == "flying" then 7 else 5))
			local cf = camera.CFrame:Lerp(camTarget, alpha)
			if camShake > 0 then
				camShake = math.max(0, camShake - dt * 2)
				cf *= CFrame.Angles((math.random() - 0.5) * camShake * 0.05, (math.random() - 0.5) * camShake * 0.05, 0)
			end
			camera.CFrame = cf
			camera.FieldOfView += (fovTarget - camera.FieldOfView) * (1 - math.exp(-dt * 6))
		end
	end
end

---------------------------------------------------------------------------
-- eventos del servidor
---------------------------------------------------------------------------
local function onEnterLaunch(info: any)
	padInfo = info
	onPad = true
	local pads = workspace:WaitForChild("Map"):WaitForChild("LaunchPads")
	padModel = pads:FindFirstChild("Pad" .. tostring(info.pad)) :: Model?
	Panels.close()
	Hud.setSideVisible(false)
	buildBands()
	if state == "idle" then
		-- la cámara viaja desde donde estaba hasta encuadrar el cohete que aparece
		enterAiming()
	end
end

local function onEggLanded(info: any)
	eggInfo = info
	eggScale = 1
	eggEventTime = os.clock()
	followRocket = nil
	resetScope()
	if state == "flying" or state == "idle" then
		state = "egg"
		if camera.CameraType ~= Enum.CameraType.Scriptable and onPad then
			setCameraScriptable(true)
		end
	end
	camShake = 1
	stageFrame.Visible = true
	stageZone.Text = "🥚 " .. info.zoneName .. " · " .. math.floor(info.distance) .. "m"
	stageOdds.Text = ""
	stageTitle.Text = if info.perfect then "¡TIRADA PERFECTA! +suerte" else "¡Puede crecer!"
	stageTitle.TextColor3 = Color3.new(1, 1, 1)
	Sound.play("egg_tap")
end

local function onEggGrew(info: any)
	eggEventTime = os.clock()
	if info.failed then
		stageTitle.Text = "¡Se está abriendo!"
		stageTitle.TextColor3 = Color3.new(1, 1, 1)
		Sound.play("egg_crack")
		camShake = 0.6
		if eggInfo then
			Effects.crack(eggInfo.position, Effects.eggColors(eggInfo.zone), eggScale)
		end
		return
	end
	local size = Rarities.sizes[info.stage]
	eggScale = if size then size.scale else eggScale
	if eggInfo then
		local color = Color3.fromRGB(info.color[1], info.color[2], info.color[3])
		Effects.grow(eggInfo.position + Vector3.new(0, EGG_BASE_HEIGHT * eggScale, 0), color, eggScale)
	end
	stageTitle.Text = "¡" .. info.name .. "!"
	stageTitle.TextColor3 = Color3.fromRGB(info.color[1], info.color[2], info.color[3])
	stageOdds.Text = "[" .. PetUtil.oddsText(info.odds) .. "]"
	local scale = stageTitle:FindFirstChildOfClass("UIScale") :: UIScale
	scale.Scale = 0.3
	TweenService:Create(scale, TweenInfo.new(0.4, Enum.EasingStyle.Back), { Scale = 1 }):Play()
	doFlash(0.6)
	camShake = 1.2
	Sound.play("egg_max", 0.8 + info.stage * 0.12)
end

local function onEggHatched(info: any)
	eggInfo = nil
	stageFrame.Visible = false
	if state == "egg" or state == "flying" or state == "idle" then
		showReveal(info)
	end
end

function Launch.init()
	local gui = Hud.gui :: ScreenGui
	buildGui(gui)
	local map = workspace:WaitForChild("Map")
	origin = map:WaitForChild("LaunchOrigin") :: BasePart
	floorParams.FilterDescendantsInstances = { map:WaitForChild("Canyon"):WaitForChild("Floor") }

	Rockets.onOwnRocket = function(rocket)
		followRocket = rocket
		launchSeen = true
		if state == "flying" then
			camShake = 0.8
		end
	end
	Rockets.onOwnLanded = function()
		camShake = 1.5
	end
	Pads.onOwnImpact = function()
		camShake = 0.7
	end

	Net.event("EnterLaunch").OnClientEvent:Connect(onEnterLaunch)
	Net.event("ExitLaunch").OnClientEvent:Connect(exitLaunch)
	Net.event("EggLanded").OnClientEvent:Connect(onEggLanded)
	Net.event("EggGrew").OnClientEvent:Connect(onEggGrew)
	Net.event("EggHatched").OnClientEvent:Connect(onEggHatched)

	UserInputService.InputBegan:Connect(function(input, processed)
		if input.KeyCode == Enum.KeyCode.Q and state == "aiming" and not processed then
			Net.event("LeavePad"):FireServer()
			return
		end
		if processed then
			return
		end
		if
			input.UserInputType == Enum.UserInputType.MouseButton1
			or input.KeyCode == Enum.KeyCode.Space
			or input.KeyCode == Enum.KeyCode.ButtonR2
			or input.KeyCode == Enum.KeyCode.ButtonA
		then
			if state == "aiming" then
				startPull(input.UserInputType == Enum.UserInputType.MouseButton1 and "mouse" or input.KeyCode)
			elseif state == "reveal" and os.clock() - revealTime > 0.8 then
				Launch.closeReveal()
			end
		end
	end)
	UserInputService.InputEnded:Connect(function(input)
		if state ~= "pulling" then
			return
		end
		if
			(pullInput == "mouse" and input.UserInputType == Enum.UserInputType.MouseButton1)
			or (typeof(pullInput) == "EnumItem" and input.KeyCode == pullInput)
		then
			releasePull()
		end
	end)
	-- botón grande para celular
	pullButton.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			startPull("button")
		end
	end)
	pullButton.InputEnded:Connect(function(input)
		if pullInput == "button" and (input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1) then
			releasePull()
		end
	end)

	RunService:BindToRenderStep("CoheteLaunch", Enum.RenderPriority.Camera.Value + 1, onRender)

	player.CharacterAdded:Connect(function()
		if state == "idle" then
			setCameraScriptable(false)
		end
	end)
end

return Launch
