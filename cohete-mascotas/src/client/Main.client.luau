--!strict
-- Arranque del cliente: inicia cada controlador en orden.

local Controllers = script.Parent:WaitForChild("Controllers")

local Store = require(Controllers:WaitForChild("Store"))
local Hud = require(Controllers:WaitForChild("Hud"))
local Panels = require(Controllers:WaitForChild("Panels"))
local Boards = require(Controllers:WaitForChild("Boards"))
local Rockets = require(Controllers:WaitForChild("Rockets"))
local Launch = require(Controllers:WaitForChild("Launch"))

Store.init()
Hud.init()
Panels.init()
Rockets.init()
Launch.init()
task.spawn(Boards.init) -- espera a que cargue el mapa
