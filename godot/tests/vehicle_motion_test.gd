extends SceneTree

const Motion = preload("res://vehicle_motion.gd")
const Models = preload("res://car_models.gd")

func _initialize() -> void:
	var base := {"speed": 50.0 / 3.6, "steer": 0.0, "slip": 0.0, "dt": 0.02, "on_road": true,
		"grip": 1.0, "limit": 25.0, "gas": false, "reverse": false, "brake": false,
		"emergency": false, "handbrake": false, "left": false, "right": false}
	var normal := base.duplicate()
	normal.brake = true
	var emergency := base.duplicate()
	emergency.emergency = true
	var wet: Dictionary = emergency.duplicate()
	wet.grip = 0.64
	var normal_wet := normal.duplicate()
	normal_wet.grip = wet.grip
	var stopped_normal := _travel_to_stop(normal)
	var stopped_emergency := _travel_to_stop(emergency)
	var stopped_wet := _travel_to_stop(wet)
	var stopped_normal_wet := _travel_to_stop(normal_wet)
	if not (stopped_normal > 13.4 and stopped_normal < 15.2 and stopped_emergency > 8.7 and stopped_emergency < 10.1
		and stopped_wet > stopped_emergency * 1.35 and stopped_normal_wet > stopped_wet and stopped_normal_wet > stopped_normal):
		push_error("Тормозной путь с 50 км/ч вне ожидаемого диапазона: %.2f, %.2f, %.2f, %.2f" %
			[stopped_normal, stopped_emergency, stopped_normal_wet, stopped_wet])
		quit(1)
		return
	var slow := _steered(base, 5.0)
	var fast := _steered(base, 24.0)
	if not (absf(fast.wheelAngle) < absf(slow.wheelAngle) * 0.45 and absf(slow.roll) > 0.01):
		push_error("На скорости угол передних колёс должен уменьшаться, кузов должен крениться в повороте")
		quit(1)
		return
	var crawling := _steered(base, 4.0)
	var rear_radius: float = crawling.travel / crawling.turn
	var beginning := base.duplicate()
	beginning.merge({"speed": 4.0, "left": true, "dt": 0.12}, true)
	if not (rear_radius > 3.0 and rear_radius < 3.45 and Motion.step(beginning).wheelAngle >= 0.56):
		push_error("На малой скорости руль должен быстро набирать угол и давать компактный поворот")
		quit(1)
		return
	if not _check_axles(base):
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
	var sedan_paint: ShaderMaterial = sedan.get_meta("paint")
	var hatch_paint: ShaderMaterial = hatch.get_meta("paint")
	var valid_models: bool = _check_model(sedan, 2.72, 1.54) and _check_model(hatch, 2.50, 1.49) \
		and _check_model(crossover, 2.84, 1.62) and sedan_paint.get_shader_parameter("body_color") == Color.RED \
		and hatch_paint.get_shader_parameter("body_color") == Color.BLUE
	sedan.free()
	hatch.free()
	crossover.free()
	if not valid_models:
		push_error("Модели должны иметь разные пропорции и независимую окраску")
		quit(1)
		return
	print("Тормозной путь с 50 км/ч: рабочий %.2f м, экстренный %.2f м, рабочий на мокром %.2f м, экстренный на мокром %.2f м. Занос и восстановление: OK." %
		[stopped_normal, stopped_emergency, stopped_normal_wet, stopped_wet])
	print("Радиус задней оси седана на малой скорости: %.2f м" % rear_radius)
	quit(0)

func _check_axles(base: Dictionary) -> bool:
	for speed in [4.0, -3.0]:
		var state := base.duplicate()
		state.merge({"speed": speed, "steer": 0.55, "left": true, "wheelbase": 2.72}, true)
		var motion := Motion.step(state)
		var axle_shift := 2.72 * sin(float(motion.turn) / 2.0)
		if not (is_equal_approx(motion.sideTravel, axle_shift) \
			and is_equal_approx(motion.sideTravel + axle_shift, motion.travel * tan(float(motion.wheelAngle))) \
			and signf(motion.turn) == signf(speed)):
			push_error("Передняя ось должна идти по углу руля, а задняя — катиться вдоль кузова вперёд и назад")
			return false
	var turn := base.duplicate()
	turn.merge({"left": true, "steer": 0.34, "wheelGrips": [1.0, 1.0, 1.0, 1.0]}, true)
	var dry := Motion.step(turn)
	turn.wheelGrips = [0.47, 1.0, 1.0, 1.0]
	var front_sidewalk := Motion.step(turn)
	turn.wheelGrips = [1.0, 1.0, 0.47, 1.0]
	var rear_sidewalk := Motion.step(turn)
	if not (front_sidewalk.turn < dry.turn and rear_sidewalk.rearLateralSpeed < dry.rearLateralSpeed):
		push_error("Падение сцепления одного переднего или заднего колеса должно менять поворот по-разному")
		return false
	return true

func _check_model(car: Node3D, wheelbase: float, track: float) -> bool:
	var front := car.get_node("FrontWheelLeft") as Node3D
	var rear := car.get_node("WheelLeft") as Node3D
	var opposite := car.get_node("FrontWheelRight") as Node3D
	var paint: ShaderMaterial = car.get_meta("paint")
	var headlight := car.get_node("Headlight") as MeshInstance3D
	var optics := headlight.get_active_material(0) as StandardMaterial3D
	return is_equal_approx(front.position.z - rear.position.z, wheelbase) \
		and is_equal_approx(front.position.x - opposite.position.x, track) \
		and paint.get_shader_parameter("body_texture") is Texture2D and paint.get_shader_parameter("paint_mask") is Texture2D \
		and optics.emission_texture is Texture2D \
		and car.has_node("WheelRight") and car.has_node("Brake") and car.has_node("Headlight") \
		and car.has_node("LeftSignalFront") and car.has_node("RightSignalRear")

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
