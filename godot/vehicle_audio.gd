extends Node

const Idle = preload("res://audio/engine-idle.ogg")
const Load = preload("res://audio/engine-load.ogg")
const Tick = preload("res://audio/indicator-tick.wav")
const Tock = preload("res://audio/indicator-tock.wav")

var _idle := AudioStreamPlayer.new()
var _loaded := AudioStreamPlayer.new()
var _indicator := AudioStreamPlayer.new()
var _rpm := 0.0
var _load := 0.0
var _signal_active := false
var _flash := false

func _ready() -> void:
	for track in [_idle, _loaded, _indicator]:
		add_child(track)
	_idle.stream = Idle
	_loaded.stream = Load

func update_sound(active: bool, speed: float, throttle: bool, signaling: bool, lit: bool, interior: bool, delta: float, engine_running: bool = true) -> void:
	if not active:
		_indicator.stop()
		_signal_active = false
	elif (signaling and (not _signal_active or lit != _flash)) or (_signal_active and not signaling):
		_indicator.stream = Tick if signaling and lit else Tock
		_indicator.volume_db = -12.0 if interior else -17.0
		_indicator.play()
	if active:
		_signal_active = signaling
		_flash = lit
	if not active or not engine_running:
		if _idle.playing:
			_idle.stop()
			_loaded.stop()
		_rpm = 0.0
		_load = 0.0
		return
	var pace := absf(speed)
	var gear := 0.0
	var shift_at := 6.5
	if pace >= 19.0:
		gear = 19.0
		shift_at = 29.0
	elif pace >= 12.0:
		gear = 12.0
		shift_at = 19.0
	elif pace >= 6.5:
		gear = 6.5
		shift_at = 12.0
	var gear_position := clampf(inverse_lerp(gear, shift_at, pace), 0.0, 1.0)
	var rolling_rpm := gear_position * 0.42 + (0.28 if gear > 0.0 else 0.0)
	var response := 1.0 - exp(-delta * 5.5)
	_rpm = lerpf(_rpm, clampf(rolling_rpm + (0.24 if throttle else 0.0), 0.0, 1.0), response)
	_load = lerpf(_load, 0.82 if throttle else minf(0.28, pace / 64.0), response)
	var cabin := 2.5 if interior else 0.0
	_idle.pitch_scale = 0.85 + 0.85 * _rpm
	_idle.volume_db = -16.0 + cabin + linear_to_db(1.0 - 0.62 * _load) + 4.0 * _rpm
	_loaded.pitch_scale = 0.78 + 0.68 * _rpm
	_loaded.volume_db = -12.0 + cabin + linear_to_db(maxf(0.001, _load))
	if not _idle.playing:
		_idle.play()
		_loaded.play()
