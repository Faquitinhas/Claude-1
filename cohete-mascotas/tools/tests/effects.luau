-- Prueba de los efectos de partículas (src/client/Controllers/Effects.luau).
--
-- Arma cada efecto con instancias de verdad de Lune (que rechazan propiedades
-- inexistentes o de tipo equivocado) y revisa las reglas de la guía de VFX:
--   * el destello va primero (a los 0 s), dura poco y es lo más grande;
--   * el resto arranca a los 0,03 s o después y nada brilla más que el
--     destello pasado el golpe (la intensidad sólo baja);
--   * hay algo oscuro (fondo, gemelo o degradé que termina oscuro);
--   * las capas planas tienen una velocidad mínima (si no, no se ven);
--   * presupuesto: pocas partículas y emisores, y todo se borra solo.
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/tests/effects

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local Instance = roblox.Instance

local function stub()
	return setmetatable({}, {
		__index = function()
			return function()
				return { Play = function() end, Connect = function()
					return { Disconnect = function() end }
				end }
			end
		end,
	})
end

local replicated = Instance.new("Folder")
local services = {
	Debris = stub(),
	RunService = { Heartbeat = { Connect = function()
		return { Disconnect = function() end }
	end } },
	TweenService = stub(),
	ReplicatedStorage = replicated,
}
local fakeGame = {}
function fakeGame:GetService(name)
	return assert(services[name], "servicio falso no definido: " .. name)
end

local env = {
	game = fakeGame,
	workspace = Instance.new("Folder"),
	Instance = Instance,
	Vector3 = roblox.Vector3,
	Vector2 = roblox.Vector2,
	CFrame = roblox.CFrame,
	Color3 = roblox.Color3,
	ColorSequence = roblox.ColorSequence,
	ColorSequenceKeypoint = roblox.ColorSequenceKeypoint,
	NumberSequence = roblox.NumberSequence,
	NumberSequenceKeypoint = roblox.NumberSequenceKeypoint,
	NumberRange = roblox.NumberRange,
	Enum = roblox.Enum,
	TweenInfo = { new = function()
		return {}
	end },
	RaycastParams = { new = function()
		return {}
	end },
	Random = { new = function()
		return { NextNumber = function(_, a, b)
			return (a + b) / 2
		end }
	end },
	task = { delay = function() end },
	os = os,
}
setmetatable(env, { __index = _G })

local source = fs.readFile("src/client/Controllers/Effects.luau")
local Effects = luau.load(source, { debugName = "Effects", environment = env })()

local passed, failed = 0, 0
local function check(cond: boolean, message: string)
	if cond then
		passed += 1
	else
		failed += 1
		print("✗ " .. message)
	end
end

local function peak(seq): number
	local m = 0
	for _, k in seq.Keypoints do
		m = math.max(m, k.Value)
	end
	return m
end

