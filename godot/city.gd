extends Node3D

const Motion = preload("res://vehicle_motion.gd")
const CarModels = preload("res://car_models.gd")
const Landscape = preload("res://landscape.gd")
const SidewalkWalkers = preload("res://sidewalk_walkers.gd")
const VehicleAudio = preload("res://vehicle_audio.gd")
const CityAsset = preload("res://generated/city.glb")
const ModelAsset = preload("res://generated/models.glb")
const SceneryAsset = preload("res://generated/scenery.glb")
const SIGNAL_COLORS = [Color("ff3028"), Color("ffd04b"), Color("40ed92")]

var _bridge: JavaScriptObject
var _motion_callback: JavaScriptObject
var _models: Node3D
var _scenery: Node3D
var _camera := Camera3D.new()
var _environment := Environment.new()
var _asphalt: StandardMaterial3D
var _player: Dictionary
var _car_models := CarModels.new()
var _player_model := "sedan"
var _player_paint := "#269487"
var _interior: Node3D
var _pedestrian: Node3D
var _walkers := SidewalkWalkers.new()
var _vehicle_audio := VehicleAudio.new()
var _white_cane: Node3D
var _legs: Array[Node3D] = []
var _traffic := {}
var _markers := {}
var _last_camera := ""
var _wet := false
var _last_skid := Vector3.INF
var _skid_meshes: Array[MeshInstance3D] = []
var _skid_cursor := 0
var _native_pose := Vector3(-1.8, 0.034, -120)
var _native_yaw := 0.0
var _native_reverse_held := false
var _native_reverse_braking := false
var _native_spin := 0.0
var _native_motion := {"speed": 0.0, "steer": 0.0, "slip": 0.0}

func _ready() -> void:
	var streets: Node3D = CityAsset.instantiate()
	add_child(streets)
	Landscape.populate(streets)
	var asphalt := streets.find_child("Asphalt", true, false) as MeshInstance3D
	if asphalt:
		_asphalt = asphalt.get_active_material(0).duplicate() as StandardMaterial3D
		asphalt.set_surface_override_material(0, _asphalt)
	_models = ModelAsset.instantiate()
	_scenery = SceneryAsset.instantiate()
	_player = _new_car(_player_model, Color(_player_paint))
	_interior = _instantiate(_models, "Interior")
	_pedestrian = _instantiate(_models, "Pedestrian")
	_white_cane = _pedestrian.find_child("WhiteCane", true, false)
	_white_cane.hide()
	for i in 2:
		_legs.append(_pedestrian.find_child("Leg" + str(i), true, false))
	_interior.hide()
	_pedestrian.hide()
	add_child(_walkers)
	_walkers.configure(_pedestrian)
	add_child(_vehicle_audio)
	_camera.fov = 65.0
	_camera.far = 410.0
	add_child(_camera)
	_camera.make_current()

	_environment.background_mode = Environment.BG_COLOR
	_environment.background_color = Color("a0b9c8")
	_environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_environment.ambient_light_color = Color("f1f3ee")
	_environment.ambient_light_energy = 0.59
	_environment.fog_enabled = true
	_environment.fog_light_color = Color("adbdc4")
	_environment.fog_density = 0.0037
	var illumination := WorldEnvironment.new()
	illumination.environment = _environment
	add_child(illumination)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-54.0, -41.0, 0)
	sun.light_color = Color("fff1dc")
	sun.light_energy = 0.92
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 104.0
	add_child(sun)
	_create_skid_pool()
	_native_frame(0.0)

	if OS.has_feature("web"):
		_bridge = JavaScriptBridge.get_interface("PddGame")
		if _bridge != null:
			_motion_callback = JavaScriptBridge.create_callback(_drive)
			_bridge.motion = _motion_callback
			_bridge.ready()

func _exit_tree() -> void:
	if is_instance_valid(_models):
		_models.free()
	if is_instance_valid(_scenery):
		_scenery.free()

func _drive(args: Array) -> void:
	var request: Variant = JSON.parse_string(args[0])
	if request is Dictionary:
		_bridge.motionResult = JSON.stringify(Motion.step(request))

func _instantiate(source: Node3D, template: String) -> Node3D:
	var original := source.find_child(template, true, false) as Node3D
	if original == null:
		return null
	var model := original.duplicate() as Node3D
	add_child(model)
	return model

func _new_car(model: String, color: Color) -> Dictionary:
	var instance := _car_models.create(model, color)
	add_child(instance)
	return _part_cache(instance)

