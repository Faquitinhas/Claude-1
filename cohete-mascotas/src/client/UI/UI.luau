--!strict
-- Ayudas para armar la interfaz por código con un estilo común:
-- letra redondeada, bordes gruesos oscuros, esquinas redondeadas y degradés.

local TweenService = game:GetService("TweenService")

local UI = {}

UI.font = Font.fromEnum(Enum.Font.FredokaOne)
UI.colors = {
	green = Color3.fromRGB(90, 220, 90),
	greenDark = Color3.fromRGB(40, 150, 50),
	yellow = Color3.fromRGB(255, 205, 60),
	yellowDark = Color3.fromRGB(230, 140, 20),
	red = Color3.fromRGB(255, 90, 90),
	redDark = Color3.fromRGB(190, 40, 50),
	blue = Color3.fromRGB(80, 180, 255),
	blueDark = Color3.fromRGB(30, 110, 210),
	purple = Color3.fromRGB(170, 110, 255),
	purpleDark = Color3.fromRGB(110, 60, 200),
	panel = Color3.fromRGB(255, 248, 232),
	panelDark = Color3.fromRGB(255, 226, 170),
	ink = Color3.fromRGB(35, 30, 50),
	white = Color3.fromRGB(255, 255, 255),
}

-- UI.new("Frame", { Size = ..., Parent = ... }, { hijos })
function UI.new(className: string, props: { [string]: any }?, children: { Instance }?): any
	local instance = Instance.new(className)
	local parent = nil
	if props then
		for key, value in props do
			if key == "Parent" then
				parent = value
			else
				(instance :: any)[key] = value
			end
		end
	end
	if children then
		for _, child in children do
			child.Parent = instance
		end
	end
	if parent then
		instance.Parent = parent
	end
	return instance
end

function UI.corner(radius: number?): UICorner
	return UI.new("UICorner", { CornerRadius = UDim.new(0, radius or 12) })
end

function UI.stroke(thickness: number?, color: Color3?): UIStroke
	return UI.new("UIStroke", {
		Thickness = thickness or 3,
		Color = color or UI.colors.ink,
		ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
		LineJoinMode = Enum.LineJoinMode.Round,
	})
end

function UI.textStroke(thickness: number?, color: Color3?): UIStroke
	return UI.new("UIStroke", {
		Thickness = thickness or 2.5,
		Color = color or UI.colors.ink,
		ApplyStrokeMode = Enum.ApplyStrokeMode.Contextual,
		LineJoinMode = Enum.LineJoinMode.Round,
	})
end

function UI.gradient(top: Color3, bottom: Color3): UIGradient
	return UI.new("UIGradient", {
		Color = ColorSequence.new(top, bottom),
		Rotation = 90,
	})
end

function UI.padding(px: number): UIPadding
	local u = UDim.new(0, px)
	return UI.new("UIPadding", { PaddingLeft = u, PaddingRight = u, PaddingTop = u, PaddingBottom = u })
end

function UI.label(props: { [string]: any }): TextLabel
	local defaults: { [string]: any } = {
		BackgroundTransparency = 1,
		FontFace = UI.font,
		TextColor3 = UI.colors.white,
		TextScaled = true,
		Size = UDim2.fromScale(1, 1),
	}
	for k, v in props do
		if k ~= "NoStroke" and k ~= "StrokeThickness" then -- opciones propias, no propiedades
			defaults[k] = v
		end
	end
	local label = UI.new("TextLabel", defaults)
	if props.NoStroke == nil then
		UI.textStroke(props.StrokeThickness or 2.5).Parent = label
	end
	return label
end

-- Profundidad de los botones y paneles: el "canto" oscuro que asoma abajo.
UI.DEPTH = 6

local function shade(color: Color3, dark: Color3): ColorSequence
	return ColorSequence.new({
		ColorSequenceKeypoint.new(0, color:Lerp(UI.colors.white, 0.42)),
		ColorSequenceKeypoint.new(0.5, color),
		ColorSequenceKeypoint.new(1, color:Lerp(dark, 0.6)),
	})
end

