--!strict
-- Formatea números grandes: 1234 -> "1.23K", 2500000 -> "2.5M".

local Format = {}

local SUFFIXES = { "", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc" }

function Format.number(value: number): string
	if value ~= value then
		return "0"
	end
	local negative = value < 0
	value = math.abs(value)
	if value < 1000 then
		local text = if value == math.floor(value) then tostring(math.floor(value)) else string.format("%.1f", value)
		return (if negative then "-" else "") .. text
	end
	local index = 1
	while value >= 1000 and index < #SUFFIXES do
		value /= 1000
		index += 1
	end
	local text
	if value >= 100 then
		text = string.format("%d", math.floor(value))
	elseif value >= 10 then
		text = string.format("%.1f", math.floor(value * 10) / 10)
	else
		text = string.format("%.2f", math.floor(value * 100) / 100)
	end
	text = string.gsub(text, "%.?0+$", "")
	return (if negative then "-" else "") .. text .. SUFFIXES[index]
end

function Format.multiplier(value: number): string
	if value >= 100 then
		return "x" .. Format.number(value)
	end
	local text = string.format("%.2f", value)
	text = string.gsub(text, "%.?0+$", "")
	return "x" .. text
end

function Format.size(value: number): string
	return string.format("%.1f", value)
end

return Format
