--!strict
-- Corrales del lobby: cada jugador recibe uno. Sus animales colocados aparecen
-- sueltos adentro (el paseo lo anima cada cliente, ver Controllers/Corrals) y
-- generan monedas cada segundo.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Economy = require(Config:WaitForChild("Economy"))

local DataService = require(script.Parent:WaitForChild("DataService"))
local PetService = require(script.Parent:WaitForChild("PetService"))

local PlotService = {}

type Plot = {
	model: Model,
	index: number,
	owner: Player?,
	pets: Folder,
	walk: BasePart?,
}

local plots: { Plot } = {}
local plotOf: { [Player]: Plot } = {}
local incomeCache: { [Player]: number } = {}

local spawnRng = Random.new()

local function setSignText(part: Instance?, text: string, color: Color3?)
	if not part then
		return
	end
	for _, gui in part:GetChildren() do
		if gui:IsA("SurfaceGui") then
			local label = gui:FindFirstChild("Label")
			if label and label:IsA("TextLabel") then
				label.Text = text
				if color then
					label.TextColor3 = color
				end
			end
		end
	end
end

local function incomeBillboard(model: Model, income: number, color: Color3)
	local root = model.PrimaryPart
	if not root then
		return
	end
	local height = (model:GetAttribute("Height") :: number?) or 3
	local _, size = model:GetBoundingBox()
	local gui = Instance.new("BillboardGui")
	gui.Name = "Income"
	gui.Size = UDim2.fromOffset(110, 26)
	gui.StudsOffsetWorldSpace = Vector3.new(0, math.max(size.Y, height) + 0.8, 0)
	gui.AlwaysOnTop = false
	gui.MaxDistance = 70
	gui.LightInfluence = 0
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Text = "$" .. Format.number(income) .. "/s"
	label.TextScaled = true
	label.FontFace = Font.fromEnum(Enum.Font.FredokaOne)
	label.TextColor3 = color
	label.TextStrokeTransparency = 0.2
	label.Parent = gui
	gui.Parent = root
end

-- Lugar al azar dentro de la zona del paseo (en el piso, mirando a cualquier lado).
local function randomSpot(plot: Plot): CFrame
	local walk = plot.walk
	if not walk then
		return plot.model:GetPivot()
	end
	local half = walk.Size / 2
	local x = spawnRng:NextNumber(-half.X + 2, half.X - 2)
	local z = spawnRng:NextNumber(-half.Z + 2, half.Z - 2)
	local pos = walk.CFrame:PointToWorldSpace(Vector3.new(x, 0, z))
	return CFrame.new(pos) * CFrame.Angles(0, spawnRng:NextNumber(0, math.pi * 2), 0)
end

function PlotService.refresh(player: Player)
	local plot = plotOf[player]
	local data = DataService.get(player)
	incomeCache[player] = PetService.totalIncome(player)
	if not plot or not data then
		return
	end
	local slots = PetService.slotCount(player)
	local placed = {}
	for uid, pet in data.pets do
		if pet.placed then
			table.insert(placed, { uid = uid, pet = pet, income = PetUtil.income(pet) })
		end
	end
	table.sort(placed, function(a, b)
		return a.income > b.income
	end)
	local wanted = {}
	local count = 0
	for i, entry in placed do
		if i > slots then
			break
		end
		wanted[entry.uid] = entry
		count += 1
	end
	-- sólo se tocan los animales que cambiaron: los demás siguen paseando
	for _, child in plot.pets:GetChildren() do
		if not wanted[child.Name] then
			child:Destroy()
		end
	end
	for uid, entry in wanted do
		if plot.pets:FindFirstChild(uid) then
			continue
		end
		local model = PetUtil.createModel(entry.pet, PetUtil.plotScale(entry.pet))
		if model then
			model.Name = uid
			model:PivotTo(randomSpot(plot))
			model:SetAttribute("PetId", entry.pet.id)
			model:SetAttribute("OwnerId", player.UserId)
			incomeBillboard(model, entry.income, PetUtil.rarityColor(entry.pet))
			model.Parent = plot.pets
		end
	end
	setSignText(plot.model:FindFirstChild("Sign"), "Corral de " .. player.DisplayName)
	setSignText(plot.model:FindFirstChild("IncomeBoard"), "$" .. Format.number(incomeCache[player]) .. "/s")
	setSignText(plot.model:FindFirstChild("CapacityBoard"), string.format("🐾 %d/%d", count, slots))
end

function PlotService.incomeOf(player: Player): number
	return incomeCache[player] or 0
end

function PlotService.teleportHome(player: Player)
	local plot = plotOf[player]
	local character = player.Character
	if not plot or not character then
		return
	end
	local home = plot.model:FindFirstChild("Home")
	if home and home:IsA("BasePart") then
		character:PivotTo(home.CFrame + Vector3.new(0, 2, 0))
	end
end

function PlotService.plotIndex(player: Player): number?
	local plot = plotOf[player]
	return if plot then plot.index else nil
end

local function assign(player: Player)
	for _, plot in plots do
		if not plot.owner then
			plot.owner = player
			plotOf[player] = plot
			player:SetAttribute("PlotIndex", plot.index)
			plot.model:SetAttribute("OwnerId", player.UserId)
			PlotService.refresh(player)
			return
		end
	end
	DataService.notify(player, "No quedan corrales libres en este servidor: tus animales no generan hasta que se libere una.", "warn")
end

local function release(player: Player)
	local plot = plotOf[player]
	plotOf[player] = nil
	incomeCache[player] = nil
	if not plot then
		return
	end
	plot.owner = nil
	plot.model:SetAttribute("OwnerId", nil)
	plot.pets:ClearAllChildren()
	setSignText(plot.model:FindFirstChild("Sign"), "Libre")
	setSignText(plot.model:FindFirstChild("IncomeBoard"), "$0/s")
	setSignText(plot.model:FindFirstChild("CapacityBoard"), "🐾 0/6")
end

function PlotService.init()
	local map = workspace:WaitForChild("Map")
	local folder = map:WaitForChild("Plots")
	for _, model in folder:GetChildren() do
		if model:IsA("Model") then
			local walk = model:FindFirstChild("Walkable")
			local pets = Instance.new("Folder")
			pets.Name = "Animals"
			pets.Parent = model
			table.insert(plots, {
				model = model,
				index = (model:GetAttribute("PlotIndex") :: number?) or (#plots + 1),
				owner = nil,
				pets = pets,
				walk = if walk and walk:IsA("BasePart") then walk else nil,
			})
		end
	end
	table.sort(plots, function(a, b)
		return a.index < b.index
	end)

	PetService.onPlacedChanged = PlotService.refresh
	DataService.incomeOf = PlotService.incomeOf
	DataService.onLoaded(function(player)
		assign(player)
		DataService.sync(player)
	end)
	Players.PlayerRemoving:Connect(release)

	-- cobrar la parcela cada segundo
	task.spawn(function()
		while true do
			task.wait(Economy.incomeTick)
			for player in plotOf do
				local income = incomeCache[player] or 0
				if income > 0 then
					DataService.addCoins(player, income * Economy.incomeTick)
					DataService.sync(player, true)
				end
			end
		end
	end)

	Net.event("Teleport").OnServerEvent:Connect(function(player, where)
		if where == "home" then
			PlotService.teleportHome(player)
		end
	end)
end

return PlotService
