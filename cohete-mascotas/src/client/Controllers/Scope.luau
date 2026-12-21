--!strict
-- Mira de lanzamiento, como la de un telescopio: un círculo en el centro de la
-- pantalla con el resto en negro, el título, la zona y la distancia a la que
-- caería el cohete. En el piso del cañón un aro marca dónde va a caer.
-- Launch.luau decide cuándo se abre y hacia dónde mira la cámara.

local TweenService = game:GetService("TweenService")

local UI = require(script.Parent.Parent:WaitForChild("UI"):WaitForChild("UI"))

local Scope = {}

local DIAMETER = 0.66 -- fracción del alto de la pantalla
local CENTER_Y = 0.53
local SPREAD = 22 -- dispersión lateral del cohete (la misma que usa LaunchService)
local BLACK = Color3.fromRGB(8, 8, 14)

local root: Frame
local hole: Frame
local holeStroke: UIStroke
local titleScale: UIScale
local pill: Frame
local pillLabel: TextLabel
local isOpen = false
local ring: Model? = nil
local ringColor: Color3? = nil

local function tween(object: Instance, time: number, style: Enum.EasingStyle, direction: Enum.EasingDirection, goal: { [string]: any }): Tween
	local t = TweenService:Create(object, TweenInfo.new(time, style, direction), goal)
	t:Play()
	return t
end

---------------------------------------------------------------------------
-- interfaz
---------------------------------------------------------------------------
function Scope.build(parent: GuiObject)
	root = UI.new("Frame", {
		Name = "Scope",
		Size = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Visible = false,
		ZIndex = 0,
		Parent = parent,
	})
	-- el círculo es transparente; alrededor, un borde grueso tapa las esquinas
	-- y cuatro franjas negras tapan el resto de la pantalla
	hole = UI.new("Frame", {
		Name = "Hole",
		Size = UDim2.fromScale(DIAMETER, DIAMETER),
		Position = UDim2.fromScale(0.5, CENTER_Y),
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundTransparency = 1,
		ZIndex = 0,
		Parent = root,
	}, {
		UI.new("UIAspectRatioConstraint", { AspectRatio = 1, DominantAxis = Enum.DominantAxis.Height }),
		UI.new("UICorner", { CornerRadius = UDim.new(0.5, 0) }),
	})
	holeStroke = UI.new("UIStroke", {
		Color = BLACK,
		Thickness = 120,
		ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
		Parent = hole,
	})
	local far = 5000
	for _, band in {
		{ UDim2.new(0, -far, 0, -far), UDim2.new(0, far, 1, far * 2) },
		{ UDim2.new(1, 0, 0, -far), UDim2.new(0, far, 1, far * 2) },
		{ UDim2.new(0, 0, 0, -far), UDim2.new(1, 0, 0, far) },
		{ UDim2.new(0, 0, 1, 0), UDim2.new(1, 0, 0, far) },
	} do
		UI.new("Frame", {
			Name = "Band",
			Position = band[1],
			Size = band[2],
			BackgroundColor3 = BLACK,
			BorderSizePixel = 0,
			ZIndex = 0,
			Parent = hole,
		})
	end
	-- aro de la mira: metal oscuro con un brillo fino por dentro
	UI.new("Frame", {
		Name = "Rim",
		Size = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Parent = hole,
	}, {
		UI.new("UICorner", { CornerRadius = UDim.new(0.5, 0) }),
		UI.new("UIStroke", { Color = Color3.fromRGB(70, 72, 86), Thickness = 9 }),
	})
	UI.new("Frame", {
		Name = "Shine",
		Size = UDim2.new(1, -6, 1, -6),
		Position = UDim2.fromScale(0.5, 0.5),
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundTransparency = 1,
		Parent = hole,
	}, {
		UI.new("UICorner", { CornerRadius = UDim.new(0.5, 0) }),
		UI.new("UIStroke", { Color = Color3.fromRGB(255, 255, 255), Thickness = 2, Transparency = 0.45 }),
	})
	-- retícula
	local line = Color3.fromRGB(20, 20, 30)
	UI.new("Frame", {
		Size = UDim2.new(0, 2, 1, 0),
		Position = UDim2.fromScale(0.5, 0),
		AnchorPoint = Vector2.new(0.5, 0),
		BackgroundColor3 = line,
		BackgroundTransparency = 0.45,
		BorderSizePixel = 0,
		Parent = hole,
	})
	UI.new("Frame", {
		Size = UDim2.new(1, 0, 0, 2),
		Position = UDim2.fromScale(0, 0.5),
		AnchorPoint = Vector2.new(0, 0.5),
		BackgroundColor3 = line,
		BackgroundTransparency = 0.45,
		BorderSizePixel = 0,
		Parent = hole,
	})
	for _, t in { 0.3, 0.7 } do
		for _, vertical in { true, false } do
			UI.new("Frame", {
				Size = if vertical then UDim2.fromOffset(16, 3) else UDim2.fromOffset(3, 16),
				Position = if vertical then UDim2.fromScale(0.5, t) else UDim2.fromScale(t, 0.5),
				AnchorPoint = Vector2.new(0.5, 0.5),
				BackgroundColor3 = line,
				BackgroundTransparency = 0.3,
				BorderSizePixel = 0,
				Parent = hole,
			})
		end
	end
	UI.new("Frame", {
		Name = "Dot",
		Size = UDim2.fromOffset(14, 14),
		Position = UDim2.fromScale(0.5, 0.5),
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = Color3.fromRGB(255, 80, 80),
		Parent = hole,
	}, { UI.corner(7), UI.stroke(2.5, Color3.fromRGB(255, 255, 255)) })

	-- título arriba del círculo y la zona debajo
	local title = UI.label({
		Text = "¡LANZÁ UN COHETE!",
		Size = UDim2.new(0.6, 0, 0.075, 0),
		Position = UDim2.fromScale(0.5, CENTER_Y - DIAMETER / 2 - 0.06),
		AnchorPoint = Vector2.new(0.5, 0.5),
		StrokeThickness = 5,
		ZIndex = 2,
		Parent = root,
	})
	UI.new("UITextSizeConstraint", { MaxTextSize = 64, Parent = title })
	titleScale = UI.new("UIScale", { Parent = title })
	pill = UI.new("Frame", {
		Name = "Zone",
		Size = UDim2.fromOffset(300, 42),
		Position = UDim2.fromScale(0.5, CENTER_Y - DIAMETER / 2), -- sobre el aro
		AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = Color3.fromRGB(80, 200, 120),
		ZIndex = 2,
		Parent = root,
	}, { UI.corner(21), UI.stroke(3) })
	pillLabel = UI.label({
		Text = "",
		Size = UDim2.new(1, -24, 1, -10),
		Position = UDim2.fromOffset(12, 5),
		StrokeThickness = 2.5,
		ZIndex = 3,
		Parent = pill,
	})

	-- el borde tiene que tapar las esquinas entre el círculo y el cuadrado
	hole:GetPropertyChangedSignal("AbsoluteSize"):Connect(function()
		holeStroke.Thickness = hole.AbsoluteSize.X * 0.25 + 6
	end)
