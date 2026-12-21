--!strict
-- Plataformas de lanzamiento y la secuencia completa de cada tiro:
-- entrar a la zona -> aparece el cohete -> tirar de la cuerda -> el cohete
-- vuela -> cae un huevo -> el huevo intenta crecer por etapas -> se abre y
-- sale un animal de la zona.
--
-- Las plataformas están vacías. El estado del cohete de cada una se publica
-- en atributos del modelo (Owner, RocketState) y cada cliente lo dibuja con
-- sus animaciones (Controllers/Pads):
--   "none"     sin cohete
--   "summon"   el cohete está apareciendo (todavía no se puede tirar)
--   "ready"    listo para tirar de la cuerda
--   "launched" salió volando
--
-- El servidor decide todo (distancia, zona, animal, tamaño); los clientes
-- sólo animan el cohete y muestran la cámara y los carteles.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Debris = game:GetService("Debris")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Zones = require(Config:WaitForChild("Zones"))
local Rarities = require(Config:WaitForChild("Rarities"))
local Economy = require(Config:WaitForChild("Economy"))
local Pets = require(Config:WaitForChild("Pets"))

local DataService = require(script.Parent:WaitForChild("DataService"))
local PetService = require(script.Parent:WaitForChild("PetService"))
local UpgradeService = require(script.Parent:WaitForChild("UpgradeService"))

local LaunchService = {}

local STAGE_TIME = 1.5 -- segundos entre cada intento de crecer
local FAIL_TIME = 0.9 -- pausa después del intento fallido
local DISPLAY_TIME = 4 -- cuánto queda el animal en el cañón después de salir
local LAUNCH_COOLDOWN = 0.8
local EGG_BASE_HEIGHT = 1.6 -- alto del centro del huevo sobre el piso (escala 1)
local SUMMON_TIME = 1.9 -- dura la animación de aparición del cohete
local ZONE_RADIUS = 4.9 -- radio de la zona de cada plataforma (la base mide 10)
local ZONE_CHECK = 0.15

type RocketState = "none" | "summon" | "ready" | "launched"

type Pad = {
	index: number,
	model: Model,
	base: BasePart,
	rocketSpot: BasePart,
	playerSpot: BasePart,
	owner: Player?,
	busy: boolean,
	lastLaunch: number,
	rocket: RocketState,
	token: number, -- cambia con cada aparición, para descartar timers viejos
}

local pads: { Pad } = {}
local padOf: { [Player]: Pad } = {}
-- Hay que salir de la zona para que vuelva a activarse (si no, al salir con
-- Q el jugador quedaría adentro y volvería a entrar en el acto).
local armed: { [Player]: boolean } = {}
local busyNotice: { [Player]: number } = {}
local rng = Random.new()
local origin: BasePart
local eggsFolder: Folder
local floorFolders: { Instance } = {}

local function setRocket(pad: Pad, state: RocketState)
	pad.rocket = state
	pad.token += 1
	pad.model:SetAttribute("RocketState", state)
end

-- Hace aparecer un cohete nuevo en la plataforma; queda listo al terminar
-- la animación.
local function summonRocket(pad: Pad)
	setRocket(pad, "summon")
	local token = pad.token
	task.delay(SUMMON_TIME, function()
		if pad.token == token and pad.rocket == "summon" then
			setRocket(pad, "ready")
		end
	end)
end

local function rootHeight(humanoid: Humanoid, root: BasePart): number
	if humanoid.RigType == Enum.HumanoidRigType.R6 then
		return 3
	end
	return humanoid.HipHeight + root.Size.Y / 2
end

local function release(player: Player)
	local pad = padOf[player]
	if not pad then
		return
	end
	padOf[player] = nil
	armed[player] = false
	pad.owner = nil
	pad.model:SetAttribute("Owner", 0)
	if not pad.busy then
		setRocket(pad, "none")
	end
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if character and root and root:IsA("BasePart") then
		root.Anchored = false
		-- un paso atrás, afuera de la zona
		local back = pad.playerSpot.CFrame * CFrame.new(0, 0, 6)
		local position = Vector3.new(back.X, root.Position.Y, back.Z)
		character:PivotTo(CFrame.lookAt(position, position + pad.playerSpot.CFrame.LookVector))
	end
	if player.Parent then
		Net.event("ExitLaunch"):FireClient(player)
	end
end

