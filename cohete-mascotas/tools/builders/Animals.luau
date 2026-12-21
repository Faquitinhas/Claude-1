-- Animales low-poly hechos con piezas. Cada animal mira hacia -Z y tiene las
-- patas en y = 0. La pieza "Root" (invisible) es el PrimaryPart.

local Kit = require("./Kit")

local Vector3, CFrame, Instance = Kit.Vector3, Kit.CFrame, Kit.Instance
local V = Vector3.new
local C = CFrame.new
local A = CFrame.Angles
local rad = math.rad

local Animals = {}

local BLACK = { 25, 25, 30 }
local WHITE = { 255, 255, 255 }
local PINK = { 255, 160, 180 }

local NOCOLLIDE = { collide = false }

local function opts(extra)
	local o = { collide = false }
	if extra then
		for k, v in extra do
			o[k] = v
		end
	end
	return o
end

-- Marca las piezas agregadas desde "from" con el miembro que mueve el paseo del
-- corral (Controllers/Corrals): FL/FR/BL/BR patas, L/R patas de ave, WL/WR alas
-- o aletas, T cola.
local function tagLimb(m, from, limb)
	local children = m:GetChildren()
	for i = from + 1, #children do
		local d = children[i]
		if d:IsA("BasePart") then
			d:SetAttribute("Limb", limb)
		end
	end
end

local function count(m)
	return #m:GetChildren()
end

---------------------------------------------------------------------------
-- Piezas comunes
---------------------------------------------------------------------------
local function eyes(m, head, hs, spec)
	spec = spec or {}
	local d = (spec.size or 0.22) * hs.X
	local spread = (spec.spread or 0.26) * hs.X
	local up = (spec.up or 0.08) * hs.Y
	local fwd = -(spec.depth or 0.42) * hs.Z
	for _, side in { -1, 1 } do
		local pos = head * C(side * spread, up, fwd)
		if spec.ring then
			Kit.ellipsoid(m, V(d * 1.7, d * 1.7, d * 0.6), pos * C(0, 0, 0.05), spec.ring, NOCOLLIDE)
		end
		Kit.ball(m, d, pos, spec.color or BLACK, opts({ material = spec.material }))
		Kit.ball(m, d * 0.35, pos * C(d * 0.18, d * 0.2, -d * 0.38), WHITE, opts({ material = "Neon" }))
	end
	if spec.blush ~= false then
		for _, side in { -1, 1 } do
			Kit.ellipsoid(
				m,
				V(d * 1.1, d * 0.6, d * 0.3),
				head * C(side * spread * 1.45, up - d * 1.1, fwd * 0.82) * A(0, side * rad(25), 0),
				spec.blushColor or PINK,
				NOCOLLIDE
			)
		end
	end
end

local function ears(m, head, hs, spec)
	if not spec or spec.type == "none" then
		return
	end
	local color = spec.color
	local inner = spec.inner or PINK
	local t = spec.type
	for _, side in { -1, 1 } do
		if t == "long" then
			local base = head * C(side * hs.X * 0.2, hs.Y * 0.4, 0.05) * A(0, 0, -side * rad(spec.tilt or 10))
			local len = (spec.length or 1.0) * hs.Y
			Kit.ellipsoid(m, V(hs.X * 0.22, len, hs.X * 0.13), base * C(0, len * 0.45, 0), color, NOCOLLIDE)
			Kit.ellipsoid(m, V(hs.X * 0.12, len * 0.75, hs.X * 0.06), base * C(0, len * 0.45, -hs.X * 0.05), inner, NOCOLLIDE)
			if spec.tip then
				Kit.ellipsoid(m, V(hs.X * 0.2, len * 0.3, hs.X * 0.14), base * C(0, len * 0.82, 0), spec.tip, NOCOLLIDE)
			end
		elseif t == "pointy" then
			local w = (spec.width or 0.36) * hs.X
			local h = (spec.height or 0.5) * hs.Y
			local base = head * C(side * hs.X * 0.28, hs.Y * 0.32, 0.05) * A(0, 0, -side * rad(spec.tilt or 14))
			Kit.triangle(m, w, h, 0.22, base, color, NOCOLLIDE)
			Kit.triangle(m, w * 0.55, h * 0.6, 0.1, base * C(0, h * 0.05, -0.12), inner, NOCOLLIDE)
			if spec.tip then
				Kit.triangle(m, w * 0.4, h * 0.35, 0.24, base * C(0, h * 0.65, 0), spec.tip, NOCOLLIDE)
			end
		elseif t == "round" then
			local d = (spec.size or 0.32) * hs.X
			Kit.ball(m, d, head * C(side * hs.X * 0.33, hs.Y * 0.38, 0.05), color, NOCOLLIDE)
			Kit.ellipsoid(m, V(d * 0.6, d * 0.6, d * 0.3), head * C(side * hs.X * 0.33, hs.Y * 0.38, -d * 0.3), inner, NOCOLLIDE)
		elseif t == "floppy" then
			local len = (spec.length or 0.5) * hs.Y
			Kit.ellipsoid(
				m,
				V(hs.X * 0.16, len, hs.X * 0.34),
				head * C(side * hs.X * 0.5, hs.Y * 0.1, 0.05) * A(0, 0, side * rad(spec.tilt or 35)),
				color,
				NOCOLLIDE
			)
		elseif t == "tufts" then
			local w = 0.3 * hs.X
			local base = head * C(side * hs.X * 0.32, hs.Y * 0.36, 0) * A(0, 0, -side * rad(25))
			Kit.triangle(m, w, hs.Y * 0.32, 0.2, base, color, NOCOLLIDE)
		end
	end
end

local function snout(m, head, hs, spec)
	if not spec then
		return
	end
	local s = spec.size or { 0.5, 0.35, 0.35 }
	local size = V(s[1] * hs.X, s[2] * hs.Y, s[3] * hs.Z)
	local pos = head * C(0, (spec.up or -0.16) * hs.Y, -(spec.out or 0.42) * hs.Z)
	if spec.pig then
		Kit.cylZ(m, size.Z, size.X, pos, spec.color, NOCOLLIDE)
		for _, side in { -1, 1 } do
			Kit.ellipsoid(m, V(size.X * 0.18, size.X * 0.26, 0.1), pos * C(side * size.X * 0.18, 0, -size.Z * 0.5), { 200, 90, 110 }, NOCOLLIDE)
		end
		return
	end
	Kit.ellipsoid(m, size, pos, spec.color, NOCOLLIDE)
	if spec.nose ~= false then
		local nd = size.X * (spec.noseSize or 0.35)
		Kit.ellipsoid(m, V(nd, nd * 0.7, nd * 0.7), pos * C(0, size.Y * 0.25, -size.Z * 0.42), spec.nose or BLACK, NOCOLLIDE)
	end