local function validSequence(seq): boolean
	local keys = seq.Keypoints
	if #keys < 1 or #keys > 20 then
		return false
	end
	if #keys == 1 then
		return true
	end
	if keys[1].Time ~= 0 or keys[#keys].Time ~= 1 then
		return false
	end
	for i = 2, #keys do
		if keys[i].Time < keys[i - 1].Time then
			return false
		end
	end
	return true
end

local function lum(c): number
	return 0.299 * c.R + 0.587 * c.G + 0.114 * c.B
end

-- Revisa un efecto ya armado.
local function review(label: string, layers, light)
	local ok, holder, emitters, finish = pcall(Effects.build, label, layers, roblox.CFrame.new(0, 5, 0), light)
	check(ok, label .. ": no se pudo armar (" .. tostring(holder) .. ")")
	if not ok then
		return
	end
	check(#emitters == #layers, label .. ": faltan emisores")
	check(#layers <= 16, label .. ": demasiados emisores (" .. #layers .. ")")

	local flash = layers[1]
	check(flash.name == "Flash" and flash.delay == 0, label .. ": la primera capa tiene que ser el destello a los 0 s")
	check(flash.life.Max <= 0.15, label .. ": el destello dura demasiado")
	local flashSize = peak(flash.size)
	local flashBright = flash.brightness or 1

	local burst, dark = 0, false
	for i, layer in layers do
		local emitter = emitters[i]
		local where = label .. "." .. layer.name
		burst += layer.count
		check(validSequence(layer.size), where .. ": Size mal armado")
		if layer.transparency then
			check(validSequence(layer.transparency), where .. ": Transparency mal armado")
		end
		check(emitter:GetAttribute("EmitDelay") == layer.delay, where .. ": falta el atributo EmitDelay")
		check(layer.count > 0 or (layer.rate and layer.duration), where .. ": no tiene ni cantidad ni ritmo")
		if not string.find(layer.name, "^Flash") then
			check(layer.delay >= 0.03, where .. ": arranca junto con el destello (escalonar 0,03 s)")
		end
		if layer.delay > 0.05 then
			check((layer.brightness or 1) <= flashBright, where .. ": brilla más que el destello después del golpe")
		end
		local flat = layer.orientation == roblox.Enum.ParticleOrientation.VelocityPerpendicular
		if flat or layer.orientation == roblox.Enum.ParticleOrientation.VelocityParallel then
			check((layer.speed and layer.speed.Min or 0.001) > 0, where .. ": una capa orientada necesita velocidad")
		end
		if not flat and layer.delay <= 0.05 and not string.find(layer.name, "^Flash") then
			check(peak(layer.size) <= flashSize, where .. ": es más grande que el destello")
		end
		local keys = layer.color.Keypoints
		if lum(keys[#keys].Value) < 0.25 or (layer.brightness or 1) < 0.5 then
			dark = true
		end
	end
	check(dark, label .. ": no tiene nada oscuro para que lo brillante se lea")
	check(burst <= 300, label .. ": demasiadas partículas de una vez (" .. burst .. ")")
	check(finish > 0.5 and finish <= 3.5, label .. string.format(": termina a los %.2f s", finish))
	if light then
		check(light.fade <= 1.5, label .. ": la luz queda prendida mucho")
	end
	print(string.format("  %-28s %2d capas, %3d partículas, termina a los %.2f s", label, #layers, burst, finish))
end

review("despegue", Effects.liftoffLayers())
review("caída del huevo (arena)", Effects.landingLayers(roblox.Color3.fromRGB(214, 180, 130)))
review("caída del huevo (nieve)", Effects.landingLayers(roblox.Color3.fromRGB(235, 240, 250)))
review("huevo crece", Effects.growLayers(roblox.Color3.fromRGB(255, 200, 60), 1.6))
for tier = 0, 3 do
	for _, scale in { 1, 2.35 } do
		review(string.format("nacimiento rareza %d x%.2f", tier, scale), Effects.hatchLayers(roblox.Color3.fromRGB(190, 90, 255), tier, scale))
	end
end

-- estela del cohete: se prende sobre la tobera de un cohete de verdad
local body = Instance.new("Part")
body.Name = "Body"
local exhaust = Instance.new("Attachment")
exhaust.Name = "Exhaust"
exhaust.Position = roblox.Vector3.new(-2.8, 0, 0)
exhaust.Parent = body
local ok, err = pcall(Effects.attachExhaust, exhaust)
check(ok, "estela: " .. tostring(err))
local emitters, trails = 0, 0
for _, d in body:GetDescendants() do
	if d:IsA("ParticleEmitter") then
		emitters += 1
		check(d.Enabled, "estela: " .. d.Name .. " quedó apagada")
	elseif d:IsA("Trail") then
		trails += 1
	end
end
check(emitters == #Effects.exhaustLayers(), "estela: faltan emisores")
check(trails == 1, "estela: falta la línea de velocidad")

-- colores de la cáscara: sin huevos en Assets usa los de reserva
check(#Effects.eggColors("pradera") >= 2, "cáscara: sin colores de reserva")

print(string.format("\n%d chequeos OK, %d fallaron", passed, failed))
if failed > 0 then
	process.exit(1)
end