end

function Scope.isOpen(): boolean
	return isOpen
end

-- Abre la mira desde un punto (como un iris).
function Scope.open()
	if isOpen then
		return
	end
	isOpen = true
	root.Visible = true
	hole.Size = UDim2.fromScale(0, 0)
	tween(hole, 0.42, Enum.EasingStyle.Back, Enum.EasingDirection.Out, { Size = UDim2.fromScale(DIAMETER, DIAMETER) })
	titleScale.Scale = 0.2
	tween(titleScale, 0.5, Enum.EasingStyle.Back, Enum.EasingDirection.Out, { Scale = 1 })
end

local function removeRing()
	if ring then
		ring:Destroy()
		ring = nil
		ringColor = nil
	end
end

-- Cierra la mira (el iris se achica hasta tapar todo y desaparece).
function Scope.close(onClosed: (() -> ())?)
	removeRing()
	if not isOpen then
		if onClosed then
			onClosed()
		end
		return
	end
	isOpen = false
	local t = tween(hole, 0.16, Enum.EasingStyle.Quad, Enum.EasingDirection.In, { Size = UDim2.fromScale(0, 0) })
	t.Completed:Connect(function()
		if not isOpen then
			root.Visible = false
		end
		if onClosed then
			onClosed()
		end
	end)
end

-- Sin animación (al salir de la zona o si se corta algo).
function Scope.hide()
	isOpen = false
	removeRing()
	if root then
		root.Visible = false
	end
end

function Scope.setInfo(zoneName: string, distance: number, color: Color3)
	pillLabel.Text = string.format("%s · %d m", zoneName, math.floor(distance))
	pill.BackgroundColor3 = color
end

-- Tiembla un poco con la tensión de la cuerda.
function Scope.shake(amount: number)
	local px = amount * 4
	hole.Position = UDim2.new(0.5, (math.random() - 0.5) * px, CENTER_Y, (math.random() - 0.5) * px)
end

---------------------------------------------------------------------------
-- aro en el piso del cañón
---------------------------------------------------------------------------
local function neonPart(parent: Instance, size: Vector3, cf: CFrame, color: Color3, transparency: number?): Part
	local p = Instance.new("Part")
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.CanTouch = false
	p.CastShadow = false
	p.Material = Enum.Material.Neon
	p.Color = color
	p.Size = size
	p.CFrame = cf
	p.Transparency = transparency or 0
	p.Parent = parent
	return p
end

local function buildRing(color: Color3): Model
	local m = Instance.new("Model")
	m.Name = "AimRing"
	local center = neonPart(m, Vector3.new(1, 1, 1), CFrame.new(), color, 1)
	center.Name = "Center"
	local count = 32
	for k = 0, count - 1 do
		local a = k / count * 2 * math.pi
		neonPart(m, Vector3.new(2 * math.pi * SPREAD / count * 0.62, 0.3, 1.3), CFrame.Angles(0, a, 0) * CFrame.new(0, 0, SPREAD), color)
	end
	for _, a in { math.pi / 4, -math.pi / 4 } do
		neonPart(m, Vector3.new(9, 0.3, 1.6), CFrame.Angles(0, a, 0), color)
	end
	-- haz de luz para encontrarlo de lejos
	local beam = neonPart(m, Vector3.new(1.4, 60, 1.4), CFrame.new(0, 30, 0), color, 0.55)
	beam.Name = "Beam"
	m.PrimaryPart = center
	m.Parent = workspace
	return m
end

-- Pone el aro en el punto de caída (cf = suelo, mirando hacia el cañón).
function Scope.showRing(cf: CFrame, color: Color3)
	if not ring then
		ring = buildRing(color)
		ringColor = color
	end
	local m = ring :: Model
	if ringColor ~= color then
		ringColor = color
		for _, d in m:GetChildren() do
			if d:IsA("BasePart") then
				d.Color = color
			end
		end
	end
	m:PivotTo(cf * CFrame.new(0, 0.25, 0))
end

return Scope
