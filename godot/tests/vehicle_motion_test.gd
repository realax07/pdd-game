extends SceneTree

const Motion = preload("res://vehicle_motion.gd")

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
	print("Тормозной путь: рабочий %.2f м, экстренный %.2f м, экстренный на мокром %.2f м. Занос и восстановление: OK." % [stopped_normal, stopped_emergency, stopped_wet])
	quit(0)

func _travel_to_stop(controls: Dictionary) -> float:
	var distance := 0.0
	while controls.speed > 0.0:
		controls.merge(Motion.step(controls), true)
		distance += controls.speed * controls.dt
	return distance