func _select_player(row: Array) -> void:
	var model: String = row[1]
	var paint: String = row[13]
	if model != _player_model:
		_player.node.queue_free()
		_player_model = model
		_player_paint = paint
		_player = _new_car(model, Color(paint))
	elif paint != _player_paint:
		_player_paint = paint
		_player.node.get_meta("paint").set_shader_parameter("body_color", Color(paint))

func _part_cache(node: Node3D) -> Dictionary:
	var parts := {}
	var pending: Array[Node] = [node]
	while not pending.is_empty():
		var part: Node = pending.pop_back()
		var label := String(part.name)
		pending.append_array(part.get_children())
		for group in ["Brake", "LeftSignal", "RightSignal", "Headlight", "MainSignal", "ExitSignal", "RailSignal", "RailGate", "FrontWheel", "Wheel", "Officer", "Arm", "Train", "PassengerDisplay", "TramDoor"]:
			if label.begins_with(group):
				if not parts.has(group):
					parts[group] = []
				if part is MeshInstance3D and group != "Wheel" and group != "FrontWheel":
					var light := (part as MeshInstance3D).get_active_material(0).duplicate() as StandardMaterial3D
					if light != null:
						if not light.emission_enabled:
							light.emission = light.albedo_color
						(part as MeshInstance3D).set_surface_override_material(0, light)
						parts[group].append([label, light])
				elif group == "TramDoor":
					parts[group].append([label, part, part.position.z])
				else:
					parts[group].append([label, part])
				break
	for group in parts:
		parts[group].sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	return {"node": node, "parts": parts}

func _process(delta: float) -> void:
	if _bridge == null:
		_native_frame(delta)
		return
	var state: Variant = JSON.parse_string(_bridge.read())
	if not state is Dictionary or not state.has("car"):
		return
	_set_wet(state.wet)
	_select_player(state.car)
	_vehicle_pose(_player, state.car)
	var player_node: Node3D = _player.node
	player_node.visible = not state.interior
	_interior.transform = player_node.transform
	_interior.position.y += 0.18 if _player_model == "crossover" else 0.0
	_interior.visible = state.interior
	_move_traffic(state.vehicles)
	_show_pedestrian(state.pedestrian, state.time)
	_show_markers(state.markers)
	_camera_pose(state.camera, delta)
	_walkers.advance(delta if state.get("crowdActive", true) else 0.0, _camera.position)
	var audio: Dictionary = state.get("audio", {})
	_vehicle_audio.update_sound(audio.get("active", false) and _bridge.audioAllowed(), audio.get("speed", 0.0),
		audio.get("throttle", false), audio.get("signaling", false), bool(state.car[9] or state.car[10]), state.interior, delta,
		audio.get("engineRunning", true))
	if (state.skidFront or state.skidRear) and not state.interior:
		var wheels: Array = _player.parts.get("FrontWheel", []) if state.skidFront else []
		if state.skidRear:
			wheels = wheels + _player.parts.get("Wheel", [])
		_add_skids(player_node, wheels)
	else:
		_last_skid = Vector3.INF

func _vehicle_pose(record: Dictionary, row: Array) -> void:
	var node: Node3D = record.node
	node.position = Vector3(row[2], row[3], row[4])
	node.rotation = Vector3(row[6], row[5], row[14] if row.size() > 14 else 0.0)
	var parts: Dictionary = record.parts
	_lamps(parts.get("Brake", []), 2.3 if row[8] else 0.36)
	_lamps(parts.get("LeftSignal", []), 2.5 if row[9] else 0.02)
	_lamps(parts.get("RightSignal", []), 2.5 if row[10] else 0.02)
	_lamps(parts.get("Headlight", []), 1.45 if row[11] else 0.0)
	var wheelbase: float = node.get_meta("wheelbase", 0.0)
	for entry in parts.get("FrontWheel", []):
		var wheel: Node3D = entry[1]
		var angle: float = row[7]
		if wheelbase > 0.0:
			var slope := tan(angle)
			angle = atan2(slope, 1.0 - wheel.position.x * slope / wheelbase)
		wheel.rotation = Vector3(row[12], angle, 0.0)
	for entry in parts.get("Wheel", []):
		entry[1].rotation.x = row[12]
	for entry in parts.get("PassengerDisplay", []):
		entry[1].visible = row.size() > 15 and row[15]
	var doors: Array = parts.get("TramDoor", [])
	for i in doors.size():
		var entry: Array = doors[i]
		var shift := (i * 2 - 1) * 0.46 if row.size() > 16 and row[16] else 0.0
		entry[1].position.z = move_toward(entry[1].position.z, entry[2] + shift, 0.035)

