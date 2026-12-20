--!strict
-- Muestra un modelo dentro de un ViewportFrame (íconos de mascotas).

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local PetUtil = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("PetUtil"))

local Viewport = {}

function Viewport.pet(frame: ViewportFrame, record: any, silhouette: boolean?)
	frame:ClearAllChildren()
	local model = PetUtil.createModel({ id = record.id, size = record.size or "normal", variant = record.variant or "normal" }, 1)
	if not model then
		return
	end
	for _, d in model:GetDescendants() do
		if d:IsA("Sparkles") then
			d:Destroy()
		end
	end
	model:PivotTo(CFrame.new())
	model.Parent = frame
	local center, size = model:GetBoundingBox()
	local radius = math.max(size.X, size.Y, size.Z)
	local camera = Instance.new("Camera")
	camera.FieldOfView = 40
	local eye = center.Position + Vector3.new(radius * 0.55, radius * 0.35, -radius * 1.55)
	camera.CFrame = CFrame.lookAt(eye, center.Position)
	camera.Parent = frame
	frame.CurrentCamera = camera
	frame.Ambient = Color3.fromRGB(200, 200, 200)
	frame.LightColor = Color3.fromRGB(255, 255, 255)
	frame.LightDirection = Vector3.new(-1, -2, 1)
	frame.ImageColor3 = if silhouette then Color3.fromRGB(20, 20, 30) else Color3.new(1, 1, 1)
end

return Viewport
