extends Node3D

const VIEW_DISTANCE := 112.0
const MAX_VISIBLE := 36
const COATS := ["596a87", "8b5055", "526b52", "b39357", "527c7d", "75627d", "575458", "a77862"]

var _walkers: Array[Dictionary] = []
var _visible := {}
var _pool: Array[Dictionary] = []
var _coats: Array[StandardMaterial3D] = []
var _time := 0.0
var _refresh := 0.0
var _height := 0.0

func configure(template: Node3D) -> void:
	var layout: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://generated/sidewalks.json"))
	_height = layout.height
	var random := RandomNumberGenerator.new()
	random.seed = 273421
	for path in layout.paths:
		var curve := Curve2D.new()
		curve.bake_interval = 1.0
		for point in path:
			curve.add_point(Vector2(point[0], point[1]))
		var length := curve.get_baked_length()
		if length < 22.0:
			continue
		var spacing := length / maxf(1.0, floorf(length / random.randf_range(28.0, 44.0)))
		var offset := random.randf_range(0.0, spacing)
		var pace := random.randf_range(1.1, 1.6) * (-1.0 if random.randf() < 0.5 else 1.0)
		while offset < length:
			_walkers.append({"id": _walkers.size(), "curve": curve, "offset": offset, "length": length,
				"pace": pace, "scale": random.randf_range(0.9, 1.13), "coat": random.randi_range(0, COATS.size() - 1)})
			offset += spacing
	for color in COATS:
		var fabric := StandardMaterial3D.new()
		fabric.albedo_color = Color(color)
		fabric.roughness = 0.87
		_coats.append(fabric)
	for index in MAX_VISIBLE:
		var model := template.duplicate() as Node3D
		model.hide()
		model.find_child("WhiteCane", true, false).hide()
		add_child(model)
		var sleeves: Array[Node3D] = []
		var legs: Array[Node3D] = []
		var clothes: Array[MeshInstance3D] = [model.find_child("Jacket", true, false)]
		for side in 2:
			legs.append(model.find_child("Leg" + str(side), true, false))
			var sleeve := model.find_child("Sleeve" + str(side), true, false) as Node3D
			sleeves.append(sleeve)
			clothes.append(sleeve.get_child(0) as MeshInstance3D)
		_pool.append({"node": model, "legs": legs, "sleeves": sleeves, "clothes": clothes})

func advance(delta: float, origin: Vector3) -> void:
	_time += delta
	_refresh -= delta
	if _refresh <= 0.0:
		_refresh = 0.25
		_update_visible(Vector2(origin.x, origin.z))
	for id in _visible:
		var walker := _walkers[id]
		var entry: Dictionary = _visible[id]
		var curve: Curve2D = walker.curve
		var offset := _offset(walker)
		var at := curve.sample_baked(offset)
		var heading := curve.sample_baked(fposmod(offset + signf(walker.pace) * 0.65, walker.length)) - at
		var phase := offset * 7.0
		var node: Node3D = entry.node
		node.position = Vector3(at.x, _height + 0.014 * (1.0 - cos(phase * 2.0)), at.y)
		node.rotation.y = lerp_angle(node.rotation.y, atan2(heading.x, heading.y), 1.0 - exp(-delta * 12.0))
		for side in 2:
			var stride := sin(phase + side * PI)
			entry.legs[side].rotation.x = stride * 0.41
			entry.sleeves[side].rotation.x = -stride * 0.34

func _offset(walker: Dictionary) -> float:
	return fposmod(walker.offset + _time * walker.pace, walker.length)

func _update_visible(origin: Vector2) -> void:
	var candidates: Array[Vector2] = []
	for walker in _walkers:
		var distance := origin.distance_squared_to(walker.curve.sample_baked(_offset(walker)))
		if distance < VIEW_DISTANCE * VIEW_DISTANCE:
			candidates.append(Vector2(walker.id, distance * (0.85 if _visible.has(walker.id) else 1.0)))
	candidates.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.y < b.y)
	var nearby := {}
	for index in mini(candidates.size(), MAX_VISIBLE):
		nearby[int(candidates[index].x)] = true
	for id in _visible.keys():
		if not nearby.has(id):
			var entry: Dictionary = _visible[id]
			entry.node.hide()
			_pool.append(entry)
			_visible.erase(id)
	for id in nearby:
		if _visible.has(id):
			continue
		var walker := _walkers[id]
		var entry: Dictionary = _pool.pop_back()
		var node: Node3D = entry.node
		node.scale = Vector3.ONE * walker.scale
		var offset := _offset(walker)
		var direction: Vector2 = walker.curve.sample_baked(fposmod(offset + signf(walker.pace) * 0.65, walker.length)) - walker.curve.sample_baked(offset)
		node.rotation.y = atan2(direction.x, direction.y)
		for garment in entry.clothes:
			garment.material_override = _coats[walker.coat]
		node.show()
		_visible[id] = entry