end

local tailParts

local function tail(m, body, bs, spec)
	if not spec then
		return
	end
	local from = count(m)
	tailParts(m, body, bs, spec)
	tagLimb(m, from, "T")
end

function tailParts(m, body, bs, spec)
	local t = spec.type
	local back = body * C(0, bs.Y * (spec.up or 0.15), bs.Z * 0.46)
	local color = spec.color
	if t == "puff" then
		Kit.ball(m, bs.X * (spec.size or 0.38), back, color, NOCOLLIDE)
	elseif t == "thin" then
		local len = spec.length or 1.6
		local cf = back * A(rad(spec.angle or 40), 0, 0) * C(0, 0, len / 2)
		Kit.cylZ(m, len, spec.width or 0.28, cf, color, NOCOLLIDE)
		if spec.tip then
			Kit.ball(m, (spec.width or 0.28) * 2.2, back * A(rad(spec.angle or 40), 0, 0) * C(0, 0, len), spec.tip, NOCOLLIDE)
		end
	elseif t == "curly" then
		Kit.ball(m, 0.32, back * C(0, 0.1, 0.15), color, NOCOLLIDE)
		Kit.ball(m, 0.28, back * C(0.15, 0.3, 0.25), color, NOCOLLIDE)
		Kit.ball(m, 0.24, back * C(0, 0.45, 0.32), color, NOCOLLIDE)
	elseif t == "bushy" then
		local size = spec.size or 1
		local cf = back * A(rad(-25), 0, 0) * C(0, bs.Y * 0.55 * size, bs.Z * 0.12)
		Kit.ellipsoid(m, V(bs.X * 0.5 * size, bs.Y * 1.25 * size, bs.X * 0.6 * size), cf, color, NOCOLLIDE)
		if spec.tip then
			Kit.ellipsoid(m, V(bs.X * 0.42 * size, bs.Y * 0.45 * size, bs.X * 0.5 * size), cf * C(0, bs.Y * 0.5 * size, 0), spec.tip, NOCOLLIDE)
		end
		if spec.rings then
			for i = -1, 1 do
				Kit.ellipsoid(
					m,
					V(bs.X * 0.53 * size, bs.Y * 0.16 * size, bs.X * 0.63 * size),
					cf * C(0, i * bs.Y * 0.3 * size, 0),
					spec.rings,
					NOCOLLIDE
				)
			end
		end
	elseif t == "hair" then
		Kit.ellipsoid(m, V(0.5, 2.2, 0.6), back * A(rad(-20), 0, 0) * C(0, -0.7, 0.35), color, NOCOLLIDE)
	elseif t == "long" then
		local len = spec.length or 3
		local w = spec.width or 0.7
		local cf = back * A(rad(spec.angle or 10), 0, 0)
		local segments = 3
		for i = 0, segments - 1 do
			local k = 1 - i / segments
			Kit.ellipsoid(m, V(w * k, w * k * (spec.flat or 1), len / segments * 1.3), cf * C(0, 0, len / segments * (i + 0.5)), color, NOCOLLIDE)
		end
		if spec.tip then
			Kit.triangle(m, w * 1.3, w * 1.2, 0.2, cf * C(0, 0, len) * A(rad(-90), 0, 0), spec.tip, NOCOLLIDE)
		end
	end
end

local function legs(m, bs, spec, bodyY)
	local len = spec.length
	local d = spec.d or 0.7
	local fx = bs.X * (spec.spread or 0.28)
	local fz = bs.Z * (spec.depth or 0.3)
	for _, sx in { -1, 1 } do
		for _, sz in { -1, 1 } do
			local from = count(m)
			local h = len + (bodyY - len) * 0.6
			Kit.cyl(m, h, d, C(sx * fx, h / 2, sz * fz), spec.color, NOCOLLIDE)
			if spec.hoof then
				Kit.cyl(m, 0.3, d * 1.08, C(sx * fx, 0.15, sz * fz), spec.hoof, NOCOLLIDE)
			end
			tagLimb(m, from, (if sz < 0 then "F" else "B") .. (if sx < 0 then "L" else "R"))
		end
	end
end

local function finish(m, height)
	-- la pieza raíz queda a la altura del piso: pivotear el modelo a un punto
	-- del suelo deja las patas apoyadas
	local root = Kit.block(m, V(1, 1, 1), C(0, 0, 0), WHITE, {
		name = "Root",
		transparency = 1,
		collide = false,
		shadow = false,
	})
	m.PrimaryPart = root
	m:SetAttribute("Height", height)
	return m
end

---------------------------------------------------------------------------
-- Cuadrúpedo genérico
---------------------------------------------------------------------------
function Animals.quad(parent, name, p)
	local m = Kit.model(parent, name)
	local bs = V(p.body[1], p.body[2], p.body[3])
	local legLen = p.legs.length
	local bodyY = legLen + bs.Y * 0.42
	local body = C(0, bodyY, 0) * (p.bodyTilt and A(rad(p.bodyTilt), 0, 0) or C())
	if p.bodyShape == "block" then
		Kit.block(m, bs, body, p.color, opts({ material = p.material, name = "Body" }))
	else
		Kit.ellipsoid(m, bs, body, p.color, opts({ material = p.material, name = "Body" }))
	end
	if p.belly then
		Kit.ellipsoid(m, V(bs.X * 0.8, bs.Y * 0.7, bs.Z * 0.75), body * C(0, -bs.Y * 0.14, -bs.Z * 0.06), p.belly, NOCOLLIDE)
	end
	legs(m, bs, p.legs, bodyY)

	local hsArr = p.head or { 2, 2, 2 }
	local hs = V(hsArr[1], hsArr[2], hsArr[3])
	local headPos = p.headPos or { 0, 0.55, -0.42 }
	local head = C(0, bodyY + bs.Y * headPos[2] + hs.Y * 0.2, bs.Z * headPos[3] - hs.Z * 0.15)
		* (p.headTilt and A(rad(p.headTilt), 0, 0) or C())
	if p.headShape == "block" then
		Kit.block(m, hs, head, p.headColor or p.color, opts({ material = p.material, name = "Head" }))
	else
		Kit.ellipsoid(m, hs, head, p.headColor or p.color, opts({ material = p.material, name = "Head" }))
	end
	if p.face then
		Kit.ellipsoid(m, V(hs.X * 0.8, hs.Y * 0.62, hs.Z * 0.4), head * C(0, -hs.Y * 0.12, -hs.Z * 0.3), p.face, NOCOLLIDE)
	end
	eyes(m, head, hs, p.eyes)
	ears(m, head, hs, p.ears)
	snout(m, head, hs, p.snout)
	tail(m, body, bs, p.tail)

	local ctx = { model = m, body = body, bs = bs, head = head, hs = hs, bodyY = bodyY }
	if p.extra then
		p.extra(ctx)
	end
	local height = head.Position.Y + hs.Y * 0.5
	return finish(m, height)
