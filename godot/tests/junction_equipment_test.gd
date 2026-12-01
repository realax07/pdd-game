extends SceneTree

var _failures := 0

func _initialize() -> void:
	call_deferred("_run")

func _require(condition: bool, message: String) -> void:
	if not condition:
		_failures += 1
		printerr(message)

func _run() -> void:
	var city = load("res://city.tscn").instantiate()
	root.add_child(city)
	var markers: Node3D = city._scenery

	for template in ["Site_signal_7_30", "red_yellow_signal"]:
		var model := markers.find_child(template, true, false) as Node3D
		_require(model != null, "Missing template " + template)
		if model == null:
			continue
		var parts: Dictionary = city._part_cache(model).parts
		var lights: Array = parts.get("MainSignal", [])
		_require(lights.size() == (3 if template == "Site_signal_7_30" else 6), "Missing bulb in " + template)
		for phase in [0, 1, 2, 3]:
			city._equipment_state(parts, {"signal": phase})
			for light in lights:
				var number := String(light[0]).substr("MainSignal".length(), 1).to_int() % 3
				var lit: bool = light[1].emission_energy_multiplier > 0
				_require(lit == (phase == number or phase == 3 and number < 2), "Wrong bulb phase in " + template)

	var officer: Node3D = markers.find_child("officer_raised", true, false) as Node3D
	_require(officer != null, "Missing regulator template")
	if officer != null:
		var parts: Dictionary = city._part_cache(officer).parts
		city._equipment_state(parts, {"officer": "raised", "officerFromSide": true})
		var arms: Array = parts.get("Arm", [])
		_require(arms.size() == 2, "Regulator must have two arms")
		for arm in arms:
			var angle := -PI if String(arm[0]).begins_with("Arm0") else 0.0
			_require(is_equal_approx(arm[1].rotation.z, angle), "Regulator raises the wrong arm")
	city.free()
	print("Junction equipment checks passed" if _failures == 0 else "Junction equipment failures: %d" % _failures)
	quit(_failures)