local function occupy(player: Player, pad: Pad)
	if pad.owner or pad.busy or padOf[player] then
		return
	end
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if not character or not humanoid or humanoid.Health <= 0 or not root or not root:IsA("BasePart") then
		return
	end
	if not DataService.get(player) then
		DataService.notify(player, "Cargando tus datos, esperá un segundo...", "info")
		return
	end
	pad.owner = player
	padOf[player] = pad
	pad.model:SetAttribute("Owner", player.UserId)

	local spot = pad.playerSpot.CFrame
	local padTop = pad.base.Position.Y + pad.base.Size.X / 2
	local position = Vector3.new(spot.X, padTop + rootHeight(humanoid, root), spot.Z)
	root.Anchored = true
	character:PivotTo(CFrame.lookAt(position, position + spot.LookVector))
	summonRocket(pad)

	Net.event("EnterLaunch"):FireClient(player, {
		pad = pad.index,
		ropeRange = UpgradeService.value(player, "rope"),
		maxRange = Zones.maxRange,
		minDistance = Zones.minDistance,
		summonTime = SUMMON_TIME,
	})
end

-- ¿En qué zona de plataforma está parado este personaje?
local function zoneAt(position: Vector3): Pad?
	for _, pad in pads do
		local center = pad.base.Position
		local top = center.Y + pad.base.Size.X / 2
		local flat = Vector3.new(position.X - center.X, 0, position.Z - center.Z)
		if flat.Magnitude <= ZONE_RADIUS and position.Y > top - 1 and position.Y < top + 9 then
			return pad
		end
	end
	return nil
end

-- Entrar a la zona de una plataforma libre la ocupa (no hace falta apretar nada).
local function checkZones()
	for _, player in Players:GetPlayers() do
		if padOf[player] then
			continue
		end
		local character = player.Character
		local root = character and character:FindFirstChild("HumanoidRootPart")
		local humanoid = character and character:FindFirstChildOfClass("Humanoid")
		if not root or not root:IsA("BasePart") or not humanoid or humanoid.Health <= 0 then
			continue
		end
		local pad = zoneAt(root.Position)
		if not pad then
			armed[player] = true
		elseif armed[player] ~= false then
			if pad.owner or pad.busy then
				local last = busyNotice[player] or 0
				if os.clock() - last > 4 then
					busyNotice[player] = os.clock()
					DataService.notify(player, "Esa plataforma está ocupada, probá con otra.", "info")
				end
			elseif DataService.get(player) then -- si los datos no cargaron, espera adentro
				occupy(player, pad)
			end
		end
	end
end

local function groundAt(position: Vector3): Vector3
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Include
	params.FilterDescendantsInstances = floorFolders
	local result = workspace:Raycast(position + Vector3.new(0, 60, 0), Vector3.new(0, -200, 0), params)
	if result then
		return result.Position
	end
	return Vector3.new(position.X, origin.Position.Y - origin.Size.Y / 2, position.Z)
end

local function placeEgg(egg: Model, ground: Vector3, scale: number)
	local facing = origin.CFrame.LookVector * -1 -- mirando hacia el lobby
	local center = ground + Vector3.new(0, EGG_BASE_HEIGHT * scale, 0)
	egg:PivotTo(CFrame.lookAt(center, center + facing))
end

local function announce(player: Player, title: string, odds: number)
	local text = string.format("🌟 %s sacó %s (%s)", player.DisplayName, title, PetUtil.oddsText(odds))
	for _, other in Players:GetPlayers() do
		DataService.notify(other, text, "rare")
	end
end

local function finishPad(pad: Pad)
	pad.busy = false
	setRocket(pad, "none")
	local owner = pad.owner
	if owner then
		-- El próximo cohete aparece cuando el jugador cierra la tarjeta del
		-- animal (RequestRocket), así ve la animación. Por las dudas, si no
		-- llega el pedido aparece solo.
		local token = pad.token
		task.delay(12, function()
			if pad.owner == owner and pad.token == token and not pad.busy then
				summonRocket(pad)
			end
		end)
	end
end

local function requestRocket(player: Player)
	local pad = padOf[player]
	if pad and not pad.busy and pad.rocket == "none" then
		summonRocket(pad)
	end
end