end

---------------------------------------------------------------------------
-- Ave genérica
---------------------------------------------------------------------------
function Animals.bird(parent, name, p)
	local m = Kit.model(parent, name)
	local bs = V(p.body[1], p.body[2], p.body[3])
	local legH = p.legHeight or 0.35
	local bodyY = legH + bs.Y / 2
	local body = C(0, bodyY, 0)
	Kit.ellipsoid(m, bs, body, p.color, opts({ material = p.material, name = "Body" }))
	if p.belly then
		Kit.ellipsoid(m, V(bs.X * 0.78, bs.Y * 0.8, bs.Z * 0.5), body * C(0, -bs.Y * 0.05, -bs.Z * 0.26), p.belly, NOCOLLIDE)
	end
	-- patas
	for _, side in { -1, 1 } do
		local from = count(m)
		Kit.cyl(m, legH + 0.2, 0.18, C(side * bs.X * 0.2, (legH + 0.2) / 2, 0), p.feet or { 255, 150, 40 }, NOCOLLIDE)
		Kit.ellipsoid(m, V(0.45, 0.2, 0.6), C(side * bs.X * 0.2, 0.1, -0.15), p.feet or { 255, 150, 40 }, NOCOLLIDE)
		tagLimb(m, from, if side < 0 then "L" else "R")
	end
	-- alas
	local wingColor = p.wings or Kit.shade(p.color, -0.12)
	for _, side in { -1, 1 } do
		local from = count(m)
		Kit.ellipsoid(
			m,
			V(0.3, bs.Y * 0.6, bs.Z * 0.6),
			body * C(side * bs.X * 0.5, 0, 0.1) * A(rad(-15), 0, side * rad(12)),
			wingColor,
			opts({ material = p.wingMaterial })
		)
		tagLimb(m, from, if side < 0 then "WL" else "WR")
	end
	local hd = p.headSize or 1.6
	local hs = V(hd, hd, hd)
	local head
	if p.mergedHead then
		head = body * C(0, bs.Y * 0.22, -bs.Z * 0.1)
		hs = V(bs.X * 0.95, bs.Y * 0.6, bs.Z * 0.95)
	else
		head = C(0, bodyY + bs.Y * 0.45 + hd * 0.25, -bs.Z * 0.12)
		Kit.ball(m, hd, head, p.headColor or p.color, opts({ material = p.material, name = "Head" }))
	end
	if p.face then
		Kit.ellipsoid(m, V(hs.X * 0.75, hs.Y * 0.6, hs.Z * 0.35), head * C(0, 0, -hs.Z * 0.34), p.face, NOCOLLIDE)
	end
	eyes(m, head, hs, p.eyes or { size = 0.2, depth = 0.45 })
	ears(m, head, hs, p.ears)
	-- pico
	local beakLen = p.beakLength or 0.5
	local beak = head * C(0, -hs.Y * 0.08, -hs.Z * 0.48)
	Kit.part(m, V(hs.X * 0.25, hs.X * 0.25, beakLen), beak * C(0, 0, -beakLen * 0.35) * A(0, 0, rad(45)), p.beak or { 255, 160, 40 }, opts())
	-- cola
	if p.tail then
		local from = count(m)
		for i = -1, 1 do
			Kit.ellipsoid(
				m,
				V(0.35, 0.25, p.tail.length or 1.2),
				body * C(i * 0.3, bs.Y * 0.05, bs.Z * 0.5) * A(rad(p.tail.angle or 25), i * rad(15), 0) * C(0, 0, (p.tail.length or 1.2) * 0.4),
				p.tail.color or wingColor,
				opts({ material = p.tail.material })
			)
		end
		tagLimb(m, from, "T")
	end
	local ctx = { model = m, body = body, bs = bs, head = head, hs = hs, bodyY = bodyY }
	if p.extra then
		p.extra(ctx)
	end
	return finish(m, head.Position.Y + hs.Y * 0.5)
end

---------------------------------------------------------------------------
-- Foca / morsa
---------------------------------------------------------------------------
function Animals.seal(parent, name, p)
	local m = Kit.model(parent, name)
	local bs = V(p.body[1], p.body[2], p.body[3])
	local body = C(0, bs.Y * 0.45, 0) * A(rad(12), 0, 0)
	Kit.ellipsoid(m, bs, body, p.color, opts({ name = "Body" }))
	if p.belly then
		Kit.ellipsoid(m, V(bs.X * 0.8, bs.Y * 0.7, bs.Z * 0.8), body * C(0, -bs.Y * 0.16, -bs.Z * 0.05), p.belly, NOCOLLIDE)
	end
	local hd = p.headSize or 1.8
	local hs = V(hd, hd * 0.9, hd)
	local head = C(0, bs.Y * 0.85 + hd * 0.25, -bs.Z * 0.4)
	Kit.ellipsoid(m, hs, head, p.headColor or p.color, opts({ name = "Head" }))
	eyes(m, head, hs, p.eyes or { size = 0.22, spread = 0.24 })
	snout(m, head, hs, p.snout or { color = p.muzzle or Kit.shade(p.color, 0.25), size = { 0.55, 0.32, 0.3 }, noseSize = 0.3 })
	for _, side in { -1, 1 } do
		local from = count(m)
		Kit.ellipsoid(m, V(0.3, 0.5, 1.3), C(side * bs.X * 0.5, 0.3, -bs.Z * 0.15) * A(0, side * rad(30), side * rad(-60)), Kit.shade(p.color, -0.1), NOCOLLIDE)
		tagLimb(m, from, if side < 0 then "WL" else "WR")
		from = count(m)
		Kit.ellipsoid(m, V(0.9, 0.2, 1.1), C(side * 0.45, 0.2, bs.Z * 0.55) * A(0, side * rad(35), 0), Kit.shade(p.color, -0.1), NOCOLLIDE)
		tagLimb(m, from, "T")
	end
	local ctx = { model = m, body = body, bs = bs, head = head, hs = hs }
	if p.extra then
		p.extra(ctx)
	end
	return finish(m, head.Position.Y + hs.Y * 0.5)
