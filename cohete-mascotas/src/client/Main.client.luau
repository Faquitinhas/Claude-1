--!strict
-- Arranque del cliente: inicia cada controlador en orden.

local Controllers = script.Parent:WaitForChild("Controllers")

local Store = require(Controllers:WaitForChild("Store"))
local Hud = require(Controllers:WaitForChild("Hud"))
local Panels = require(Controllers:WaitForChild("Panels"))
local Boards = require(Controllers:WaitForChild("Boards"))
local Pads = require(Controllers:WaitForChild("Pads"))
local Rockets = require(Controllers:WaitForChild("Rockets"))
local Launch = require(Controllers:WaitForChild("Launch"))
local Corrals = require(Controllers:WaitForChild("Corrals"))
local Lobby = require(Controllers:WaitForChild("Lobby"))

Store.init()
Hud.init()
Panels.init()
Pads.init()
Rockets.init()
Launch.init()
task.spawn(Boards.init) -- espera a que cargue el mapa
task.spawn(Corrals.init) -- también
task.spawn(Lobby.init) -- también