-- Bloque 3D dentro de `container`: un canto oscuro abajo ("Lip") y la cara arriba
-- ("Face") con degradé, borde y un brillo. El contenido va dentro de la cara.
function UI.slab(container: GuiObject, color: Color3, dark: Color3, radius: number?, depth: number?): Frame
	local r = radius or 14
	local d = depth or UI.DEPTH
	container.BackgroundTransparency = 1
	UI.new("Frame", {
		Name = "Lip",
		Size = UDim2.fromScale(1, 1),
		Position = UDim2.fromOffset(0, d),
		BackgroundColor3 = dark:Lerp(UI.colors.ink, 0.2),
		ZIndex = 0,
		Parent = container,
	}, { UI.corner(r), UI.stroke(3) })
	local face = UI.new("Frame", {
		Name = "Face",
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = UI.colors.white,
		ZIndex = 1,
		Parent = container,
	}, {
		UI.corner(r),
		UI.stroke(3),
		UI.new("UIGradient", { Name = "Shade", Rotation = 90, Color = shade(color, dark) }),
	})
	UI.new("Frame", {
		Name = "Gloss",
		Size = UDim2.new(1, -12, 0.4, 0),
		Position = UDim2.fromOffset(6, 4),
		BackgroundColor3 = UI.colors.white,
		ZIndex = 0,
		Parent = face,
	}, {
		UI.corner(math.max(4, r - 4)),
		UI.new("UIGradient", {
			Rotation = 90,
			Transparency = NumberSequence.new({
				NumberSequenceKeypoint.new(0, 0.45),
				NumberSequenceKeypoint.new(1, 1),
			}),
		}),
	})
	return face
end

-- Cambia los colores de un bloque hecho con UI.slab.
function UI.recolor(container: Instance, color: Color3, dark: Color3)
	local face = container:FindFirstChild("Face")
	local gradient = face and face:FindFirstChild("Shade")
	if gradient and gradient:IsA("UIGradient") then
		gradient.Color = shade(color, dark)
	end
	local lip = container:FindFirstChild("Lip")
	if lip and lip:IsA("Frame") then
		lip.BackgroundColor3 = dark:Lerp(UI.colors.ink, 0.2)
	end
end

-- Animaciones de un botón 3D: crece al pasar el mouse y la cara baja al apretar.
local function animateButton(button: GuiButton, face: Frame, depth: number)
	local scale = UI.new("UIScale", { Parent = button })
	local up = UDim2.fromOffset(0, 0)
	local down = UDim2.fromOffset(0, depth - 2)
	button.MouseEnter:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.1), { Scale = 1.05 }):Play()
	end)
	button.MouseLeave:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.1), { Scale = 1 }):Play()
		TweenService:Create(face, TweenInfo.new(0.08), { Position = up }):Play()
	end)
	button.MouseButton1Down:Connect(function()
		TweenService:Create(face, TweenInfo.new(0.05), { Position = down }):Play()
	end)
	button.MouseButton1Up:Connect(function()
		TweenService:Create(face, TweenInfo.new(0.12, Enum.EasingStyle.Back), { Position = up }):Play()
	end)
end

-- Botón 3D con degradé, borde, canto y brillo.
function UI.button(props: {
	Text: string,
	Color: Color3?,
	ColorDark: Color3?,
	Size: UDim2?,
	Position: UDim2?,
	AnchorPoint: Vector2?,
	Parent: Instance?,
	TextSize: number?,
	LayoutOrder: number?,
	Radius: number?,
	OnClick: (() -> ())?,
}): TextButton
	local color = props.Color or UI.colors.green
	local dark = props.ColorDark or UI.colors.greenDark
	local button = UI.new("TextButton", {
		Size = props.Size or UDim2.fromOffset(160, 50),
		Position = props.Position or UDim2.new(),
		AnchorPoint = props.AnchorPoint or Vector2.zero,
		BackgroundTransparency = 1,
		AutoButtonColor = false,
		Text = "",
		LayoutOrder = props.LayoutOrder or 0,
		Parent = props.Parent,
	})
	local face = UI.slab(button, color, dark, props.Radius or 14)
	local label = UI.label({
		Name = "Label",
		Text = props.Text,
		Size = UDim2.new(1, -12, 1, -8),
		Position = UDim2.fromOffset(6, 4),
		Parent = face,
	})
	if props.TextSize then
		label.TextScaled = false
		label.TextSize = props.TextSize
	end
	animateButton(button, face, UI.DEPTH)
	if props.OnClick then
		button.Activated:Connect(props.OnClick)
	end
	return button
end

