extends SceneTree

const Motion = preload("res://vehicle_motion.gd")
const Models = preload("res://car_models.gd")

func _initialize() -> void:
	var base := {"speed": 14.0, "steer": 0.0, "slip": 0.0, "dt": 0.02, "on_road": true,
		"grip": 1.0, "limit": 25.0, "gas": false, "reverse": false, "brake": false,
		"emergency": false, "handbrake": false, "left": false, "right": false}
	var normal := base.duplicate()
	normal.brake = true
	var emergency := base.duplicate()
	emergency.emergency = true
	var wet: Dictionary = emergency.duplicate()
	wet.grip = 0.64
	var stopped_normal := _travel_to_stop(normal)
	var stopped_emergency := _travel_to_stop(emergency)
	var stopped_wet := _travel_to_stop(wet)
	if not (stopped_emergency < stopped_normal and stopped_wet > stopped_emergency and stopped_wet < stopped_normal):
		push_error("Рабочее, экстренное и мокрое торможение должны давать разные тормозные пути")
		quit(1)
		return
	var slow := _steered(base, 5.0)
	var fast := _steered(base, 24.0)
	if not (absf(fast.wheelAngle) < absf(slow.wheelAngle) * 0.45 and absf(slow.roll) > 0.01):
		push_error("На скорости угол передних колёс должен уменьшаться, кузов должен крениться в повороте")
		quit(1)
		return
	var corner := base.duplicate()
	corner.right = true
	corner.emergency = true
	corner.steer = -0.28
	corner.pressure = 1.0
	emergency.pressure = 1.0
	var turning_stop := Motion.step(corner)
	var straight_stop := Motion.step(emergency)
	if turning_stop.turn >= 0 or turning_stop.deceleration >= straight_stop.deceleration:
		push_error("Экстренное торможение в повороте должно сохранять изменение направления и учитывать сцепление")
		quit(1)
		return
	var drift := base.duplicate()
	drift.handbrake = true
	drift.right = true
	var sliding := false
	for i in 35:
		var next := Motion.step(drift)
		drift.merge(next, true)
		sliding = sliding or next.skidding
	drift.handbrake = false
	drift.right = false
	for i in 100:
		drift.merge(Motion.step(drift), true)
	if not sliding or drift.skidding or absf(drift.slip) > 0.02:
		push_error("Ручник с поворотом должен вызвать занос с последующим восстановлением сцепления")
		quit(1)
		return
	var models := Models.new()
	var sedan := models.create("sedan", Color.RED)
	var hatch := models.create("hatch", Color.BLUE)
	var crossover := models.create("crossover", Color.WHITE)
	var sedan_paint: StandardMaterial3D = sedan.get_meta("paint")
	var hatch_paint: StandardMaterial3D = hatch.get_meta("paint")
	var valid_models: bool = hatch.get_child(0).mesh.get_aabb().size.z < sedan.get_child(0).mesh.get_aabb().size.z \
		and crossover.get_child(1).mesh.get_aabb().size.y > sedan.get_child(1).mesh.get_aabb().size.y \
		and sedan_paint.albedo_color == Color.RED and hatch_paint.albedo_color == Color.BLUE
	sedan.free()
	hatch.free()
	crossover.free()
	if not valid_models:
		push_error("Модели должны иметь разные пропорции и независимую окраску")
		quit(1)
		return
	print("Тормозной путь: рабочий %.2f м, экстренный %.2f м, экстренный на мокром %.2f м. Занос и восстановление: OK." % [stopped_normal, stopped_emergency, stopped_wet])
	quit(0)

func _travel_to_stop(controls: Dictionary) -> float:
	controls = controls.duplicate()
	var distance := 0.0
	while controls.speed > 0.0:
		controls.merge(Motion.step(controls), true)
		distance += controls.travel
	return distance

func _steered(base: Dictionary, speed: float) -> Dictionary:
	var state := base.duplicate()
	state.left = true
	for i in 40:
		state.speed = speed
		state.merge(Motion.step(state), true)
	return state