func _lamps(entries: Array, brightness: float) -> void:
	for entry in entries:
		var lamp: StandardMaterial3D = entry[1]
		lamp.emission_enabled = true
		lamp.emission_energy_multiplier = brightness

func _move_traffic(vehicles: Array) -> void:
	var visible_ids := {}
	for row: Array in vehicles:
		var id: String = row[0]
		visible_ids[id] = true
		if not _traffic.has(id):
			var template: String = row[1]
			var sections := template.split("_", true, 1)
			if sections.size() == 2 and not sections[0] in ["bus", "schoolbus", "tram"]:
				_traffic[id] = _new_car(sections[0], Color.from_string("#" + sections[1].lpad(6, "0"), Color.WHITE))
			else:
				var model := _instantiate(_models, template)
				if model == null:
					continue
				_traffic[id] = _part_cache(model)
		_vehicle_pose(_traffic[id], row)
	for id in _traffic.keys():
		if not visible_ids.has(id):
			_traffic[id].node.queue_free()
			_traffic.erase(id)

func _show_pedestrian(pose: Variant, time: float) -> void:
	_pedestrian.visible = pose is Dictionary
	if _pedestrian.visible:
		_pedestrian.position = Vector3(pose.x, pose.y, pose.z)
		_pedestrian.rotation.y = pose.yaw
		_pedestrian.scale = Vector3.ONE * pose.get("scale", 1.0)
		_white_cane.visible = pose.cane
		for i in _legs.size():
			_legs[i].rotation.x = sin(time * 10.0 + i * PI) * 0.45 if pose.walking else 0.0

func _show_markers(markers: Array) -> void:
	var current := {}
	for marker: Dictionary in markers:
		var key: String = marker.key
		current[key] = true
		if not _markers.has(key) or _markers[key].template != marker.template:
			if _markers.has(key) and _markers[key].has("node"):
				_markers[key].node.queue_free()
			var model := _instantiate(_scenery, marker.template)
			if model == null:
				_markers[key] = {"template": marker.template}
				continue
			_markers[key] = _part_cache(model)
			_markers[key].template = marker.template
			model.position = Vector3(marker.x, 0, marker.z)
			model.rotation.y = marker.yaw
		if _markers[key].has("parts"):
			_equipment_state(_markers[key].parts, marker.state)
	for key in _markers.keys():
		if not current.has(key):
			if _markers[key].has("node"):
				_markers[key].node.queue_free()
			_markers.erase(key)

func _equipment_state(parts: Dictionary, state: Dictionary) -> void:
	for entry in parts.get("MainSignal", []) + parts.get("ExitSignal", []):
		var label: String = entry[0]
		var exit_signal := label.begins_with("ExitSignal")
		var prefix := "ExitSignal" if exit_signal else "MainSignal"
		# glTF imports can append a numeric suffix to a reused node name.
		var number := label.substr(prefix.length(), 1).to_int() % 3
		var active: int = state.get("exit" if exit_signal else "signal", -1)
		var lamp: StandardMaterial3D = entry[1]
		var lit: bool = number == active or (active == 3 and number < 2)
		lamp.albedo_color = SIGNAL_COLORS[number] if lit else Color("303938")
		lamp.emission = SIGNAL_COLORS[number]
		lamp.emission_enabled = true
		lamp.emission_energy_multiplier = 2.5 if lit else 0.0
	var phase: String = state.get("officer", "side")
	for entry in parts.get("Officer", []):
		entry[1].rotation.y = PI * 0.5 if phase == "side" or state.get("officerFromSide", false) else PI
	for entry in parts.get("Arm", []):
		if String(entry[0]).begins_with("Arm0"):
			entry[1].rotation.z = -PI if phase == "raised" else -PI * 0.5
		else:
			entry[1].rotation.z = 0.0 if phase == "raised" else PI * 0.5
	var rail: Dictionary = state.get("rail", {})
	for entry in parts.get("RailGate", []):
		entry[1].rotation.z = 1.36 * (-1.0 if String(entry[0]).begins_with("RailGate0") else 1.0) * rail.get("raised", 1.0)
	for entry in parts.get("RailSignal", []):
		var active: bool = rail.get("red", false) and (String(entry[0]).substr("RailSignal".length(), 1).to_int() + int(rail.flash)) % 2 == 0
		entry[1].emission_enabled = active
	for entry in parts.get("Train", []):
		entry[1].visible = not rail.is_empty() and rail.trainSide > -62
		var direction: int = rail.get("direction", 1)
		entry[1].position.x = -rail.get("trainSide", 0.0) * direction
		entry[1].rotation.y = PI if direction < 0 else 0.0