-- Botón cuadrado con un ícono 3D (ViewportFrame) que sale por arriba y el nombre abajo.
-- Devuelve el botón y el ViewportFrame para ponerle el modelo.
function UI.iconButton(props: {
	Text: string,
	Color: Color3,
	ColorDark: Color3,
	Size: number?,
	LayoutOrder: number?,
	Parent: Instance?,
	OnClick: (() -> ())?,
}): (TextButton, ViewportFrame)
	local size = props.Size or 84
	local button = UI.new("TextButton", {
		Size = UDim2.fromOffset(size, size),
		BackgroundTransparency = 1,
		AutoButtonColor = false,
		Text = "",
		LayoutOrder = props.LayoutOrder or 0,
		Parent = props.Parent,
	})
	local face = UI.slab(button, props.Color, props.ColorDark, 18)
	local view = UI.new("ViewportFrame", {
		Name = "Icon",
		Size = UDim2.fromScale(1.08, 1.08),
		Position = UDim2.new(0.5, 0, 0, -size * 0.2),
		AnchorPoint = Vector2.new(0.5, 0),
		BackgroundTransparency = 1,
		ZIndex = 2,
		Parent = face,
	})
	UI.label({
		Name = "Label",
		Text = props.Text,
		Size = UDim2.new(1, -6, 0, math.floor(size * 0.26)),
		Position = UDim2.new(0, 3, 1, -math.floor(size * 0.29)),
		ZIndex = 3,
		StrokeThickness = 2.5,
		Parent = face,
	})
	animateButton(button, face, UI.DEPTH)
	if props.OnClick then
		button.Activated:Connect(props.OnClick)
	end
	return button, view
end

function UI.setButtonText(button: TextButton, text: string)
	local label = button:FindFirstChild("Label", true)
	if label and label:IsA("TextLabel") then
		label.Text = text
	end
end

function UI.setButtonColor(button: TextButton, top: Color3, bottom: Color3)
	UI.recolor(button, top, bottom)
end

-- Panel 3D con título y botón de cerrar. Devuelve (frame, contenido).
function UI.panel(props: {
	Title: string,
	Size: UDim2,
	Position: UDim2?,
	AnchorPoint: Vector2?,
	Parent: Instance,
	Color: Color3?,
	OnClose: (() -> ())?,
}): (Frame, Frame)
	local frame = UI.new("Frame", {
		Name = props.Title,
		Size = props.Size,
		Position = props.Position or UDim2.fromScale(0.5, 0.5),
		AnchorPoint = props.AnchorPoint or Vector2.new(0.5, 0.5),
		Visible = false,
		Parent = props.Parent,
	}, {
		UI.new("UIScale", { Name = "PopScale" }),
	})
	-- cuerpo crema con canto
	local body = UI.slab(frame, UI.colors.panel, UI.colors.panelDark, 22, 8)
	local bodyShade = body:FindFirstChild("Shade")
	if bodyShade and bodyShade:IsA("UIGradient") then
		bodyShade.Color = ColorSequence.new(UI.colors.white, UI.colors.panel)
	end
	local gloss = body:FindFirstChild("Gloss")
	if gloss then
		gloss:Destroy()
	end
	local headerColor = props.Color or UI.colors.yellow
	local headerHolder = UI.new("Frame", {
		Name = "Header",
		Size = UDim2.new(1, -16, 0, 58),
		Position = UDim2.fromOffset(8, 8),
		ZIndex = 2,
		Parent = body,
	})
	local header = UI.slab(headerHolder, headerColor, headerColor:Lerp(UI.colors.ink, 0.35), 16, 5)
	UI.label({
		Text = props.Title,
		Size = UDim2.new(1, -90, 0, 40),
		Position = UDim2.fromOffset(18, 8),
		TextXAlignment = Enum.TextXAlignment.Left,
		StrokeThickness = 3,
		ZIndex = 2,
		Parent = header,
	})
	UI.button({
		Text = "X",
		Color = UI.colors.red,
		ColorDark = UI.colors.redDark,
		Size = UDim2.fromOffset(44, 44),
		Position = UDim2.new(1, -8, 0, 4),
		AnchorPoint = Vector2.new(1, 0),
		Parent = header,
		OnClick = function()
			if props.OnClose then
				props.OnClose()
			else
				frame.Visible = false
			end
		end,
	})
	local content = UI.new("Frame", {
		Name = "Content",
		Size = UDim2.new(1, -24, 1, -88),
		Position = UDim2.fromOffset(12, 78),
		BackgroundTransparency = 1,
		ZIndex = 2,
		Parent = body,
	})
	return frame, content
end

-- Animación de aparecer con rebote.
function UI.pop(frame: GuiObject)
	local scale = frame:FindFirstChild("PopScale") :: UIScale?
	frame.Visible = true
	if scale then
		scale.Scale = 0.7
		TweenService:Create(scale, TweenInfo.new(0.25, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale = 1 }):Play()
	end
end

return UI
