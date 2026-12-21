--!strict
-- Lobby: el portal de la tienda (el remolino gira y al tocarlo o con su botón
-- se abren las mejoras) y el puesto de venta (abre el panel de animales).

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local Hud = require(script.Parent:WaitForChild("Hud"))

local Lobby = {}

local player = Players.LocalPlayer
local lastTouch = 0

local function open(name: string)
	local fn = Hud.openPanel
	if fn then
		fn(name)
	end
end

local function connectPrompt(root: Instance, name: string, panel: string)
	local prompt = root:FindFirstChild(name, true)
	if prompt and prompt:IsA("ProximityPrompt") then
		prompt.Triggered:Connect(function()
			open(panel)
		end)
	end
end

local function setupShop(shop: Instance)
	connectPrompt(shop, "ShopPrompt", "upgrades")

	-- el remolino gira alrededor del eje del aro (la dirección a la que mira el portal)
	local swirl = shop:FindFirstChild("Swirl")
	local base = shop:IsA("Model") and shop.PrimaryPart
	if swirl and swirl:IsA("Model") and swirl.PrimaryPart and base then
		local start = swirl:GetPivot()
		local center = start.Position
		local rotation = start - center
		local axis = base.CFrame.LookVector
		local angle = 0
		RunService.RenderStepped:Connect(function(dt)
			angle = (angle + dt * 1.8) % (2 * math.pi)
			swirl:PivotTo(CFrame.new(center) * CFrame.fromAxisAngle(axis, angle) * rotation)
		end)
	end

	-- entrar al portal abre la tienda
	local surface = shop:FindFirstChild("PortalSurface")
	if surface and surface:IsA("BasePart") then
		surface.Touched:Connect(function(hit)
			local character = player.Character
			if not character or not hit:IsDescendantOf(character) then
				return
			end
			local now = os.clock()
			if now - lastTouch > 3 then
				lastTouch = now
				open("upgrades")
			end
		end)
	end
end

function Lobby.init()
	local lobby = workspace:WaitForChild("Map"):WaitForChild("Lobby")
	local shop = lobby:WaitForChild("Shop", 30)
	if shop then
		setupShop(shop)
	end
	local sell = lobby:WaitForChild("SellStand", 30)
	if sell then
		connectPrompt(sell, "SellPrompt", "animals")
	end
end

return Lobby
