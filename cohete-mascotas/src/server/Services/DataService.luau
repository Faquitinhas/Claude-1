--!strict
-- Datos de cada jugador: carga, guardado (DataStore), leaderstats y
-- sincronización con el cliente.
--
-- Si el DataStore no está disponible (por ejemplo en Studio sin "Enable
-- Studio Access to API Services"), el juego funciona igual pero no guarda.

local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local PetUtil = require(Shared:WaitForChild("PetUtil"))
local Config = Shared:WaitForChild("Config")
local Upgrades = require(Config:WaitForChild("Upgrades"))

local STORE_NAME = "CoheteMascotas_v1"
local AUTOSAVE_SECONDS = 90
local SESSION_TIMEOUT = 120 -- si otro servidor no actualizó la sesión en este tiempo, se toma

export type PetData = {
	id: string,
	size: string,
	variant: string,
	placed: boolean,
	at: number?, -- cuándo se obtuvo (para ordenar)
}

export type Data = {
	version: number,
	coins: number,
	totalEarned: number,
	launches: number,
	hatched: number,
	upgrades: { [string]: number },
	pets: { [string]: PetData },
	nextUid: number,
	index: { [string]: boolean },
	bestOdds: number,
	bestName: string,
	settings: { [string]: boolean },
}

type Profile = {
	data: Data,
	canSave: boolean,
	loaded: boolean,
	syncQueued: boolean,
	lastSave: number,
}

local DataService = {}

local profiles: { [Player]: Profile } = {}
local loadedCallbacks: { (Player, Data) -> () } = {}
local store: DataStore? = nil

local function defaultData(): Data
	local upgrades = {}
	for _, upgrade in Upgrades.list do
		upgrades[upgrade.id] = 0
	end
	return {
		version = 1,
		coins = 0,
		totalEarned = 0,
		launches = 0,
		hatched = 0,
		upgrades = upgrades,
		pets = {},
		nextUid = 1,
		index = {},
		bestOdds = 0,
		bestName = "",
		settings = { music = true, sfx = true },
	}
end

-- Completa campos que falten (por ejemplo, después de agregar una mejora nueva).
local function reconcile(saved: any): Data
	local data = defaultData()
	if type(saved) ~= "table" then
		return data
	end
	for key, value in pairs(saved) do
		if key ~= "session" and (data :: any)[key] ~= nil and type(value) == type((data :: any)[key]) then
			(data :: any)[key] = value
		end
	end
	for _, upgrade in Upgrades.list do
		local level = data.upgrades[upgrade.id]
		data.upgrades[upgrade.id] = if type(level) == "number" then math.clamp(level, 0, upgrade.maxLevel) else 0
	end
	return data
end

local function keyFor(player: Player): string
	return "u_" .. player.UserId
end

local function getStore(): DataStore?
	if store then
		return store
	end
	local ok, result = pcall(function()
		return DataStoreService:GetDataStore(STORE_NAME)
	end)
	if ok then
		store = result
		return result
	end
	warn("[Datos] DataStore no disponible, no se va a guardar el progreso:", result)
	return nil
end

-- Carga con bloqueo de sesión simple para no pisar datos entre servidores.
local function load(player: Player): (Data, boolean)
	local ds = getStore()
	if not ds then
		return defaultData(), false
	end
	for attempt = 1, 5 do
		local loaded: any = nil
		local blocked = false
		local ok, err = pcall(function()
			ds:UpdateAsync(keyFor(player), function(old: any)
				if type(old) == "table" and type(old.session) == "table" then
					local session = old.session
					if session.job ~= game.JobId and os.time() - (session.time or 0) < SESSION_TIMEOUT then
						blocked = true
						return nil -- no escribir
					end
				end
				loaded = old
				local value = if type(old) == "table" then old else {}
				value.session = { job = game.JobId, time = os.time() }
				return value
			end)
		end)
		if ok and not blocked then
			return reconcile(loaded), true
		end
		if not ok then
			warn(string.format("[Datos] Error cargando a %s (intento %d): %s", player.Name, attempt, tostring(err)))
			local message = string.lower(tostring(err))
			local offline = string.find(message, "403") or string.find(message, "studio") or string.find(message, "publish") or string.find(message, "api")
			if offline or RunService:IsStudio() then
				-- Studio sin acceso a la API o lugar sin publicar: seguir sin guardar
				return defaultData(), false
			end
		end
		task.wait(if blocked then 6 else 2)
		if not player.Parent then
			break
		end
	end
	warn("[Datos] No se pudieron cargar los datos de " .. player.Name .. "; se juega sin guardar.")
	return defaultData(), false
end

local function save(player: Player, release: boolean)
	local profile = profiles[player]
	if not profile or not profile.canSave or not profile.loaded then
		return
	end
	local ds = getStore()
	if not ds then
		return
	end
	local data = profile.data
	local ok, err = pcall(function()
		ds:UpdateAsync(keyFor(player), function(old: any)
			if type(old) == "table" and type(old.session) == "table" and old.session.job ~= game.JobId then
				-- otro servidor tomó la sesión: no pisar
				return nil
			end
			local value: any = table.clone(data)
			value.session = if release then nil else { job = game.JobId, time = os.time() }
			return value
		end)
	end)
	if ok then
		profile.lastSave = os.clock()
	else
		warn("[Datos] Error guardando a " .. player.Name .. ": " .. tostring(err))
	end
end

---------------------------------------------------------------------------
-- leaderstats
---------------------------------------------------------------------------
local function setupLeaderstats(player: Player)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	local coins = Instance.new("StringValue")
	coins.Name = "💰 Monedas"
	coins.Value = "0"
	coins.Parent = stats
	local eggs = Instance.new("IntValue")
	eggs.Name = "🥚 Huevos"
	eggs.Parent = stats
	stats.Parent = player
end

local function updateLeaderstats(player: Player, data: Data)
	local stats = player:FindFirstChild("leaderstats")
	if not stats then
		return
	end
	local coins = stats:FindFirstChild("💰 Monedas") :: StringValue?
	local eggs = stats:FindFirstChild("🥚 Huevos") :: IntValue?
	if coins then
		coins.Value = Format.number(data.coins)
	end
	if eggs then
		eggs.Value = data.hatched
	end
end

---------------------------------------------------------------------------
-- API
---------------------------------------------------------------------------
function DataService.get(player: Player): Data?
	local profile = profiles[player]
	return if profile and profile.loaded then profile.data else nil
end

function DataService.onLoaded(callback: (Player, Data) -> ())
	table.insert(loadedCallbacks, callback)
	for player, profile in profiles do
		if profile.loaded then
			task.spawn(callback, player, profile.data)
		end
	end
end

-- Lista de mascotas para el cliente, con lo que genera cada una.
function DataService.publicPets(data: Data): { any }
	local list = {}
	for uid, pet in data.pets do
		table.insert(list, {
			uid = uid,
			id = pet.id,
			size = pet.size,
			variant = pet.variant,
			placed = pet.placed,
			income = PetUtil.income(pet),
			at = pet.at or 0,
		})
	end
	return list
end

-- Marca que hay que mandar los datos al cliente (se agrupa por frame).
-- light = true manda sólo monedas e ingreso (cada segundo, por la parcela).
function DataService.sync(player: Player, light: boolean?)
	local profile = profiles[player]
	if not profile or not profile.loaded then
		return
	end
	updateLeaderstats(player, profile.data)
	if light then
		Net.event("Sync"):FireClient(player, {
			light = true,
			coins = profile.data.coins,
			income = DataService.incomeOf and DataService.incomeOf(player) or 0,
		})
		return
	end
	if profile.syncQueued then
		return
	end
	profile.syncQueued = true
	task.defer(function()
		profile.syncQueued = false
		if not player.Parent then
			return
		end
		local data = profile.data
		Net.event("Sync"):FireClient(player, {
			coins = data.coins,
			income = DataService.incomeOf and DataService.incomeOf(player) or 0,
			totalEarned = data.totalEarned,
			launches = data.launches,
			hatched = data.hatched,
			upgrades = data.upgrades,
			pets = DataService.publicPets(data),
			index = data.index,
			bestOdds = data.bestOdds,
			bestName = data.bestName,
			settings = data.settings,
			canSave = profile.canSave,
		})
	end)
end

-- Otros servicios pueden reemplazar esto para informar el ingreso por segundo.
DataService.incomeOf = nil :: ((Player) -> number)?

function DataService.addCoins(player: Player, amount: number)
	local data = DataService.get(player)
	if not data or amount ~= amount then
		return
	end
	data.coins += amount
	if amount > 0 then
		data.totalEarned += amount
	end
end

function DataService.trySpend(player: Player, amount: number): boolean
	local data = DataService.get(player)
	if not data or data.coins < amount then
		return false
	end
	data.coins -= amount
	return true
end

function DataService.notify(player: Player, text: string, kind: string?)
	Net.event("Notify"):FireClient(player, text, kind or "info")
end

function DataService.init()
	local function onPlayerAdded(player: Player)
		setupLeaderstats(player)
		local profile: Profile = {
			data = defaultData(),
			canSave = false,
			loaded = false,
			syncQueued = false,
			lastSave = os.clock(),
		}
		profiles[player] = profile
		local data, canSave = load(player)
		if not player.Parent then
			profiles[player] = nil
			return
		end
		profile.data = data
		profile.canSave = canSave
		profile.loaded = true
		player:SetAttribute("DataLoaded", true)
		for _, callback in loadedCallbacks do
			task.spawn(callback, player, data)
		end
		DataService.sync(player)
		if not canSave and RunService:IsStudio() then
			DataService.notify(player, "Studio: el progreso no se guarda (activá el acceso a API Services para probarlo).", "warn")
		end
	end

	Players.PlayerAdded:Connect(onPlayerAdded)
	for _, player in Players:GetPlayers() do
		task.spawn(onPlayerAdded, player)
	end

	Players.PlayerRemoving:Connect(function(player)
		save(player, true)
		profiles[player] = nil
	end)

	task.spawn(function()
		while true do
			task.wait(AUTOSAVE_SECONDS)
			for player in profiles do
				task.spawn(save, player, false)
			end
		end
	end)

	game:BindToClose(function()
		local pending = 0
		for player in profiles do
			pending += 1
			task.spawn(function()
				save(player, true)
				pending -= 1
			end)
		end
		local start = os.clock()
		while pending > 0 and os.clock() - start < 25 do
			task.wait(0.1)
		end
	end)

	Net.event("SetSetting").OnServerEvent:Connect(function(player, key, value)
		local data = DataService.get(player)
		if data and type(key) == "string" and type(value) == "boolean" and data.settings[key] ~= nil then
			data.settings[key] = value
		end
	end)
end

return DataService
