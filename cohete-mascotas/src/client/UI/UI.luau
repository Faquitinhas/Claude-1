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

-- Botón con degradé, borde y animación al apretar.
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
	OnClick: (() -> ())?,
}): TextButton
	local color = props.Color or UI.colors.green
	local dark = props.ColorDark or UI.colors.greenDark
	local button = UI.new("TextButton", {
		Size = props.Size or UDim2.fromOffset(160, 50),
		Position = props.Position or UDim2.new(),
		AnchorPoint = props.AnchorPoint or Vector2.zero,
		BackgroundColor3 = UI.colors.white,
		AutoButtonColor = false,
		Text = "",
		LayoutOrder = props.LayoutOrder or 0,
		Parent = props.Parent,
	}, {
		UI.corner(12),
		UI.stroke(3),
		UI.gradient(color, dark),
	})
	local label = UI.label({
		Name = "Label",
		Text = props.Text,
		Size = UDim2.new(1, -12, 1, -8),
		Position = UDim2.fromOffset(6, 4),
		Parent = button,
	})
	if props.TextSize then
		label.TextScaled = false
		label.TextSize = props.TextSize
	end
	local scale = UI.new("UIScale", { Parent = button })
	button.MouseEnter:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.1), { Scale = 1.06 }):Play()
	end)
	button.MouseLeave:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.1), { Scale = 1 }):Play()
	end)
	button.MouseButton1Down:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.06), { Scale = 0.94 }):Play()
	end)
	button.MouseButton1Up:Connect(function()
		TweenService:Create(scale, TweenInfo.new(0.1), { Scale = 1.06 }):Play()
	end)
	if props.OnClick then
		button.Activated:Connect(props.OnClick)
	end
	return button
end

function UI.setButtonText(button: TextButton, text: string)
	local label = button:FindFirstChild("Label")
	if label and label:IsA("TextLabel") then
		label.Text = text
	end
end

function UI.setButtonColor(button: TextButton, top: Color3, bottom: Color3)
	local gradient = button:FindFirstChildOfClass("UIGradient")
	if gradient then
		gradient.Color = ColorSequence.new(top, bottom)
	end
end

-- Panel con título y botón de cerrar. Devuelve (frame, contenido).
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
		BackgroundColor3 = UI.colors.panel,
		Visible = false,
		Parent = props.Parent,
	}, {
		UI.corner(18),
		UI.stroke(4),
		UI.new("UIScale", { Name = "PopScale" }),
	})
	local header = UI.new("Frame", {
		Name = "Header",
		Size = UDim2.new(1, 0, 0, 56),
		BackgroundColor3 = UI.colors.white,
		Parent = frame,
	}, {
		UI.corner(18),
		UI.gradient(props.Color or UI.colors.yellow, UI.colors.yellowDark),
	})
	UI.label({
		Text = props.Title,
		Size = UDim2.new(1, -90, 0, 40),
		Position = UDim2.fromOffset(18, 8),
		TextXAlignment = Enum.TextXAlignment.Left,
		StrokeThickness = 3,
		Parent = header,
	})
	UI.button({
		Text = "X",
		Color = UI.colors.red,
		ColorDark = UI.colors.redDark,
		Size = UDim2.fromOffset(44, 44),
		Position = UDim2.new(1, -8, 0, 6),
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
		Size = UDim2.new(1, -24, 1, -72),
		Position = UDim2.fromOffset(12, 64),
		BackgroundTransparency = 1,
		Parent = frame,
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