-- Secuencia que corre después del lanzamiento.
local function runSequence(player: Player, pad: Pad, info: any)
	local roll: PetService.Roll = info.roll
	local zone = info.zone
	task.wait(info.flightTime)

	local assets = ReplicatedStorage:FindFirstChild("Assets")
	local eggsTemplates = assets and assets:FindFirstChild("Eggs")
	local template = eggsTemplates and eggsTemplates:FindFirstChild(zone.id)
	local egg: Model
	if template and template:IsA("Model") then
		egg = template:Clone()
	else
		egg = Instance.new("Model")
		local shell = Instance.new("Part")
		shell.Name = "Shell"
		shell.Size = Vector3.new(2.5, 3.2, 2.5)
		shell.Parent = egg
		egg.PrimaryPart = shell
	end
	for _, d in egg:GetDescendants() do
		if d:IsA("BasePart") then
			d.Anchored = true
			d.CanCollide = false
			d.CanQuery = false
		end
	end
	egg.Name = "Egg_" .. player.UserId
	egg:SetAttribute("Owner", player.UserId)
	placeEgg(egg, info.ground, 1)
	egg.Parent = eggsFolder

	if player.Parent then
		Net.event("EggLanded"):FireClient(player, {
			egg = egg,
			zone = zone.id,
			zoneName = zone.name,
			perfect = info.perfect,
			distance = info.distance,
			position = info.ground,
		})
	end

	for stage = 2, roll.sizeIndex do
		task.wait(STAGE_TIME)
		local size = Rarities.sizes[stage]
		PetUtil.setScale(egg, size.scale)
		placeEgg(egg, info.ground, size.scale)
		if player.Parent then
			Net.event("EggGrew"):FireClient(player, {
				stage = stage,
				name = size.name,
				odds = Economy.sizeOdds(roll.chances, stage),
				color = size.color,
			})
		end
	end
	task.wait(STAGE_TIME)
	if roll.sizeIndex < #Rarities.sizes and player.Parent then
		-- intento fallido: el cliente muestra el huevo temblando y no crece
		Net.event("EggGrew"):FireClient(player, { stage = roll.sizeIndex, failed = true })
		task.wait(FAIL_TIME)
	end
	egg:Destroy()

	local data = DataService.get(player)
	if not player.Parent or not data then
		finishPad(pad)
		return
	end

	local uid, placed, income = PetService.give(player, roll)
	local bonus = math.floor(income * Economy.hatchBonusSeconds + 0.5)
	DataService.addCoins(player, bonus)
	local isNew = not data.index[roll.petId]
	data.index[roll.petId] = true
	data.hatched += 1
	local record = {
		id = roll.petId,
		size = Rarities.sizes[roll.sizeIndex].id,
		variant = roll.variantId,
	}
	local title = PetUtil.title(record)
	local sizeName = Rarities.sizes[roll.sizeIndex].name
	local fullTitle = if roll.sizeIndex > 1 then title .. " " .. sizeName else title
	if roll.odds > data.bestOdds then
		data.bestOdds = roll.odds
		data.bestName = fullTitle
	end

	-- el animal aparece donde cayó el huevo y se queda unos segundos
	local display = PetUtil.createModel(record, PetUtil.revealScale(record))
	if display then
		display.Name = "Hatched_" .. player.UserId
		local facing = origin.CFrame.LookVector * -1
		display:PivotTo(CFrame.lookAt(info.ground, info.ground + facing))
		display.Parent = eggsFolder
		Debris:AddItem(display, DISPLAY_TIME)
	end

	local def = Pets.byId[roll.petId]
	Net.event("EggHatched"):FireClient(player, {
		uid = uid,
		petId = roll.petId,
		name = def.name,
		title = title,
		size = record.size,
		sizeName = sizeName,
		variant = roll.variantId,
		rarity = roll.rarityId,
		zoneName = zone.name,
		income = income,
		bonus = bonus,
		odds = roll.odds,
		isNew = isNew,
		placed = placed,
		position = info.ground,
		model = display,
	})
	Net.event("HatchEffect"):FireAllClients({
		position = info.ground,
		rarity = roll.rarityId,
		owner = player.UserId,
		zone = zone.id,
		scale = Rarities.sizes[roll.sizeIndex].scale,
	})
	if roll.rarityId == "legendario" or roll.odds >= 1000 then
		announce(player, fullTitle, roll.odds)
	end
	DataService.sync(player)
	task.wait(0.4)
	finishPad(pad)
end

