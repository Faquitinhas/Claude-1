--!strict
-- Cohetes volando (los de todos los jugadores) y efectos de eclosión.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Config = Shared:WaitForChild("Config")
local Rarities = require(Config:WaitForChild("Rarities"))

local Sound = require(script.Parent:WaitForChild("Sound"))
local Pads = require(script.Parent:WaitForChild("Pads"))
local Effects = require(script.Parent:WaitForChild("Effects"))

local player = Players.LocalPlayer

local Rockets = {}

-- El controlador de lanzamiento se engancha acá para seguir su cohete.
Rockets.onOwnRocket = nil :: ((Model, any) -> ())?
Rockets.onOwnLanded = nil :: ((Vector3) -> ())?

local folder: Folder

local function addTrail(rocket: Model)
	local body = rocket:FindFirstChild("Body")
	local exhaust = body and body:FindFirstChild("Exhaust")
	if exhaust and exhaust:IsA("Attachment") then
		Effects.attachExhaust(exhaust)
	end
end

local function boom(position: Vector3)
	Effects.landing(position)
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
	Effects.liftoff(info.from)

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
	local scale = if type(info.scale) == "number" then info.scale else 1
	Effects.hatch(position, color, if rarity then rarity.tier else 0, scale, Effects.eggColors(info.zone))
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
