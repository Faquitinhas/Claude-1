--!strict
-- Sonidos del juego.
--
-- Los valores "rbxasset://sounds/..." son sonidos que vienen instalados con
-- Roblox y sirven de reemplazo provisorio. Para usar los sonidos elegidos en
-- SFXMint: subí cada archivo de assets/sounds/ a Roblox (Asset Manager →
-- Bulk Import o Creator Hub), copiá su id y pegalo acá como "rbxassetid://123".
-- Si un id queda vacío ("") ese sonido simplemente no suena.

export type SoundDef = {
	id: string,
	volume: number,
	pitch: number?,
	looped: boolean?,
}

local Sounds: { [string]: SoundDef } = {
	ui_click = { id = "rbxasset://sounds/clickfast.wav", volume = 0.5 },
	ui_open = { id = "rbxasset://sounds/swoosh.wav", volume = 0.35, pitch = 1.4 },
	purchase = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.6, pitch = 1.2 },
	error = { id = "rbxasset://sounds/button.wav", volume = 0.5, pitch = 0.7 },
	rocket_summon = { id = "rbxasset://sounds/swoosh.wav", volume = 0.8, pitch = 0.55 },
	rocket_place = { id = "rbxasset://sounds/collide.wav", volume = 0.7, pitch = 1.35 },
	rope_pull = { id = "rbxasset://sounds/short spring sound.wav", volume = 0.5 },
	launch = { id = "rbxasset://sounds/Rocket shot.wav", volume = 0.8 },
	flight = { id = "rbxasset://sounds/Rocket whoosh 01.wav", volume = 0.6, looped = true },
	land = { id = "rbxasset://sounds/collide.wav", volume = 0.9 },
	perfect = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.8, pitch = 1.5 },
	egg_tap = { id = "rbxasset://sounds/clickfast.wav", volume = 0.45, pitch = 1.6 },
	egg_max = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.7, pitch = 0.9 },
	egg_crack = { id = "rbxasset://sounds/snap.wav", volume = 0.8 },
	hatch = { id = "rbxasset://sounds/swoosh.wav", volume = 0.8, pitch = 0.8 },
	coins = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.6, pitch = 2 },
	pet_arrive = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.6, pitch = 1.7 },
	rare = { id = "rbxasset://sounds/victory.wav", volume = 0.8 },
	unlock = { id = "rbxasset://sounds/victory.wav", volume = 0.8 },
	music_lobby = { id = "", volume = 0.25, looped = true },
}

return Sounds
