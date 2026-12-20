-- Chequeo estático del código del juego contra la API de Roblox.
-- Lune trae la base de datos de reflexión de Roblox (clases, propiedades y
-- enums), así que sin abrir Studio podemos detectar errores como:
--   * una propiedad que no existe en la clase (UI.new("Frame", { Textt = ... }))
--   * un Enum mal escrito (Enum.Font.FredokaUno)
--   * un servicio o clase inexistente (GetService("TweenServise"))
--
-- No reemplaza probar en Studio, pero atrapa los errores de tipeo más comunes.
-- Uso (desde la carpeta cohete-mascotas):  lune run tools/tests/api_check

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local db = roblox.getReflectionDatabase()

-- Opciones propias de nuestros helpers (no son propiedades de Roblox).
local CUSTOM_KEYS = {
	label = { NoStroke = true, StrokeThickness = true },
}

local problems: { string } = {}
local checked = 0

local function report(file: string, line: number, message: string)
	table.insert(problems, string.format("%s:%d  %s", file, line, message))
end

local function hasProperty(className: string, prop: string): boolean
	local class = db:GetClass(className)
	while class do
		if class.Properties[prop] then
			return true
		end
		class = if class.Superclass then db:GetClass(class.Superclass) else nil
	end
	return false
end

local function lineAt(source: string, index: number): number
	local _, count = string.gsub(string.sub(source, 1, index), "\n", "")
	return count + 1
end

-- Devuelve las claves (Clave = ...) del primer nivel de la tabla que empieza en `start` ("{").
local function topLevelKeys(source: string, start: number): { { key: string, pos: number } }
	local keys = {}
	local depth = 0
	local i = start
	local n = #source
	local atItemStart = true
	while i <= n do
		local ch = string.sub(source, i, i)
		if ch == "{" or ch == "(" or ch == "[" then
			depth += 1
			if depth == 1 then
				atItemStart = true
			end
		elseif ch == "}" or ch == ")" or ch == "]" then
			depth -= 1
			if depth == 0 then
				break
			end
		elseif ch == '"' or ch == "'" then
			local close = string.find(source, ch, i + 1, true)
			i = close or n
		elseif ch == "-" and string.sub(source, i, i + 1) == "--" then
			local eol = string.find(source, "\n", i, true)
			i = (eol or n) - 1
		elseif depth == 1 and ch == "," then
			atItemStart = true
		elseif depth == 1 and atItemStart and not string.match(ch, "%s") then
			local key = string.match(source, "^([%a_][%w_]*)%s*=[^=]", i)
			if key then
				table.insert(keys, { key = key, pos = i })
			end
			atItemStart = false
		end
		i += 1
	end
	return keys
end

local function checkKeys(file: string, source: string, className: string, tableStart: number, skip: { [string]: boolean }?)
	if not db:GetClass(className) then
		report(file, lineAt(source, tableStart), "clase inexistente: " .. className)
		return
	end
	for _, item in topLevelKeys(source, tableStart) do
		if item.key ~= "Parent" and not (skip and skip[item.key]) then
			checked += 1
			if not hasProperty(className, item.key) then
				report(file, lineAt(source, item.pos), string.format("%s no tiene la propiedad '%s'", className, item.key))
			end
		end
	end
end

local function checkFile(file: string)
	local source = fs.readFile(file)

	-- UI.new("Clase", { ... })
	for pos, className, brace in string.gmatch(source, '()UI%.new%(%s*"(%w+)"%s*,%s*(){') do
		checkKeys(file, source, className, brace)
	end
	-- UI.label({ ... }) crea un TextLabel
	for brace in string.gmatch(source, "UI%.label%(%s*(){") do
		checkKeys(file, source, "TextLabel", brace, CUSTOM_KEYS.label)
	end

	-- variables creadas con Instance.new: var.Propiedad = valor
	local classOf: { [string]: string } = {}
	for var, className in string.gmatch(source, '([%a_][%w_]*)%s*=%s*Instance%.new%(%s*"(%w+)"') do
		classOf[var] = className
	end
	for pos, var, prop in string.gmatch(source, "()([%a_][%w_]*)%.(%u[%w_]*)%s*[%+%-%*/]?=[^=]") do
		local className = classOf[var]
		if className then
			checked += 1
			if not hasProperty(className, prop) then
				report(file, lineAt(source, pos), string.format("%s (%s) no tiene la propiedad '%s'", var, className, prop))
			end
		end
	end

	-- clases, servicios y enums
	for pos, className in string.gmatch(source, '()Instance%.new%(%s*"(%w+)"') do
		checked += 1
		if not db:GetClass(className) then
			report(file, lineAt(source, pos), "clase inexistente: " .. className)
		end
	end
	for pos, service in string.gmatch(source, '()GetService%(%s*"(%w+)"') do
		checked += 1
		if not db:GetClass(service) then
			report(file, lineAt(source, pos), "servicio inexistente: " .. service)
		end
	end
	for pos, enumName, item in string.gmatch(source, "()Enum%.(%w+)%.(%w+)") do
		checked += 1
		local enum = db:GetEnum(enumName)
		if not enum then
			report(file, lineAt(source, pos), "enum inexistente: Enum." .. enumName)
		elseif enum.Items[item] == nil then
			report(file, lineAt(source, pos), string.format("Enum.%s no tiene '%s'", enumName, item))
		end
	end
end

local function walk(dir: string)
	for _, name in fs.readDir(dir) do
		local path = dir .. "/" .. name
		if fs.isDir(path) then
			walk(path)
		elseif string.match(name, "%.luau$") then
			checkFile(path)
		end
	end
end

walk("src")
walk("tools/builders")

if #problems > 0 then
	for _, p in problems do
		print("✗ " .. p)
	end
	print(string.format("\n%d problemas (%d chequeos)", #problems, checked))
	process.exit(1)
end
print(string.format("API de Roblox: %d chequeos OK (base de datos %s)", checked, db.Version))