end

---------------------------------------------------------------------------
-- Slime
---------------------------------------------------------------------------
function Animals.blob(parent, name, p)
	local m = Kit.model(parent, name)
	local bs = V(p.body[1], p.body[2], p.body[3])
	local body = C(0, bs.Y / 2, 0)
	Kit.ellipsoid(m, bs, body, p.color, opts({ name = "Body", material = "Glass", transparency = 0.25 }))
	Kit.ball(m, bs.X * 0.45, body * C(0, -bs.Y * 0.05, 0.2), p.core, opts({ material = "Neon", transparency = 0.2 }))
	eyes(m, body * C(0, bs.Y * 0.1, 0), bs, { size = 0.16, spread = 0.2, depth = 0.46 })
	local ctx = { model = m, body = body, bs = bs }
	if p.extra then
		p.extra(ctx)
	end
	return finish(m, bs.Y)
end

---------------------------------------------------------------------------
-- Extras reutilizables
---------------------------------------------------------------------------
local function unicornHorn(ctx, color)
	local base = ctx.head * C(0, ctx.hs.Y * 0.42, -ctx.hs.Z * 0.12) * A(rad(-25), 0, 0)
	Kit.cone(ctx.model, 1.5, 0.5, base, color, { material = "Neon", collide = false }, 4)
end

