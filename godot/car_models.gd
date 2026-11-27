extends RefCounted

const PROFILES := {
	"sedan": [4.64, 1.89, 2.72, 0.327, 1.48, -1.67, 0.97, 0.85],
	"hatch": [4.14, 1.81, 2.50, 0.315, 1.54, -1.79, 0.88, 0.90],
	"crossover": [4.76, 1.99, 2.84, 0.385, 1.75, -1.96, 1.07, 1.01],
}
const SECTIONS := 28
const RING := 28

var _shells := {}
var _trims := {}
var _rounded := SphereMesh.new()

func _init() -> void:
	_rounded.radius = 1
	_rounded.height = 2
	_rounded.radial_segments = 16
	_rounded.rings = 8
	_rounded.material = _trim("mesh_base", Color.WHITE, 0.7)

func _material(color: Color, roughness: float, metal: float = 0.0) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = metal
	return material

func _trim(id: String, color: Color, roughness: float, metal: float = 0.0) -> StandardMaterial3D:
	if not _trims.has(id):
		_trims[id] = _material(color, roughness, metal)
	return _trims[id]

func _place(root: Node3D, mesh: Mesh, material: Material, at: Vector3, size: Vector3 = Vector3.ONE, id: String = "") -> MeshInstance3D:
	var part := MeshInstance3D.new()
	if not id.is_empty():
		part.name = id
	part.mesh = mesh
	part.set_surface_override_material(0, material)
	part.position = at
	part.scale = size
	root.add_child(part)
	return part

func _loft(stations: Array[Vector4], wheelbase: float = 0.0, tyre: float = 0.0) -> ArrayMesh:
	var builder := SurfaceTool.new()
	builder.begin(Mesh.PRIMITIVE_TRIANGLES)
	builder.set_material(_trim("mesh_base", Color.WHITE, 0.7))
	for i in range(stations.size() - 1):
		for slice in range(SECTIONS):
			var t := float(slice) / SECTIONS
			if i > 0 and slice == 0:
				continue
			var from := stations[i]
			var to := stations[i + 1]
			var previous := stations[maxi(0, i - 1)]
			var next := stations[mini(i + 2, stations.size() - 1)]
			var shape := from.cubic_interpolate(to, previous, next, t)
			var limits := Vector4(lerpf(from.x, to.x, t), maxf(0.016, shape.y), shape.z, maxf(0.013, shape.w))
			_ring(builder, limits, wheelbase, tyre)
	_ring(builder, stations[-1], wheelbase, tyre)
	var total := (stations.size() - 1) * (SECTIONS - 1) + 2
	for row in range(total - 1):
		for col in RING:
			var next := (col + 1) % RING
			var a := row * RING + col
			var b := row * RING + next
			builder.add_index(a)
			builder.add_index(a + RING)
			builder.add_index(b)
			builder.add_index(b)
			builder.add_index(a + RING)
			builder.add_index(b + RING)
	for col in range(1, RING - 1):
		builder.add_index(0)
		builder.add_index(col)
		builder.add_index(col + 1)
		var end := (total - 1) * RING
		builder.add_index(end)
		builder.add_index(end + col + 1)
		builder.add_index(end + col)
	builder.generate_normals()
	return builder.commit()

func _ring(builder: SurfaceTool, limits: Vector4, wheelbase: float, tyre: float) -> void:
	var z := limits.x
	var arch_distance := absf(absf(z) - wheelbase * 0.5)
	var radius := tyre * 1.12
	var arch := sqrt(maxf(0.0, radius * radius - arch_distance * arch_distance))
	for index in RING:
		var angle := TAU * index / RING
		var x := cos(angle)
		var y := sin(angle)
		var side := signf(x) * pow(absf(x), 0.52)
		var height := limits.z + signf(y) * pow(absf(y), 0.64) * limits.w
		if wheelbase > 0 and y < 0:
			height = maxf(height, (tyre + arch) * pow(absf(x), 2.0) + height * (1.0 - pow(absf(x), 2.0)))
		builder.add_vertex(Vector3(side * limits.y, height, z))

func _body_for(style: String) -> Array:
	if _shells.has(style):
		return _shells[style]
	var p: Array = PROFILES[style]
	var length: float = p[0]
	var width: float = p[1]
	var base: float = p[2]
	var tyre: float = p[3]
	var high: float = p[4]
	var glass_back: float = p[5]
	var hood: float = p[6]
	var rear: float = p[7]
	var half := length * 0.5
	var side := width * 0.5
	var floor := tyre + 0.055
	var body := _loft([
		Vector4(-half, side * 0.79, rear - 0.17, 0.055),
		Vector4(-half + 0.17, side * 0.95, (rear + floor) * 0.5, (rear - floor) * 0.52),
		Vector4(-base * 0.5 - 0.22, side, (rear + floor) * 0.5, (rear - floor) * 0.52),
		Vector4(0.0, side * 0.964, (hood + floor) * 0.5, (hood - floor) * 0.51),
		Vector4(base * 0.5 + 0.2, side * 0.99, (hood + floor) * 0.5, (hood - floor) * 0.50),
		Vector4(half - 0.16, side * 0.93, hood - 0.23, 0.22),
		Vector4(half, side * 0.75, hood - 0.26, 0.05),
	], base, tyre)
	var window_sill := hood - 0.045
	var glass := _loft([
		Vector4(glass_back, side * 0.67, window_sill, 0.018),
		Vector4(glass_back + 0.33, side * 0.83, window_sill + (high - window_sill) * 0.35, (high - window_sill) * 0.39),
		Vector4(-0.50, side * 0.80, (high + window_sill) * 0.5, (high - window_sill) * 0.5),
		Vector4(0.31, side * 0.76, (high + window_sill) * 0.5, (high - window_sill) * 0.48),
		Vector4(1.12, side * 0.67, window_sill - 0.01, 0.022),
	])
	var roof_back := glass_back + (0.65 if style == "sedan" else 0.4)
	var roof := _loft([
		Vector4(roof_back, side * 0.59, high - 0.112, 0.019),
		Vector4(-0.58, side * 0.66, high - 0.013, 0.024),
		Vector4(0.10, side * 0.62, high - 0.02, 0.024),
		Vector4(0.56, side * 0.57, high - 0.087, 0.012),
	])
	_shells[style] = [body, glass, roof]
	return _shells[style]

