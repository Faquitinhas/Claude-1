--!strict
-- Muestra modelos 3D dentro de ViewportFrames: íconos de la interfaz y mascotas.

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local PetUtil = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("PetUtil"))

local Viewport = {}

-- Encuadra el modelo (ya dentro del frame) con una vista 3/4 desde adelante.
local function frameModel(frame: ViewportFrame, model: Model, opts: { fov: number?, yaw: number?, pitch: number?, fill: number? }?)
	local o = opts or {}
	local center, size = model:GetBoundingBox()
	local radius = size.Magnitude / 2
	local fov = o.fov or 32
	local camera = Instance.new("Camera")
	camera.FieldOfView = fov
	-- los modelos miran hacia -Z: la cámara va adelante, un poco a la derecha y arriba
	local yaw, pitch = math.rad(o.yaw or 22), math.rad(o.pitch or 14)
	local dir = Vector3.new(math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch))
	local distance = radius / math.sin(math.rad(fov / 2)) * (o.fill or 0.8)
	camera.CFrame = CFrame.lookAt(center.Position + dir * distance, center.Position)
	camera.Parent = frame
	frame.CurrentCamera = camera
	frame.Ambient = Color3.fromRGB(175, 175, 190)
	frame.LightColor = Color3.fromRGB(255, 250, 240)
	frame.LightDirection = Vector3.new(0.5, -1, 0.8)
end

-- Saca el modelo y la cámara anteriores, pero deja las esquinas y bordes del frame.
local function clear(frame: ViewportFrame)
	for _, child in frame:GetChildren() do
		if child:IsA("Model") or child:IsA("Camera") or child:IsA("WorldModel") then
			child:Destroy()
		end
	end
end

local function prepare(model: Model): Model
	for _, d in model:GetDescendants() do
		if d:IsA("Sparkles") or d:IsA("ParticleEmitter") or d:IsA("Light") then
			d:Destroy()
		elseif d:IsA("BasePart") then
			d.Anchored = true
		end
	end
	model:PivotTo(CFrame.new())
	return model
end

-- Busca la plantilla de un ícono: "rocket", "egg:<zona>", "pet:<id>" o un modelo de Assets.Icons.
function Viewport.template(name: string): Model?
	local assets = ReplicatedStorage:FindFirstChild("Assets")
	if not assets then
		return nil
	end
	local found: Instance? = nil
	if name == "rocket" then
		found = assets:FindFirstChild("Rocket")
	elseif string.sub(name, 1, 4) == "egg:" then
		local eggs = assets:FindFirstChild("Eggs")
		found = eggs and eggs:FindFirstChild(string.sub(name, 5))
	elseif string.sub(name, 1, 4) == "pet:" then
		local pets = assets:FindFirstChild("Pets")
		found = pets and pets:FindFirstChild(string.sub(name, 5))
	else
		local icons = assets:FindFirstChild("Icons")
		found = icons and icons:FindFirstChild(name)
	end
	if found and found:IsA("Model") then
		return found
	end
	return nil
end

-- Pone un ícono 3D en el frame. Devuelve false si no encontró el modelo.
function Viewport.icon(frame: ViewportFrame, name: string, opts: { fov: number?, yaw: number?, pitch: number?, fill: number? }?): boolean
	clear(frame)
	local template = Viewport.template(name)
	if not template then
		return false
	end
	local model = prepare(template:Clone())
	model.Parent = frame
	frameModel(frame, model, opts)
	return true
end

function Viewport.pet(frame: ViewportFrame, record: any, silhouette: boolean?)
	clear(frame)
	local model = PetUtil.createModel({ id = record.id, size = record.size or "normal", variant = record.variant or "normal" }, 1)
	if not model then
		return
	end
	prepare(model).Parent = frame
	frameModel(frame, model, { fov = 40, yaw = 20, pitch = 13, fill = 0.78 })
	frame.ImageColor3 = if silhouette then Color3.fromRGB(20, 20, 30) else Color3.new(1, 1, 1)
end

return Viewport
