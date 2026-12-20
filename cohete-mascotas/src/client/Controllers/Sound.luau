--!strict
-- Reproduce los sonidos definidos en Shared.Config.Sounds.

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local SoundService = game:GetService("SoundService")
local Debris = game:GetService("Debris")

local Sounds = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Config"):WaitForChild("Sounds"))

local Sound = {}
Sound.enabled = true

local loops: { [string]: Sound } = {}

local function make(name: string, parent: Instance): Sound?
	local def = Sounds[name]
	if not def or def.id == "" then
		return nil
	end
	local sound = Instance.new("Sound")
	sound.Name = name
	sound.SoundId = def.id
	sound.Volume = def.volume
	sound.PlaybackSpeed = def.pitch or 1
	sound.Looped = def.looped == true
	sound.RollOffMaxDistance = 300
	sound.Parent = parent
	return sound
end

-- Sonido 2D (interfaz). pitch opcional para variar.
function Sound.play(name: string, pitch: number?)
	if not Sound.enabled then
		return
	end
	local sound = make(name, SoundService)
	if sound then
		if pitch then
			sound.PlaybackSpeed *= pitch
		end
		sound:Play()
		Debris:AddItem(sound, 6)
	end
end

-- Sonido 3D en una posición o pegado a una pieza.
function Sound.playAt(name: string, target: BasePart | Vector3)
	if not Sound.enabled then
		return
	end
	local holder: BasePart
	if typeof(target) == "Vector3" then
		local part = Instance.new("Part")
		part.Anchored = true
		part.CanCollide = false
		part.CanQuery = false
		part.Transparency = 1
		part.Size = Vector3.one
		part.Position = target
		part.Parent = workspace
		Debris:AddItem(part, 6)
		holder = part
	else
		holder = target
	end
	local sound = make(name, holder)
	if sound then
		sound:Play()
		Debris:AddItem(sound, 6)
	end
end

function Sound.loop(name: string, parent: Instance?): Sound?
	if not Sound.enabled then
		return nil
	end
	local sound = make(name, parent or SoundService)
	if sound then
		sound.Looped = true
		sound:Play()
		loops[name] = sound
	end
	return sound
end

function Sound.stop(name: string)
	local sound = loops[name]
	if sound then
		sound:Destroy()
		loops[name] = nil
	end
end

return Sound