func create(model: String, color: Color, detailed: bool = false) -> Node3D:
	var style := model if PROFILES.has(model) else "hatch"
	var p: Array = PROFILES[style]
	var body := _body_for(style)
	var root := Node3D.new()
	var paint := _material(color, 0.29, 0.38)
	paint.clearcoat_enabled = true
	paint.clearcoat = 0.52
	root.set_meta("paint", paint)
	_place(root, body[0], paint, Vector3.ZERO)
	_place(root, body[1], _trim("glass", Color("243b45"), 0.31, 0.25), Vector3.ZERO)
	_place(root, body[2], paint, Vector3.ZERO)
	var rubber := _trim("rubber", Color("242a2e"), 0.94)
	var metal := _trim("metal", Color("a8b1bb"), 0.36, 0.55)
	var black := _trim("black", Color("253036"), 0.70)
	var plate := _trim("plate", Color("e4e9e4"), 0.58)
	var tyre := CylinderMesh.new()
	tyre.material = rubber
	tyre.height = 0.225
	tyre.top_radius = p[3]
	tyre.bottom_radius = p[3]
	tyre.radial_segments = 18
	var hub := CylinderMesh.new()
	hub.material = metal
	hub.height = 0.014
	hub.top_radius = p[3] * 0.62
	hub.bottom_radius = hub.top_radius
	hub.radial_segments = 14
	var beam_z: float = p[0] * 0.5 - 0.09
	var body_y: float = p[6] - 0.19
	_place(root, _rounded, black, Vector3(0, body_y - 0.10, beam_z + 0.045), Vector3(0.54, 0.082, 0.06))
	_place(root, _rounded, black, Vector3(0, p[7] - 0.24, -beam_z + 0.005), Vector3(p[1] * 0.40, 0.083, 0.105))
	_place(root, _rounded, plate, Vector3(0, p[7] - 0.21, -beam_z - 0.105), Vector3(0.149, 0.046, 0.009))
	for direction in [-1, 1]:
		var side: float = direction * p[1] * 0.5
		for axle in [-1, 1]:
			var wheel := Node3D.new()
			wheel.name = ("FrontWheel" if axle == 1 else "Wheel") + str(direction + 1)
			wheel.position = Vector3(side * 0.88, p[3], axle * p[2] * 0.5)
			root.add_child(wheel)
			_place(wheel, tyre, rubber, Vector3.ZERO).rotation.z = PI * 0.5
			_place(wheel, hub, metal, Vector3(direction * 0.117, 0, 0)).rotation.z = PI * 0.5
			_place(wheel, _rounded, black, Vector3(direction * 0.128, 0, 0), Vector3(0.019, 0.063, 0.063))
			if detailed:
				for i in 5:
					var t := TAU * i / 5.0
					_place(wheel, _rounded, black, Vector3(direction * 0.127, sin(t) * 0.112, cos(t) * 0.112), Vector3(0.006, 0.023, 0.024))
		var side_name := "Left" if direction == 1 else "Right"
		_place(root, _rounded, _trim("head", Color("dfeff9"), 0.26), Vector3(side * 0.69, body_y, beam_z + 0.041), Vector3(0.204, 0.061, 0.050), "Headlight" + side_name)
		_place(root, _rounded, _trim("tail", Color("af2129"), 0.28), Vector3(side * 0.69, p[7] - 0.105, -beam_z - 0.043), Vector3(0.194, 0.067, 0.068), "Brake" + side_name)
		_place(root, _rounded, _trim("amber", Color("e48f2c"), 0.31), Vector3(side * 0.88, p[7] - 0.093, -beam_z - 0.021), Vector3(0.067, 0.040, 0.061), side_name + "SignalRear")
		_place(root, _rounded, _trim("amber", Color("e48f2c"), 0.31), Vector3(side * 0.89, body_y, beam_z), Vector3(0.073, 0.045, 0.056), side_name + "SignalFront")
		_place(root, _rounded, paint, Vector3(side * 1.035, p[6] + 0.095, 0.58), Vector3(0.156, 0.082, 0.12))
		_place(root, _rounded, metal, Vector3(side * 1.065, p[6] + 0.091, 0.50), Vector3(0.099, 0.042, 0.020))
	return root