local function launch(player: Player, power: any)
	local pad = padOf[player]
	if not pad or pad.busy or pad.rocket ~= "ready" or type(power) ~= "number" or power ~= power then
		return
	end
	if os.clock() - pad.lastLaunch < LAUNCH_COOLDOWN then
		return
	end
	local data = DataService.get(player)
	if not data then
		return
	end
	local ropeRange = UpgradeService.value(player, "rope")
	local distance, perfect = Economy.launchDistance(power, ropeRange, Zones.minDistance, Zones.maxRange)
	local zone = Zones.zoneAt(distance)
	local lateral = rng:NextNumber(-1, 1) * 22
	local target = (origin.CFrame * CFrame.new(lateral, 0, -distance)).Position
	local ground = groundAt(target)
	local flightTime = 1.3 + distance / 200
	local apex = 22 + distance * 0.13

	local luck = UpgradeService.value(player, "luck") * (if perfect then Economy.perfectLuck else 1)
	local growth = UpgradeService.value(player, "growth") * (if perfect then Economy.perfectGrowth else 1)
	local roll = PetService.roll(zone.id, luck, growth)

	pad.busy = true
	pad.lastLaunch = os.clock()
	data.launches += 1
	setRocket(pad, "launched")

	Net.event("RocketLaunched"):FireAllClients({
		pad = pad.index,
		from = pad.rocketSpot.Position,
		to = ground,
		time = flightTime,
		apex = apex,
		owner = player.UserId,
		zone = zone.id,
		zoneName = zone.name,
		perfect = perfect,
		distance = distance,
	})

	task.spawn(runSequence, player, pad, {
		roll = roll,
		zone = zone,
		ground = ground,
		flightTime = flightTime,
		perfect = perfect,
		distance = distance,
	})
end

local function teleport(player: Player, where: any)
	local character = player.Character
	if not character or padOf[player] then
		return
	end
	if where == "lobby" then
		local spawn = workspace:FindFirstChild("Map") and workspace.Map:FindFirstChild("Lobby")
		local location = spawn and spawn:FindFirstChild("Spawn")
		if location and location:IsA("BasePart") then
			character:PivotTo(location.CFrame + Vector3.new(0, 4, 0))
		end
	elseif where == "pads" then
		local position = origin.Position + Vector3.new(0, 4, 22)
		character:PivotTo(CFrame.lookAt(position, position + origin.CFrame.LookVector))
	end
end

function LaunchService.init()
	local map = workspace:WaitForChild("Map")
	origin = map:WaitForChild("LaunchOrigin") :: BasePart
	local canyon = map:WaitForChild("Canyon")
	floorFolders = { canyon:WaitForChild("Floor") }

	eggsFolder = Instance.new("Folder")
	eggsFolder.Name = "Eggs"
	eggsFolder.Parent = workspace

	for _, model in map:WaitForChild("LaunchPads"):GetChildren() do
		if not model:IsA("Model") then
			continue
		end
		local pad: Pad = {
			index = (model:GetAttribute("PadIndex") :: number?) or (#pads + 1),
			model = model,
			base = model:FindFirstChild("Base") :: BasePart,
			rocketSpot = model:FindFirstChild("RocketSpot") :: BasePart,
			playerSpot = model:FindFirstChild("PlayerSpot") :: BasePart,
			owner = nil,
			busy = false,
			lastLaunch = 0,
			rocket = "none",
			token = 0,
		}
		model:SetAttribute("Owner", 0)
		setRocket(pad, "none")
		table.insert(pads, pad)
	end

	task.spawn(function()
		while true do
			task.wait(ZONE_CHECK)
			checkZones()
		end
	end)

	Net.event("Launch").OnServerEvent:Connect(launch)
	Net.event("LeavePad").OnServerEvent:Connect(release)
	Net.event("RequestRocket").OnServerEvent:Connect(requestRocket)
	Net.event("Teleport").OnServerEvent:Connect(teleport)

	local function watchCharacter(player: Player)
		player.CharacterRemoving:Connect(function()
			release(player)
		end)
		player.CharacterAdded:Connect(function(character)
			local humanoid = character:WaitForChild("Humanoid") :: Humanoid
			humanoid.Died:Connect(function()
				release(player)
			end)
		end)
	end
	Players.PlayerAdded:Connect(watchCharacter)
	for _, player in Players:GetPlayers() do
		watchCharacter(player)
	end
	Players.PlayerRemoving:Connect(function(player)
		release(player)
		armed[player] = nil
		busyNotice[player] = nil
	end)
end

return LaunchService