func _camera_pose(row: Array, delta: float) -> void:
	var eye := Vector3(row[0], row[1], row[2])
	var target := Vector3(row[3], row[4], row[5])
	_camera.position = eye if _last_camera != row[6] else _camera.position.lerp(eye, 1.0 - exp(-delta * 24.0))
	_last_camera = row[6]
	_camera.look_at(target)

func _set_wet(wet: bool) -> void:
	if wet == _wet:
		return
	_wet = wet
	_environment.background_color = Color("81969f") if wet else Color("a0b9c8")
	if _asphalt:
		_asphalt.roughness = 0.43 if wet else 0.97
		_asphalt.albedo_color = Color("b8c7cb") if wet else Color.WHITE

func _create_skid_pool() -> void:
	var strip := PlaneMesh.new()
	strip.size = Vector2(0.185, 0.72)
	var rubber := StandardMaterial3D.new()
	rubber.albedo_color = Color(0.08, 0.09, 0.095, 0.45)
	rubber.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rubber.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	strip.material = rubber
	for i in 96:
		var mark := MeshInstance3D.new()
		mark.mesh = strip
		mark.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mark.hide()
		add_child(mark)
		_skid_meshes.append(mark)

func _add_skids(node: Node3D, wheels: Array) -> void:
	if node.position.y > 0.073 or node.position.distance_to(_last_skid) < 0.56:
		return
	_last_skid = node.position
	for entry in wheels:
		var wheel: Node3D = entry[1]
		var mark := _skid_meshes[_skid_cursor]
		var at := node.to_global(Vector3(wheel.position.x, 0, wheel.position.z))
		mark.position = Vector3(at.x, 0.022, at.z)
		mark.rotation.y = node.rotation.y
		mark.show()
		_skid_cursor = (_skid_cursor + 1) % _skid_meshes.size()

func _native_frame(delta: float) -> void:
	if delta > 0.0:
		var controls := _native_motion.duplicate()
		var throttle := Input.is_physical_key_pressed(KEY_W)
		var reverse := Input.is_physical_key_pressed(KEY_S) and not throttle
		if reverse and not _native_reverse_held:
			_native_reverse_braking = _native_motion.speed > 0.0
		_native_reverse_held = reverse
		controls.merge({"grip": 1.0, "dt": delta, "limit": 25.0, "on_road": true,
			"gas": throttle, "reverse": reverse and not _native_reverse_braking,
			"left": Input.is_physical_key_pressed(KEY_A), "right": Input.is_physical_key_pressed(KEY_D),
			"brake": Input.is_physical_key_pressed(KEY_SPACE) or (reverse and _native_reverse_braking), "emergency": Input.is_physical_key_pressed(KEY_B),
			"handbrake": Input.is_physical_key_pressed(KEY_V)})
		_native_motion = Motion.step(controls)
		var heading: float = _native_yaw + _native_motion.turn * 0.5
		var forward := Vector3(sin(heading), 0, cos(heading))
		var lateral := Vector3(cos(heading), 0, -sin(heading))
		_native_pose += forward * _native_motion.travel + lateral * _native_motion.sideTravel
		_native_yaw += _native_motion.turn
		_native_spin = fposmod(_native_spin + _native_motion.travel / 0.34, TAU)
	var offset := Vector3(sin(_native_yaw), 0, cos(_native_yaw))
	var eye := _native_pose - offset * 8.5 + Vector3.UP * 4.77
	var target := _native_pose + offset * 11.0 + Vector3.UP
	_vehicle_pose(_player, ["player", "Player", _native_pose.x, _native_pose.y, _native_pose.z,
		_native_yaw, 0.0, _native_motion.steer, int(_native_motion.get("braking", false)), 0, 0, 1, _native_spin,
		_player_paint, _native_motion.get("roll", 0.0)])
	_camera_pose([eye.x, eye.y, eye.z, target.x, target.y, target.z, "native"], delta)
	_walkers.advance(delta, _camera.position)
	_vehicle_audio.update_sound(not OS.has_feature("web") and delta > 0.0 and get_window().has_focus(),
		_native_motion.speed, Input.is_physical_key_pressed(KEY_W), false, false, false, delta)
