--!strict
-- Cohetes volando (los de todos los jugadores) y efectos de eclosión.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Debris = game:GetService("Debris")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Config = Shared:WaitForChild("Config")
local Rarities = require(Config:WaitForChild("Rarities"))

local Sound = require(script.Parent:WaitForChild("Sound"))
local Pads = require(script.Parent:WaitForChild("Pads"))

local player = Players.LocalPlayer

local Rockets = {}

-- El controlador de lanzamiento se engancha acá para seguir su cohete.
Rockets.onOwnRocket = nil :: ((Model, any) -> ())?
Rockets.onOwnLanded = nil :: ((Vector3) -> ())?

local folder: Folder

local function addTrail(rocket: Model)
	local body = rocket:FindFirstChild("Body")
	local exhaust = body and body:FindFirstChild("Exhaust")
	if not exhaust then
		return
	end
	local fire = Instance.new("Fire")
	fire.Size = 4
	fire.Heat = 12
	fire.Color = Color3.fromRGB(255, 160, 40)
	fire.SecondaryColor = Color3.fromRGB(255, 240, 120)
	fire.Parent = exhaust
	local smoke = Instance.new("ParticleEmitter")
	smoke.Texture = "rbxasset://textures/particles/smoke_main.dds"
	smoke.Rate = 60
	smoke.Lifetime = NumberRange.new(0.8, 1.4)
	smoke.Speed = NumberRange.new(2, 4)
	smoke.SpreadAngle = Vector2.new(15, 15)
	smoke.EmissionDirection = Enum.NormalId.Left -- -X del cilindro = hacia la tobera
	smoke.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.2), NumberSequenceKeypoint.new(1, 4) })
	smoke.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.2), NumberSequenceKeypoint.new(1, 1) })
	smoke.Color = ColorSequence.new(Color3.fromRGB(240, 240, 245))
	smoke.Parent = exhaust
end

local function boom(position: Vector3)
	local explosion = Instance.new("Explosion")
	explosion.Position = position
	explosion.BlastRadius = 6
	explosion.BlastPressure = 0
	explosion.DestroyJointRadiusPercent = 0
	explosion.ExplosionType = Enum.ExplosionType.NoCraters
	explosion.Parent = workspace
	Sound.playAt("land", position)
end

local function fly(info: any)
	-- despega el mismo cohete que apareció en la plataforma
	local rocket = Pads.takeRocket(info.pad)
	if not rocket then
		local assets = ReplicatedStorage:FindFirstChild("Assets")
		local template = assets and assets:FindFirstChild("Rocket")
		if not template or not template:IsA("Model") then
			return
		end
		rocket = template:Clone()
		for _, d in rocket:GetDescendants() do
			if d:IsA("BasePart") then
				d.Anchored = true
				d.CanCollide = false
				d.CanQuery = false
			end
		end
	end
	assert(rocket, "rocket")
	rocket.Parent = folder
	addTrail(rocket)
	local own = info.owner == player.UserId
	if own and Rockets.onOwnRocket then
		Rockets.onOwnRocket(rocket, info)
	end
	local flightSound = Sound.loop("flight", rocket.PrimaryPart)
	Sound.playAt("launch", info.from)

	local from: Vector3 = info.from
	local to: Vector3 = info.to
	local duration: number = info.time
	local apex: number = info.apex
	local start = os.clock()
	local connection
	connection = RunService.RenderStepped:Connect(function()
		local a = math.clamp((os.clock() - start) / duration, 0, 1)
		-- avanza más rápido al principio (efecto de impulso)
		local e = 1 - (1 - a) ^ 1.25
		local function at(t: number): Vector3
			local base = from:Lerp(to, t)
			return base + Vector3.new(0, apex * 4 * t * (1 - t), 0)
		end
		local pos = at(e)
		local ahead = at(math.min(e + 0.01, 1))
		local dir = ahead - pos
		if dir.Magnitude < 1e-3 then
			dir = Vector3.new(0, -1, 0)
		end
		-- el eje del cohete (+Y del modelo) apunta hacia donde va
		local cf = CFrame.lookAt(pos, pos + dir) * CFrame.Angles(-math.pi / 2, 0, 0)
		rocket:PivotTo(cf)
		if a >= 1 then
			connection:Disconnect()
			if flightSound then
				Sound.stop("flight")
			end
			boom(to)
			rocket:Destroy()
			if own and Rockets.onOwnLanded then
				Rockets.onOwnLanded(to)
			end
		end
	end)
end

local function hatchEffect(info: any)
	local position: Vector3 = info.position
	local rarity = Rarities.byId[info.rarity]
	local color = if rarity then Color3.fromRGB(rarity.color[1], rarity.color[2], rarity.color[3]) else Color3.new(1, 1, 1)
	local holder = Instance.new("Part")
	holder.Anchored = true
	holder.CanCollide = false
	holder.CanQuery = false
	holder.Transparency = 1
	holder.Size = Vector3.one
	holder.Position = position + Vector3.new(0, 2, 0)
	holder.Parent = folder
	local burst = Instance.new("ParticleEmitter")
	burst.Texture = "rbxasset://textures/particles/sparkles_main.dds"
	burst.Rate = 0
	burst.Speed = NumberRange.new(12, 24)
	burst.SpreadAngle = Vector2.new(180, 180)
	burst.Lifetime = NumberRange.new(0.8, 1.4)
	burst.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.2), NumberSequenceKeypoint.new(1, 0) })
	burst.Color = ColorSequence.new(color, Color3.new(1, 1, 1))
	burst.LightEmission = 0.6
	burst.Acceleration = Vector3.new(0, -20, 0)
	burst.Parent = holder
	burst:Emit(60)
	local light = Instance.new("PointLight")
	light.Color = color
	light.Range = 24
	light.Brightness = 4
	light.Parent = holder
	Debris:AddItem(holder, 2.5)
	if info.owner ~= player.UserId then
		Sound.playAt("hatch", position)
	end
end

function Rockets.init()
	folder = Instance.new("Folder")
	folder.Name = "LocalEffects"
	folder.Parent = workspace
	Net.event("RocketLaunched").OnClientEvent:Connect(fly)
	Net.event("HatchEffect").OnClientEvent:Connect(hatchEffect)
end

return Rockets