local function mane(ctx, colors)
	local m = ctx.model
	for i = 0, 5 do
		local t = i / 5
		local color = colors[(i % #colors) + 1]
		local pos = ctx.head:Lerp(ctx.body * C(0, ctx.bs.Y * 0.4, 0), t * 0.9)
		Kit.ball(m, 0.8 - t * 0.2, pos * C(0, ctx.hs.Y * 0.45 * (1 - t) + 0.3, 0.25), color, NOCOLLIDE)
	end
end

local function horns(ctx, color, spread, length, outward)
	for _, side in { -1, 1 } do
		local base = ctx.head * C(side * ctx.hs.X * spread, ctx.hs.Y * 0.38, 0.1) * A(0, 0, -side * rad(outward or 35))
		Kit.cone(ctx.model, length, 0.35, base, color, { collide = false }, 3)
	end
end

local function antlers(ctx, color, material)
	local m = ctx.model
	for _, side in { -1, 1 } do
		local base = ctx.head * C(side * ctx.hs.X * 0.25, ctx.hs.Y * 0.4, 0.1)
		local stem = base * A(rad(10), 0, -side * rad(25))
		Kit.cyl(m, 1.6, 0.2, stem * C(0, 0.8, 0), color, opts({ material = material }))
		Kit.cyl(m, 0.9, 0.16, stem * C(0, 1.1, 0) * A(0, 0, -side * rad(50)) * C(0, 0.45, 0), color, opts({ material = material }))
		Kit.cyl(m, 0.8, 0.16, stem * C(0, 0.6, 0) * A(rad(-45), 0, 0) * C(0, 0.4, 0), color, opts({ material = material }))
		Kit.ball(m, 0.25, stem * C(0, 1.65, 0), color, opts({ material = material }))
	end
end

local function wings(ctx, color, material, size)
	size = size or 1
	for _, side in { -1, 1 } do
		local from = count(ctx.model)
		local base = ctx.body * C(side * ctx.bs.X * 0.35, ctx.bs.Y * 0.4, 0) * A(0, 0, -side * rad(35))
		Kit.triangle(ctx.model, 2.4 * size, 2.0 * size, 0.15, base * A(0, rad(90), 0), color, opts({ material = material }))
		tagLimb(ctx.model, from, if side < 0 then "WL" else "WR")
	end
end

local function spots(ctx, color, count, seed, scale)
	local rng = Kit.rng(seed)
	for _ = 1, count do
		local side = if rng.next() > 0.5 then 1 else -1
		local pos = ctx.body * C(side * ctx.bs.X * 0.46, rng.range(-0.1, 0.3) * ctx.bs.Y, rng.range(-0.35, 0.35) * ctx.bs.Z)
		local d = rng.range(0.6, 1.1) * (scale or 1)
		Kit.ellipsoid(ctx.model, V(0.15, d, d * 1.2), pos, color, NOCOLLIDE)
	end
end

local function spikes(ctx, color, rows, cols)
	for r = 0, rows - 1 do
		for c = 0, cols - 1 do
			local ax = (c / math.max(cols - 1, 1) - 0.5) * 2.2
			local az = (r / math.max(rows - 1, 1) - 0.5) * 1.8
			local dir = ctx.body * A(az * 0.6, 0, -ax * 0.55)
			local base = dir * C(0, ctx.bs.Y * 0.42, 0)
			Kit.cone(ctx.model, 0.7, 0.35, base, color, { collide = false }, 2)
		end
	end
end

local function backSpikes(ctx, color, count)
	for i = 0, count - 1 do
		local t = i / math.max(count - 1, 1)
		local base = ctx.body * C(0, ctx.bs.Y * 0.47, (t - 0.5) * ctx.bs.Z * 0.8)
		Kit.cone(ctx.model, 0.7, 0.45, base, color, { material = "Neon", collide = false }, 2)
	end
end

---------------------------------------------------------------------------
-- Definiciones de cada animal
---------------------------------------------------------------------------
local LOOKS = {}

-- Pradera ------------------------------------------------------------------
LOOKS.pollito = {
	kind = "bird",
	body = { 2.0, 2.0, 2.0 },
	color = { 255, 222, 70 },
	mergedHead = true,
	beakLength = 0.45,
	eyes = { size = 0.17, spread = 0.22, depth = 0.46, up = 0.1 },
	extra = function(ctx)
		for i = -1, 1 do
			Kit.ellipsoid(ctx.model, V(0.15, 0.5, 0.3), ctx.head * C(i * 0.18, ctx.hs.Y * 0.55, 0.1) * A(0, 0, i * rad(20)), { 255, 200, 40 }, NOCOLLIDE)
		end
	end,
}
LOOKS.conejo = {
	kind = "quad",
	body = { 1.8, 1.6, 2.2 },
	color = { 240, 236, 230 },
	belly = { 255, 255, 255 },
	legs = { length = 0.45, d = 0.6, color = { 240, 236, 230 } },
	head = { 1.7, 1.6, 1.6 },
	ears = { type = "long", color = { 240, 236, 230 }, length = 1.0 },
	snout = { color = { 255, 255, 255 }, size = { 0.45, 0.3, 0.3 }, nose = PINK, noseSize = 0.3 },
	tail = { type = "puff", color = WHITE, size = 0.45 },
}
LOOKS.cerdito = {
	kind = "quad",
	body = { 2.2, 1.9, 2.6 },
	color = { 255, 170, 190 },
	legs = { length = 0.55, d = 0.6, color = { 255, 160, 180 }, hoof = { 210, 120, 140 } },
	head = { 1.9, 1.7, 1.7 },
	ears = { type = "pointy", color = { 255, 150, 175 }, inner = { 230, 120, 150 }, width = 0.32, height = 0.35, tilt = 30 },
	snout = { color = { 255, 140, 165 }, size = { 0.48, 0.38, 0.22 }, pig = true, up = -0.1, out = 0.45 },
	tail = { type = "curly", color = { 255, 150, 175 } },
	eyes = { blushColor = { 255, 120, 150 } },
}
LOOKS.oveja = {
	kind = "quad",
	body = { 2.4, 2.0, 2.7 },
	color = { 250, 250, 245 },
	material = "Fabric",
	legs = { length = 0.8, d = 0.45, color = { 60, 55, 60 } },
	head = { 1.4, 1.5, 1.5 },
	headColor = { 70, 60, 70 },
	ears = { type = "floppy", color = { 70, 60, 70 }, length = 0.45 },
	eyes = { blush = false },
	tail = { type = "puff", color = { 250, 250, 245 }, size = 0.35 },
	extra = function(ctx)
		local rng = Kit.rng(5)
		for _ = 1, 9 do
			local pos = ctx.body * C(rng.range(-0.4, 0.4) * ctx.bs.X, rng.range(0.1, 0.45) * ctx.bs.Y, rng.range(-0.4, 0.4) * ctx.bs.Z)
			Kit.ball(ctx.model, rng.range(1.0, 1.4), pos, { 255, 255, 250 }, opts({ material = "Fabric" }))
		end
		Kit.ball(ctx.model, 1.1, ctx.head * C(0, ctx.hs.Y * 0.45, 0.1), { 255, 255, 250 }, opts({ material = "Fabric" }))
	end,
}
LOOKS.vaca = {
	kind = "quad",
	body = { 2.4, 2.0, 3.2 },
	color = { 250, 250, 250 },
	legs = { length = 0.9, d = 0.55, color = { 250, 250, 250 }, hoof = { 60, 50, 50 } },
	head = { 1.7, 1.6, 1.7 },
	ears = { type = "floppy", color = { 250, 250, 250 }, length = 0.35, tilt = 70 },
	snout = { color = { 255, 180, 190 }, size = { 0.75, 0.4, 0.35 }, nose = { 200, 110, 130 }, noseSize = 0.2, out = 0.4 },
	tail = { type = "thin", color = { 250, 250, 250 }, angle = -60, length = 1.4, tip = { 40, 40, 40 } },
	eyes = { blush = false },
	extra = function(ctx)
		spots(ctx, { 35, 35, 40 }, 7, 3)
		horns(ctx, { 245, 225, 180 }, 0.3, 0.6, 50)
		Kit.ellipsoid(ctx.model, V(0.7, 0.6, 0.15), ctx.head * C(0.35, 0.35, -ctx.hs.Z * 0.46), { 35, 35, 40 }, NOCOLLIDE)
	end,
}
LOOKS.caballo = {
	kind = "quad",
	body = { 2.2, 2.1, 3.4 },
	color = { 170, 110, 70 },
	legs = { length = 1.5, d = 0.55, color = { 170, 110, 70 }, hoof = { 60, 40, 30 } },
	head = { 1.3, 1.5, 2.1 },
	headPos = { 0, 0.75, -0.42 },
	headTilt = 15,
	ears = { type = "pointy", color = { 170, 110, 70 }, width = 0.4, height = 0.35 },
	snout = { color = { 200, 150, 115 }, size = { 0.85, 0.55, 0.4 }, nose = { 90, 60, 40 }, noseSize = 0.18, out = 0.4 },
	tail = { type = "hair", color = { 80, 50, 30 } },
	eyes = { blush = false, depth = 0.3, spread = 0.38 },
	extra = function(ctx)
		mane(ctx, { { 80, 50, 30 } })
	end,
}
LOOKS.unicornio = {
	kind = "quad",
	body = { 2.2, 2.1, 3.4 },
	color = { 255, 255, 255 },
	legs = { length = 1.5, d = 0.55, color = { 255, 255, 255 }, hoof = { 255, 210, 90 } },
	head = { 1.3, 1.5, 2.1 },
	headPos = { 0, 0.75, -0.42 },
	headTilt = 15,
	ears = { type = "pointy", color = WHITE, width = 0.4, height = 0.35 },
	snout = { color = { 255, 230, 240 }, size = { 0.85, 0.55, 0.4 }, nose = PINK, noseSize = 0.18, out = 0.4 },
	tail = { type = "hair", color = { 190, 120, 255 } },
	eyes = { depth = 0.3, spread = 0.38 },
	extra = function(ctx)
		mane(ctx, { { 255, 110, 140 }, { 255, 200, 90 }, { 120, 220, 140 }, { 110, 180, 255 }, { 190, 120, 255 } })
		unicornHorn(ctx, { 255, 215, 90 })
	end,
}

-- Bosque -------------------------------------------------------------------
LOOKS.ardilla = {
	kind = "quad",
	body = { 1.5, 1.5, 1.9 },
	color = { 200, 120, 60 },
	belly = { 250, 220, 180 },
	legs = { length = 0.4, d = 0.45, color = { 190, 110, 55 } },
	head = { 1.5, 1.45, 1.45 },
	ears = { type = "pointy", color = { 200, 120, 60 }, width = 0.3, height = 0.38 },
	snout = { color = { 250, 220, 180 }, size = { 0.42, 0.28, 0.3 }, noseSize = 0.3 },
	tail = { type = "bushy", color = { 210, 130, 65 }, size = 1.35, tip = { 240, 180, 120 } },
}
LOOKS.erizo = {
	kind = "quad",
	body = { 2.0, 1.5, 2.3 },
	color = { 120, 85, 60 },
	legs = { length = 0.3, d = 0.4, color = { 230, 200, 170 } },
	head = { 1.4, 1.2, 1.4 },
	headColor = { 235, 205, 170 },
	headPos = { 0, 0.15, -0.45 },
	ears = { type = "round", color = { 235, 205, 170 }, size = 0.25 },
	snout = { color = { 235, 205, 170 }, size = { 0.35, 0.3, 0.5 }, noseSize = 0.45, out = 0.48 },
	extra = function(ctx)
		spikes(ctx, { 90, 60, 45 }, 4, 4)
	end,
}
LOOKS.mapache = {
	kind = "quad",
	body = { 1.9, 1.7, 2.4 },
	color = { 140, 140, 150 },
	belly = { 200, 200, 205 },
	legs = { length = 0.5, d = 0.5, color = { 60, 60, 65 } },
	head = { 1.8, 1.5, 1.6 },
	ears = { type = "pointy", color = { 140, 140, 150 }, inner = { 60, 60, 65 }, width = 0.32, height = 0.35 },
	snout = { color = { 235, 235, 240 }, size = { 0.45, 0.3, 0.35 }, noseSize = 0.3 },
	tail = { type = "bushy", color = { 140, 140, 150 }, rings = { 50, 50, 55 }, size = 1.05 },
	eyes = { ring = { 40, 40, 45 }, blush = false },
}
LOOKS.zorro = {
	kind = "quad",
	body = { 1.8, 1.7, 2.6 },
	color = { 240, 120, 40 },
	belly = { 255, 245, 235 },
	legs = { length = 0.7, d = 0.45, color = { 60, 40, 35 } },
	head = { 1.8, 1.55, 1.6 },
	face = { 255, 245, 235 },
	ears = { type = "pointy", color = { 240, 120, 40 }, inner = { 60, 40, 35 }, width = 0.4, height = 0.55 },
	snout = { color = { 255, 245, 235 }, size = { 0.4, 0.3, 0.45 }, noseSize = 0.35, out = 0.45 },
	tail = { type = "bushy", color = { 240, 120, 40 }, tip = { 255, 250, 245 }, size = 1.2 },
}
LOOKS.buho = {
	kind = "bird",
	body = { 2.1, 2.3, 1.9 },
	color = { 150, 105, 70 },
	belly = { 230, 205, 165 },
	mergedHead = true,
	beak = { 240, 180, 60 },
	beakLength = 0.35,
	feet = { 240, 180, 60 },
	ears = { type = "tufts", color = { 120, 80, 55 } },
	eyes = { size = 0.24, spread = 0.24, depth = 0.45, ring = { 250, 235, 200 }, color = { 30, 20, 10 }, blush = false },
}
LOOKS.oso = {
	kind = "quad",
	body = { 2.6, 2.3, 3.0 },
	color = { 125, 80, 50 },
	belly = { 180, 130, 90 },
	legs = { length = 0.8, d = 0.85, color = { 115, 72, 45 } },
	head = { 2.1, 1.9, 1.9 },
	ears = { type = "round", color = { 125, 80, 50 }, inner = { 180, 130, 90 } },
	snout = { color = { 200, 155, 110 }, size = { 0.48, 0.36, 0.4 }, noseSize = 0.35 },
	tail = { type = "puff", color = { 125, 80, 50 }, size = 0.25 },
}
LOOKS.ciervo_mistico = {
	kind = "quad",
	body = { 2.0, 2.0, 3.0 },
	color = { 230, 240, 255 },
	belly = { 255, 255, 255 },
	legs = { length = 1.4, d = 0.45, color = { 220, 235, 255 }, hoof = { 120, 230, 255 } },
	head = { 1.5, 1.5, 1.8 },
	headPos = { 0, 0.75, -0.42 },
	ears = { type = "pointy", color = { 230, 240, 255 }, inner = { 150, 230, 255 }, width = 0.45, height = 0.35, tilt = 50 },
	snout = { color = WHITE, size = { 0.5, 0.35, 0.35 }, nose = { 80, 200, 255 }, noseSize = 0.3 },
	tail = { type = "puff", color = WHITE, size = 0.3 },
	eyes = { color = { 30, 120, 200 }, material = "Neon" },
	extra = function(ctx)
		antlers(ctx, { 120, 230, 255 }, "Neon")
		spots(ctx, { 150, 235, 255 }, 6, 9, 0.6)
	end,
}

-- Nieve --------------------------------------------------------------------
LOOKS.pinguino = {
	kind = "bird",
	body = { 2.0, 2.6, 1.8 },
	color = { 40, 45, 60 },
	belly = { 255, 255, 255 },
	headSize = 1.6,
	face = { 255, 255, 255 },
	beakLength = 0.4,
	eyes = { size = 0.2, spread = 0.22, depth = 0.45 },
}
LOOKS.foca = {
	kind = "seal",
	body = { 2.0, 1.5, 3.2 },
	color = { 170, 180, 195 },
	belly = { 220, 225, 235 },
	headSize = 1.7,
	extra = function(ctx)
		for _, side in { -1, 1 } do
			for i = -1, 1 do
				Kit.cyl(ctx.model, 0.8, 0.06, ctx.head * C(side * 0.55, -0.35 + i * 0.1, -ctx.hs.Z * 0.48) * A(0, 0, rad(90 + i * 10)), WHITE, NOCOLLIDE)
			end
		end
	end,
}
LOOKS.liebre = {
	kind = "quad",
	body = { 1.7, 1.6, 2.2 },
	color = { 250, 252, 255 },
	legs = { length = 0.5, d = 0.55, color = { 250, 252, 255 } },
	head = { 1.6, 1.55, 1.55 },
	ears = { type = "long", color = { 250, 252, 255 }, length = 1.15, tip = { 60, 60, 70 }, tilt = 16 },
	snout = { color = WHITE, size = { 0.45, 0.3, 0.3 }, nose = PINK, noseSize = 0.3 },
	tail = { type = "puff", color = WHITE, size = 0.4 },
	eyes = { color = { 40, 80, 160 } },
}
LOOKS.zorro_artico = {
	kind = "quad",
	body = { 1.8, 1.7, 2.6 },
	color = { 245, 248, 255 },
	legs = { length = 0.7, d = 0.45, color = { 230, 235, 245 } },
	head = { 1.8, 1.55, 1.6 },
	ears = { type = "pointy", color = { 245, 248, 255 }, inner = { 180, 210, 240 }, width = 0.4, height = 0.5 },
	snout = { color = WHITE, size = { 0.4, 0.3, 0.45 }, noseSize = 0.35, out = 0.45 },
	tail = { type = "bushy", color = { 245, 248, 255 }, tip = { 190, 220, 255 }, size = 1.3 },
	eyes = { color = { 50, 110, 190 } },
}
LOOKS.morsa = {
	kind = "seal",
	body = { 2.8, 2.2, 3.6 },
	color = { 150, 100, 75 },
	belly = { 185, 135, 105 },
	headSize = 2.1,
	muzzle = { 210, 165, 135 },
	extra = function(ctx)
		for _, side in { -1, 1 } do
			Kit.cone(ctx.model, 1.3, 0.35, ctx.head * C(side * 0.35, -0.55, -ctx.hs.Z * 0.42) * A(rad(180), 0, 0), { 255, 250, 235 }, { collide = false }, 3)
		end
	end,
}
LOOKS.oso_polar = {
	kind = "quad",
	body = { 2.6, 2.3, 3.2 },
	color = { 250, 250, 245 },
	legs = { length = 0.8, d = 0.9, color = { 245, 245, 240 } },
	head = { 2.0, 1.8, 1.9 },
	ears = { type = "round", color = { 250, 250, 245 }, inner = { 220, 225, 230 }, size = 0.26 },
	snout = { color = { 255, 255, 255 }, size = { 0.5, 0.38, 0.45 }, noseSize = 0.35 },
	tail = { type = "puff", color = { 250, 250, 245 }, size = 0.25 },
}
LOOKS.mamut = {
	kind = "quad",
	body = { 3.0, 2.8, 3.6 },
	color = { 140, 90, 55 },
	material = "Fabric",
	legs = { length = 1.2, d = 1.0, color = { 120, 78, 48 }, hoof = { 230, 220, 200 } },
	head = { 2.4, 2.3, 2.2 },
	headPos = { 0, 0.4, -0.42 },
	ears = { type = "round", color = { 120, 78, 48 }, inner = { 160, 110, 75 }, size = 0.3 },
	tail = { type = "thin", color = { 120, 78, 48 }, angle = -55, length = 1.2, tip = { 90, 55, 35 } },
	eyes = { blush = false, up = 0.15 },
	extra = function(ctx)
		local trunk = ctx.head * C(0, -ctx.hs.Y * 0.1, -ctx.hs.Z * 0.45)
		for i = 0, 3 do
			local d = 0.75 - i * 0.12
			Kit.ball(ctx.model, d, trunk * A(rad(-10 - i * 22), 0, 0) * C(0, -i * 0.5, -0.2), { 130, 84, 52 }, opts({ material = "Fabric" }))
		end
		for _, side in { -1, 1 } do
			local base = ctx.head * C(side * 0.6, -ctx.hs.Y * 0.3, -ctx.hs.Z * 0.35)
			Kit.cylZ(ctx.model, 1.6, 0.3, base * A(rad(30), side * rad(15), 0) * C(0, 0, -0.8), { 255, 250, 235 }, NOCOLLIDE)
			Kit.cylZ(ctx.model, 0.8, 0.26, base * A(rad(30), side * rad(15), 0) * C(0, 0, -1.5) * A(rad(-60), 0, 0) * C(0, 0, -0.35), { 255, 250, 235 }, NOCOLLIDE)
		end
		Kit.ellipsoid(ctx.model, V(1.6, 0.8, 1.6), ctx.head * C(0, ctx.hs.Y * 0.45, 0.1), { 110, 70, 45 }, opts({ material = "Fabric" }))
	end,
}

-- Luna ---------------------------------------------------------------------
LOOKS.conejo_lunar = {
	kind = "quad",
	body = { 1.8, 1.6, 2.2 },
	color = { 215, 200, 255 },
	belly = { 245, 240, 255 },
	legs = { length = 0.45, d = 0.6, color = { 215, 200, 255 } },
	head = { 1.7, 1.6, 1.6 },
	ears = { type = "long", color = { 215, 200, 255 }, inner = { 255, 140, 230 }, length = 1.05 },
	snout = { color = { 245, 240, 255 }, size = { 0.45, 0.3, 0.3 }, nose = { 255, 120, 220 }, noseSize = 0.3 },
	tail = { type = "puff", color = { 255, 160, 240 }, size = 0.45 },
	eyes = { color = { 90, 40, 160 } },
	extra = function(ctx)
		Kit.ellipsoid(ctx.model, V(0.5, 0.5, 0.1), ctx.head * C(0, ctx.hs.Y * 0.28, -ctx.hs.Z * 0.44), { 255, 240, 120 }, opts({ material = "Neon" }))
	end,
}
LOOKS.gatonauta = {
	kind = "quad",
	body = { 1.7, 1.7, 2.3 },
	color = { 255, 255, 255 },
	legs = { length = 0.5, d = 0.5, color = { 240, 240, 245 } },
	head = { 1.7, 1.55, 1.6 },
	headColor = { 255, 170, 80 },
	ears = { type = "pointy", color = { 255, 170, 80 }, width = 0.36, height = 0.42 },
	snout = { color = { 255, 230, 200 }, size = { 0.4, 0.26, 0.28 }, nose = PINK, noseSize = 0.3 },
	tail = { type = "thin", color = { 255, 170, 80 }, angle = 55, length = 1.6, width = 0.3 },
	extra = function(ctx)
		Kit.ball(ctx.model, ctx.hs.X * 1.45, ctx.head * C(0, 0.1, 0), { 190, 230, 255 }, opts({ material = "Glass", transparency = 0.6 }))
		Kit.cyl(ctx.model, 0.8, 0.12, ctx.head * C(0.4, ctx.hs.Y * 0.95, 0), { 200, 200, 210 }, NOCOLLIDE)
		Kit.ball(ctx.model, 0.35, ctx.head * C(0.4, ctx.hs.Y * 0.95 + 0.45, 0), { 255, 80, 80 }, opts({ material = "Neon" }))
		Kit.block(ctx.model, V(1.0, 1.0, 0.6), ctx.body * C(0, ctx.bs.Y * 0.35, ctx.bs.Z * 0.2), { 200, 205, 215 }, opts({ material = "Metal" }))
	end,
}
LOOKS.slime = {
	kind = "blob",
	body = { 2.4, 2.0, 2.4 },
	color = { 100, 230, 255 },
	core = { 255, 250, 150 },
	extra = function(ctx)
		Kit.triangle(ctx.model, 0.9, 0.9, 0.3, ctx.body * C(0, ctx.bs.Y * 0.45, 0), { 255, 240, 120 }, opts({ material = "Neon" }))
	end,
}
LOOKS.perro_robot = {
	kind = "quad",
	body = { 1.9, 1.5, 2.6 },
	bodyShape = "block",
	headShape = "block",
	color = { 170, 180, 195 },
	material = "Metal",
	legs = { length = 0.8, d = 0.45, color = { 90, 95, 110 }, hoof = { 60, 230, 255 } },
	head = { 1.5, 1.3, 1.5 },
	ears = { type = "pointy", color = { 90, 95, 110 }, inner = { 60, 230, 255 }, width = 0.32, height = 0.4 },
	snout = { color = { 120, 125, 140 }, size = { 0.5, 0.35, 0.4 }, nose = { 255, 80, 80 }, noseSize = 0.3 },
	tail = { type = "thin", color = { 90, 95, 110 }, angle = 50, length = 1.0, tip = { 60, 230, 255 } },
	eyes = { color = { 60, 230, 255 }, material = "Neon", blush = false },
	extra = function(ctx)
		Kit.block(ctx.model, V(ctx.bs.X + 0.05, 0.25, ctx.bs.Z * 0.6), ctx.body * C(0, 0, 0), { 60, 230, 255 }, opts({ material = "Neon" }))
	end,
}
LOOKS.ajolote = {
	kind = "quad",
	body = { 1.7, 1.2, 2.8 },
	color = { 255, 170, 210 },
	belly = { 255, 210, 230 },
	legs = { length = 0.35, d = 0.4, color = { 255, 150, 200 } },
	head = { 2.1, 1.3, 1.6 },
	headPos = { 0, 0.2, -0.45 },
	tail = { type = "long", color = { 255, 160, 205 }, length = 2.4, width = 0.8, flat = 0.4, angle = 0 },
	eyes = { spread = 0.32, size = 0.16 },
	extra = function(ctx)
		for _, side in { -1, 1 } do
			for i = -1, 1 do
				local base = ctx.head * C(side * ctx.hs.X * 0.45, ctx.hs.Y * 0.1 + i * 0.3, 0.2) * A(0, 0, -side * rad(60 + i * 25))
				Kit.ellipsoid(ctx.model, V(0.25, 0.9, 0.2), base * C(0, 0.4, 0), { 240, 60, 160 }, opts({ material = "Neon" }))
			end
		end
	end,
}
LOOKS.fenix = {
	kind = "bird",
	body = { 1.9, 2.1, 2.2 },
	color = { 255, 90, 40 },
	belly = { 255, 200, 80 },
	headSize = 1.5,
	headColor = { 255, 110, 50 },
	beak = { 255, 220, 90 },
	wings = { 255, 170, 40 },
	wingMaterial = "Neon",
	feet = { 255, 220, 90 },
	tail = { color = { 255, 200, 60 }, length = 2.2, angle = 15, material = "Neon" },
	eyes = { size = 0.2, color = { 60, 20, 10 } },
	extra = function(ctx)
		for i = -1, 1 do
			Kit.ellipsoid(ctx.model, V(0.2, 0.9, 0.35), ctx.head * C(i * 0.2, ctx.hs.Y * 0.55, 0.15) * A(rad(-25), 0, i * rad(18)), { 255, 230, 90 }, opts({ material = "Neon" }))
		end
		wings(ctx, { 255, 140, 40 }, "Neon", 0.9)
	end,
}
LOOKS.dragon = {
	kind = "quad",
	body = { 2.2, 2.0, 3.2 },
	color = { 120, 70, 220 },
	belly = { 255, 170, 240 },
	legs = { length = 0.8, d = 0.65, color = { 105, 60, 200 } },
	head = { 1.9, 1.6, 2.0 },
	headPos = { 0, 0.65, -0.45 },
	snout = { color = { 135, 85, 230 }, size = { 0.65, 0.45, 0.45 }, nose = { 255, 120, 230 }, noseSize = 0.22, out = 0.4 },
	tail = { type = "long", color = { 120, 70, 220 }, length = 3.0, width = 0.8, angle = 10, tip = { 255, 120, 230 } },
	eyes = { color = { 255, 230, 90 }, material = "Neon" },
	extra = function(ctx)
		horns(ctx, { 255, 230, 160 }, 0.28, 0.9, 20)
		wings(ctx, { 255, 120, 230 }, "Neon", 1.1)
		backSpikes(ctx, { 120, 230, 255 }, 4)
	end,
}

Animals.looks = LOOKS

function Animals.build(parent, id)
	local look = LOOKS[id]
	assert(look, "Falta el aspecto del animal: " .. id)
	local builder = Animals[look.kind]
	return builder(parent, id, look)
end

return Animals
